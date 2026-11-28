"""AcousticGhost - audit bird-sound detections with two independent models (BirdNET 2.4 + Perch 2.0)."""
import html
import tempfile
from pathlib import Path

import gradio as gr
import numpy as np

try:  # Hugging Face ZeroGPU Spaces need one @spaces.GPU function; ours never requests a GPU (all work is CPU).
    import spaces

    @spaces.GPU(duration=1)
    def _zerogpu_noop():
        return None
except Exception:  # running locally
    pass
import pandas as pd

ROOT = Path(__file__).parent
BUNDLE = (ROOT / "acousticghost" / "static" / "scene.bundle.js").read_text()
EXAMPLES = sorted((ROOT / "assets").glob("*.ogg")) + sorted((ROOT / "assets").glob("*.wav"))

HEAD = f"<script>{BUNDLE}</script>"

CSS = """
:root{--ag-ink:#13241a;--ag-leaf:#2f6b3a;--ag-sun:#e8a33d;--ag-mist:rgba(246,250,243,.82);--ag-red:#b4432b}
html,body{background:#0e1a12 !important}
#ag-scene{position:fixed;inset:0;width:100vw;height:100vh;z-index:0;display:block}
gradio-app,.gradio-container{background:transparent !important;position:relative;z-index:1}
.gradio-container{max-width:1180px !important;margin:0 auto !important;font-family:"Inter",ui-sans-serif,system-ui,sans-serif}
.ag-hero{padding:9vh 0 3vh;color:#fff;text-shadow:0 2px 24px rgba(8,20,12,.55)}
.ag-hero .eyebrow{letter-spacing:.22em;text-transform:uppercase;font-size:.78rem;color:#ffd990;font-weight:600}
.ag-hero h1{font-size:clamp(2.6rem,6vw,4.6rem);line-height:1.02;margin:.35em 0 .3em;font-weight:800;letter-spacing:-.02em;font-family:"Fraunces",Georgia,serif}
.ag-hero p{font-size:1.18rem;max-width:36ch;color:#f1f6ec;line-height:1.5;margin:0}
.ag-glass{background:var(--ag-mist) !important;backdrop-filter:blur(14px) saturate(1.2);border:1px solid rgba(255,255,255,.55) !important;border-radius:20px !important;box-shadow:0 18px 50px rgba(10,28,16,.28);color:var(--ag-ink)}
.ag-glass *{color:var(--ag-ink)}
.ag-glass label span,.ag-glass .prose{color:var(--ag-ink) !important}
button.primary,.ag-go{background:linear-gradient(180deg,#2f7a41,#255e33) !important;color:#fff !important;border:0 !important;border-radius:12px !important;font-weight:700 !important;min-height:46px;box-shadow:0 6px 18px rgba(37,94,51,.4)}
button.primary:focus-visible,button:focus-visible{outline:3px solid var(--ag-sun) !important;outline-offset:2px}
.ag-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:6px 0 2px}
.ag-stat{background:#fff;border-radius:14px;padding:14px 16px;border:1px solid #dfe8da}
.ag-stat b{display:block;font-size:1.9rem;line-height:1.1;font-family:"Fraunces",Georgia,serif}
.ag-stat span{font-size:.82rem;color:#4b5e50}
.ag-stat.keep b{color:var(--ag-leaf)} .ag-stat.q b{color:var(--ag-red)}
.ag-card{display:grid;grid-template-columns:76px 1fr auto;gap:14px;align-items:center;background:#fff;border-radius:14px;padding:12px 16px;margin:8px 0;border:1px solid #e3ebdf;border-left:6px solid var(--ag-leaf)}
.ag-card.q{border-left-color:var(--ag-red);background:#fff8f5}
.ag-card .t{font:600 .95rem ui-monospace,monospace;color:#4b5e50}
.ag-card .n{font-weight:700;font-size:1.05rem}.ag-card .n i{font-weight:400;color:#5c6f62}
.ag-card .r{font-size:.86rem;color:#3d5043;margin-top:2px}
.ag-badge{font-weight:800;font-size:.78rem;letter-spacing:.08em;padding:5px 11px;border-radius:999px;background:#e5f2e3;color:#1f5a2c}
.q .ag-badge{background:#fbe3dc;color:#8e2f1a}
.ag-bars{display:flex;gap:6px;margin-top:6px;font-size:.74rem;color:#4b5e50}.ag-bar{flex:1}
.ag-bar div{height:6px;border-radius:4px;background:#dfe8da;overflow:hidden}.ag-bar div i{display:block;height:100%;background:var(--ag-sun)}
.ag-empty{padding:28px;text-align:center;color:#3d5043}
.ag-foot{color:#e9f1e4;font-size:.85rem;padding:18px 4px 40px;text-shadow:0 1px 10px rgba(0,0,0,.6)}

.gradio-container .ag-hero h1,.gradio-container .ag-hero p,.gradio-container .ag-hero .eyebrow{color:#fff !important}
.gradio-container .ag-hero .eyebrow{color:#ffd990 !important}
.ag-hero{min-height:44vh;padding:7vh 0 2vh;background:radial-gradient(ellipse 60% 90% at 18% 45%,rgba(6,18,10,.62),rgba(6,18,10,0) 70%)}
.ag-glass .block,.ag-glass .form,.ag-glass .gap,.ag-glass fieldset{background:transparent !important;border:0 !important;box-shadow:none !important}
.ag-glass .block.padded{padding:10px 14px}
.ag-glass .plot-container,.ag-glass .js-plotly-plot{background:transparent !important}
.ag-glass .example-gallery button,.ag-glass .gallery button{background:#fff !important}
.ag-glass .wrap .label-wrap,.ag-glass [data-testid="block-label"]{background:#e3eedd !important;color:#1c3a24 !important}
@media (max-width:700px){.ag-stats{grid-template-columns:repeat(2,1fr)}.ag-card{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){*{animation:none !important;transition:none !important}}
"""

