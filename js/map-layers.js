/* VIDA Map UI Lab — Sub-Province Detail, Purposeful Pulse & Corridor Layers */
(function (global) {
  const proto = global.VidaMapEngine && global.VidaMapEngine.prototype;
  if (!proto) return;

  proto._drawSubProvinceContext = function (dark, band) {
    const ctx = this.ctx;
    const bb = this.getBBox();
    const step = band === "sub" ? 0.1 : 0.25;
    ctx.save();
    ctx.strokeStyle = dark ? "rgba(148,163,184,0.08)" : "rgba(15,23,42,0.06)";
    ctx.lineWidth = 1;
    for (let lon = Math.floor(bb.w / step) * step; lon <= bb.e; lon += step) {
      const [x] = this.project(lon, bb.s);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.h);
      ctx.stroke();
    }
    for (let lat = Math.floor(bb.s / step) * step; lat <= bb.n; lat += step) {
      const [, y] = this.project(bb.w, lat);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.w, y);
      ctx.stroke();
    }
    ctx.font = band === "sub" ? "700 12px 'Inter', sans-serif" : "600 10.5px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = dark ? "rgba(226,232,240,0.34)" : "rgba(15,23,42,0.30)";
    for (const feat of this.geo.features) {
      const lab = feat.properties.lab;
      if (!lab) continue;
      const [lx, ly] = this.project(lab[0], lab[1]);
      if (lx < -40 || lx > this.w + 40 || ly < -20 || ly > this.h + 20) continue;
      ctx.fillText(feat.properties.name.toUpperCase(), lx, ly - 16);
    }
    ctx.restore();
  };

  proto._drawSubProvinceParks = function (parks, dark, band, anim) {
    const ctx = this.ctx;
    const byStack = {};
    for (const p of parks) (byStack[p.sk] ||= []).push(p);
    const isSub = band === "sub";
    const labelBoxes = [];

    for (const [, list] of Object.entries(byStack)) {
      const p0 = list[0];
      const [cx, cy] = this.project(p0.lon, p0.lat);
      if (cx < -160 || cx > this.w + 160 || cy < -160 || cy > this.h + 160) continue;

      const cap = isSub ? Math.min(list.length, 36) : Math.min(list.length, 16);
      if (list.length > 1 && p0.prec === "pc") {
        const haloR = (isSub ? 18 : 11) + (isSub ? 10.5 : 6.5) * Math.sqrt(cap);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.fillStyle = dark ? "rgba(20,184,166,0.06)" : "rgba(15,118,110,0.05)";
        ctx.fill();
        ctx.strokeStyle = dark ? "rgba(94,234,212,0.28)" : "rgba(15,118,110,0.25)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < cap; i++) {
        const m = list[i];
        let px = cx, py = cy;
        if (list.length > 1) {
          const ang = i * (137.508 * Math.PI / 180);
          const dist = (isSub ? 14 : 9) + (isSub ? 10.2 : 6.2) * Math.sqrt(i + 0.5);
          px = cx + Math.cos(ang) * dist;
          py = cy + Math.sin(ang) * dist;
        }
        const isSel = m.id === this.selectedParkId || m.id === this.externalHoverId;
        const r = Math.max(isSub ? 5.5 : 4, Math.min(isSub ? 13 : 8.5, (isSub ? 4.2 : 3) + Math.sqrt(m.ha || 80) * (isSub ? 0.22 : 0.14)));

        if (isSub && m.ha) {
          const fpR = Math.max(r + 3, Math.min(28, Math.sqrt(m.ha) * 0.65));
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, fpR, 0, Math.PI * 2);
          ctx.fillStyle = isSel ? "rgba(245,158,11,0.16)" : dark ? "rgba(56,189,248,0.09)" : "rgba(15,118,110,0.09)";
          ctx.fill();
          ctx.strokeStyle = dark ? "rgba(148,163,184,0.22)" : "rgba(15,23,42,0.16)";
          ctx.lineWidth = 0.8;
          ctx.setLineDash([2, 3]);
          ctx.stroke();
          ctx.restore();
        }

        const matchPulse =
          (anim === "pipeline" && (m.pipe === "Active" || m.pipe === "Prospect")) ||
          (anim === "brands" && m.bc > 0) ||
          (anim === "power" && m.pwr === "Park-retailed");
        if (matchPulse) {
          const pr = r + 3 + this.animPhase * 16;
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.strokeStyle = anim === "pipeline" ? "#f59e0b" : anim === "power" ? "#a855f7" : "#14b8a6";
          ctx.globalAlpha = 1 - this.animPhase;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        if (m.prec === "exact") {
          ctx.beginPath();
          ctx.moveTo(px, py - r - 1.5);
          ctx.lineTo(px + r + 1.5, py);
          ctx.lineTo(px, py + r + 1.5);
          ctx.lineTo(px - r - 1.5, py);
          ctx.closePath();
          ctx.fillStyle = isSel ? "#f59e0b" : "#10b981";
        } else {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = isSel ? "#f59e0b" : m.bc > 0 ? "#0d9488" : m.pwr === "Park-retailed" ? "#8b5cf6" : "#3b82f6";
        }
        ctx.fill();
        ctx.strokeStyle = dark ? "#0b1220" : "#ffffff";
        ctx.lineWidth = isSel ? 2.2 : 1.4;
        ctx.stroke();

        if (m.occ != null) {
          ctx.beginPath();
          ctx.arc(px, py, r + 2.6, -Math.PI / 2, -Math.PI / 2 + (m.occ / 100) * Math.PI * 2);
          ctx.strokeStyle = m.occ >= 85 ? "#f59e0b" : "#14b8a6";
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
        ctx.restore();

        if (isSub && (isSel || i < 2 || m.prec === "exact")) {
          const shortName = m.name.replace(/Industrial Park/i, "IP").slice(0, 18);
          const tag = `${shortName} · ${m.ha ? Math.round(m.ha) + "ha" : "—"}`;
          const tw = tag.length * 5.6 + 10;
          const lx = px + r + 5;
          const ly = py - 8;
          const clash = !isSel && labelBoxes.some((b) => Math.abs(b.x - lx) < (b.w + tw) * 0.65 && Math.abs(b.y - ly) < 22);
          if (!clash) {
            labelBoxes.push({ x: lx, y: ly, w: tw });
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(lx, ly, tw, 16, 4);
            ctx.fillStyle = isSel ? "#f59e0b" : dark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)";
            ctx.fill();
            ctx.strokeStyle = dark ? "rgba(148,163,184,0.35)" : "rgba(15,23,42,0.18)";
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.fillStyle = isSel ? "#111827" : dark ? "#f8fafc" : "#0f172a";
            ctx.font = "600 9.5px 'JetBrains Mono', monospace";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(tag, lx + 5, ly + 8.5);
            ctx.restore();
          }
        }

        this.hitTargets.push({
          type: "park",
          id: m.id,
          park: m,
          x: px,
          y: py,
          r: r + 2,
          tooltip: `<strong>${m.name}</strong> (${m.prec === "exact" ? "EXACT GPS" : "PC spread"})<br>${m.prov} · ${m.ha ? m.ha + " ha" : "n/a"} · Occ ${m.occ != null ? m.occ + "%" : "n/a"}<br>${m.pwr}${m.brands ? " · " + m.brands : ""}`,
        });
      }
    }
  };

  proto._drawCountryPulseOverlay = function (parks, dark, anim) {
    const ctx = this.ctx;
    const byStack = {};
    for (const p of parks) {
      const ok =
        (anim === "pipeline" && (p.pipe === "Active" || p.pipe === "Prospect")) ||
        (anim === "brands" && p.bc > 0) ||
        (anim === "power" && p.pwr === "Park-retailed");
      if (ok) (byStack[p.sk] ||= []).push(p);
    }
    const color = anim === "pipeline" ? "#f59e0b" : anim === "power" ? "#a855f7" : "#14b8a6";
    for (const list of Object.values(byStack)) {
      const [x, y] = this.project(list[0].lon, list[0].lat);
      const baseR = Math.max(8, Math.min(22, 6 + Math.sqrt(list.length) * 2.5));
      const r = baseR + this.animPhase * 20;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = (1 - this.animPhase) * 0.85;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }
  };

  proto._drawCorridors = function (parks, dark, animateFlows = true) {
    const ctx = this.ctx;
    const gwMap = Object.fromEntries(this.bundle.gateways.map((g) => [g.id, g]));
    const provCenters = {};
    for (const f of this.geo.features) {
      if (f.properties.lab) provCenters[f.properties.name] = f.properties.lab;
    }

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
      ctx.lineDashOffset = animateFlows ? -this.animPhase * 48 : 0;
      ctx.stroke();
      ctx.restore();
    }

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
  };
})(window);
