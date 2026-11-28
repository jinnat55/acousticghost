"""go/no-go feature extraction for AcousticGhost.

For one BirdSet soundscape site: sample 5 s segments, run BirdNET 2.4 and Perch 2.0 on them,
join with the human labels, write one row per (segment, BirdNET candidate species).
Usage: python extract.py SITE N
"""
import sys, os, re, time, json
import numpy as np
import pandas as pd

ROOT = "/home/claude/work"
OUT = f"{ROOT}/gng/out"
os.makedirs(OUT, exist_ok=True)


def load_perch_maps():
    sci = pd.read_csv(f"{ROOT}/perch_tf/assets/labels.csv").iloc[:, 0].astype(str).tolist()
    ebd = pd.read_csv(f"{ROOT}/perch_tf/assets/perch_v2_ebird_classes.csv").iloc[:, 0].astype(str).tolist()
    assert len(sci) == len(ebd) == 14795, (len(sci), len(ebd))
    sci2idx = {s: i for i, s in enumerate(sci)}
    return sci, ebd, sci2idx


def audio_feats(y, sr):
    import librosa
    S = np.abs(librosa.stft(y, n_fft=1024, hop_length=320)) + 1e-9
    flat = librosa.feature.spectral_flatness(S=S).mean()
    cent = librosa.feature.spectral_centroid(S=S, sr=sr).mean()
    bw = librosa.feature.spectral_bandwidth(S=S, sr=sr).mean()
    zcr = librosa.feature.zero_crossing_rate(y, frame_length=1024, hop_length=320).mean()
    rms = float(np.sqrt((y ** 2).mean()))
    # tonal-sweep proxy: how much of the peak frequency track moves between frames
    pk = S.argmax(axis=0).astype(float)
    sweep = float(np.abs(np.diff(pk)).mean()) if len(pk) > 1 else 0.0
    return dict(a_flat=float(flat), a_cent=float(cent), a_bw=float(bw), a_zcr=float(zcr), a_rms=rms, a_sweep=sweep)


def main():
    site, n = sys.argv[1], int(sys.argv[2])
    import birdnet, librosa
    import tensorflow as tf

    meta = pd.read_parquet(f"{ROOT}/birdset/{site}/{site}_metadata_test_5s.parquet")
    if "filepath" not in meta.columns:
        meta = meta.reset_index().rename(columns={meta.index.name or "index": "filepath"})
    meta = meta.reset_index(drop=True)
    meta["path"] = meta["filepath"].apply(lambda p: f"{ROOT}/birdset/ex/{site}/{os.path.basename(p)}")
    meta = meta[meta["path"].apply(os.path.exists)].reset_index(drop=True)
    rng = np.random.default_rng(0)
    idx = rng.choice(len(meta), size=min(n, len(meta)), replace=False)
    seg = meta.iloc[idx].reset_index(drop=True)
    print(site, "segments", len(seg), flush=True)

    sci, ebd, sci2idx = load_perch_maps()

    # ---- BirdNET ----
    t = time.time()
    bn = birdnet.load("acoustic", "2.4", "tf", library="litert")
    r = bn.predict(seg["path"].tolist(), top_k=10, default_confidence_threshold=0.05, n_workers=2)
    bdf = r.to_dataframe()
    print("birdnet rows", len(bdf), round(time.time() - t, 1), "s", flush=True)
    bdf["sci"] = bdf["species_name"].str.split("_").str[0]
    bdf = bdf.groupby(["input", "sci", "species_name"], as_index=False).agg(
        bn_conf=("confidence", "max"), bn_windows=("confidence", "size"))

    # ---- Perch + audio features ----
    t = time.time()
    USE_PERCH = os.environ.get("NOPERCH") != "1"
    infer = None
    if USE_PERCH:
        pm = tf.saved_model.load(f"{ROOT}/perch_tf")
        infer = pm.signatures["serving_default"]
    perch_rows, feats = [], {}
    B = 16
    for s in range(0, len(seg), B):
        chunk = seg.iloc[s:s + B]
        wavs = []
        for p in chunk["path"]:
            y, sr = librosa.load(p, sr=32000, mono=True)
            y = y[:160000]
            if len(y) < 160000:
                y = np.pad(y, (0, 160000 - len(y)))
            wavs.append(y.astype(np.float32))
            feats[p] = audio_feats(y, 32000)
        if USE_PERCH:
            out = infer(inputs=tf.constant(np.stack(wavs)))
            lab = out["label"].numpy()
            emb = out["embedding"].numpy()
        else:
            lab = np.zeros((len(wavs), 14795), np.float32)
            emb = np.zeros((len(wavs), 1), np.float32)
        for j, p in enumerate(chunk["path"]):
            perch_rows.append((p, lab[j], emb[j]))
        if (s // B) % 10 == 0:
            print("perch", s, "/", len(seg), round(time.time() - t, 1), "s", flush=True)

    perch = {p: (l, e) for p, l, e in perch_rows}
    if USE_PERCH:
        np.save(f"{OUT}/{site}_emb.npy", np.stack([perch[p][1] for p in seg["path"]]))
        seg[["path"]].to_csv(f"{OUT}/{site}_emb_paths.csv", index=False)

    # ---- join ----
    truth = {row.path: set(row.ebird_code_multilabel) for row in seg.itertuples()}
    local = {row.path: row.local_time for row in seg.itertuples()}
    latlon = (float(seg["lat"].dropna().iloc[0]), float(seg["long"].dropna().iloc[0])) if seg["lat"].notna().any() else (np.nan, np.nan)
    geo = {}
    try:
        g = birdnet.load("geo", "2.4", "tf")
        gdf = g.predict(latlon[0], latlon[1], min_confidence=0.0).to_dataframe()
        geo = dict(zip(gdf["species_name"], gdf["confidence"]))
    except Exception as e:
        print("geo failed", e, flush=True)
    rows = []
    for row in bdf.itertuples():
        p = row.input
        lab = perch[p][0]
        order = np.argsort(-lab)
        rank = np.empty_like(order)
        rank[order] = np.arange(len(order))
        pi = sci2idx.get(row.sci)
        code = ebd[pi] if pi is not None else None
        code = None if code in (None, "no_ebird_code", "nan") else code
        r_ = dict(site=site, path=p, sci=row.sci, species=row.species_name, ebird=code,
                  bn_conf=row.bn_conf, bn_windows=row.bn_windows, geo_prob=float(geo.get(row.species_name, 0.0)),
                  perch_logit=float(lab[pi]) if (pi is not None and USE_PERCH) else np.nan,
                  perch_rank=int(rank[pi]) if (pi is not None and USE_PERCH) else 99999,
                  perch_top1_logit=float(lab[order[0]]) if USE_PERCH else np.nan,
                  perch_top1_is_same=int(USE_PERCH and pi is not None and order[0] == pi),
                  hour=(local[p].total_seconds() / 3600.0) if hasattr(local[p], "total_seconds") else np.nan,
                  lat=latlon[0], lon=latlon[1],
                  y=int(code is not None and code in truth[p]),
                  n_true=len(truth[p]))
        r_.update(feats[p])
        rows.append(r_)
    df = pd.DataFrame(rows)
    df["bn_rank"] = df.groupby("path")["bn_conf"].rank(ascending=False, method="first")
    df["bn_n_species"] = df.groupby("path")["species"].transform("size")
    df.to_parquet(f"{OUT}/{site}_cands.parquet")
    print("DONE", site, df.shape, "positives", int(df.y.sum()), "unmapped", int(df.ebird.isna().sum()), flush=True)


if __name__ == "__main__":
    main()
