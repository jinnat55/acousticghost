# AcousticGhost

**Live (recorded) demo: https://jinnatara-acousticghost.static.hf.space/** — real pipeline outputs on 3 public clips. To audit your own audio, run `python app.py` (see below).

**Audit bird-sound detections with two independent models, then keep, quarantine or rescue each one — with a reason.**

Passive acoustic monitoring produces millions of automatic bird detections. A single model's confidence score is the
usual filter, but its false positives (and missed faint calls) distort species lists. AcousticGhost cross-checks every
BirdNET 2.4 detection against Perch 2.0 and scores their agreement.

## What it does
1. Upload a recording (up to 3 min). Optionally give latitude/longitude.
2. BirdNET 2.4 proposes detections (confidence >= 0.05, 5 s bins). Perch 2.0 independently scores the same species in the same bins.
3. A two-feature logistic model (BirdNET logit, Perch logit) produces an *agreement score*.
   Score >= threshold -> **KEEP**, otherwise **QUARANTINE**. A weak BirdNET detection lifted by strong Perch support is labelled **RESCUED**.
4. Every row has a reason code and a CSV export. If location is given, BirdNET's geographic model adds an **advisory** range flag (it does not change the verdict).

## Honest benchmark (what we measured)
Real, human-annotated soundscapes from [BirdSet](https://huggingface.co/datasets/DBD-research-group/BirdSet):
POW (Powdermill, CC0) and HSN (High Sierra Nevada, CC BY 4.0). 1,500 random 5 s test segments per site.
**Train on one site, test on the other** (no target-site labels). Metric: false detections kept when 80% of true detections are kept.

| Test site | Raw BirdNET confidence | Per-species thresholds (other site) | AcousticGhost (BirdNET+Perch) | False detections removed vs raw (95% CI, bootstrap over recordings) |
|---|---|---|---|---|
| HSN (train POW) | 520 | 513 | **322** | 37% (18-51%) |
| POW (train HSN) | 401 | 401 | **308** | 23% (14-32%) |

Things that did **not** help (reported, not hidden): a larger gradient-boosting model, and adding geo-prior, hour of day and
spectral features, were equal or worse across sites. Perch alone is weaker than BirdNET; the gain comes from combining them.

### Limits
- Two sites, ~1.5k segments each. This is preliminary evidence, not a general claim.
- Only species BirdNET and Perch share (mapped by scientific name) are scored; annotators label a fixed species list.
- Bundled example clips are POW (CC0) segments chosen to show both verdicts; they are for demonstration, not a sample of typical performance.
- Per-species thresholds learned from *target-site* labels can match or exceed this on some species; AcousticGhost needs no target labels.
- Not for regulatory or conservation decisions without expert review.

## Run
```bash
pip install -r requirements.txt gradio
python app.py
```
Reproduce the benchmark (paths inside the scripts point to a local BirdSet extraction): `benchmark/extract.py`, `benchmark/perch_run.py`, `benchmark/eval_perch.py`, `benchmark/boot.py`, `benchmark/fit_final.py`.

## Credits and licenses
Code: MIT. Models: BirdNET 2.4 (Kahl et al., Cornell Lab of Ornithology / Chemnitz University of Technology) and Perch 2.0 (Google DeepMind) — check their own licenses before commercial use.
Data: BirdSet (Rauch et al.). 3D hero scene: original procedural Three.js code, no third-party assets.
