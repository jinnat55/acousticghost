import numpy as np, pandas as pd, warnings, os
warnings.filterwarnings("ignore")
from eval_gng import load, prec_at_recall, per_species_fit_predict
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
OUT="/home/claude/work/gng/out"
D={}
for s in ["POW","HSN"]:
    d=load(s); p=pd.read_parquet(f"{OUT}/{s}_perch.parquet")
    d=d.merge(p,left_on=["path","sci"],right_on=["input","species_name"],how="left",suffixes=("","_p"))
    d["perch_conf"]=d["perch_conf"].fillna(0.0); d["perch_rank"]=d["perch_rank"].fillna(99); d["perch_top1"]=d["perch_top1"].fillna(0.0)
    lg=lambda x:np.log(np.clip(x,1e-4,1-1e-4)/(1-np.clip(x,1e-4,1-1e-4)))
    d["perch_logit"]=lg(d["perch_conf"]); d["disagree"]=d["logit_conf"]-d["perch_logit"]
    d["mean_logit"]=(d["logit_conf"]+d["perch_logit"])/2
    D[s]=d
F={"BirdNET only (logit)":["logit_conf"],
   "Perch only":["perch_logit"],
   "BirdNET+Perch":["logit_conf","perch_logit"],
   "BirdNET+Perch+rank/disagree":["logit_conf","perch_logit","perch_rank","disagree","perch_top1"],
   "+geo+hour":["logit_conf","perch_logit","perch_rank","disagree","perch_top1","geo_prob","hour"],
   "+all audio":["logit_conf","perch_logit","perch_rank","disagree","perch_top1","geo_prob","hour","bn_windows","bn_n_species","a_flat","a_cent","a_bw","a_zcr","a_rms","a_sweep"]}
for tgt,src in [("HSN","POW"),("POW","HSN")]:
    te,tr=D[tgt],D[src]; y=te.y.values
    print(f"\n[{tgt}] train on {src}: {len(te)} candidates, {int(y.sum())} true")
    for n,s in [("raw BirdNET conf",te.bn_conf.values),("simple mean of BirdNET+Perch logits",te.mean_logit.values),("per-species calib other site",per_species_fit_predict(tr,te).values)]:
        p,fp,k=prec_at_recall(y,s); print(f"  {n:38s} prec@80rec={p:.3f} FPkept={fp} auprc={average_precision_score(y,s):.3f}")
    for n,f in F.items():
        for mn,mk in [("lr",lambda:LogisticRegression(max_iter=1000)),("gbm",lambda:HistGradientBoostingClassifier(max_depth=3,learning_rate=0.05,max_iter=150,random_state=0))]:
            m=mk().fit(tr[f].fillna(0),tr.y); s=m.predict_proba(te[f].fillna(0))[:,1]
            p,fp,k=prec_at_recall(y,s); print(f"  {n:38s}{mn:4s} prec@80rec={p:.3f} FPkept={fp} auprc={average_precision_score(y,s):.3f}")
