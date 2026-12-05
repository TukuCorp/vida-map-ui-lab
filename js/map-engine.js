/* VIDA Map UI Lab — Shared Interactive Vector Canvas Map Engine */
(function (global) {
  const VN_BOUNDS = { minLon: 102.0, maxLon: 109.7, minLat: 8.3, maxLat: 23.6 };

  function mercY(lat) {
    const rad = (lat * Math.PI) / 180;
    return Math.log(Math.tan(Math.PI / 4 + rad / 2));
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function lerpColor(stops, t) {
    const clamped = Math.max(0, Math.min(1, t));
    const idx = clamped * (stops.length - 1);
    const i0 = Math.floor(idx);
    const i1 = Math.min(stops.length - 1, i0 + 1);
    const f = idx - i0;
    const c0 = stops[i0];
    const c1 = stops[i1];
    const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
    const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
    const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
    return `rgb(${r},${g},${b})`;
  }

  const RAMPS = {
    teal: [[232, 245, 243], [153, 216, 201], [65, 174, 158], [15, 118, 110], [17, 68, 68]],
    tealDark: [[16, 36, 56], [19, 78, 94], [20, 148, 138], [45, 212, 191], [204, 251, 241]],
    amberDark: [[22, 34, 54], [74, 63, 45], [161, 98, 7], [245, 158, 11], [254, 240, 138]],
    occDark: [[30, 58, 138], [14, 116, 144], [20, 184, 166], [234, 179, 8], [239, 68, 68]],
  };

  class VidaMapEngine {
    constructor(stageEl, geo, bundle, callbacks = {}) {
      this.stage = stageEl;
      this.geo = geo;
      this.bundle = bundle;
      this.cb = callbacks;

      this.canvas = document.createElement("canvas");
      this.stage.innerHTML = "";
      this.stage.appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");

      this.tooltip = document.createElement("div");
      this.tooltip.className = "map-tooltip hidden";
      this.stage.appendChild(this.tooltip);

      this.controlsEl = document.createElement("div");
      this.controlsEl.className = "map-controls";
      this.stage.appendChild(this.controlsEl);

      this.legendEl = document.createElement("div");
      this.legendEl.className = "map-legend hidden";
      this.stage.appendChild(this.legendEl);

      // Camera state: center lon/lat & zoom (1 = full VN)
      this.cam = { lon: 106.0, lat: 16.0, zoom: 1.0 };
      this.cfg = {};
      this.parks = bundle.parks;
      this.allParks = bundle.parks;
      this.hovered = null;
      this.selectedParkId = null;
      this.selectedProv = null;
      this.selectedGw = null;
      this.bloomStackKey = null;
      this.radiusFilter = null; // { lat, lon, km }
      this.drawMode = false;
      this.swipeSplit = 0.5;
      this.animPhase = 0;
      this.hitTargets = [];
      this.destroyed = false;

      this._bindEvents();
      this._resize();
      this._startAnimLoop();
    }

    destroy() {
      this.destroyed = true;
      if (this._raf) cancelAnimationFrame(this._raf);
      if (this._ro) this._ro.disconnect();
    }

    _resize() {
      const rect = this.stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = Math.max(200, rect.width);
      this.h = Math.max(200, rect.height);
      this.canvas.width = Math.round(this.w * dpr);
      this.canvas.height = Math.round(this.h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.render();
    }

    _baseScale() {
      const yMin = mercY(VN_BOUNDS.minLat);
      const yMax = mercY(VN_BOUNDS.maxLat);
      const sx = (this.w * 0.78) / ((VN_BOUNDS.maxLon - VN_BOUNDS.minLon) * (Math.PI / 180));
      const sy = (this.h * 0.88) / (yMax - yMin);
      return Math.min(sx, sy);
    }

    project(lon, lat) {
      const scale = this._baseScale() * this.cam.zoom;
      const x = this.w / 2 + ((lon - this.cam.lon) * Math.PI / 180) * scale;
      const y = this.h / 2 - (mercY(lat) - mercY(this.cam.lat)) * scale;
      return [x, y];
    }

    unproject(x, y) {
      const scale = this._baseScale() * this.cam.zoom;
      const lon = this.cam.lon + ((x - this.w / 2) / scale) * (180 / Math.PI);
      const my = mercY(this.cam.lat) - (y - this.h / 2) / scale;
      const lat = (2 * Math.atan(Math.exp(my)) - Math.PI / 2) * (180 / Math.PI);
      return [lon, lat];
    }

    getBBox() {
      const [w, n] = this.unproject(0, 0);
      const [e, s] = this.unproject(this.w, this.h);
      return { w, s, e, n };
    }

    fitVietnam() {
      this.cam = { lon: 106.0, lat: 16.0, zoom: 1.0 };
      this.bloomStackKey = null;
      this.render();
      if (this.cb.onViewportChange) this.cb.onViewportChange(this.getBBox());
    }

    flyTo(lat, lon, zoom = 3.2) {
      this.cam = { lat, lon, zoom: Math.max(1, Math.min(14, zoom)) };
      this.render();
      if (this.cb.onViewportChange) this.cb.onViewportChange(this.getBBox());
    }

    setState(opts) {
      if (opts.cfg) this.cfg = opts.cfg;
      if (opts.parks) this.parks = opts.parks;
      if (opts.selectedParkId !== undefined) this.selectedParkId = opts.selectedParkId;
      if (opts.selectedProv !== undefined) this.selectedProv = opts.selectedProv;
      if (opts.selectedGw !== undefined) this.selectedGw = opts.selectedGw;
      if (opts.hoveredParkId !== undefined) this.externalHoverId = opts.hoveredParkId;
      if (opts.radiusFilter !== undefined) this.radiusFilter = opts.radiusFilter;
      if (opts.drawMode !== undefined) {
        this.drawMode = opts.drawMode;
        this.canvas.classList.toggle("draw-cursor", this.drawMode);
      }
      this._renderControls();
      this._renderLegend();
      this._syncSwipeHandle();
      this.render();
    }

    _renderControls() {
      const showDraw = !!this.cfg.enableRadiusDraw;
      this.controlsEl.innerHTML = `
        <button class="map-ctrl-btn" data-act="zin" title="Zoom in">+</button>
        <button class="map-ctrl-btn" data-act="zout" title="Zoom out">−</button>
        <button class="map-ctrl-btn" data-act="reset" title="Reset Vietnam view">⌂</button>
        ${showDraw ? `<button class="map-ctrl-btn ${this.drawMode ? "active" : ""}" data-act="draw" title="Draw radius filter (drag on map)">◎</button>` : ""}
      `;
      this.controlsEl.querySelectorAll("button").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const act = b.dataset.act;
          if (act === "zin") this.cam.zoom = Math.min(14, this.cam.zoom * 1.45);
          if (act === "zout") this.cam.zoom = Math.max(0.85, this.cam.zoom / 1.45);
          if (act === "reset") {
            this.fitVietnam();
            return;
          }
          if (act === "draw") {
            this.drawMode = !this.drawMode;
            this.canvas.classList.toggle("draw-cursor", this.drawMode);
            b.classList.toggle("active", this.drawMode);
            return;
          }
          this.render();
          if (this.cb.onViewportChange) this.cb.onViewportChange(this.getBBox());
        };
      });
    }

    _renderLegend() {
      if (!this.cfg.legend) {
        this.legendEl.classList.add("hidden");
        return;
      }
      const lg = this.cfg.legend;
      this.legendEl.classList.remove("hidden");
      this.legendEl.innerHTML = `
        <div style="font-weight:600;margin-bottom:2px;">${lg.title}</div>
        <div class="legend-ramp" style="background:${lg.gradient}"></div>
        <div class="legend-ticks"><span>${lg.min}</span><span>${lg.mid || ""}</span><span>${lg.max}</span></div>
        ${lg.note ? `<div style="margin-top:4px;font-size:10px;opacity:0.78;">${lg.note}</div>` : ""}
      `;
    }

    _syncSwipeHandle() {
      let handle = this.stage.querySelector(".swipe-handle");
      let tagL = this.stage.querySelector(".swipe-tag.left");
      let tagR = this.stage.querySelector(".swipe-tag.right");
      if (!this.cfg.swipeCompare) {
        if (handle) handle.remove();
        if (tagL) tagL.remove();
        if (tagR) tagR.remove();
        return;
      }
      if (!handle) {
        handle = document.createElement("div");
        handle.className = "swipe-handle";
        handle.innerHTML = `<div class="swipe-knob">⇄</div>`;
        this.stage.appendChild(handle);
        tagL = document.createElement("div");
        tagL.className = "swipe-tag left";
        tagL.textContent = "All Parks (811)";
        this.stage.appendChild(tagL);
        tagR = document.createElement("div");
        tagR.className = "swipe-tag right";
        tagR.textContent = "Branded / Active Only";
        this.stage.appendChild(tagR);

        const onMove = (ev) => {
          const rect = this.stage.getBoundingClientRect();
          const cx = ev.touches ? ev.touches[0].clientX : ev.clientX;
          this.swipeSplit = Math.max(0.12, Math.min(0.88, (cx - rect.left) / rect.width));
          handle.style.left = `${this.swipeSplit * 100}%`;
          this.render();
        };
        const stop = () => {
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", stop);
          window.removeEventListener("touchmove", onMove);
          window.removeEventListener("touchend", stop);
        };
        const start = (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", stop);
          window.addEventListener("touchmove", onMove, { passive: false });
          window.addEventListener("touchend", stop);
        };
        handle.addEventListener("mousedown", start);
        handle.addEventListener("touchstart", start, { passive: false });
      }
      handle.style.left = `${this.swipeSplit * 100}%`;
    }

    _startAnimLoop() {
      const tick = () => {
        if (this.destroyed) return;
        if (this.cfg.corridors) {
          this.animPhase = (this.animPhase + 0.012) % 1;
          this.render();
        }
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
    }

    _bindEvents() {
      this._ro = new ResizeObserver(() => this._resize());
      this._ro.observe(this.stage);

      let dragging = false;
      let moved = false;
      let startX = 0, startY = 0;
      let startCam = null;
      let drawOrigin = null;

      this.canvas.addEventListener("mousedown", (e) => {
        const rect = this.canvas.getBoundingClientRect();
        startX = e.clientX - rect.left;
        startY = e.clientY - rect.top;
        moved = false;
        if (this.drawMode) {
          const [lon, lat] = this.unproject(startX, startY);
          drawOrigin = { lat, lon };
          dragging = true;
          return;
        }
        dragging = true;
        startCam = { ...this.cam };
      });

      window.addEventListener("mousemove", (e) => {
        if (this.destroyed) return;
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        if (dragging) {
          if (Math.hypot(mx - startX, my - startY) > 3) moved = true;
          if (this.drawMode && drawOrigin) {
            const [lon2, lat2] = this.unproject(mx, my);
            const km = Math.max(15, Math.round(haversineKm(drawOrigin.lat, drawOrigin.lon, lat2, lon2)));
            this.radiusFilter = { lat: drawOrigin.lat, lon: drawOrigin.lon, km };
            this.render();
            return;
          }
          if (startCam) {
            const scale = this._baseScale() * startCam.zoom;
            const dLon = ((mx - startX) / scale) * (180 / Math.PI);
            const newMy = mercY(startCam.lat) + (my - startY) / scale;
            const newLat = (2 * Math.atan(Math.exp(newMy)) - Math.PI / 2) * (180 / Math.PI);
            this.cam.lon = startCam.lon - dLon;
            this.cam.lat = Math.max(7.5, Math.min(24.5, newLat));
            this.render();
          }
          return;
        }
        if (mx >= 0 && my >= 0 && mx <= this.w && my <= this.h) {
          this._handleHover(mx, my);
        }
      });

      window.addEventListener("mouseup", (e) => {
        if (this.destroyed || !dragging) return;
        dragging = false;
        if (this.drawMode && drawOrigin) {
          this.drawMode = false;
          this.canvas.classList.remove("draw-cursor");
          drawOrigin = null;
          this._renderControls();
          if (this.cb.onRadiusFilter) this.cb.onRadiusFilter(this.radiusFilter);
          return;
        }
        if (moved) {
          if (this.cb.onViewportChange) this.cb.onViewportChange(this.getBBox());
        } else {
          const rect = this.canvas.getBoundingClientRect();
          this._handleClick(e.clientX - rect.left, e.clientY - rect.top);
        }
      });

      this.canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.18 : 0.85;
        this.cam.zoom = Math.max(0.85, Math.min(14, this.cam.zoom * factor));
        this.render();
        if (this._wheelTimer) clearTimeout(this._wheelTimer);
        this._wheelTimer = setTimeout(() => {
          if (this.cb.onViewportChange) this.cb.onViewportChange(this.getBBox());
        }, 160);
      }, { passive: false });

      this.canvas.addEventListener("mouseleave", () => {
        this.tooltip.classList.add("hidden");
        if (this.hovered) {
          this.hovered = null;
          if (this.cb.onHover) this.cb.onHover(null);
          this.render();
        }
      });
    }

    _hitTest(mx, my) {
      for (let i = this.hitTargets.length - 1; i >= 0; i--) {
        const t = this.hitTargets[i];
        if (t.shape === "rect") {
          if (mx >= t.x && mx <= t.x + t.w && my >= t.y && my <= t.y + t.h) return t;
        } else if (Math.hypot(mx - t.x, my - t.y) <= t.r + 3) {
          return t;
        }
      }
      // Fallback: check province polygon
      const [lon, lat] = this.unproject(mx, my);
      for (const feat of this.geo.features) {
        if (this._pointInGeom(lon, lat, feat.geometry)) {
          return { type: "province", feat, label: feat.properties.name };
        }
      }
      return null;
    }

    _pointInGeom(lon, lat, geom) {
      const inRing = (ring) => {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const xi = ring[i][0], yi = ring[i][1];
          const xj = ring[j][0], yj = ring[j][1];
          if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi) {
            inside = !inside;
          }
        }
        return inside;
      };
      if (geom.type === "Polygon") return inRing(geom.coordinates[0]);
      if (geom.type === "MultiPolygon") return geom.coordinates.some((p) => inRing(p[0]));
      return false;
    }

    _handleHover(mx, my) {
      const hit = this._hitTest(mx, my);
      const prevKey = this.hovered ? `${this.hovered.type}:${this.hovered.id || this.hovered.label}` : "";
      const nextKey = hit ? `${hit.type}:${hit.id || hit.label}` : "";
      if (prevKey !== nextKey) {
        this.hovered = hit;
        if (this.cb.onHover) this.cb.onHover(hit);
        this.render();
      }
      if (hit && hit.tooltip) {
        this.tooltip.innerHTML = hit.tooltip;
        this.tooltip.classList.remove("hidden");
        const tx = Math.min(this.w - 230, mx + 14);
        const ty = Math.max(10, my - 12);
        this.tooltip.style.left = `${tx}px`;
        this.tooltip.style.top = `${ty}px`;
      } else if (hit && hit.type === "province") {
        const pr = hit.feat.properties;
        this.tooltip.innerHTML = `<strong>${pr.name}</strong><br>${pr.parks} parks · ${Math.round(pr.ha).toLocaleString()} ha<br>Avg occ: ${pr.occ != null ? pr.occ + "%" : "n/a"} · Branded: ${pr.branded}`;
        this.tooltip.classList.remove("hidden");
        this.tooltip.style.left = `${Math.min(this.w - 220, mx + 14)}px`;
        this.tooltip.style.top = `${Math.max(10, my - 12)}px`;
      } else {
        this.tooltip.classList.add("hidden");
      }
    }

    _handleClick(mx, my) {
      const hit = this._hitTest(mx, my);
      if (!hit) {
        this.bloomStackKey = null;
        this.render();
        return;
      }
      if (hit.type === "stack" && this.cfg.enableBloom) {
        this.bloomStackKey = this.bloomStackKey === hit.id ? null : hit.id;
        this.render();
        return;
      }
      if (hit.type === "hex") {
        this.flyTo(hit.hex.lat, hit.hex.lon, Math.max(this.cam.zoom * 1.8, 3.0));
        if (this.cb.onHexClick) this.cb.onHexClick(hit.hex);
        return;
      }
      if (this.cb.onClick) this.cb.onClick(hit);
    }

    render() {
      const ctx = this.ctx;
      if (!ctx || !this.w) return;
      const dark = !!this.cfg.dark;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.fillStyle = dark ? "#08101d" : "#e8eff6";
      ctx.fillRect(0, 0, this.w, this.h);

      this.hitTargets = [];
      if (this.cfg.swipeCompare) {
        const splitX = Math.round(this.w * this.swipeSplit);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, this.h);
        ctx.clip();
        this._renderScene(this.allParks, dark, false);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, 0, this.w - splitX, this.h);
        ctx.clip();
        const rightParks = this.allParks.filter((p) => p.bc > 0 || p.pipe === "Active" || p.pipe === "Prospect");
        this._renderScene(rightParks, dark, true);
        ctx.restore();
      } else {
        this._renderScene(this.parks, dark, false);
      }
    }

    _renderScene(parks, dark, isSwipeRight) {
      const ctx = this.ctx;
      const metric = this.cfg.choroplethMetric || "parks";
      const provStats = {};
      for (const p of parks) {
        const s = (provStats[p.prov34] ||= { parks: 0, ha: 0, occSum: 0, occN: 0, branded: 0, evn: 0 });
        s.parks++;
        s.ha += p.ha || 0;
        if (p.occ != null) { s.occSum += p.occ; s.occN++; }
        if (p.bc > 0) s.branded++;
        if (p.pwr === "EVN") s.evn++;
      }

      const metricVal = (st) => {
        if (!st || !st.parks) return 0;
        if (metric === "ha") return st.ha;
        if (metric === "occ") return st.occN ? st.occSum / st.occN : 0;
        if (metric === "branded") return st.branded;
        if (metric === "evn_share") return (st.evn / st.parks) * 100;
        return st.parks;
      };
      const maxVal = Math.max(1, ...Object.values(provStats).map(metricVal));
      const ramp = isSwipeRight ? RAMPS.amberDark : dark ? (metric === "occ" ? RAMPS.occDark : RAMPS.tealDark) : RAMPS.teal;
      const hoveredProv = this.hovered && this.hovered.type === "province" ? this.hovered.label : null;

      // 1. Province polygons
      for (const feat of this.geo.features) {
        const name = feat.properties.name;
        const st = provStats[name];
        const val = metricVal(st);
        const isSel = this.selectedProv === name;
        const isHov = hoveredProv === name;
        const dimOther = this.cfg.hoverDim && hoveredProv && !isHov;

        let fill = dark ? "#121f36" : "#f8fafc";
        if (this.cfg.choropleth) {
          fill = val > 0 ? lerpColor(ramp, Math.pow(val / maxVal, 0.7)) : dark ? "#0e182a" : "#f1f5f9";
        }
        ctx.save();
        if (dimOther) ctx.globalAlpha = 0.35;
        ctx.beginPath();
        const polys = feat.geometry.type === "Polygon" ? [feat.geometry.coordinates] : feat.geometry.coordinates;
        for (const poly of polys) {
          for (const ring of poly) {
            ring.forEach(([lon, lat], idx) => {
              const [x, y] = this.project(lon, lat);
              if (idx === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
          }
        }
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = isSel ? "#f59e0b" : isHov ? "#14b8a6" : dark ? "rgba(148,163,184,0.28)" : "rgba(100,116,139,0.35)";
        ctx.lineWidth = isSel ? 2.2 : isHov ? 1.6 : 0.8;
        ctx.stroke();
        ctx.restore();
      }

      // 2. Hexbin aggregation layer (Felt / Uber H3 style)
      if (this.cfg.encoding === "hexes") {
        this._drawHexes(parks, dark, isSwipeRight);
      }

      // 3. Corridor flow arcs & gateways (Electricity Maps / Flexport Atlas)
      if (this.cfg.corridors) {
        this._drawCorridors(parks, dark);
      }

      // 4. Spatial encoding: Bubbles, Two-Tier Pills, or Sunflower Bloom Stacks
      if (this.cfg.encoding === "bubbles") {
        this._drawProvinceBubbles(parks, dark);
      } else if (this.cfg.encoding === "pills") {
        this._drawTwoTierPills(parks, dark);
      } else if (this.cfg.encoding === "bloom" || (this.cfg.encoding === "hexes" && this.cam.zoom >= 2.2)) {
        this._drawStacksAndBloom(parks, dark);
      }

      // 5. Draw-radius circle overlay
      if (this.radiusFilter) {
        const [cx, cy] = this.project(this.radiusFilter.lon, this.radiusFilter.lat);
        const [ex] = this.project(this.radiusFilter.lon + this.radiusFilter.km / 111.0, this.radiusFilter.lat);
        const rPx = Math.max(10, Math.abs(ex - cx));
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(15, 118, 110, 0.14)";
        ctx.fill();
        ctx.strokeStyle = "#0f766e";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawHexes(parks, dark, isSwipeRight) {
      const ctx = this.ctx;
      const byHex = {};
      for (const p of parks) (byHex[p.hx] ||= []).push(p);
      const maxN = Math.max(1, ...Object.values(byHex).map((a) => a.length));
      const sizeDeg = 0.42;

      for (const hx of this.bundle.hexes) {
        const members = byHex[hx.id];
        if (!members || !members.length) continue;
        const [cx, cy] = this.project(hx.lon, hx.lat);
        const [rx] = this.project(hx.lon + sizeDeg / Math.cos((16 * Math.PI) / 180), hx.lat);
        const rPx = Math.max(8, Math.abs(rx - cx) * 0.92);
        const t = Math.pow(members.length / maxN, 0.65);

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i;
          const vx = cx + rPx * Math.cos(ang);
          const vy = cy + rPx * Math.sin(ang);
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fillStyle = lerpColor(isSwipeRight ? RAMPS.amberDark : dark ? RAMPS.tealDark : RAMPS.teal, t);
        ctx.globalAlpha = 0.85;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = dark ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.2)";
        ctx.lineWidth = 1;
        ctx.stroke();

        if (rPx >= 11) {
          ctx.fillStyle = t > 0.45 ? "#ffffff" : "#0f172a";
          ctx.font = "600 10px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(members.length), cx, cy);
        }

        const ha = Math.round(members.reduce((a, b) => a + (b.ha || 0), 0));
        this.hitTargets.push({
          type: "hex",
          id: hx.id,
          hex: hx,
          x: cx,
          y: cy,
          r: rPx,
          tooltip: `<strong>Hexbin (${hx.provs.join(", ")})</strong><br>${members.length} parks · ${ha.toLocaleString()} ha<br>Click to zoom &amp; bloom`,
        });
      }
    }

    _drawProvinceBubbles(parks, dark) {
      const ctx = this.ctx;
      const byStack = {};
      for (const p of parks) (byStack[p.sk] ||= []).push(p);

      for (const [sk, list] of Object.entries(byStack)) {
        const p0 = list[0];
        const [x, y] = this.project(p0.lon, p0.lat);
        const totalHa = Math.round(list.reduce((a, b) => a + (b.ha || 0), 0));
        const r = Math.max(6, Math.min(26, 4 + Math.sqrt(list.length) * 3.1));
        const isSel = list.some((m) => m.id === this.selectedParkId) || this.selectedProv === p0.prov34;
        const isHov = list.some((m) => m.id === this.externalHoverId);

        ctx.beginPath();
        ctx.arc(x, y, isHov ? r + 3 : r, 0, Math.PI * 2);
        ctx.fillStyle = isSel || isHov ? "#f59e0b" : "rgba(15, 118, 110, 0.82)";
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = isHov ? 2.4 : 1.4;
        ctx.stroke();

        if (r >= 9) {
          ctx.fillStyle = "#ffffff";
          ctx.font = "600 10px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(list.length), x, y);
        }

        this.hitTargets.push({
          type: "stack",
          id: sk,
          parks: list,
          prov34: p0.prov34,
          x,
          y,
          r,
          tooltip: `<strong>${p0.prov}</strong> (${list.length} parks)<br>${totalHa.toLocaleString()} ha total · ${p0.prec === "pc" ? "province-centroid stack" : "exact"}`,
        });
      }
    }

    _drawTwoTierPills(parks, dark) {
      const ctx = this.ctx;
      // Group by coordinate stack so stacked province-centroids become clean diversified pills
      const byStack = {};
      for (const p of parks) (byStack[p.sk] ||= []).push(p);
      const stacks = Object.entries(byStack)
        .map(([sk, list]) => ({
          sk,
          list,
          top: list[0],
          score: list.reduce((a, b) => a + b.bc * 15 + (b.ha || 0) * 0.04, 0) + list.length * 4,
          ha: Math.round(list.reduce((a, b) => a + (b.ha || 0), 0)),
        }))
        .sort((a, b) => b.score - a.score);

      const placed = [];
      let pillCount = 0;
      const maxPills = 24;

      for (const s of stacks) {
        const [x, y] = this.project(s.top.lon, s.top.lat);
        const isSel = s.list.some((m) => m.id === this.selectedParkId || m.id === this.externalHoverId);
        const label = s.list.length > 1 ? `${s.list.length}p · ${s.ha >= 1000 ? (s.ha / 1000).toFixed(1) + "k ha" : s.ha + "ha"}` : `${s.top.ha ? Math.round(s.top.ha) + "ha" : s.top.id}`;
        const pw = Math.max(46, label.length * 6.4 + 14);
        const ph = 22;
        const collides = placed.some((b) => Math.abs(b.x - x) < (b.w + pw) / 2 + 4 && Math.abs(b.y - y) < ph + 4);

        if ((isSel || (!collides && pillCount < maxPills))) {
          pillCount++;
          placed.push({ x, y, w: pw, h: ph });
          const rx = x - pw / 2;
          const ry = y - ph / 2;

          ctx.save();
          ctx.beginPath();
          ctx.roundRect(rx, ry, pw, ph, 11);
          ctx.fillStyle = isSel ? "#111827" : "#ffffff";
          ctx.shadowColor = "rgba(15,23,42,0.18)";
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = isSel ? "#f59e0b" : "#cbd5e1";
          ctx.lineWidth = isSel ? 2 : 1.2;
          ctx.stroke();

          ctx.fillStyle = isSel ? "#ffffff" : "#111827";
          ctx.font = "600 10.5px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, x, y + 0.5);
          ctx.restore();

          this.hitTargets.push({
            type: "stack",
            id: s.sk,
            parks: s.list,
            prov34: s.top.prov34,
            shape: "rect",
            x: rx,
            y: ry,
            w: pw,
            h: ph,
            tooltip: `<strong>${s.top.prov}</strong> — Tier-1 Pill<br>${s.list.length} parks · ${s.ha.toLocaleString()} ha<br>Top: ${s.top.name}`,
          });
        } else {
          // Tier 2 mini-pin
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = "#0f766e";
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.2;
          ctx.stroke();

          this.hitTargets.push({
            type: "stack",
            id: s.sk,
            parks: s.list,
            prov34: s.top.prov34,
            x,
            y,
            r: 5,
            tooltip: `<strong>${s.top.prov}</strong> (Tier-2 mini-pin)<br>${s.list.length} parks · Click to promote`,
          });
        }
      }
    }

    _drawStacksAndBloom(parks, dark) {
      const ctx = this.ctx;
      const byStack = {};
      for (const p of parks) (byStack[p.sk] ||= []).push(p);

      for (const [sk, list] of Object.entries(byStack)) {
        const p0 = list[0];
        const [cx, cy] = this.project(p0.lon, p0.lat);
        const isBloomed = this.bloomStackKey === sk;

        if (isBloomed && list.length > 1) {
          const cap = Math.min(list.length, 48);
          for (let i = 0; i < cap; i++) {
            const m = list[i];
            const ang = i * (137.508 * Math.PI / 180);
            const dist = 18 + 9.5 * Math.sqrt(i + 1);
            const bx = cx + Math.cos(ang) * dist;
            const by = cy + Math.sin(ang) * dist;
            const isSel = m.id === this.selectedParkId || m.id === this.externalHoverId;

            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(bx, by);
            ctx.strokeStyle = dark ? "rgba(148,163,184,0.35)" : "rgba(15,23,42,0.22)";
            ctx.lineWidth = 0.7;
            ctx.stroke();

            const pr = isSel ? 7 : Math.max(4, Math.min(7.5, 3 + Math.sqrt(m.ha || 80) * 0.14));
            ctx.beginPath();
            ctx.arc(bx, by, pr, 0, Math.PI * 2);
            ctx.fillStyle = isSel ? "#f59e0b" : m.bc > 0 ? "#0d9488" : "#3b82f6";
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.2;
            ctx.stroke();

            this.hitTargets.push({
              type: "park",
              id: m.id,
              park: m,
              x: bx,
              y: by,
              r: pr + 1,
              tooltip: `<strong>${m.name}</strong><br>${m.prov} · ${m.ha ? m.ha + " ha" : "n/a"} · Occ ${m.occ != null ? m.occ + "%" : "n/a"}<br>${m.brands ? "Brands: " + m.brands : m.own}`,
            });
          }
        }

        const r = Math.max(6, Math.min(18, 5 + Math.sqrt(list.length) * 1.9));
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = isBloomed ? "#f59e0b" : dark ? "#14b8a6" : "#0f172a";
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = isBloomed ? "#111827" : "#ffffff";
        ctx.font = "600 9.5px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(list.length), cx, cy);

        this.hitTargets.push({
          type: "stack",
          id: sk,
          parks: list,
          prov34: p0.prov34,
          x: cx,
          y: cy,
          r,
          tooltip: `<strong>${p0.prov} stack (${list.length} parks)</strong><br>Click to ${isBloomed ? "collapse" : "bloom sunflower spiral"}`,
        });
      }
    }

    _drawCorridors(parks, dark) {
      const ctx = this.ctx;
      const gwMap = Object.fromEntries(this.bundle.gateways.map((g) => [g.id, g]));
      const provCenters = {};
      for (const f of this.geo.features) {
        if (f.properties.lab) provCenters[f.properties.name] = f.properties.lab;
      }

      // Aggregate province -> gateway flows
      const flows = {};
      for (const p of parks) {
        const key = `${p.prov34}|${p.gw}`;
        const f = (flows[key] ||= { prov: p.prov34, gw: p.gw, count: 0, ha: 0 });
        f.count++;
        f.ha += p.ha || 0;
      }
      const topFlows = Object.values(flows)
        .sort((a, b) => b.count - a.count)
        .filter((f, idx) => idx < 16 || f.prov === this.selectedProv || f.gw === this.selectedGw);

      for (const fl of topFlows) {
        const lab = provCenters[fl.prov];
        const gw = gwMap[fl.gw];
        if (!lab || !gw) continue;
        const [x1, y1] = this.project(lab[0], lab[1]);
        const [x2, y2] = this.project(gw.lon, gw.lat);
        const mx = (x1 + x2) / 2 + (y1 - y2) * 0.16;
        const my = (y1 + y2) / 2 + (x2 - x1) * 0.16;

        const focus =
          (!this.selectedProv && !this.selectedGw) ||
          this.selectedProv === fl.prov ||
          this.selectedGw === fl.gw;

        ctx.save();
        ctx.globalAlpha = focus ? 0.85 : 0.14;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(mx, my, x2, y2);
        ctx.strokeStyle = focus ? (dark ? "#38bdf8" : "#0284c7") : "#64748b";
        ctx.lineWidth = Math.max(1.2, Math.min(5, 0.8 + Math.sqrt(fl.count) * 0.55));
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -this.animPhase * 48;
        ctx.stroke();
        ctx.restore();
      }

      // Draw gateway hubs + catchment halos
      for (const gw of this.bundle.gateways) {
        const [gx, gy] = this.project(gw.lon, gw.lat);
        const isSel = this.selectedGw === gw.id;
        const r = Math.max(6, Math.min(13, 5 + Math.sqrt(gw.parks) * 0.55));

        if (this.cfg.showHalos) {
          ctx.beginPath();
          ctx.arc(gx, gy, r + 9, 0, Math.PI * 2);
          ctx.fillStyle = isSel ? "rgba(245,158,11,0.28)" : "rgba(56,189,248,0.16)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? "#f59e0b" : gw.type === "seaport" ? "#0284c7" : "#a855f7";
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = dark ? "#f8fafc" : "#0f172a";
        ctx.font = "700 10px 'JetBrains Mono', monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(gw.id, gx + r + 5, gy);

        this.hitTargets.push({
          type: "gateway",
          id: gw.id,
          gateway: gw,
          x: gx,
          y: gy,
          r: r + 3,
          tooltip: `<strong>${gw.name}</strong> (${gw.type})<br>${gw.parks} parks in catchment · ${Math.round(gw.ha).toLocaleString()} ha`,
        });
      }
    }
  }

  global.VidaMapEngine = VidaMapEngine;
  global.vidaHaversineKm = haversineKm;
})(window);
