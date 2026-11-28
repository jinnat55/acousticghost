import numpy as np, pandas as pd, warnings, json
warnings.filterwarnings("ignore")
import eval_perch as E
from eval_gng import prec_at_recall
from sklearn.linear_model import LogisticRegression
res={}
rng=np.random.default_rng(1)
for tgt,src in [("HSN","POW"),("POW","HSN")]:
    te,tr=E.D[tgt].reset_index(drop=True),E.D[src]
    f=["logit_conf","perch_logit"]
    m=LogisticRegression(max_iter=1000).fit(tr[f],tr.y); s_new=m.predict_proba(te[f])[:,1]; s_raw=te.bn_conf.values
    groups=te.group.unique(); idx={g:np.where(te.group.values==g)[0] for g in groups}
    red=[]
    for _ in range(300):
        gs=rng.choice(groups,len(groups)); ii=np.concatenate([idx[g] for g in gs])
        y=te.y.values[ii]
        if y.sum()<20: continue
        fr=prec_at_recall(y,s_raw[ii])[1]; fn=prec_at_recall(y,s_new[ii])[1]
        red.append(1-fn/max(fr,1))
    lo,med,hi=np.percentile(red,[2.5,50,97.5])
    print(tgt,"FP reduction at 80pct recall (recording bootstrap): median %.0f%%  95%% CI [%.0f%%, %.0f%%]  n_groups=%d  coefs=%s"%(med*100,lo*100,hi*100,len(groups),np.round(m.coef_,2)))
