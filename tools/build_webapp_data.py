"""Build the web app's data files from the notebook outputs and PSGC boundary TopoJSON.

Usage:  python tools/build_webapp_data.py <dir with the extracted topojson-medres.zip>
Boundaries: faeldon/philippines-json-maps (MIT; shapes CC BY-IGO, NAMRIA/PSA via OCHA COD-AB).
Writes webapp/data/places.geojson (convert it to TopoJSON with geo2topo, see README) and webapp/data/projects.json.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "webapp" / "data"
SECTORS = ["power_water", "transport", "ict", "health", "education"]


def key(label):
    """Same canonical place key as the notebook (§4.2)."""
    s = label.replace("�", "n")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = s.lstrip(".").split(" (w/o")[0].split(" (except")[0]
    s = re.sub(r"\(.*?\)", "", s)
    s = re.sub(r"\s(r\d|\d/|[a-z]\d?/|\*+)(,|\s|$).*", "", s)
    s = re.sub(r"^city of (.+)$", r"\1 city", s.strip())
    s = re.sub(r"\s+", " ", re.sub(r"[^a-z -]", "", s)).strip()
    return {"mt province": "mountain province"}.get(s, s)


def decode(path):
    """TopoJSON file -> list of GeoJSON features (quantized arcs, Polygon/MultiPolygon only)."""
    topo = json.loads(Path(path).read_text(encoding="utf-8"))
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx; y += dy
            pts.append([round(x * sx + tx, 5), round(y * sy + ty, 5)])
        arcs.append(pts)

    def ring(idx):
        pts = []
        for i in idx:
            a = arcs[i] if i >= 0 else arcs[~i][::-1]
            pts.extend(a if not pts else a[1:])
        return pts

    feats = []
    for g in next(iter(topo["objects"].values()))["geometries"]:
        if g["type"] == "Polygon":
            geom = {"type": "Polygon", "coordinates": [ring(r) for r in g["arcs"]]}
        elif g["type"] == "MultiPolygon":
            geom = {"type": "MultiPolygon", "coordinates": [[ring(r) for r in p] for p in g["arcs"]]}
        else:
            continue
        feats.append({"type": "Feature", "properties": g["properties"], "geometry": geom})
    return feats


def main(topo_dir):
    topo_dir = Path(topo_dir)
    provinces = {key(f["properties"]["adm2_en"]): f
                 for p in topo_dir.rglob("provdists-region-*.json") for f in decode(p)
                 if f["properties"]["geo_level"] == "Prov"}
    munis = {key(f["properties"]["adm3_en"]): f              # cities, plus Pateros (an NCR municipality)
             for p in topo_dir.rglob("municities-provdist-*.json") for f in decode(p)}

    rec = pd.read_csv(ROOT / "outputs" / "province_recommendations.csv")
    sc = pd.read_csv(ROOT / "outputs" / "place_scores.csv").set_index("name")
    rec = rec.join(sc, on="name")

    features, missing = [], []
    for _, r in rec.iterrows():
        k = key(r["name"])
        src = munis.get(k) if r.is_huc else provinces.get(k, munis.get(k))
        if src is None:
            missing.append(r["name"]); continue
        props = {"name": r["name"], "region": r.region, "island": r.island,
                 "build": r.build_first, "priority": round(r.priority, 3), "rank": int(r["rank"]),
                 "huc": int(r.is_huc), "gdp_pc": int(r.gdp_pc), "growth": r["gdp_cagr_%"],
                 "poverty": r["poverty_%"], "pop": int(r.pop_2024)}
        for s in SECTORS:
            props[f"s_{s}"] = round(r[f"score_{s}"], 3)
            props[f"g_{s}"] = round(r[f"gap_{s}"], 3)
        features.append({"type": "Feature", "properties": props, "geometry": src["geometry"]})
    # HUCs last so they draw on top of the province that surrounds them
    features.sort(key=lambda f: f["properties"]["huc"])
    assert not missing, f"no boundary for: {missing}"

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "places.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": features}),
                                        encoding="utf-8")
    proj = pd.read_csv(ROOT / "outputs" / "project_rankings_with_bootstrap.csv").head(30)
    proj = proj[["rank", "name", "sector", "score", "median_rank", "rank_p05", "rank_p95", "P_top20", "tier"]]
    (OUT / "projects.json").write_text(proj.round(3).to_json(orient="records"), encoding="utf-8")
    print(f"{len(features)} places, {len(proj)} projects written to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