HERO = """
<section class="ag-hero" aria-labelledby="ag-title">
  <div class="eyebrow">Passive acoustic monitoring · detection audit</div>
  <h1 id="ag-title">Acoustic<wbr>Ghost</h1>
  <p>Two ears hear better than one. We cross-check every bird detection with a second model, then keep, quarantine or rescue it — and tell you why.</p>
</section>
"""

FOOT = """
<div class="ag-foot">Models: BirdNET 2.4 (Cornell Lab / Chemnitz Univ. of Technology) and Perch 2.0 (Google DeepMind). Benchmark: BirdSet soundscapes (POW, HSN), trained on one site and tested on the other.
Preliminary result: at 80% recall, 23–37% fewer false detections than raw BirdNET confidence (2 sites, ~1.5k segments each) — see the README for limits.</div>
"""


def _spectrogram(path):
    import librosa
    import plotly.graph_objects as go

    y, sr = librosa.load(path, sr=32000, mono=True, duration=180)
    S = librosa.power_to_db(librosa.feature.melspectrogram(y=y, sr=sr, n_fft=2048, hop_length=512, n_mels=96, fmax=15000), ref=np.max)
    t = np.arange(S.shape[1]) * 512 / sr
    fig = go.Figure(go.Heatmap(z=S, x=t, colorscale=[[0, "#0e1a12"], [.45, "#2f6b3a"], [.8, "#e8c36a"], [1, "#fff6d8"]], showscale=False, zmin=-70, zmax=0))
    return fig, float(len(y) / sr)


