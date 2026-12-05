/* VIDA Map — CoStar-Base Lab Controller (Variations A, B, C) */
(function () {
  const app = {
    geo: null,
    bundle: null,
    map: null,
    mode: "v1",
    darkMode: true,
    animation: "off",
    savedCam: null,
    workspace: document.getElementById("workspace"),
    selectedParkId: null,
    selectedProv: null,
    selectedGw: "CMT",
    hoveredParkId: null,
    viewportOnly: false,
    bbox: null,
    radiusFilter: null,
    compareIds: new Set(),
    airbnbCat: "all",
    elecMetric: "parks",
    feltEnc: "hexes",
    swipeOn: false,
    v3Tab: "telemetry",
    v3Arcs: true,
    filters: { q: "", region: "All", power: "All", owner: "All", minHa: 0, minOcc: 0, areaBin: null },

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
      document.getElementById("btn-sources").onclick = () => this.openCompareVariationsModal();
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
      if (h.get("anim")) this.animation = h.get("anim");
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
      const parts = [`mode=${mode}`];
      if (!this.darkMode) parts.push("theme=light");
      location.hash = parts.join("&");
      this.refreshCurrentMode(true);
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
      this.filters = { q: "", region: "All", power: "All", owner: "All", minHa: 0, minOcc: 0, areaBin: null };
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
        if (this.selectedProv && this.mode === "v2" && p.prov34 !== this.selectedProv) return false;
        if (this.filters.areaBin) {
          const ha = p.ha || 0;
          const [lo, hi] = {
            "0-100": [0, 100], "100-250": [100, 250], "250-500": [250, 500],
            "500-1000": [500, 1000], "1000+": [1000, 1e9],
          }[this.filters.areaBin];
          if (ha < lo || ha >= hi) return false;
        }
        if (this.airbnbCat !== "all") {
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
          if (this.viewportOnly) this.refreshCurrentMode(true);
        },
        onRadiusFilter: (rf) => {
          this.radiusFilter = rf;
          this.refreshCurrentMode(true);
        },
        onClick: (hit) => {
          if (hit.type === "park") {
            this.selectPark(hit.park.id);
          } else if (hit.type === "province") {
            this.selectedProv = hit.label;
            this.refreshCurrentMode(true);
          } else if (hit.type === "gateway") {
            this.selectedGw = hit.id;
            if (this.mode === "v3") this.v3Tab = "route";
            this.refreshCurrentMode(true);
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
            <span class="${p.prec === "exact" ? "badge-exact" : "badge-pc"}">${p.prec === "exact" ? "Exact Park GPS" : `Province-centroid (stack of ${p.sn})`}</span>
            <span class="metric-pill">Power: ${p.pwr}</span>
            <span class="metric-pill">Pipeline: ${p.pipe}</span>
          </div>
          <div class="kpi-grid">
            <div class="kpi-tile"><div class="kpi-val">${p.ha != null ? p.ha : "—"}</div><div class="kpi-lbl">Area (ha)</div></div>
            <div class="kpi-tile"><div class="kpi-val">${p.occ != null ? p.occ + "%" : "—"}</div><div class="kpi-lbl">Occupancy</div></div>
            <div class="kpi-tile"><div class="kpi-val">~${p.gw_km}km</div><div class="kpi-lbl">To ${p.gw}</div></div>
          </div>
          <div><div class="sec-label">Developer / Owner Group</div><div><strong>${p.own}</strong> — ${p.dev}</div></div>
          ${p.brands ? `<div><div class="sec-label">Known Global Brands (${p.bc})</div><div>${p.brands}</div></div>` : ""}
          <div><div class="sec-label">Logistics Estimate</div><div>Nearest seaport: <strong>${p.gw}</strong> (~${p.gw_km} km road, ~${p.gw_h}h truck).</div></div>
          <div style="display:flex;gap:8px;margin-top:auto;">
            <button class="btn-primary" id="dr-cmp" style="flex:1;">${inCmp ? "✓ In Compare" : "+ Add to Compare"}</button>
            <button class="btn-sm" id="dr-fly">Zoom Sub-Province</button>
          </div>
        </div>
      `;
      dr.querySelector("#dr-close").onclick = () => this.closeDetail();
      dr.querySelector("#dr-cmp").onclick = () => { this.toggleCompare(p.id); this.openDetail(p); };
      dr.querySelector("#dr-fly").onclick = () => { if (this.map) this.map.flyTo(p.lat, p.lon, 5.4); };
    },

    closeDetail() {
      document.getElementById("detail-drawer").classList.add("hidden");
    },

    toggleCompare(id) {
      if (this.compareIds.has(id)) this.compareIds.delete(id);
      else if (this.compareIds.size < 3) this.compareIds.add(id);
      this.renderCompareTray();
      this.refreshCurrentMode(true);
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
      tray.querySelectorAll("[data-rm]").forEach((el) => { el.onclick = () => this.toggleCompare(el.dataset.rm); });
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
        ["Precision", (p) => (p.prec === "exact" ? "Exact GPS" : `PC stack (${p.sn})`)],
      ];
      this.openModal("Side-by-Side Park Comparison", `
        <table class="data-table">
          <thead><tr><th>Metric</th>${items.map((p) => `<th>${p.name}</th>`).join("")}</tr></thead>
          <tbody>${rows.map(([lbl, fn]) => `<tr><td><strong>${lbl}</strong></td>${items.map((p) => `<td>${fn(p)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
      `);
    },

    openCompareVariationsModal() {
      this.openModal("3 CoStar-Base Variations — What Differs", `
        <p>All three keep <strong>CoStar's 3-pane desktop layout</strong>, <strong>Dark-first theme</strong> (with Light toggle), <strong>Airbnb's diverse filter chips + facets</strong>, <strong>toggleable animations</strong> (Off by default), and <strong>3-Band Sub-Province Zoom</strong>.</p>
        <table class="data-table">
          <thead><tr><th>Variation</th><th>Country Encoding</th><th>Extra Analytical Surface</th><th>Best For</th></tr></thead>
          <tbody>
            <tr><td><strong>A · CoStar Pro</strong></td><td>34-province choropleth (4 metrics) + proportional bubbles</td><td>Cleanest full-height map + 3-park Compare tray</td><td>Fast BD deal sourcing &amp; shortlisting</td></tr>
            <tr><td><strong>B · CoStar × Hex BI</strong></td><td>H3-style hexbins or 2-Tier Airbnb pills + Swipe Compare</td><td>CARTO-style bottom viewport chart strip (KPIs + Area Histogram + Top Provinces)</td><td>Executive market sizing &amp; portfolio filtering</td></tr>
            <tr><td><strong>C · CoStar × Corridor</strong></td><td>Occupancy choropleth + optional Gateway arcs &amp; halos</td><td>Tabbed Right Rail (Parks / Province Power-Seller Telemetry / Gateway Route)</td><td>DPPA / power-seller &amp; logistics due diligence</td></tr>
          </tbody>
        </table>
      `);
    },
  };

  window.VIDA_APP = app;
  app.init();
})();
