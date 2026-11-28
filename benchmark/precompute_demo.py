import sys, json, glob, os
sys.path.insert(0, "/home/claude/acousticghost")
import numpy as np
if __name__ == "__main__":
    import acousticghost.core as c
    import librosa, matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    out = "/home/claude/work/site"; os.makedirs(out + "/spec", exist_ok=True); os.makedirs(out + "/audio", exist_ok=True)
    data = []
    for i, f in enumerate(sorted(glob.glob("/home/claude/acousticghost/assets/*.ogg")), 1):
        d = c.audit(f, 40.1, -79.3)   # Powdermill Nature Reserve, PA (lat/lon from BirdSet POW metadata)
        y, sr = librosa.load(f, sr=32000, mono=True)
        S = librosa.power_to_db(librosa.feature.melspectrogram(y=y, sr=sr, n_fft=2048, hop_length=512, n_mels=128, fmax=15000), ref=np.max)
        fig, ax = plt.subplots(figsize=(9, 2.6), dpi=140)
        ax.imshow(S, origin="lower", aspect="auto", cmap=matplotlib.colors.LinearSegmentedColormap.from_list("g", ["#0e1a12", "#2f6b3a", "#e8c36a", "#fff6d8"]), vmin=-70, vmax=0, extent=[0, len(y)/sr, 0, 15])
        ax.set_xlabel("seconds"); ax.set_ylabel("kHz"); fig.tight_layout(); fig.savefig(f"{out}/spec/ex{i}.png"); plt.close(fig)
        os.system(f"cp {f} {out}/audio/ex{i}.ogg")
        rows = d.drop(columns=["range_prob"]).to_dict("records")
        data.append({"id": i, "audio": f"audio/ex{i}.ogg", "spec": f"spec/ex{i}.png", "duration": round(len(y)/sr, 1), "rows": rows})
        print(i, len(d), flush=True)
    json.dump(data, open(out + "/data.json", "w"), indent=1)
