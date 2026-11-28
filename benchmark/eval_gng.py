"""go/no-go evaluation: does a cross-site meta-classifier beat per-species thresholds?

Candidates = BirdNET detections (conf >= 0.05) on real, human-labelled BirdSet soundscapes.
Positive = species is in the human label set of that 5 s segment.
"""
import os, sys, warnings
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.model_selection import GroupKFold

warnings.filterwarnings("ignore")
OUT = "/home/claude/work/gng/out"
FEATS = ["bn_conf", "bn_windows", "bn_rank", "bn_n_species", "geo_prob", "hour",
         "a_flat", "a_cent", "a_bw", "a_zcr", "a_rms", "a_sweep"]
TARGET_RECALL = 0.80


def load(site):
    d = pd.read_parquet(f"{OUT}/{site}_cands.parquet")
    d["group"] = d["path"].apply(lambda p: os.path.basename(p).rsplit("_", 2)[0])
    d["logit_conf"] = np.log(d["bn_conf"].clip(1e-4, 1 - 1e-4) / (1 - d["bn_conf"].clip(1e-4, 1 - 1e-4)))
    return d


def prec_at_recall(y, s, r=TARGET_RECALL):
    order = np.argsort(-s, kind="stable")
    y = np.asarray(y)[order]
    tp = np.cumsum(y)
    k = np.searchsorted(tp / max(y.sum(), 1), r) + 1
    k = min(k, len(y))
    return tp[k - 1] / k, int(k - tp[k - 1]), int(k)  # precision, false positives kept, detections kept


def per_species_fit_predict(train, test, min_n=10):
    g = LogisticRegression(C=1.0).fit(train[["logit_conf"]], train["y"])
    out = pd.Series(g.predict_proba(test[["logit_conf"]])[:, 1], index=test.index)
    for sp, tr in train.groupby("species"):
        if len(tr) >= min_n and tr["y"].nunique() == 2:
            m = LogisticRegression(C=1.0).fit(tr[["logit_conf"]], tr["y"])
            te = test[test["species"] == sp]
            if len(te):
                out.loc[te.index] = m.predict_proba(te[["logit_conf"]])[:, 1]
    return out


def report(name, y, s):
    p, fp, kept = prec_at_recall(y, s)
    return dict(method=name, precision_at_80_recall=round(p, 3), false_pos_kept=fp, detections_kept=kept,
                auprc=round(average_precision_score(y, s), 3), auroc=round(roc_auc_score(y, s), 3))


def main():
    sites = sys.argv[1:] or ["POW", "HSN"]
    data = {s: load(s) for s in sites}
    rows = []
    for tgt in sites:
        te = data[tgt].reset_index(drop=True)
        tr = pd.concat([data[s] for s in sites if s != tgt]).reset_index(drop=True)
        y = te["y"].values
        res = [report("1 raw BirdNET confidence", y, te["bn_conf"].values)]

        # per-species thresholds learned on ANOTHER site (zero labels at target)
        s2 = per_species_fit_predict(tr, te).values
        res.append(report("2 per-species calibration, other site (0 target labels)", y, s2))

        # per-species thresholds learned on the TARGET site itself (Sethi-style, strong baseline, CV by recording)
        s3 = np.zeros(len(te))
        for a, b in GroupKFold(5).split(te, y, te["group"]):
            s3[b] = per_species_fit_predict(te.iloc[a], te.iloc[b]).values
        res.append(report("3 per-species calibration, same site (5-fold labels)", y, s3))

        # meta-classifier trained on another site, zero target labels
        m = HistGradientBoostingClassifier(max_depth=4, learning_rate=0.06, max_iter=250, random_state=0)
        m.fit(tr[FEATS], tr["y"])
        s4 = m.predict_proba(te[FEATS])[:, 1]
        res.append(report("4 AcousticGhost meta-model, other site (0 target labels)", y, s4))

        # same model without the ecological/context features (ablation)
        base_feats = ["bn_conf", "bn_windows", "bn_rank", "bn_n_species"]
        m2 = HistGradientBoostingClassifier(max_depth=4, learning_rate=0.06, max_iter=250, random_state=0).fit(tr[base_feats], tr["y"])
        res.append(report("5 ablation: BirdNET-only features, other site", y, m2.predict_proba(te[base_feats])[:, 1]))

        # label-efficient: meta-model + few target labels is out of scope for go/no-go
        df = pd.DataFrame(res)
        df.insert(0, "target_site", tgt)
        df["candidates"] = len(te)
        df["true_detections"] = int(y.sum())
        rows.append(df)
        # high-confidence false positives
        hc = te[(te.bn_conf >= 0.5) & (te.y == 0)]
        print(f"[{tgt}] candidates {len(te)}, true {int(y.sum())}, high-confidence (>=0.5) false positives: {len(hc)} of {int((te.bn_conf>=0.5).sum())}")
    out = pd.concat(rows)
    pd.set_option("display.width", 220)
    print(out.to_string(index=False))
    out.to_csv(f"{OUT}/gng_results.csv", index=False)


if __name__ == "__main__":
    main()
