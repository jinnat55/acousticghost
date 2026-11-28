import sys, time, tempfile, os
import numpy as np, pandas as pd, birdnet
OUT = "/home/claude/work/gng/out"
if __name__ == "__main__":
    site = sys.argv[1]
    d = pd.read_parquet(f"{OUT}/{site}_cands.parquet")
    paths = sorted(d["path"].unique().tolist())
    m = birdnet.load_perch_v2("CPU")
    have = set(m.species_list)
    sp = sorted(s for s in d["sci"].unique() if s in have)
    lst = f"/tmp/{site}_perch_species.txt"
    open(lst, "w").write("\n".join(sp))
    print(site, "files", len(paths), "species", len(sp), flush=True)
    t = time.time()
    r = m.predict(paths, top_k=None, default_confidence_threshold=None, custom_species_list=lst,
                  n_workers=2, batch_size=8, apply_sigmoid=True)
    p = r.to_dataframe()
    print("perch rows", len(p), round(time.time() - t, 1), "s", flush=True)
    p = p.groupby(["input", "species_name"], as_index=False).agg(perch_conf=("confidence", "max"))
    p["perch_rank"] = p.groupby("input")["perch_conf"].rank(ascending=False, method="first")
    p["perch_top1"] = p.groupby("input")["perch_conf"].transform("max")
    p.to_parquet(f"{OUT}/{site}_perch.parquet")
    print("DONE", site, p.shape, flush=True)
