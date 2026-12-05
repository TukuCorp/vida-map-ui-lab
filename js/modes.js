/* VIDA Map UI Lab — 5 Big-Corp Prototypes + Mode 6 Fusion Workbench */
(function (global) {
  function fmtHa(v) {
    if (v == null) return "n/a";
    return v >= 1000 ? (v / 1000).toFixed(1) + "k ha" : Math.round(v) + " ha";
  }

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function parkCardHtml(p, opts = {}) {
    const inCmp = opts.compareIds && opts.compareIds.has(p.id);
    const showPrec = opts.showPrec !== false;
    return `
      <div class="park-card ${opts.selectedId === p.id ? "selected" : ""}" data-park-id="${p.id}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
          <div class="park-title">${esc(p.name)}</div>
          ${showPrec ? `<span class="${p.prec === "exact" ? "badge-exact" : "badge-pc"}">${p.prec === "exact" ? "EXACT" : "PC"}</span>` : ""}
        </div>
        <div class="park-meta">
          <span>${esc(p.prov)}</span>
          <span>·</span>
          <span>${esc(p.own)}</span>
        </div>
        <div class="park-metrics">
          <span class="metric-pill">${fmtHa(p.ha)}</span>
          <span class="metric-pill">Occ ${p.occ != null ? p.occ + "%" : "—"}</span>
          ${p.bc > 0 ? `<span class="metric-pill" style="background:#ccfbf1;color:#115e59;">${p.bc} brands</span>` : ""}
          <span class="metric-pill">${esc(p.gw)} ~${p.gw_km}km</span>
        </div>
        ${opts.allowCompare ? `
          <div style="margin-top:7px;display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;color:var(--muted);">${esc(p.pwr)} · ${esc(p.pipe)}</span>
            <button class="btn-sm ${inCmp ? "active" : ""}" data-cmp="${p.id}">${inCmp ? "✓ In Compare" : "+ Compare"}</button>
          </div>` : ""}
      </div>
    `;
  }

  function bindCardList(container, app) {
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
    { id: "flows", label: "Anim: Gateway Flows" },
    { id: "pipeline", label: "Anim: Pipeline Pulse" },
    { id: "brands", label: "Anim: Brand Halo" },
    { id: "power", label: "Anim: Park-Retailed Power" },
  ];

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
          <div class="sec-label">Spatial Query (CoStar / LoopNet)</div>
          <button class="btn-sm ${app.radiusFilter ? "active" : ""}" id="cs-radius" style="width:100%;">
            ${app.radiusFilter ? `Radius: ${app.radiusFilter.km} km (Clear)` : "◎ Draw Radius on Map"}
          </button>
        </div>
      </aside>
    `;
  }

  function bindFilterRail(ws, app) {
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
  }

  /* ── 1. CoStar (CRE Site Selection + Diverse Filters + Dark Mode + Sub-Province Zoom) ── */
  function renderCoStar(app) {
    const ws = app.workspace;
    ws.classList.toggle("dark-mode", app.darkMode);
    const filtered = app.getFilteredParks();

    ws.innerHTML = `
      <div class="mode-subbar">
        <div class="chip-row">
          ${QUICK_CATS.map((c) => `<button class="chip ${app.airbnbCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`).join("")}
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <select class="select-box" id="cs-anim" style="width:175px;padding:5px 8px;font-size:12px;">
            ${ANIM_OPTS.map((a) => `<option value="${a.id}" ${app.animation === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="shell-grid">
        ${buildFilterRailHtml(app, "CoStar Filter Rail")}

        <div class="map-stage" id="map-stage"></div>

        <aside class="rail-right">
          <div class="list-header">
            <div>
              <strong style="font-size:13px;">${filtered.length} parks</strong>
              <span style="font-size:11.5px;color:var(--muted);"> · sorted by area</span>
            </div>
            <button class="btn-sm ${app.viewportOnly ? "active" : ""}" id="cs-vp">In View</button>
          </div>
          <div class="list-scroll" id="cs-list">
            ${filtered.slice(0, 80).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds, allowCompare: true })).join("")}
            ${filtered.length > 80 ? `<div style="text-align:center;font-size:11.5px;color:var(--muted);padding:8px;">Showing top 80 of ${filtered.length} — filter or zoom in to narrow</div>` : ""}
          </div>
        </aside>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: app.darkMode,
      choropleth: true,
      choroplethMetric: "parks",
      encoding: "bubbles",
      animation: app.animation,
      enableRadiusDraw: true,
      enableBloom: true,
      legend: {
        title: "Parks per Province (34 units)",
        gradient: app.darkMode ? "linear-gradient(90deg,#102438,#14948a,#ccfbf1)" : "linear-gradient(90deg,#e8f5f3,#41ae9e,#114444)",
        min: "0",
        mid: "Mid",
        max: "High",
        note: "Zoom in or click 🔍 Hub buttons for sub-province detail",
      },
    }, filtered);

    ws.querySelectorAll("[data-cat]").forEach((b) => { b.onclick = () => { app.airbnbCat = b.dataset.cat; app.refreshCurrentMode(true); }; });
    ws.querySelector("#cs-anim").onchange = (e) => { app.animation = e.target.value; app.refreshCurrentMode(true); };
    ws.querySelector("#cs-vp").onclick = () => { app.viewportOnly = !app.viewportOnly; app.refreshCurrentMode(true); };
    bindFilterRail(ws, app);
    bindCardList(ws.querySelector("#cs-list"), app);
  }

  /* ── 2. Airbnb (Proptech / Travel Discovery) ── */
  function renderAirbnb(app) {
    const ws = app.workspace;
    ws.classList.remove("dark-mode");
    const filtered = app.getFilteredParks();
    const cats = [
      { id: "all", label: "All Parks (811)" },
      { id: "branded", label: "Branded Supply Chain" },
      { id: "pr", label: "Park-Retailed Power" },
      { id: "mega", label: "Mega Parks (>400 ha)" },
      { id: "highocc", label: "High Occupancy (>80%)" },
      { id: "active", label: "Active / Prospect" },
    ];

    ws.innerHTML = `
      <div class="mode-subbar">
        <div class="chip-row">
          ${cats.map((c) => `<button class="chip ${app.airbnbCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`).join("")}
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <input class="input-text" id="ab-q" style="width:190px;" value="${esc(app.filters.q)}" placeholder="Search province or park…" />
          <button class="btn-sm ${app.viewportOnly ? "active" : ""}" id="ab-vp">Search as map moves</button>
        </div>
      </div>
      <div class="shell-grid">
        <section class="feed-left">
          <div class="list-header">
            <strong style="font-size:13px;">${filtered.length} industrial parks</strong>
            <span style="font-size:11.5px;color:var(--muted);">Tier-1 pills capped at 24 · collision-thinned</span>
          </div>
          <div class="card-grid-2" id="ab-grid">
            ${filtered.slice(0, 60).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds, allowCompare: true })).join("")}
          </div>
        </section>
        <div class="map-stage" id="map-stage"></div>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: false,
      choropleth: false,
      encoding: "pills",
      enableBloom: false,
      legend: {
        title: "Airbnb Two-Tier Pin System",
        gradient: "linear-gradient(90deg,#ffffff,#111827)",
        min: "Tier-1 Pill",
        mid: "Diversified",
        max: "Selected",
        note: "Teal dots = Tier-2 mini-pins (avoid clutter)",
      },
    }, filtered);

    ws.querySelectorAll("[data-cat]").forEach((b) => {
      b.onclick = () => { app.airbnbCat = b.dataset.cat; app.refreshCurrentMode(); };
    });
    ws.querySelector("#ab-q").oninput = (e) => { app.filters.q = e.target.value; app.refreshCurrentMode(); };
    ws.querySelector("#ab-vp").onclick = () => { app.viewportOnly = !app.viewportOnly; app.refreshCurrentMode(); };
    bindCardList(ws.querySelector("#ab-grid"), app);
  }

  /* ── 3. Electricity Maps (Energy & Infrastructure) ── */
  function renderElectricity(app) {
    const ws = app.workspace;
    ws.classList.add("dark-mode");
    const metrics = [
      { id: "parks", label: "Park Count", unit: "parks" },
      { id: "ha", label: "Total Area", unit: "ha" },
      { id: "occ", label: "Avg Occupancy", unit: "%" },
      { id: "branded", label: "Branded Parks", unit: "parks" },
      { id: "evn_share", label: "EVN Grid Share", unit: "%" },
    ];
    const m = app.elecMetric || "occ";
    const selProv = app.selectedProv || "TP. Hồ Chí Minh";
    const provParks = app.bundle.parks.filter((p) => p.prov34 === selProv);
    const totalHa = Math.round(provParks.reduce((a, b) => a + (b.ha || 0), 0));
    const occList = provParks.filter((p) => p.occ != null);
    const avgOcc = occList.length ? (occList.reduce((a, b) => a + b.occ, 0) / occList.length).toFixed(1) + "%" : "n/a";
    const evnN = provParks.filter((p) => p.pwr === "EVN").length;
    const prN = provParks.filter((p) => p.pwr === "Park-retailed").length;
    const unkN = provParks.length - evnN - prN;
    const gwCounts = {};
    for (const p of provParks) gwCounts[p.gw] = (gwCounts[p.gw] || 0) + 1;

    ws.innerHTML = `
      <div class="mode-subbar">
        <div class="chip-row">
          ${metrics.map((mt) => `<button class="chip ${m === mt.id ? "active" : ""}" data-em="${mt.id}">${mt.label}</button>`).join("")}
        </div>
        <div style="font-size:11.5px;color:var(--dark-muted);font-family:var(--mono);">
          Hover dims non-neighbors · Click any province for telemetry
        </div>
      </div>
      <div class="shell-grid">
        <div class="map-stage" id="map-stage"></div>
        <aside class="rail-right" style="padding:14px;overflow-y:auto;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div class="sec-label" style="margin-bottom:2px;">Zone Telemetry Inspector</div>
              <h3 style="margin:0;font-size:16px;">${esc(selProv)}</h3>
            </div>
            <span class="badge-pc">803/811 PC</span>
          </div>
          <div class="kpi-grid">
            <div class="kpi-tile"><div class="kpi-val">${provParks.length}</div><div class="kpi-lbl">Parks</div></div>
            <div class="kpi-tile"><div class="kpi-val">${fmtHa(totalHa)}</div><div class="kpi-lbl">Total Area</div></div>
            <div class="kpi-tile"><div class="kpi-val">${avgOcc}</div><div class="kpi-lbl">Avg Occ</div></div>
          </div>
          <div>
            <div class="sec-label">Power Seller Mix</div>
            ${[["EVN Direct", evnN, "#38bdf8"], ["Park-Retailed", prN, "#f59e0b"], ["Unknown", unkN, "#64748b"]].map(([lbl, cnt, col]) => `
              <div class="bar-row">
                <span>${lbl}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${provParks.length ? (cnt / provParks.length) * 100 : 0}%;background:${col};"></div></div>
                <span style="font-family:var(--mono);text-align:right;">${cnt}</span>
              </div>`).join("")}
          </div>
          <div>
            <div class="sec-label">Gateway Flows (Exchanges)</div>
            ${Object.entries(gwCounts).sort((a, b) => b[1] - a[1]).map(([gid, cnt]) => {
              const gw = app.bundle.gateways.find((g) => g.id === gid);
              return `
                <div class="bar-row" data-gw="${gid}">
                  <span>${gid}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${provParks.length ? (cnt / provParks.length) * 100 : 0}%;background:#14b8a6;"></div></div>
                  <span style="font-family:var(--mono);text-align:right;">${cnt}p</span>
                </div>`;
            }).join("")}
          </div>
          <div>
            <div class="sec-label">Top Parks in ${esc(selProv)}</div>
            <div style="display:flex;flex-direction:column;gap:7px;" id="em-parks">
              ${provParks.slice(0, 8).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId })).join("")}
            </div>
          </div>
        </aside>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: true,
      choropleth: true,
      choroplethMetric: m,
      corridors: true,
      showHalos: false,
      hoverDim: true,
      legend: {
        title: `Electricity Maps Lens: ${metrics.find((x) => x.id === m).label}`,
        gradient: m === "occ" ? "linear-gradient(90deg,#1e3a8a,#14b8a6,#eab308,#ef4444)" : "linear-gradient(90deg,#102438,#14948a,#ccfbf1)",
        min: "Low",
        mid: "Mid",
        max: "High",
        note: "Dashed arcs = province-to-seaport flows",
      },
    }, app.bundle.parks);

    ws.querySelectorAll("[data-em]").forEach((b) => {
      b.onclick = () => { app.elecMetric = b.dataset.em; app.refreshCurrentMode(); };
    });
    bindCardList(ws.querySelector("#em-parks"), app);
  }

  /* ── 4. Flexport Atlas (Logistics & Corridors) ── */
  function renderFlexport(app) {
    const ws = app.workspace;
    ws.classList.add("dark-mode");
    const provList = app.geo.features.map((f) => f.properties.name).sort();
    const selProv = app.selectedProv || "Bắc Ninh";
    const selGwId = app.selectedGw || "HPH";
    const gw = app.bundle.gateways.find((g) => g.id === selGwId) || app.bundle.gateways[0];
    const corridorParks = app.bundle.parks.filter((p) => p.prov34 === selProv);
    const feat = app.geo.features.find((f) => f.properties.name === selProv);
    const lab = feat && feat.properties.lab ? feat.properties.lab : [106.0, 21.1];
    const estKm = Math.round(global.vidaHaversineKm(lab[1], lab[0], gw.lat, gw.lon) * 1.25);
    const estHrs = (estKm / 48 + 0.4).toFixed(1);
    const tab = app.atlasTab || "corridor";

    ws.innerHTML = `
      <div class="mode-subbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="sec-label" style="margin:0;">Origin</span>
          <select class="select-box" id="fx-prov" style="width:170px;">
            ${provList.map((pr) => `<option value="${esc(pr)}" ${pr === selProv ? "selected" : ""}>${esc(pr)}</option>`).join("")}
          </select>
          <span style="color:#38bdf8;font-weight:700;">→</span>
          <span class="sec-label" style="margin:0;">Gateway</span>
          <select class="select-box" id="fx-gw" style="width:200px;">
            ${app.bundle.gateways.map((g) => `<option value="${g.id}" ${g.id === selGwId ? "selected" : ""}>${g.id} · ${esc(g.name)}</option>`).join("")}
          </select>
        </div>
        <div class="chip-row">
          <button class="chip ${app.atlasLayers.corridors ? "active" : ""}" data-fl="corridors">Corridor Arcs</button>
          <button class="chip ${app.atlasLayers.halos ? "active" : ""}" data-fl="halos">Catchment Halos</button>
          <button class="chip ${app.atlasLayers.choropleth ? "active" : ""}" data-fl="choropleth">Province Fill</button>
        </div>
      </div>

      <div class="shell-grid">
        <div class="map-stage" id="map-stage"></div>
        <aside class="rail-right" style="padding:12px;overflow-y:auto;gap:10px;">
          <div style="display:flex;gap:6px;">
            ${[["corridor", "Corridor"], ["gateway", "Gateway"], ["parks", `Parks (${corridorParks.length})`]].map(([id, lbl]) => `
              <button class="btn-sm ${tab === id ? "active" : ""}" data-atab="${id}" style="flex:1;">${lbl}</button>`).join("")}
          </div>
          ${tab === "corridor" ? `
            <div class="kpi-grid">
              <div class="kpi-tile"><div class="kpi-val">${estKm} km</div><div class="kpi-lbl">Est. Road</div></div>
              <div class="kpi-tile"><div class="kpi-val">${estHrs} h</div><div class="kpi-lbl">Truck Time</div></div>
              <div class="kpi-tile"><div class="kpi-val">${corridorParks.length}</div><div class="kpi-lbl">Origin Parks</div></div>
            </div>
            <div style="font-size:12px;color:var(--dark-muted);line-height:1.5;">
              Modeled inland leg from <strong>${esc(selProv)}</strong> to <strong>${esc(gw.name)}</strong> (${gw.type}). Distance uses haversine × 1.25 road factor; labeled as estimate.
            </div>
            <div class="sec-label">Top Parks on This Origin</div>
            <div style="display:flex;flex-direction:column;gap:7px;" id="fx-list">
              ${corridorParks.slice(0, 10).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId })).join("")}
            </div>
          ` : tab === "gateway" ? `
            <h3 style="margin:4px 0 0;">${esc(gw.name)}</h3>
            <div class="kpi-grid">
              <div class="kpi-tile"><div class="kpi-val">${gw.parks}</div><div class="kpi-lbl">Catchment Parks</div></div>
              <div class="kpi-tile"><div class="kpi-val">${fmtHa(gw.ha)}</div><div class="kpi-lbl">Total Area</div></div>
              <div class="kpi-tile"><div class="kpi-val">${gw.cap_teu_m}M</div><div class="kpi-lbl">Est. Cap</div></div>
            </div>
            <div class="sec-label">All Vietnam Gateways</div>
            ${app.bundle.gateways.map((g) => `
              <div class="bar-row" data-pick-gw="${g.id}">
                <span>${g.id}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${(g.parks / 280) * 100}%;background:${g.id === selGwId ? "#f59e0b" : "#38bdf8"};"></div></div>
                <span style="font-family:var(--mono);text-align:right;">${g.parks}p</span>
              </div>`).join("")}
          ` : `
            <div style="display:flex;flex-direction:column;gap:7px;" id="fx-list">
              ${corridorParks.slice(0, 30).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId })).join("")}
            </div>
          `}
        </aside>
      </div>

      <div class="route-strip">
        <div style="display:flex;align-items:center;gap:10px;font-family:var(--mono);font-size:12.5px;">
          <span style="padding:3px 8px;border-radius:6px;background:#1e293b;color:#38bdf8;">${esc(selProv)}</span>
          <span>── ${estKm} km · ~${estHrs}h truck ──▶</span>
          <span style="padding:3px 8px;border-radius:6px;background:#1e293b;color:#fbbf24;">${gw.id} (${esc(gw.name)})</span>
        </div>
        <div style="font-size:12px;color:var(--dark-muted);">
          ${corridorParks.length} parks · ${fmtHa(corridorParks.reduce((a, b) => a + (b.ha || 0), 0))} total · ${corridorParks.filter((p) => p.bc > 0).length} branded
        </div>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: true,
      choropleth: app.atlasLayers.choropleth,
      choroplethMetric: "parks",
      corridors: app.atlasLayers.corridors,
      showHalos: app.atlasLayers.halos,
      legend: {
        title: "Flexport Atlas Corridor View",
        gradient: "linear-gradient(90deg,#38bdf8,#f59e0b)",
        min: "Seaport",
        mid: "Lane Arc",
        max: "Selected",
        note: "Click any gateway hub or province to isolate lanes",
      },
    }, app.bundle.parks);

    ws.querySelector("#fx-prov").onchange = (e) => { app.selectedProv = e.target.value; app.refreshCurrentMode(); };
    ws.querySelector("#fx-gw").onchange = (e) => { app.selectedGw = e.target.value; app.refreshCurrentMode(); };
    ws.querySelectorAll("[data-fl]").forEach((b) => {
      b.onclick = () => { app.atlasLayers[b.dataset.fl] = !app.atlasLayers[b.dataset.fl]; app.refreshCurrentMode(); };
    });
    ws.querySelectorAll("[data-atab]").forEach((b) => {
      b.onclick = () => { app.atlasTab = b.dataset.atab; app.refreshCurrentMode(); };
    });
    ws.querySelectorAll("[data-pick-gw]").forEach((el) => {
      el.onclick = () => { app.selectedGw = el.dataset.pickGw; app.refreshCurrentMode(); };
    });
    const flist = ws.querySelector("#fx-list");
    if (flist) bindCardList(flist, app);
  }

  /* ── 5. Felt + CARTO (Next-Gen GIS & Viewport Cross-Filtering) ── */
  function renderFeltCarto(app) {
    const ws = app.workspace;
    ws.classList.remove("dark-mode");
    const visible = app.getFilteredParks();
    const totalHa = Math.round(visible.reduce((a, b) => a + (b.ha || 0), 0));
    const brandedN = visible.filter((p) => p.bc > 0).length;

    // Area histogram buckets
    const bins = [
      { id: "0-100", min: 0, max: 100, label: "<100" },
      { id: "100-250", min: 100, max: 250, label: "100-250" },
      { id: "250-500", min: 250, max: 500, label: "250-500" },
      { id: "500-1000", min: 500, max: 1000, label: "500-1k" },
      { id: "1000+", min: 1000, max: 1e9, label: "1k+ ha" },
    ];
    bins.forEach((b) => { b.count = visible.filter((p) => (p.ha || 0) >= b.min && (p.ha || 0) < b.max).length; });
    const maxBin = Math.max(1, ...bins.map((b) => b.count));

    // Top 6 provinces in current view
    const byProv = {};
    for (const p of visible) byProv[p.prov34] = (byProv[p.prov34] || 0) + 1;
    const topProvs = Object.entries(byProv).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxP = topProvs.length ? topProvs[0][1] : 1;

    ws.innerHTML = `
      <div class="mode-subbar">
        <div class="chip-row">
          <button class="chip ${app.feltEnc === "hexes" ? "active" : ""}" data-fenc="hexes">H3-Style Hexbins</button>
          <button class="chip ${app.feltEnc === "bloom" ? "active" : ""}" data-fenc="bloom">Sunflower Stack Bloom</button>
          <button class="chip ${app.swipeOn ? "active" : ""}" id="ft-swipe">⇄ Swipe Compare (All vs Branded)</button>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button class="btn-sm ${app.viewportOnly ? "active" : ""}" id="ft-vp">CARTO Scope: ${app.viewportOnly ? "In View" : "All Data"}</button>
          ${app.selectedProv || app.filters.areaBin ? `<button class="btn-sm" id="ft-clear">Clear Cross-Filters</button>` : ""}
        </div>
      </div>

      <div class="shell-grid">
        <div class="map-stage" id="map-stage"></div>
      </div>

      <div class="bottom-dock">
        <div class="kpi-grid">
          <div class="kpi-tile"><div class="kpi-val">${visible.length}</div><div class="kpi-lbl">${app.viewportOnly ? "In View" : "Matching"}</div></div>
          <div class="kpi-tile"><div class="kpi-val">${fmtHa(totalHa)}</div><div class="kpi-lbl">Total Ha</div></div>
          <div class="kpi-tile"><div class="kpi-val">${brandedN}</div><div class="kpi-lbl">Branded</div></div>
        </div>
        <div>
          <div class="sec-label">Area Histogram (click bar to filter)</div>
          <div class="hist-bars">
            ${bins.map((b) => `
              <div class="hist-bar ${app.filters.areaBin === b.id ? "active" : ""}" data-bin="${b.id}" style="height:${Math.max(8, (b.count / maxBin) * 100)}%;" title="${b.label} ha: ${b.count} parks"></div>
            `).join("")}
          </div>
          <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--muted);font-family:var(--mono);margin-top:3px;">
            ${bins.map((b) => `<span>${b.label}</span>`).join("")}
          </div>
        </div>
        <div>
          <div class="sec-label">Top Provinces (${app.viewportOnly ? "Viewport" : "Global"} · click to filter)</div>
          ${topProvs.map(([pname, cnt]) => `
            <div class="bar-row" data-fprov="${esc(pname)}">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(pname)}</span>
              <div class="bar-track"><div class="bar-fill" style="width:${(cnt / maxP) * 100}%;background:${app.selectedProv === pname ? "#f59e0b" : "#0f766e"};"></div></div>
              <span style="font-family:var(--mono);text-align:right;">${cnt}</span>
            </div>`).join("")}
        </div>
      </div>
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: false,
      choropleth: false,
      encoding: app.feltEnc,
      enableBloom: true,
      swipeCompare: app.swipeOn,
      legend: {
        title: app.feltEnc === "hexes" ? "Hexbin Park Density" : "Sunflower Stack Bloom",
        gradient: "linear-gradient(90deg,#e8f5f3,#41ae9e,#114444)",
        min: "1",
        mid: "Mid",
        max: "Dense",
        note: app.feltEnc === "hexes" ? "Click hex to zoom · zoom in to bloom stacks" : "Click any black stack badge to fan out stacked parks",
      },
    }, visible);

    ws.querySelectorAll("[data-fenc]").forEach((b) => {
      b.onclick = () => { app.feltEnc = b.dataset.fenc; app.refreshCurrentMode(); };
    });
    ws.querySelector("#ft-swipe").onclick = () => { app.swipeOn = !app.swipeOn; app.refreshCurrentMode(); };
    ws.querySelector("#ft-vp").onclick = () => { app.viewportOnly = !app.viewportOnly; app.refreshCurrentMode(); };
    const clr = ws.querySelector("#ft-clear");
    if (clr) clr.onclick = () => { app.selectedProv = null; app.filters.areaBin = null; app.refreshCurrentMode(); };
    ws.querySelectorAll("[data-bin]").forEach((b) => {
      b.onclick = () => { app.filters.areaBin = app.filters.areaBin === b.dataset.bin ? null : b.dataset.bin; app.refreshCurrentMode(); };
    });
    ws.querySelectorAll("[data-fprov]").forEach((el) => {
      el.onclick = () => { app.selectedProv = app.selectedProv === el.dataset.fprov ? null : el.dataset.fprov; app.refreshCurrentMode(); };
    });
  }

  /* ── 6. Fusion Lab (CoStar 3-Pane Chassis + Diverse Filters + Dark Mode + Toggleable Animations) ── */
  function renderFusion(app) {
    const ws = app.workspace;
    const f = app.fusion;
    ws.classList.toggle("dark-mode", app.darkMode);
    const visible = app.getFilteredParks();

    const byProv = {};
    for (const p of visible) byProv[p.prov34] = (byProv[p.prov34] || 0) + 1;
    const topProvs = Object.entries(byProv).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxP = topProvs.length ? topProvs[0][1] : 1;

    ws.innerHTML = `
      <div class="fusion-bar">
        <div class="fusion-group">
          <label>Encoding</label>
          <select class="select-box" id="fu-enc" style="width:148px;padding:5px 8px;">
            <option value="bubbles" ${f.encoding === "bubbles" ? "selected" : ""}>CoStar Bubbles</option>
            <option value="pills" ${f.encoding === "pills" ? "selected" : ""}>Airbnb 2-Tier Pills</option>
            <option value="hexes" ${f.encoding === "hexes" ? "selected" : ""}>Felt / H3 Hexbins</option>
            <option value="bloom" ${f.encoding === "bloom" ? "selected" : ""}>Sunflower Bloom</option>
          </select>
        </div>
        <div class="fusion-group">
          <label>Layout</label>
          <select class="select-box" id="fu-surf" style="width:155px;padding:5px 8px;">
            <option value="costar3" ${f.surface === "costar3" ? "selected" : ""}>CoStar 3-Pane</option>
            <option value="feed" ${f.surface === "feed" ? "selected" : ""}>Airbnb 2-Col Feed</option>
            <option value="carto" ${f.surface === "carto" ? "selected" : ""}>Felt + CARTO Dock</option>
          </select>
        </div>
        <div class="fusion-group">
          <label>Animation</label>
          <select class="select-box" id="fu-anim" style="width:168px;padding:5px 8px;">
            ${ANIM_OPTS.map((a) => `<option value="${a.id}" ${app.animation === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
          </select>
        </div>
        <div class="chip-row">
          <button class="chip ${f.choropleth ? "active" : ""}" data-ftog="choropleth">Province Fill</button>
          <button class="chip ${f.corridors ? "active" : ""}" data-ftog="corridors">Gateway Arcs</button>
          <button class="chip ${app.viewportOnly ? "active" : ""}" id="fu-vp">In View</button>
          <button class="chip ${f.swipe ? "active" : ""}" data-ftog="swipe">Swipe Compare</button>
        </div>
        <button class="btn-primary" id="fu-export" style="margin-left:auto;">Copy Recipe</button>
      </div>

      <div class="mode-subbar">
        <div class="chip-row">
          ${QUICK_CATS.map((c) => `<button class="chip ${app.airbnbCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`).join("")}
        </div>
        <div style="font-size:11.5px;color:var(--muted);font-family:var(--mono);">
          ${visible.length} matching · Zoom ≥ 4.5× or click 🔍 Hub for sub-province view
        </div>
      </div>

      <div class="shell-grid">
        ${f.surface === "costar3" ? buildFilterRailHtml(app, "Fused Filter Rail") : ""}

        ${f.surface === "feed" ? `
          <section class="feed-left">
            <div class="list-header">
              <strong>${visible.length} parks</strong>
              <span style="font-size:11px;color:var(--muted);">Airbnb feed + ${f.encoding}</span>
            </div>
            <div class="card-grid-2" id="fu-list">
              ${visible.slice(0, 48).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds, allowCompare: true })).join("")}
            </div>
          </section>` : ""}

        <div class="map-stage" id="map-stage"></div>

        ${f.surface === "costar3" ? `
          <aside class="rail-right">
            <div class="list-header">
              <strong>${visible.length} parks</strong>
              <button class="btn-sm ${app.viewportOnly ? "active" : ""}" id="fu-vp2">In View</button>
            </div>
            <div class="list-scroll" id="fu-list">
              ${visible.slice(0, 60).map((p) => parkCardHtml(p, { selectedId: app.selectedParkId, compareIds: app.compareIds, allowCompare: true })).join("")}
            </div>
          </aside>` : ""}
      </div>

      ${f.surface === "carto" ? `
        <div class="bottom-dock">
          <div class="kpi-grid">
            <div class="kpi-tile"><div class="kpi-val">${visible.length}</div><div class="kpi-lbl">${app.viewportOnly ? "In View" : "Total"}</div></div>
            <div class="kpi-tile"><div class="kpi-val">${fmtHa(visible.reduce((a, b) => a + (b.ha || 0), 0))}</div><div class="kpi-lbl">Area</div></div>
            <div class="kpi-tile"><div class="kpi-val">${visible.filter((p) => p.bc > 0).length}</div><div class="kpi-lbl">Branded</div></div>
          </div>
          <div style="font-size:12px;color:var(--muted);">
            <strong>Live Fusion Combo:</strong> ${f.encoding} + anim:${app.animation} + CARTO viewport dock.
          </div>
          <div>
            <div class="sec-label">Top Provinces</div>
            ${topProvs.slice(0, 4).map(([pname, cnt]) => `
              <div class="bar-row" data-fprov="${esc(pname)}">
                <span>${esc(pname)}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${(cnt / maxP) * 100}%;"></div></div>
                <span style="font-family:var(--mono);text-align:right;">${cnt}</span>
              </div>`).join("")}
          </div>
        </div>` : ""}
    `;

    app.mountMap(document.getElementById("map-stage"), {
      dark: app.darkMode,
      choropleth: f.choropleth,
      choroplethMetric: "parks",
      encoding: f.encoding,
      corridors: f.corridors,
      animation: app.animation,
      showHalos: f.corridors,
      enableBloom: true,
      enableRadiusDraw: true,
      swipeCompare: f.swipe,
      legend: {
        title: `Fusion: ${f.encoding} · anim: ${app.animation}`,
        gradient: app.darkMode ? "linear-gradient(90deg,#102438,#14948a,#ccfbf1)" : "linear-gradient(90deg,#e8f5f3,#41ae9e,#114444)",
        min: "Low",
        mid: "Mid",
        max: "High",
        note: "◆ Green diamond = Exact GPS · Dashed ring = PC spread",
      },
    }, visible);

    ws.querySelector("#fu-enc").onchange = (e) => { f.encoding = e.target.value; app.refreshCurrentMode(true); };
    ws.querySelector("#fu-surf").onchange = (e) => { f.surface = e.target.value; app.refreshCurrentMode(true); };
    ws.querySelector("#fu-anim").onchange = (e) => { app.animation = e.target.value; app.refreshCurrentMode(true); };
    ws.querySelectorAll("[data-ftog]").forEach((b) => {
      b.onclick = () => { f[b.dataset.ftog] = !f[b.dataset.ftog]; app.refreshCurrentMode(true); };
    });
    ws.querySelectorAll("[data-cat]").forEach((b) => {
      b.onclick = () => { app.airbnbCat = b.dataset.cat; app.refreshCurrentMode(true); };
    });
    ws.querySelector("#fu-vp").onclick = () => { app.viewportOnly = !app.viewportOnly; app.refreshCurrentMode(true); };
    const vp2 = ws.querySelector("#fu-vp2");
    if (vp2) vp2.onclick = () => { app.viewportOnly = !app.viewportOnly; app.refreshCurrentMode(true); };
    ws.querySelectorAll("[data-fprov]").forEach((el) => {
      el.onclick = () => { app.selectedProv = app.selectedProv === el.dataset.fprov ? null : el.dataset.fprov; app.refreshCurrentMode(true); };
    });
    ws.querySelector("#fu-export").onclick = () => app.openFusionRecipeModal();
    bindFilterRail(ws, app);
    const fl = ws.querySelector("#fu-list");
    if (fl) bindCardList(fl, app);
  }

  global.VIDA_MODES = {
    costar: renderCoStar,
    airbnb: renderAirbnb,
    electricity: renderElectricity,
    flexport: renderFlexport,
    felt: renderFeltCarto,
    fusion: renderFusion,
  };
})(window);
