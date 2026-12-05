/* VIDA Map UI Lab — Application Controller, Filtering, Compare Tray & Modals */
(function () {
  const app = {
    geo: null,
    bundle: null,
    map: null,
    mode: "costar",
    darkMode: false,
    animation: "off",
    savedCam: null,
    workspace: document.getElementById("workspace"),
    selectedParkId: null,
    selectedProv: null,
    selectedGw: "HPH",
    hoveredParkId: null,
    viewportOnly: false,
    bbox: null,
    radiusFilter: null,
    compareIds: new Set(),
    airbnbCat: "all",
    elecMetric: "occ",
    atlasTab: "corridor",
    atlasLayers: { corridors: true, halos: true, choropleth: true },
    feltEnc: "hexes",
    swipeOn: false,
    filters: { q: "", region: "All", power: "All", owner: "All", minHa: 0, minOcc: 0, brandedOnly: false, areaBin: null },
    fusion: {
      encoding: "bubbles",
      surface: "costar3",
      choropleth: true,
      corridors: false,
      radiusDraw: true,
      swipe: false,
    },

    async init() {
      const [geoRes, bundleRes] = await Promise.all([
        fetch("data/vn-provinces.geojson"),
        fetch("data/parks-bundle.json"),
      ]);
      this.geo = await geoRes.json();
      this.bundle = await bundleRes.json();
      this.bundle.parks.sort((a, b) => (b.ha || 0) - (a.ha || 0));

      const m = this.bundle.meta;
      document.getElementById("dataset-badge").textContent =
        `${m.total_parks} parks · ${m.pc_count} PC → ${m.unique_coords} coords`;

      this._bindGlobalUI();
      this._readHash();
      this.setMode(this.mode);
      window.addEventListener("hashchange", () => {
        this._readHash();
        this.refreshCurrentMode(false);
      });
    },

    _bindGlobalUI() {
      document.querySelectorAll(".mode-tab").forEach((btn) => {
        btn.onclick = () => this.setMode(btn.dataset.mode);
      });
      const themeBtn = document.getElementById("btn-theme");
      if (themeBtn) {
        themeBtn.onclick = () => {
          this.darkMode = !this.darkMode;
          this._syncThemeBtn();
          this.refreshCurrentMode(true);
        };
      }
      document.getElementById("btn-diagnostic").onclick = () => this.openDiagnosticModal();
      document.getElementById("btn-sources").onclick = () => this.openBlueprintsModal();
      document.getElementById("modal-close").onclick = () => this.closeModal();
      document.getElementById("modal-backdrop").onclick = (e) => {
        if (e.target.id === "modal-backdrop") this.closeModal();
      };
      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          this.closeModal();
          this.closeDetail();
        }
      });
    },

    _syncThemeBtn() {
      const b = document.getElementById("btn-theme");
      if (b) b.textContent = this.darkMode ? "☀ Light" : "🌙 Dark";
    },

    _readHash() {
      const h = new URLSearchParams(location.hash.replace(/^#/, ""));
      if (h.get("mode") && window.VIDA_MODES[h.get("mode")]) this.mode = h.get("mode");
      if (h.get("theme") === "dark") this.darkMode = true;
      if (h.get("theme") === "light") this.darkMode = false;
      if (h.get("z")) {
        this.savedCam = {
          lat: Number(h.get("lat") || 10.95),
          lon: Number(h.get("lon") || 106.78),
          zoom: Number(h.get("z")),
        };
      }
      this._syncThemeBtn();
    },

    setMode(mode) {
      this.mode = mode;
      const hashParts = [`mode=${mode}`];
      if (this.darkMode) hashParts.push("theme=dark");
      location.hash = hashParts.join("&");
      document.querySelectorAll(".mode-tab").forEach((b) => {
        const act = b.dataset.mode === mode;
        b.classList.toggle("active", act);
        b.setAttribute("aria-selected", act ? "true" : "false");
      });
      this.refreshCurrentMode(false);
    },

    refreshCurrentMode(keepCam = false) {
      document.querySelectorAll(".mode-tab").forEach((b) => {
        const act = b.dataset.mode === this.mode;
        b.classList.toggle("active", act);
        b.setAttribute("aria-selected", act ? "true" : "false");
      });
      if (this.map) {
        if (keepCam) this.savedCam = { ...this.map.cam };
        this.map.destroy();
        this.map = null;
      }
      window.VIDA_MODES[this.mode](this);
      this.renderCompareTray();
    },

    resetFilters() {
      this.filters = { q: "", region: "All", power: "All", owner: "All", minHa: 0, minOcc: 0, brandedOnly: false, areaBin: null };
      this.selectedProv = null;
      this.radiusFilter = null;
      this.viewportOnly = false;
      this.airbnbCat = "all";
      this.refreshCurrentMode(true);
    },

    getFilteredParks() {
      const q = this.filters.q.trim().toLowerCase();
      return this.bundle.parks.filter((p) => {
        if (this.filters.region !== "All" && p.reg !== this.filters.region) return false;
        if (this.filters.power !== "All" && p.pwr !== this.filters.power) return false;
        if (this.filters.owner !== "All" && p.own !== this.filters.owner) return false;
        if (this.filters.minHa > 0 && (p.ha || 0) < this.filters.minHa) return false;
        if (this.filters.minOcc > 0 && (p.occ == null || p.occ < this.filters.minOcc)) return false;
        if (this.filters.brandedOnly && p.bc <= 0) return false;
        if (this.selectedProv && (this.mode === "felt" || this.mode === "fusion") && p.prov34 !== this.selectedProv) return false;
        if (this.filters.areaBin) {
          const ha = p.ha || 0;
          const [lo, hi] = {
            "0-100": [0, 100],
            "100-250": [100, 250],
            "250-500": [250, 500],
            "500-1000": [500, 1000],
            "1000+": [1000, 1e9],
          }[this.filters.areaBin];
          if (ha < lo || ha >= hi) return false;
        }
        if (this.airbnbCat !== "all" && (this.mode === "airbnb" || this.mode === "costar" || this.mode === "fusion")) {
          if (this.airbnbCat === "branded" && p.bc <= 0) return false;
          if (this.airbnbCat === "pr" && p.pwr !== "Park-retailed") return false;
          if (this.airbnbCat === "mega" && (p.ha || 0) < 400) return false;
          if (this.airbnbCat === "highocc" && (p.occ == null || p.occ < 80)) return false;
          if (this.airbnbCat === "active" && p.pipe !== "Active" && p.pipe !== "Prospect") return false;
          if (this.airbnbCat === "exact" && p.prec !== "exact") return false;
        }
        if (q) {
          const hay = `${p.name} ${p.name_vn} ${p.prov} ${p.prov34} ${p.own} ${p.brands}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (this.radiusFilter) {
          const d = window.vidaHaversineKm(this.radiusFilter.lat, this.radiusFilter.lon, p.lat, p.lon);
          if (d > this.radiusFilter.km) return false;
        }
        if (this.viewportOnly && this.bbox) {
          if (p.lon < this.bbox.w || p.lon > this.bbox.e || p.lat < this.bbox.s || p.lat > this.bbox.n) return false;
        }
        return true;
      });
    },

    mountMap(stageEl, cfg, parks) {
      this.map = new window.VidaMapEngine(stageEl, this.geo, this.bundle, {
        onViewportChange: (bbox) => {
          this.bbox = bbox;
          if (this.viewportOnly) this.refreshCurrentMode();
        },
        onRadiusFilter: (rf) => {
          this.radiusFilter = rf;
          this.refreshCurrentMode();
        },
        onClick: (hit) => {
          if (hit.type === "park") {
            this.selectPark(hit.park.id);
          } else if (hit.type === "province") {
            this.selectedProv = hit.label;
            this.refreshCurrentMode();
          } else if (hit.type === "gateway") {
            this.selectedGw = hit.id;
            if (this.mode === "flexport") this.atlasTab = "gateway";
            this.refreshCurrentMode();
          } else if (hit.type === "stack") {
            if (hit.parks && hit.parks.length) this.selectPark(hit.parks[0].id);
          }
        },
      });
      if (this.savedCam) {
        this.map.cam = { ...this.savedCam };
        this.savedCam = null;
      }
      this.map.setState({
        cfg,
        parks,
        selectedParkId: this.selectedParkId,
        selectedProv: this.selectedProv,
        selectedGw: this.selectedGw,
        radiusFilter: this.radiusFilter,
      });
    },

    setHoveredPark(id) {
      this.hoveredParkId = id;
      if (this.map) this.map.setState({ hoveredParkId: id });
    },

    selectPark(id) {
      this.selectedParkId = id;
      const p = this.bundle.parks.find((x) => x.id === id);
      if (!p) return;
      if (this.map) this.map.setState({ selectedParkId: id });
      this.openDetail(p);
    },

    openDetail(p) {
      const dr = document.getElementById("detail-drawer");
      dr.classList.remove("hidden");
      const inCmp = this.compareIds.has(p.id);
      dr.innerHTML = `
        <div class="modal-header">
          <div>
            <div style="font-size:11px;color:var(--muted);">${p.prov} (${p.prov34}) · ${p.reg}</div>
            <h2 style="font-size:15px;margin-top:2px;">${p.name}</h2>
          </div>
          <button class="icon-btn" id="dr-close">✕</button>
        </div>
        <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="${p.prec === "exact" ? "badge-exact" : "badge-pc"}">${p.prec === "exact" ? "Park-level GPS" : `Province-centroid (stack of ${p.sn})`}</span>
            <span class="metric-pill">Power: ${p.pwr}</span>
            <span class="metric-pill">Pipeline: ${p.pipe}</span>
          </div>
          <div class="kpi-grid">
            <div class="kpi-tile"><div class="kpi-val">${p.ha != null ? p.ha : "—"}</div><div class="kpi-lbl">Area (ha)</div></div>
            <div class="kpi-tile"><div class="kpi-val">${p.occ != null ? p.occ + "%" : "—"}</div><div class="kpi-lbl">Occupancy</div></div>
            <div class="kpi-tile"><div class="kpi-val">~${p.gw_km}km</div><div class="kpi-lbl">To ${p.gw}</div></div>
          </div>
          <div>
            <div class="sec-label">Developer / Owner Group</div>
            <div><strong>${p.own}</strong> — ${p.dev}</div>
          </div>
          ${p.brands ? `<div><div class="sec-label">Known Global Brands (${p.bc})</div><div>${p.brands}</div></div>` : ""}
          <div>
            <div class="sec-label">Logistics Estimate</div>
            <div>Nearest seaport: <strong>${p.gw}</strong> (~${p.gw_km} km road, ~${p.gw_h}h truck estimate).</div>
          </div>
          <div style="display:flex;gap:8px;margin-top:auto;">
            <button class="btn-primary" id="dr-cmp" style="flex:1;">${inCmp ? "✓ In Compare Tray" : "+ Add to Compare"}</button>
            <button class="btn-sm" id="dr-fly">Zoom to Area</button>
          </div>
        </div>
      `;
      dr.querySelector("#dr-close").onclick = () => this.closeDetail();
      dr.querySelector("#dr-cmp").onclick = () => { this.toggleCompare(p.id); this.openDetail(p); };
      dr.querySelector("#dr-fly").onclick = () => { if (this.map) this.map.flyTo(p.lat, p.lon, 4.2); };
    },

    closeDetail() {
      document.getElementById("detail-drawer").classList.add("hidden");
    },

    toggleCompare(id) {
      if (this.compareIds.has(id)) this.compareIds.delete(id);
      else if (this.compareIds.size < 3) this.compareIds.add(id);
      this.renderCompareTray();
      this.refreshCurrentMode();
    },

    renderCompareTray() {
      const tray = document.getElementById("compare-tray");
      if (this.compareIds.size === 0) {
        tray.classList.add("hidden");
        return;
      }
      tray.classList.remove("hidden");
      const items = [...this.compareIds].map((id) => this.bundle.parks.find((p) => p.id === id)).filter(Boolean);
      tray.innerHTML = `
        <span style="font-size:12px;font-weight:600;">Compare (${items.length}/3):</span>
        ${items.map((p) => `<span class="chip" style="background:#1e293b;color:#fff;border-color:#334155;" data-rm="${p.id}">${p.name.slice(0, 22)} ✕</span>`).join("")}
        <button class="btn-primary" id="cmp-open">Open Table</button>
      `;
      tray.querySelectorAll("[data-rm]").forEach((el) => {
        el.onclick = () => this.toggleCompare(el.dataset.rm);
      });
      tray.querySelector("#cmp-open").onclick = () => this.openCompareModal(items);
    },

    openModal(title, html) {
      document.getElementById("modal-title").textContent = title;
      document.getElementById("modal-body").innerHTML = html;
      document.getElementById("modal-backdrop").classList.remove("hidden");
    },

    closeModal() {
      document.getElementById("modal-backdrop").classList.add("hidden");
    },

    openCompareModal(items) {
      const rows = [
        ["Province (34-unit)", (p) => `${p.prov} (${p.prov34})`],
        ["Area (ha)", (p) => (p.ha != null ? `${p.ha} ha` : "—")],
        ["Occupancy %", (p) => (p.occ != null ? `${p.occ}%` : "—")],
        ["Owner Group", (p) => p.own],
        ["Power Seller", (p) => p.pwr],
        ["Brands", (p) => p.brands || "—"],
        ["Nearest Seaport", (p) => `${p.gw} (~${p.gw_km} km, ~${p.gw_h}h)`],
        ["Coordinate Precision", (p) => (p.prec === "exact" ? "Park-level" : `Province-centroid (${p.sn} stacked)`)],
      ];
      this.openModal("Side-by-Side Park Comparison", `
        <table class="data-table">
          <thead><tr><th>Metric</th>${items.map((p) => `<th>${p.name}</th>`).join("")}</tr></thead>
          <tbody>
            ${rows.map(([lbl, fn]) => `<tr><td><strong>${lbl}</strong></td>${items.map((p) => `<td>${fn(p)}</td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      `);
    },

    openDiagnosticModal() {
      const m = this.bundle.meta;
      this.openModal("Why Centroid Dots Fail on This Dataset", `
        <p><strong>Root cause measured in <code>parks.json</code> (2026-12-05):</strong></p>
        <div class="kpi-grid" style="margin:10px 0 14px;">
          <div class="kpi-tile"><div class="kpi-val">${m.total_parks}</div><div class="kpi-lbl">Total Parks</div></div>
          <div class="kpi-tile"><div class="kpi-val">${m.unique_coords}</div><div class="kpi-lbl">Unique Coords</div></div>
          <div class="kpi-tile"><div class="kpi-val">${m.max_stack}</div><div class="kpi-lbl">Max Parks on 1 Dot</div></div>
        </div>
        <ul>
          <li><strong>${m.pc_count} of ${m.total_parks} rows (99.0%)</strong> carry <code>province-centroid</code> coordinates; only <strong>${m.exact_count}</strong> have park-level GPS.</li>
          <li>Plotting raw dots renders 71 overlapping dots instead of 811 parks—hiding up to 63 parks underneath a single marker.</li>
          <li><strong>The fix across all 5 big-corp UIs:</strong> aggregate honestly at country zoom (province choropleths, H3 hexbins, gateway hubs, or two-tier diversified pills), then bloom co-located stacks or switch to synchronized list/telemetry panels on drilldown.</li>
        </ul>
      `);
    },

    openBlueprintsModal() {
      this.openModal("5 Big-Corp Reference UIs — Scores & Evidence", `
        <p>Researched via 3 lean <code>/necro</code> lanes (<code>opencode-go/deepseek-v4.1-flash</code>, &lt;1% weekly quota burn). All 5 patterns are live in the tabs above:</p>
        <table class="data-table">
          <thead><tr><th>#</th><th>Reference UI</th><th>Domain</th><th>Score</th><th>Borrowed Non-Centroid Mechanic</th><th>Evidence</th></tr></thead>
          <tbody>
            <tr><td>1</td><td><strong>CoStar Map Search</strong></td><td>CRE</td><td>12/15</td><td>Faceted filter rail + synced results list + radius draw + compare tray</td><td>VERIFIED (2023-02 training PDF) / CLAIMED</td></tr>
            <tr><td>2</td><td><strong>Airbnb Map Results</strong></td><td>Proptech</td><td>14/15</td><td>Two-tier metric pills (capped + diversified) + mini-pins + split card feed</td><td>VERIFIED (Airbnb Tech Blog 2026-02-25; CIKM '25)</td></tr>
            <tr><td>3</td><td><strong>Electricity Maps</strong></td><td>Energy</td><td>14/15</td><td>Single-metric zone choropleth + directed flow arcs + hover-dim + telemetry rail</td><td>VERIFIED (platform/map &amp; methodology)</td></tr>
            <tr><td>4</td><td><strong>Flexport Atlas</strong></td><td>Logistics</td><td>14/15</td><td>Origin→Gateway search + animated lane arcs + catchment halos + route strip</td><td>CLAIMED (atlas-overview) + design inference</td></tr>
            <tr><td>5</td><td><strong>Felt + CARTO</strong></td><td>Next-Gen GIS</td><td>13+12/15</td><td>H3 hexbins + sunflower stack bloom + swipe compare + CARTO "In View" charts</td><td>VERIFIED (Felt Help &amp; CARTO Docs 2026-11)</td></tr>
          </tbody>
        </table>
      `);
    },

    openFusionRecipeModal() {
      const f = this.fusion;
      const md = [
        `## VIDA Industrial Park Map — Chosen Fusion Recipe`,
        `- **Spatial Encoding:** ${f.encoding}`,
        `- **Desktop Layout / Surface:** ${f.surface}`,
        `- **Animation Mode:** ${this.animation}`,
        `- **Province Choropleth (34 units):** ${f.choropleth ? "ON" : "OFF"}`,
        `- **Gateway Corridor Arcs:** ${f.corridors ? "ON" : "OFF"}`,
        `- **CARTO Viewport-as-Filter ("In View"):** ${this.viewportOnly ? "ON" : "OFF"}`,
        `- **CoStar Radius Draw Tool:** ${f.radiusDraw ? "ON" : "OFF"}`,
        `- **Felt Swipe Compare Divider:** ${f.swipe ? "ON" : "OFF"}`,
        `- **Theme:** ${this.darkMode ? "Dark Telemetry" : "Light Architectural"}`,
      ].join("\n");
      this.openModal("Your Custom Fusion Recipe", `
        <p>Copy this spec to feed directly into the next production build of the VIDA industrial park map:</p>
        <pre style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;overflow:auto;font-family:var(--mono);font-size:12px;">${md}</pre>
        <button class="btn-primary" id="copy-recipe">Copy to Clipboard</button>
      `);
      document.getElementById("copy-recipe").onclick = async () => {
        await navigator.clipboard.writeText(md);
        document.getElementById("copy-recipe").textContent = "✓ Copied!";
      };
    },
  };

  window.VIDA_APP = app;
  app.init();
})();
