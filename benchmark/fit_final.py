"""Fit the final 2-feature logistic model on both benchmark sites and pick the operating threshold (80% recall)."""
import json, numpy as np, pandas as pd, warnings
warnings.filterwarnings("ignore")
import eval_perch as E
from sklearn.linear_model import LogisticRegression
tr = pd.concat([E.D["POW"], E.D["HSN"]]).reset_index(drop=True)
f = ["logit_conf", "perch_logit"]
m = LogisticRegression(max_iter=1000).fit(tr[f], tr.y)
s = m.predict_proba(tr[f])[:, 1]
o = np.argsort(-s); y = tr.y.values[o]; tp = np.cumsum(y) / y.sum()
thr = float(s[o][np.searchsorted(tp, 0.80)])
json.dump({"features": f, "coef": m.coef_[0].tolist(), "intercept": float(m.intercept_[0]), "threshold_recall80": thr},
          open("/home/claude/acousticghost/acousticghost/model.json", "w"), indent=2)
print(m.coef_, m.intercept_, thr)
