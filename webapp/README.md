# Infrastructure Intelligence Planner: web app

An interactive map of the DS 207 project's results, built with MapLibre GL JS and TopoJSON. It's a static site: no build step, no API keys and no basemap tiles.

## Run locally

The page loads its data with `fetch`, so it must be served over HTTP. Opening the file directly will not work.

```bash
cd webapp
python -m http.server 8000
# open http://localhost:8000
```

## Deploy (free)

The `webapp/` folder is the whole site. It contains only HTML, CSS, JS and JSON.

- **Vercel:** import the GitHub repo, then in Settings → Build and Deployment set **Root Directory** to `webapp` and **Framework Preset** to Other. Leave the build and output commands empty. Without the Root Directory setting, Vercel sees the Python files at the repo root and fails with `PYTHON_ENTRYPOINT_NOT_FOUND`.
- **Netlify / Cloudflare Pages:** set the publish directory to `webapp`, with no build command.
- **GitHub Pages:** Settings → Pages → deploy from a branch, then copy `webapp/` into a `docs/` folder (Pages only serves the root or `/docs`).

## Rebuild the data

Do this after re-running `infrastructure_planner.ipynb`, for example with new AHP weights.

1. Download and unzip `topojson-medres.zip` from the [philippines-json-maps releases](https://github.com/faeldon/philippines-json-maps/releases/latest) and check it against `SHA256SUMS`.
2. Run:

   ```bash
   python tools/build_webapp_data.py <unzipped folder>          # writes webapp/data/places.geojson + projects.json
   npx -p topojson-server@3.0.1 geo2topo -q 1e5 places=webapp/data/places.geojson > webapp/data/places.topo.json
   rm webapp/data/places.geojson
   ```

The builder joins `outputs/province_recommendations.csv`, `outputs/place_scores.csv` and `outputs/project_rankings_with_bootstrap.csv` to PSGC boundaries by place name. Provinces use province shapes. HUCs use city shapes and are drawn on top of their province.

**After rebuilding, update the hard-coded figures in `index.html`.** The KPI tiles and the findings text do not update themselves.

## Files

The data builder lives outside the site, at `tools/build_webapp_data.py`.

| File | What it does |
|---|---|
| `index.html` | Page structure, headline numbers, method summary |
| `style.css` | Light and dark themes, responsive layout |
| `app.js` | Map layers, colour scales, tooltip, detail card, ranked list |
| `data/places.topo.json` | 116 provinces/HUCs with scores, gaps and stats |
| `data/projects.json` | Top 30 projects with bootstrap rank intervals and P(top 20) |

## Credits

- **Data:** Philippine Statistics Authority, OpenSTAT.
- **Boundaries:** NAMRIA and PSA via OCHA COD-AB (CC BY-IGO), packaged by faeldon/philippines-json-maps (MIT).
- **Libraries:** MapLibre GL JS 4.7.1, topojson-client 3.1.0.
