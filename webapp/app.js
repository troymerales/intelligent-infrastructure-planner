// Infrastructure Intelligence Planner: map + ranking UI (MapLibre GL JS + TopoJSON)
const SECTORS = { power_water: "Power & water", transport: "Transport", ict: "ICT", health: "Health", education: "Education" };
// Sequential and diverging ramps per theme.
const RAMPS = {
  light: { seq: ["#dde9f7", "#a9c8ef", "#6fa3e6", "#257de0", "#12355b"],
           div: ["#257de0", "#a9c8ef", "#e5e5e5", "#f9b48b", "#f47230"] },
  dark:  { seq: ["#1c2a3a", "#22446e", "#2a64a8", "#4f93e6", "#9cc3ef"],
           div: ["#4f93e6", "#28476b", "#3a3f46", "#7a4126", "#f47230"] },
};
const GAP_STOPS = [-2.5, -1, 0, 1, 2.5];

const state = { view: "priority", sector: "all", hovered: null, selected: null };
const $ = (s) => document.querySelector(s);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};
// keep the country clear of the floating cards
const pad = () => innerWidth > 760 ? { top: 24, bottom: 70, left: 400, right: 360 } : { top: 150, bottom: 260, left: 10, right: 10 };
const PH = [[116.9, 4.6], [126.7, 21.1]];
const reg = (r) => /^[IVX]+(-[AB])?$/.test(r) ? `Region ${r}` : r;
const fmt = (v, d = 2) => (v > 0 ? "+" : "") + v.toFixed(d);

let map, places, byName, projects, scoreDomain;   // scoreDomain: all sector scores (detail bars)

function field() {
  if (state.view === "priority") return state.sector === "all" ? "priority" : `s_${state.sector}`;
  return state.sector === "all" ? "g_max" : `g_${state.sector}`;
}

function domain() {                                        // colour range of the field currently shown
  const v = places.features.map((f) => f.properties[field()]);
  return [Math.min(...v), Math.max(...v)];
}

function fillColor() {
  const r = RAMPS[isDark() ? "dark" : "light"];
  const f = ["get", field()];
  if (state.view === "gap")
    return ["interpolate", ["linear"], f, ...GAP_STOPS.flatMap((s, i) => [s, r.div[i]])];
  const [lo, hi] = domain();
  return ["interpolate", ["linear"], f, ...r.seq.flatMap((c, i) => [lo + (hi - lo) * i / 4, c])];
}

function renderLegend() {
  const r = RAMPS[isDark() ? "dark" : "light"];
  const el = $("#legend-body");
  const gap = state.view === "gap";
  const stops = gap ? r.div : r.seq;
  const [lo, hi] = gap ? [GAP_STOPS[0], GAP_STOPS[4]] : domain();
  const what = gap ? "Service gap (SD below income-predicted level)" : "Priority score";
  const ends = gap ? ["≤ −2.5 over-served", "0", "≥ +2.5 under-served"] : [`${lo.toFixed(1)} lower`, "", `${hi.toFixed(1)} higher`];
  el.innerHTML = `<div class="ramp"><span>${what}${state.sector === "all" ? " · best sector" : " · " + SECTORS[state.sector]}</span>
    <div class="bar" style="background:linear-gradient(90deg,${stops.join(",")})"></div>
    <div class="ends">${ends.map((e) => `<span>${e}</span>`).join("")}</div></div>`;
}

function syncHash() {
  const h = new URLSearchParams({ view: state.view, sector: state.sector });
  if (state.selected) h.set("place", state.selected);
  history.replaceState(null, "", "#" + h);
}

function repaint() {
  map.setPaintProperty("fill", "fill-color", fillColor());
  map.setPaintProperty("line", "line-color", css("--map-line"));
  map.setPaintProperty("bg", "background-color", css("--map-bg"));
  map.setPaintProperty("focus", "line-color", css("--text"));
  renderLegend();
  renderTop3();
  syncHash();
}