def _cards(df):
    if df.empty:
        return '<div class="ag-empty">No bird detections above the minimum confidence in this recording.</div>'
    out = []
    for r in df.itertuples():
        q = r.verdict == "QUARANTINE"
        bar = lambda lab, v: f'<div class="ag-bar">{lab} {v:.0%}<div><i style="width:{v*100:.0f}%"></i></div></div>'
        rp = "" if np.isnan(r.range_prob) else f' · range {r.range_prob:.0%}'
        out.append(
            f'<div class="ag-card {"q" if q else ""}" role="group" aria-label="{html.escape(r.species)} {r.verdict}">'
            f'<div class="t">{int(r.start_s)//60}:{int(r.start_s)%60:02d}–{int(r.end_s)//60}:{int(r.end_s)%60:02d}</div>'
            f'<div><div class="n">{html.escape(r.species)} <i>{html.escape(r.scientific)}</i></div>'
            f'<div class="r">{html.escape(r.reasons)}{rp}</div>'
            f'<div class="ag-bars">{bar("BirdNET", r.birdnet)}{bar("Perch", r.perch)}{bar("Agreement", r.score)}</div></div>'
            f'<div class="ag-badge">{r.verdict}</div></div>')
    return "".join(out)


def run(audio, lat, lon, progress=gr.Progress()):
    from acousticghost.core import audit

    if not audio:
        raise gr.Error("Upload a recording (WAV, MP3, OGG or FLAC) or pick an example.")
    try:
        la = float(lat) if lat not in (None, "") else None
        lo = float(lon) if lon not in (None, "") else None
    except ValueError:
        raise gr.Error("Latitude and longitude must be numbers.")
    progress(0.02, desc="Reading audio")
    fig, dur = _spectrogram(audio)
    if dur > 180:
        raise gr.Error("Please use a clip of 3 minutes or less in this demo.")
    df = audit(audio, la, lo, progress=progress)
    keep = int((df.verdict == "KEEP").sum()) if len(df) else 0
    qua = int((df.verdict == "QUARANTINE").sum()) if len(df) else 0
    stats = (f'<div class="ag-stats"><div class="ag-stat"><b>{len(df)}</b><span>detections audited</span></div>'
             f'<div class="ag-stat keep"><b>{keep}</b><span>kept</span></div>'
             f'<div class="ag-stat q"><b>{qua}</b><span>quarantined</span></div>'
             f'<div class="ag-stat"><b>{df["species"].nunique() if len(df) else 0}</b><span>species</span></div></div>')
    csv = Path(tempfile.mkdtemp()) / "acousticghost_audit.csv"
    df.to_csv(csv, index=False)
    return fig, stats + _cards(df), str(csv)


def build():
    with gr.Blocks(title="AcousticGhost - bird detection audit") as demo:
        gr.HTML(HERO)
        with gr.Row(equal_height=False):
            with gr.Column(scale=5, elem_classes="ag-glass"):
                audio = gr.Audio(label="Recording", type="filepath", sources=["upload"])
                with gr.Row():
                    lat = gr.Textbox(label="Latitude (optional)", placeholder="e.g. 38.0", scale=1)
                    lon = gr.Textbox(label="Longitude (optional)", placeholder="e.g. -80.0", scale=1)
                go = gr.Button("Audit detections", variant="primary", elem_classes="ag-go")
                if EXAMPLES:
                    gr.Examples([[str(p)] for p in EXAMPLES], inputs=[audio], label="Example soundscapes")
                gr.Markdown("Clips up to 3 min. Location (optional) adds an advisory range flag from BirdNET's geographic model; it never changes the verdict.")
            with gr.Column(scale=7, elem_classes="ag-glass"):
                plot = gr.Plot(label="Spectrogram", show_label=False)
                cards = gr.HTML('<div class="ag-empty">Results appear here: every detection gets <b>KEEP</b> or <b>QUARANTINE</b> and a reason.</div>')
                csv = gr.File(label="Download audit (CSV)")
        gr.HTML(FOOT)
        go.click(run, [audio, lat, lon], [plot, cards, csv])
    return demo


if __name__ == "__main__":
    build().queue(max_size=8).launch(head=HEAD, css=CSS, theme=gr.themes.Soft())
