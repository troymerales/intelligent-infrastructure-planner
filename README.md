# Infrastructure Intelligence Planner

**Where should the Philippines build next?** This project ranks 580 projects (116 provinces and highly urbanized cities × 5 infrastructure sectors) to decide which place should get which kind of infrastructure first. It uses only public PSA OpenSTAT data.

DS 207 Mathematics for Data Science mini-project · PMDSC, UP Cebu · AY 2026–2027

## How it works

1. **Service gap.** For each sector (power & water, transport, ICT, health, education), a regression solved with the normal equations predicts service per person from income. A place far below its prediction is under-served.
2. **Weights.** A civil engineer's pairwise judgements are turned into weights with the AHP eigenvector method: gap 42%, growth 23%, poverty 23%, population growth 12%.
3. **Score.** A weighted sum of the gap and the z-scores of growth, population growth and poverty ranks every (place, sector) pair.
4. **Test.** A permutation test checks whether Mindanao's gaps are really larger than the rest of the country's.
5. **Stress-test.** 2,000 bootstrap runs measure how often each project stays in the top 20.

## Key results

- **16 of the top 20 projects are in Mindanao**, 9 of them in BARMM.
- **Mindanao's ICT gap is +0.74 SD** above the rest of the country (permutation p < 0.001, Bonferroni-adjusted p = 0.001). No other sector shows a significant island-wide gap.
- **16 of the top 20 projects stay in the top 20 in at least 80% of bootstrap runs**, the "fund" tier.

## Repository

| Path | What it is |
|---|---|
| `infrastructure_planner.ipynb` | The full analysis, from data download to recommendations |
| `data/raw/` | Cached OpenSTAT tables, so results reproduce exactly |
| `webapp/` | Interactive map of the results (static site, see [webapp/README.md](webapp/README.md)) |
| `tools/build_webapp_data.py` | Rebuilds the web app's data from the notebook's `outputs/` |

Running the notebook creates `outputs/` (rankings as CSV, plus charts).

## Run it

```bash
pip install -r requirements.txt
jupyter notebook infrastructure_planner.ipynb      # Run All
```

The notebook reads the cached tables in `data/raw/`. If you delete them, it downloads fresh copies from the OpenSTAT API.

To view the web app:

```bash
cd webapp
python -m http.server 8000                         # open http://localhost:8000
```

## Data and limitations

**Data.** Philippine Statistics Authority, OpenSTAT:
- Provincial Product Accounts, 2018 and 2024 (constant 2018 prices)
- 2024 Census of Population
- 2023 Official Poverty Statistics

Map boundaries are from NAMRIA and PSA via OCHA (CC BY-IGO), packaged by [faeldon/philippines-json-maps](https://github.com/faeldon/philippines-json-maps).

**Limitations.**
- Infrastructure is measured by each sector's output per person (GVA), not by physical stock such as roads or hospital beds. OpenSTAT has no province-level counts of those.
- The result is a shortlist, not a costed project appraisal.

## Authors

Benedicto M. Merales Jr. and Janine Jessica Joaquin. The code was written with AI assistance (Claude) and reviewed by the authors.