function bbox(feature) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => typeof c[0] === "number"
    ? (x0 = Math.min(x0, c[0]), y0 = Math.min(y0, c[1]), x1 = Math.max(x1, c[0]), y1 = Math.max(y1, c[1]))
    : c.forEach(walk);
  walk(feature.geometry.coordinates);
  return [[x0, y0], [x1, y1]];
}

function setFocus(name, key) {
  if (state[key]) map.setFeatureState({ source: "places", id: state[key] }, { [key]: false });
  state[key] = name;
  if (name) map.setFeatureState({ source: "places", id: name }, { [key]: true });
}

function showDetail(name, fly = false) {
  const f = byName[name];
  if (!f) return;
  const p = f.properties;
  setFocus(name, "selected");
  syncHash();
  if (fly) map.fitBounds(bbox(f), { padding: pad(), maxZoom: p.huc ? 9.5 : 6.5, duration: 900 });
  const [lo, hi] = scoreDomain;
  const pos = (v) => (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 100;
  const rows = Object.entries(SECTORS).map(([k, label]) => {
    const v = p[`s_${k}`], a = pos(Math.min(0, v)), b = pos(Math.max(0, v));
    return `<div class="row${k === p.build ? " top" : ""}"><span>${label}</span>
      <span class="track"><span class="fill" style="left:${a}%;width:${Math.max(b - a, 0.8)}%"></span></span>
      <span class="v">${v.toFixed(2)}</span></div>`;
  }).join("");
  const proj = projects.filter((x) => x.name === name);
  const best = proj.find((x) => x.sector === p.build);
  $("#detail").hidden = false;
  $("#detail").innerHTML = `
    <button class="close" aria-label="Close details">×</button>
    <h2>${p.name}</h2>
    <p class="meta">${reg(p.region)} · ${p.island}</p>
    <p class="build">Build first: <b>${SECTORS[p.build]}</b> · rank ${p.rank} of 116${best ? ` · P(top 20) ${best.P_top20.toFixed(2)}` : ""}</p>
    <div class="bars" aria-label="Priority score by sector">${rows}</div>
    <dl class="stats">
      <div><dt>GDP/cap</dt><dd>₱${Math.round(p.gdp_pc / 1000)}k</dd></div>
      <div><dt>Growth</dt><dd>${p.growth.toFixed(1)}%/yr</dd></div>
      <div><dt>Poverty</dt><dd>${p.poverty}%</dd></div>
      <div><dt>People</dt><dd>${(p.pop / 1e6).toFixed(p.pop < 1e6 ? 2 : 1)}M</dd></div>
    </dl>`;
  $("#detail .close").onclick = () => { $("#detail").hidden = true; setFocus(null, "selected"); syncHash(); };
}

function renderTop3() {                                   // top 3 places for the field currently shown
  const gap = state.view === "gap";
  const k = field();
  const sec = state.sector !== "all" ? state.sector : null;
  const top = places.features.map((f) => f.properties).sort((a, b) => b[k] - a[k]).slice(0, 3);
  $("#top3-title").textContent = `Top 3 · ${gap ? "biggest service gap" : "priority score"}${sec ? " · " + SECTORS[sec] : ""}`;
  $("#top3").innerHTML = top.map((p, i) => `
    <li tabindex="0" data-name="${p.name}">
      <span class="rk">${i + 1}</span>
      <span class="nm">${p.name}<small>${SECTORS[sec || (gap ? p.g_build : p.build)]} · ${reg(p.region)}</small></span>
      <span class="v">${fmt(p[k])}${gap ? " SD" : ""}</span>
    </li>`).join("");
  $("#top3").querySelectorAll("li").forEach((li) => {
    const go = () => showDetail(li.dataset.name, true);
    li.onclick = go;
    li.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go());
  });
}

