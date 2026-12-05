/* VIDA Map — 3 Focused CoStar-Base Variations (A: CoStar Pro, B: CoStar × Hex BI, C: CoStar × Corridor) */
(function (global) {
  function fmtHa(v) {
    if (v == null) return "n/a";
    return v >= 1000 ? (v / 1000).toFixed(1) + "k ha" : Math.round(v) + " ha";
  }

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  const QUICK_CATS = [
    { id: "all", label: "All Parks (811)" },
    { id: "branded", label: "Branded Supply Chain" },
    { id: "pr", label: "Park-Retailed Power" },
    { id: "mega", label: "Mega Parks (>400 ha)" },
    { id: "highocc", label: "High Occupancy (>80%)" },
    { id: "active", label: "Active / Prospect" },
    { id: "exact", label: "Exact GPS Only (8)" },
  ];

  const ANIM_OPTS = [
    { id: "off", label: "Anim: Off" },
    { id: "pipeline", label: "Anim: Pipeline Pulse (45)" },
    { id: "brands", label: "Anim: Brand Halo (237)" },
    { id: "power", label: "Anim: Park-Retailed Power (63)" },
    { id: "flows", label: "Anim: Gateway Flows" },
  ];

  function parkCardHtml(p, opts = {}) {
    const inCmp = opts.compareIds && opts.compareIds.has(p.id);
    return `
      <div class="park-card ${opts.selectedId === p.id ? "selected" : ""}" data-park-id="${p.id}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
          <div class="park-title">${esc(p.name)}</div>
          <span class="${p.prec === "exact" ? "badge-exact" : "badge-pc"}">${p.prec === "exact" ? "EXACT" : "PC"}</span>
        </div>
        <div class="park-meta">
          <span>${esc(p.prov)}</span><span>·</span><span>${esc(p.own)}</span>
        </div>
        <div class="park-metrics">
          <span class="metric-pill">${fmtHa(p.ha)}</span>
          <span class="metric-pill">Occ ${p.occ != null ? p.occ + "%" : "—"}</span>
          ${p.bc > 0 ? `<span class="metric-pill" style="background:#ccfbf1;color:#115e59;">${p.bc} brands</span>` : ""}
          <span class="metric-pill">${esc(p.gw)} ~${p.gw_km}km</span>
        </div>
        <div style="margin-top:7px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;color:var(--muted);">${esc(p.pwr)} · ${esc(p.pipe)}</span>
          <button class="btn-sm ${inCmp ? "active" : ""}" data-cmp="${p.id}">${inCmp ? "✓ Compare" : "+ Compare"}</button>
        </div>
      </div>
    `;
  }

  function bindCardList(container, app) {
    if (!container) return;
    container.querySelectorAll(".park-card").forEach((el) => {
      const id = el.dataset.parkId;
      el.addEventListener("mouseenter", () => app.setHoveredPark(id));
      el.addEventListener("mouseleave", () => app.setHoveredPark(null));
      el.addEventListener("click", (e) => {
        const cmpBtn = e.target.closest("[data-cmp]");
        if (cmpBtn) {
          e.stopPropagation();
          app.toggleCompare(cmpBtn.dataset.cmp);
          return;
        }
        app.selectPark(id);
      });
    });
  }

  function buildSubbarHtml(app, extraControlsHtml = "") {
    return `
      <div class="mode-subbar">
        <div class="chip-row">
          ${QUICK_CATS.map((c) => `<button class="chip ${app.airbnbCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`).join("")}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${extraControlsHtml}
          <select class="select-box" id="cs-anim" style="width:195px;padding:5px 8px;font-size:12px;">
            ${ANIM_OPTS.map((a) => `<option value="${a.id}" ${app.animation === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
          </select>
        </div>
      </div>
    `;
  }

  function buildFilterRailHtml(app, title) {
    const regCounts = { All: app.bundle.parks.length, North: 0, Central: 0, South: 0 };
    const pwrCounts = { All: app.bundle.parks.length, EVN: 0, "Park-retailed": 0, Unknown: 0 };
    const ownCounts = {};
    for (const p of app.bundle.parks) {
      if (regCounts[p.reg] !== undefined) regCounts[p.reg]++;
      if (pwrCounts[p.pwr] !== undefined) pwrCounts[p.pwr]++;
      if (p.own && p.own !== "Unclassified") ownCounts[p.own] = (ownCounts[p.own] || 0) + 1;
    }
    const topOwners = Object.entries(ownCounts).sort((a, b) => b[1] - a[1]).slice(0, 12);

    return `
      <aside class="rail-left">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:13px;">${title}</strong>
          <button class="btn-sm" id="cs-reset">Reset</button>
        </div>
        <div class="filter-group">
          <div class="sec-label">Search Park / Province / Brand</div>
          <input class="input-text" id="cs-q" value="${esc(app.filters.q)}" placeholder="e.g. VSIP, Bac Ninh, Nike..." />
        </div>
        <div class="filter-group">
          <div class="sec-label">Region</div>
          ${["All", "North", "Central", "South"].map((r) => `
            <div class="facet-row ${app.filters.region === r ? "active" : ""}" data-reg="${r}">
              <span>${r}</span><span class="facet-count">${regCounts[r]}</span>
            </div>`).join("")}
        </div>
        <div class="filter-group">
          <div class="sec-label">Power Seller</div>
          ${["All", "EVN", "Park-retailed", "Unknown"].map((pw) => `
            <div class="facet-row ${app.filters.power === pw ? "active" : ""}" data-pwr="${pw}">
              <span>${pw}</span><span class="facet-count">${pwrCounts[pw]}</span>
            </div>`).join("")}
        </div>
        <div class="filter-group">
          <div class="sec-label">Developer / Owner Group</div>
          <select class="select-box" id="cs-owner">
            <option value="All">All Owner Groups</option>
            ${topOwners.map(([o, n]) => `<option value="${esc(o)}" ${app.filters.owner === o ? "selected" : ""}>${esc(o)} (${n})</option>`).join("")}
          </select>
        </div>
        <div class="filter-group">
          <div class="sec-label">Min Area: <span>${app.filters.minHa} ha</span></div>
          <input type="range" id="cs-ha" min="0" max="800" step="50" value="${app.filters.minHa}" style="width:100%;" />
          <div class="sec-label" style="margin-top:8px;">Min Occupancy: <span>${app.filters.minOcc}%</span></div>
          <input type="range" id="cs-occ" min="0" max="90" step="10" value="${app.filters.minOcc}" style="width:100%;" />
        </div>
        <div>
          <div class="sec-label">Spatial Radius Filter</div>
          <button class="btn-sm ${app.radiusFilter ? "active" : ""}" id="cs-radius" style="width:100%;">
            ${app.radiusFilter ? `Radius: ${app.radiusFilter.km} km (Clear)` : "◎ Draw Radius on Map"}
          </button>
        </div>
      </aside>
    `;
  }

  function bindSharedControls(ws, app) {
    ws.querySelectorAll("[data-cat]").forEach((b) => { b.onclick = () => { app.airbnbCat = b.dataset.cat; app.refreshCurrentMode(true); }; });
    const animEl = ws.querySelector("#cs-anim");
    if (animEl) animEl.onchange = (e) => { app.animation = e.target.value; app.refreshCurrentMode(true); };
    const qEl = ws.querySelector("#cs-q");
    if (qEl) qEl.oninput = (e) => { app.filters.q = e.target.value; app.refreshCurrentMode(true); };
    ws.querySelectorAll("[data-reg]").forEach((el) => { el.onclick = () => { app.filters.region = el.dataset.reg; app.refreshCurrentMode(true); }; });
    ws.querySelectorAll("[data-pwr]").forEach((el) => { el.onclick = () => { app.filters.power = el.dataset.pwr; app.refreshCurrentMode(true); }; });
    const ownEl = ws.querySelector("#cs-owner");
    if (ownEl) ownEl.onchange = (e) => { app.filters.owner = e.target.value; app.refreshCurrentMode(true); };
    const haEl = ws.querySelector("#cs-ha");
    if (haEl) haEl.oninput = (e) => { app.filters.minHa = Number(e.target.value); app.refreshCurrentMode(true); };
    const occEl = ws.querySelector("#cs-occ");
    if (occEl) occEl.oninput = (e) => { app.filters.minOcc = Number(e.target.value); app.refreshCurrentMode(true); };
    const rstEl = ws.querySelector("#cs-reset");
    if (rstEl) rstEl.onclick = () => app.resetFilters();
    const radEl = ws.querySelector("#cs-radius");
    if (radEl) radEl.onclick = () => {
      if (app.radiusFilter) { app.radiusFilter = null; app.refreshCurrentMode(true); }
      else if (app.map) app.map.setState({ drawMode: true });
    };
    const vpEl = ws.querySelector("#cs-vp");
    if (vpEl) vpEl.onclick = () => { app.viewportOnly = !app.viewportOnly; app.refreshCurrentMode(true); };
  }

  /* ── Variation A: CoStar Pro (Base 3-Pane + Metric Choropleth + Sub-Province Detail) ── */
  function renderV1(app) {
    const ws = app.workspace;
    ws.classList.toggle("dark-mode", app.darkMode);
    const filtered = app.getFilteredParks();
    const m = app.elecMetric || "parks";

    const metricSel = `
      <select class="select-box" id="v1-metric" style="width:150px;padding:5px 8px;font-size:12px;">
        <option value="parks" ${m === "parks" ? "selected" : ""}>Shade: Park Count</option>
        <option value="ha" ${m === "ha" ? "selected" : ""}>Shade: Total Area</option>
        <option value="occ" ${m === "occ" ? "selected" : ""}>Shade: Avg Occupancy</option>
        <option value="branded" ${m === "branded" ? "selected" : ""}>Shade: Branded Parks</option>
      </select>
    `;

    ws.innerHTML = `
      ${buildSubbarHtml(app, metricSel)}
      <div class="shell-grid">
        ${buildFilterRailHtml(app, "A · CoStar Pro Filters")}
        <div class="map-stage" id="map-stage"></div>
        <aside class="rail-right">
          <div class="list-header">
            <div><strong style="font-size:13px;">${filtered.length} parks</strong><span style="font-size:11.5px;color:var(--muted);"> · sorted by area</span></div>
            <button class="btn-sm ${app.viewportOnly ? "active" : ""}" id="cs-vp">In View</button>
          </div>
          <div class="list-scroll" id="cs-list">
            ${filtered.slice(0, 80).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds })).join("")}
            ${filtered.length > 80 ? `<div style="text-align:center;font-size:11.5px;color:var(--muted);padding:8px;">Showing top 80 of ${filtered.length} — filter or zoom in</div>` : ""}
          </div>
        </aside>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: app.darkMode,
      choropleth: true,
      choroplethMetric: m,
      encoding: "bubbles",
      animation: app.animation,
      enableRadiusDraw: true,
      enableBloom: true,
      legend: {
        title: `A · CoStar Pro (${m})`,
        gradient: m === "occ" ? "linear-gradient(90deg,#1e3a8a,#14b8a6,#eab308,#ef4444)" : app.darkMode ? "linear-gradient(90deg,#102438,#14948a,#ccfbf1)" : "linear-gradient(90deg,#e8f5f3,#41ae9e,#114444)",
        min: "Low", mid: "Mid", max: "High",
        note: "Click 🔍 Hub buttons to inspect Band 3 sub-province view",
      },
    }, filtered);

    ws.querySelector("#v1-metric").onchange = (e) => { app.elecMetric = e.target.value; app.refreshCurrentMode(true); };
    bindSharedControls(ws, app);
    bindCardList(ws.querySelector("#cs-list"), app);
  }

  /* ── Variation B: CoStar × Hex BI (Hexbins + Swipe Compare + Viewport Chart Strip) ── */
  function renderV2(app) {
    const ws = app.workspace;
    ws.classList.toggle("dark-mode", app.darkMode);
    const filtered = app.getFilteredParks();
    const totalHa = Math.round(filtered.reduce((a, b) => a + (b.ha || 0), 0));
    const brandedN = filtered.filter((p) => p.bc > 0).length;

    const bins = [
      { id: "0-100", min: 0, max: 100, label: "<100" },
      { id: "100-250", min: 100, max: 250, label: "100-250" },
      { id: "250-500", min: 250, max: 500, label: "250-500" },
      { id: "500-1000", min: 500, max: 1000, label: "500-1k" },
      { id: "1000+", min: 1000, max: 1e9, label: "1k+ ha" },
    ];
    bins.forEach((b) => { b.count = filtered.filter((p) => (p.ha || 0) >= b.min && (p.ha || 0) < b.max).length; });
    const maxBin = Math.max(1, ...bins.map((b) => b.count));

    const byProv = {};
    for (const p of filtered) byProv[p.prov34] = (byProv[p.prov34] || 0) + 1;
    const topProvs = Object.entries(byProv).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const maxP = topProvs.length ? topProvs[0][1] : 1;

    const extra = `
      <button class="btn-sm ${app.feltEnc === "hexes" ? "active" : ""}" data-v2enc="hexes">Hexbins</button>
      <button class="btn-sm ${app.feltEnc === "pills" ? "active" : ""}" data-v2enc="pills">2-Tier Pills</button>
      <button class="btn-sm ${app.swipeOn ? "active" : ""}" id="v2-swipe">⇄ Swipe Compare</button>
    `;

    ws.innerHTML = `
      ${buildSubbarHtml(app, extra)}
      <div class="shell-grid">
        ${buildFilterRailHtml(app, "B · Hex BI Filters")}
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden;">
          <div class="map-stage" id="map-stage" style="flex:1;"></div>
          <div class="bottom-dock" style="grid-template-columns:200px 1fr 1fr;padding:8px 12px;">
            <div class="kpi-grid">
              <div class="kpi-tile"><div class="kpi-val">${filtered.length}</div><div class="kpi-lbl">${app.viewportOnly ? "In View" : "Total"}</div></div>
              <div class="kpi-tile"><div class="kpi-val">${fmtHa(totalHa)}</div><div class="kpi-lbl">Area</div></div>
              <div class="kpi-tile"><div class="kpi-val">${brandedN}</div><div class="kpi-lbl">Branded</div></div>
            </div>
            <div>
              <div class="sec-label">Area Histogram (click to filter)</div>
              <div class="hist-bars" style="height:44px;">
                ${bins.map((b) => `<div class="hist-bar ${app.filters.areaBin === b.id ? "active" : ""}" data-bin="${b.id}" style="height:${Math.max(10, (b.count / maxBin) * 100)}%;" title="${b.label} ha: ${b.count}"></div>`).join("")}
              </div>
              <div style="display:flex;justify-content:space-between;font-size:9.5px;color:var(--muted);font-family:var(--mono);margin-top:2px;">
                ${bins.map((b) => `<span>${b.label}</span>`).join("")}
              </div>
            </div>
            <div>
              <div class="sec-label">Top Provinces (click to filter)</div>
              ${topProvs.map(([pname, cnt]) => `
                <div class="bar-row" data-fprov="${esc(pname)}" style="padding:2px 4px;">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pname)}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${(cnt / maxP) * 100}%;background:${app.selectedProv === pname ? "#f59e0b" : "#14b8a6"};"></div></div>
                  <span style="font-family:var(--mono);text-align:right;">${cnt}</span>
                </div>`).join("")}
            </div>
          </div>
        </div>
        <aside class="rail-right">
          <div class="list-header">
            <div><strong style="font-size:13px;">${filtered.length} parks</strong><span style="font-size:11px;color:var(--muted);"> · cross-filtered</span></div>
            <button class="btn-sm ${app.viewportOnly ? "active" : ""}" id="cs-vp">In View</button>
          </div>
          <div class="list-scroll" id="cs-list">
            ${filtered.slice(0, 60).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds })).join("")}
          </div>
        </aside>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: app.darkMode,
      choropleth: false,
      encoding: app.feltEnc === "pills" ? "pills" : "hexes",
      animation: app.animation,
      enableRadiusDraw: true,
      enableBloom: true,
      swipeCompare: app.swipeOn,
      legend: {
        title: `B · CoStar × ${app.feltEnc === "pills" ? "2-Tier Pills" : "H3 Hexbins"}`,
        gradient: app.darkMode ? "linear-gradient(90deg,#102438,#14948a,#ccfbf1)" : "linear-gradient(90deg,#e8f5f3,#41ae9e,#114444)",
        min: "Low", mid: "Mid", max: "Dense",
        note: "Click hex or 🔍 Hub to morph into Band 3 sub-province view",
      },
    }, filtered);

    ws.querySelectorAll("[data-v2enc]").forEach((b) => { b.onclick = () => { app.feltEnc = b.dataset.v2enc; app.refreshCurrentMode(true); }; });
    ws.querySelector("#v2-swipe").onclick = () => { app.swipeOn = !app.swipeOn; app.refreshCurrentMode(true); };
    ws.querySelectorAll("[data-bin]").forEach((b) => { b.onclick = () => { app.filters.areaBin = app.filters.areaBin === b.dataset.bin ? null : b.dataset.bin; app.refreshCurrentMode(true); }; });
    ws.querySelectorAll("[data-fprov]").forEach((el) => { el.onclick = () => { app.selectedProv = app.selectedProv === el.dataset.fprov ? null : el.dataset.fprov; app.refreshCurrentMode(true); }; });
    bindSharedControls(ws, app);
    bindCardList(ws.querySelector("#cs-list"), app);
  }

  /* ── Variation C: CoStar × Corridor Intel (Tabbed Telemetry + Gateway Routes + CoStar Rail) ── */
  function renderV3(app) {
    const ws = app.workspace;
    ws.classList.toggle("dark-mode", app.darkMode);
    const filtered = app.getFilteredParks();
    const selProv = app.selectedProv || "TP. Hồ Chí Minh";
    const selGwId = app.selectedGw || "CMT";
    const gw = app.bundle.gateways.find((g) => g.id === selGwId) || app.bundle.gateways[0];
    const provParks = app.bundle.parks.filter((p) => p.prov34 === selProv);
    const feat = app.geo.features.find((f) => f.properties.name === selProv);
    const lab = feat && feat.properties.lab ? feat.properties.lab : [106.7, 10.8];
    const estKm = Math.round(global.vidaHaversineKm(lab[1], lab[0], gw.lat, gw.lon) * 1.25);
    const estHrs = (estKm / 48 + 0.4).toFixed(1);
    const evnN = provParks.filter((p) => p.pwr === "EVN").length;
    const prN = provParks.filter((p) => p.pwr === "Park-retailed").length;
    const unkN = provParks.length - evnN - prN;
    const tab = app.v3Tab || "telemetry";

    const extra = `
      <button class="btn-sm ${app.v3Arcs ? "active" : ""}" id="v3-arcs">Gateway Arcs</button>
      <select class="select-box" id="v3-gw" style="width:165px;padding:5px 8px;font-size:12px;">
        ${app.bundle.gateways.map((g) => `<option value="${g.id}" ${g.id === selGwId ? "selected" : ""}>Port: ${g.id} · ${esc(g.name.slice(0, 14))}</option>`).join("")}
      </select>
    `;

    ws.innerHTML = `
      ${buildSubbarHtml(app, extra)}
      <div class="shell-grid">
        ${buildFilterRailHtml(app, "C · Corridor Filters")}
        <div class="map-stage" id="map-stage"></div>
        <aside class="rail-right" style="display:flex;flex-direction:column;">
          <div class="list-header" style="gap:6px;">
            <button class="btn-sm ${tab === "parks" ? "active" : ""}" data-v3t="parks" style="flex:1;">Parks (${filtered.length})</button>
            <button class="btn-sm ${tab === "telemetry" ? "active" : ""}" data-v3t="telemetry" style="flex:1;">Telemetry</button>
            <button class="btn-sm ${tab === "route" ? "active" : ""}" data-v3t="route" style="flex:1;">Gateway</button>
          </div>
          ${tab === "parks" ? `
            <div class="list-scroll" id="cs-list">
              ${filtered.slice(0, 80).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds })).join("")}
            </div>
          ` : tab === "telemetry" ? `
            <div class="list-scroll" style="gap:12px;">
              <div>
                <div class="sec-label">Province Telemetry (click map to switch)</div>
                <h3 style="margin:2px 0 0;font-size:15px;">${esc(selProv)}</h3>
              </div>
              <div class="kpi-grid">
                <div class="kpi-tile"><div class="kpi-val">${provParks.length}</div><div class="kpi-lbl">Parks</div></div>
                <div class="kpi-tile"><div class="kpi-val">${fmtHa(provParks.reduce((a, b) => a + (b.ha || 0), 0))}</div><div class="kpi-lbl">Total Ha</div></div>
                <div class="kpi-tile"><div class="kpi-val">${provParks.filter((p) => p.bc > 0).length}</div><div class="kpi-lbl">Branded</div></div>
              </div>
              <div>
                <div class="sec-label">Power Seller Mix (DPPA / Solar Target)</div>
                ${[["EVN Direct", evnN, "#38bdf8"], ["Park-Retailed", prN, "#a855f7"], ["Unknown", unkN, "#64748b"]].map(([lbl, cnt, col]) => `
                  <div class="bar-row">
                    <span>${lbl}</span>
                    <div class="bar-track"><div class="bar-fill" style="width:${provParks.length ? (cnt / provParks.length) * 100 : 0}%;background:${col};"></div></div>
                    <span style="font-family:var(--mono);text-align:right;">${cnt}</span>
                  </div>`).join("")}
              </div>
              <div style="padding:9px 10px;border-radius:8px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.22);font-size:12px;">
                <strong>Corridor Link:</strong> ${esc(selProv)} → <strong>${gw.id}</strong> (~${estKm} km · ~${estHrs}h truck est.)
              </div>
              <div class="sec-label">Top Parks in ${esc(selProv)}</div>
              <div id="cs-list" style="display:flex;flex-direction:column;gap:8px;">
                ${provParks.slice(0, 8).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds })).join("")}
              </div>
            </div>
          ` : `
            <div class="list-scroll" style="gap:12px;">
              <div>
                <div class="sec-label">Selected Export Gateway</div>
                <h3 style="margin:2px 0 0;font-size:15px;">${gw.id} · ${esc(gw.name)}</h3>
              </div>
              <div class="kpi-grid">
                <div class="kpi-tile"><div class="kpi-val">${gw.parks}</div><div class="kpi-lbl">Catchment</div></div>
                <div class="kpi-tile"><div class="kpi-val">${estKm} km</div><div class="kpi-lbl">From Prov</div></div>
                <div class="kpi-tile"><div class="kpi-val">${estHrs} h</div><div class="kpi-lbl">Est. Truck</div></div>
              </div>
              <div class="sec-label">Vietnam Gateways by Park Catchment</div>
              ${app.bundle.gateways.map((g) => `
                <div class="bar-row" data-pick-gw="${g.id}">
                  <span>${g.id}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${(g.parks / 280) * 100}%;background:${g.id === selGwId ? "#f59e0b" : "#38bdf8"};"></div></div>
                  <span style="font-family:var(--mono);text-align:right;">${g.parks}p</span>
                </div>`).join("")}
            </div>
          `}
        </aside>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: app.darkMode,
      choropleth: true,
      choroplethMetric: "occ",
      encoding: "bubbles",
      corridors: app.v3Arcs,
      showHalos: app.v3Arcs,
      hoverDim: true,
      animation: app.animation,
      enableRadiusDraw: true,
      enableBloom: true,
      legend: {
        title: "C · Corridor + Avg Occupancy",
        gradient: "linear-gradient(90deg,#1e3a8a,#14b8a6,#eab308,#ef4444)",
        min: "Low", mid: "Mid", max: "High",
        note: "Click province/gateway for telemetry; zoom for sub-province",
      },
    }, filtered);

    ws.querySelector("#v3-arcs").onclick = () => { app.v3Arcs = !app.v3Arcs; app.refreshCurrentMode(true); };
    ws.querySelector("#v3-gw").onchange = (e) => { app.selectedGw = e.target.value; app.refreshCurrentMode(true); };
    ws.querySelectorAll("[data-v3t]").forEach((b) => { b.onclick = () => { app.v3Tab = b.dataset.v3t; app.refreshCurrentMode(true); }; });
    ws.querySelectorAll("[data-pick-gw]").forEach((el) => { el.onclick = () => { app.selectedGw = el.dataset.pickGw; app.refreshCurrentMode(true); }; });
    bindSharedControls(ws, app);
    bindCardList(ws.querySelector("#cs-list"), app);
  }

  global.VIDA_MODES = {
    v1: renderV1,
    v2: renderV2,
    v3: renderV3,
  };
})(window);
