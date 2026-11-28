"""Core audit pipeline: BirdNET 2.4 + Perch 2.0 -> 5 s bins -> calibrated agreement score -> reason codes."""
from __future__ import annotations
import json, os, tempfile
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).parent
MODEL = json.loads((HERE / "model.json").read_text())
BIN_S = 5.0
_cache: dict = {}


def _logit(p):
    p = np.clip(np.asarray(p, dtype=float), 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def score(bn_conf, perch_conf):
    z = MODEL["intercept"] + MODEL["coef"][0] * _logit(bn_conf) + MODEL["coef"][1] * _logit(perch_conf)
    return 1 / (1 + np.exp(-z))


def _models():
    if "bn" not in _cache:
        import birdnet
        _cache["bn"] = birdnet.load("acoustic", "2.4", "tf", library="litert")
        _cache["perch"] = birdnet.load_perch_v2("CPU")
    return _cache["bn"], _cache["perch"]


def _geo(lat, lon, week=None):
    if lat is None or lon is None:
        return {}
    try:
        import birdnet
        g = birdnet.load("geo", "2.4", "tf")
        kw = {} if week is None else {"week": int(week)}
        df = g.predict(float(lat), float(lon), min_confidence=0.0, **kw).to_dataframe()
        return dict(zip(df["species_name"], df["confidence"]))
    except Exception:
        return {}


def reason_codes(row) -> list[str]:
    """Short, human-readable reasons. The agreement score decides the verdict; reasons describe why. RANGE_FLAG is advisory only."""
    r = []
    b, p, keep = row["birdnet"], row["perch"], row["score"] >= MODEL["threshold_recall80"]
    if keep and b >= 0.5 and p >= 0.5:
        r.append("BOTH_AGREE: both models support this species")
    elif keep and b >= 0.5:
        r.append("KEPT: strong BirdNET, weaker Perch support")
    elif keep:
        r.append("RESCUED: weak BirdNET lifted by strong Perch")
    elif b >= 0.5 and p < 0.1:
        r.append("SINGLE_MODEL: BirdNET confident, Perch does not support it")
    elif p >= 0.5 and b < 0.3:
        r.append("PERCH_ONLY: Perch confident, BirdNET too weak to confirm")
    elif b < 0.3 and p < 0.3:
        r.append("WEAK_BOTH: neither model is confident")
    else:
        r.append("PARTIAL: models only partly agree")
    rp = row.get("range_prob")
    if rp is not None and not np.isnan(rp) and rp < 0.01:
        r.append("RANGE_FLAG: species very unlikely at this location (advisory)")
    return r


def audit(path: str, lat=None, lon=None, week=None, min_bn=0.05, progress=None) -> pd.DataFrame:
    """Return one row per (5 s bin, species) with both model confidences, agreement score, verdict, reasons."""
    bn, perch = _models()
    if progress: progress(0.1, desc="BirdNET")
    r = bn.predict([path], top_k=10, default_confidence_threshold=min_bn, n_workers=1)
    b = r.to_dataframe()
    if b.empty:
        return pd.DataFrame(columns=["start_s", "end_s", "species", "birdnet", "perch", "score", "verdict", "reasons"])
    b["sci"] = b["species_name"].str.split("_").str[0]
    b["common"] = b["species_name"].str.split("_").str[1].fillna(b["sci"])
    b["bin"] = (b["start_time"] // BIN_S).astype(int)
    b = b.groupby(["bin", "sci", "common"], as_index=False).agg(birdnet=("confidence", "max"))
    sp = sorted(set(b["sci"]) & set(perch.species_list))
    if progress: progress(0.5, desc="Perch")
    lst = os.path.join(tempfile.gettempdir(), f"ag_species_{os.getpid()}.txt")
    Path(lst).write_text("\n".join(sp))
    p = perch.predict([path], top_k=None, default_confidence_threshold=None, custom_species_list=lst,
                      n_workers=1, batch_size=8, apply_sigmoid=True).to_dataframe()
    p["bin"] = (p["start_time"] // BIN_S).astype(int)
    p = p.groupby(["bin", "species_name"], as_index=False).agg(perch=("confidence", "max")).rename(columns={"species_name": "sci"})
    d = b.merge(p, on=["bin", "sci"], how="left")
    d["perch"] = d["perch"].fillna(0.0)
    geo = _geo(lat, lon, week)
    d["range_prob"] = d["sci"].map(lambda s: next((v for k, v in geo.items() if k.startswith(s + "_")), np.nan)) if geo else np.nan
    d["score"] = score(d["birdnet"], d["perch"])
    d["verdict"] = np.where(d["score"] >= MODEL["threshold_recall80"], "KEEP", "QUARANTINE")
    d["reasons"] = d.apply(lambda r: " · ".join(reason_codes(r)), axis=1)
    d["start_s"] = d["bin"] * BIN_S
    d["end_s"] = d["start_s"] + BIN_S
    d = d.rename(columns={"common": "species", "sci": "scientific"})
    return d.sort_values(["start_s", "score"], ascending=[True, False])[
        ["start_s", "end_s", "species", "scientific", "birdnet", "perch", "score", "verdict", "reasons", "range_prob"]].reset_index(drop=True)