function tooltip(e, p) {
  const tip = $("#tip");
  if (!p) { tip.hidden = true; return; }
  const label = state.sector === "all" ? `best: ${SECTORS[p.build]}` : SECTORS[state.sector];
  const line = `${state.view === "gap" ? "Gap" : "Priority"} ${fmt(p[field()])} (${label})`;
  tip.innerHTML = `<b>${p.name}</b>${line}`;
  tip.hidden = false;
  tip.style.left = `${e.originalEvent.clientX + 14}px`;
  tip.style.top = `${e.originalEvent.clientY + 14}px`;
}

async function init() {
  const [topo, proj] = await Promise.all([
    fetch("data/places.topo.json").then((r) => r.json()),
    fetch("data/projects.json").then((r) => r.json()),
  ]);
  projects = proj;
  places = topojson.feature(topo, topo.objects.places);
  for (const f of places.features) {
    const p = f.properties;
    p.g_max = Math.max(...Object.keys(SECTORS).map((k) => p[`g_${k}`]));
    p.g_build = Object.keys(SECTORS).find((k) => p[`g_${k}`] === p.g_max);
  }
  byName = Object.fromEntries(places.features.map((f) => [f.properties.name, f]));
  const all = places.features.flatMap((f) => Object.keys(SECTORS).map((k) => f.properties[`s_${k}`]));
  scoreDomain = [Math.min(...all), Math.max(...all)];

  map = new maplibregl.Map({
    container: "map",
    style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": css("--map-bg") } }] },
    bounds: PH,
    fitBoundsOptions: { padding: pad() },
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    cooperativeGestures: true,                 // wheel scrolls the page; Ctrl+wheel zooms
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  map.touchZoomRotate.disableRotation();

  map.on("load", () => {
    map.addSource("places", { type: "geojson", data: places, promoteId: "name" });
    map.addLayer({ id: "fill", type: "fill", source: "places",
      paint: { "fill-color": fillColor(), "fill-opacity": ["case", ["boolean", ["feature-state", "hovered"], false], 1, 0.92] } });
    map.addLayer({ id: "line", type: "line", source: "places",
      paint: { "line-color": css("--map-line"), "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.4, 10, 1.2] } });
    map.addLayer({ id: "focus", type: "line", source: "places",
      paint: { "line-color": css("--text"),
               "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 2.5,
                              ["boolean", ["feature-state", "hovered"], false], 1.5, 0] } });
    // deep link, e.g. #view=gap&sector=ict&place=Basilan
    const h = new URLSearchParams(location.hash.slice(1));
    if (["priority", "gap"].includes(h.get("view"))) state.view = h.get("view");
    if (h.get("sector") in SECTORS) state.sector = h.get("sector");
    document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-checked", x.dataset.view === state.view));
    $("#sector").value = state.sector;
    repaint();
    map.fitBounds(PH, { padding: pad(), duration: 0 });
    if (byName[h.get("place")]) showDetail(h.get("place"), true);
  });

  map.on("mousemove", "fill", (e) => {
    const f = e.features[0];
    map.getCanvas().style.cursor = "pointer";
    if (state.hovered !== f.id) setFocus(f.id, "hovered");
    tooltip(e, f.properties);
  });
  map.on("mouseleave", "fill", () => { map.getCanvas().style.cursor = ""; setFocus(null, "hovered"); $("#tip").hidden = true; });
  map.on("click", "fill", (e) => showDetail(e.features[0].id));

  document.querySelectorAll(".seg button").forEach((b) => b.onclick = () => {
    document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-checked", x === b));
    state.view = b.dataset.view;
    repaint();
  });
  $("#sector").onchange = (e) => { state.sector = e.target.value; repaint(); };
  document.querySelectorAll(".zoom-chips button").forEach((b) => b.onclick = () => {
    const [x0, y0, x1, y1] = b.dataset.bbox.split(",").map(Number);
    map.fitBounds([[x0, y0], [x1, y1]], { padding: pad(), duration: 900 });
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => map.loaded() && repaint());
}

init().catch((err) => {
  $("#map").innerHTML = `<p style="padding:16px">Could not load the map data (${err.message}). Serve this folder over HTTP, e.g. <code>python -m http.server</code>.</p>`;
});
