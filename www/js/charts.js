(function (root) {
  'use strict';

  function renderDualRingSvg({ intakeKcal, budgetKcal, burnKcal, burnGoalKcal }) {
    const budget = Math.max(1, Number(budgetKcal) || 1800);
    const burnGoal = Math.max(1, Number(burnGoalKcal) || 250);
    const intakePct = Math.min(1, Math.max(0, (Number(intakeKcal) || 0) / budget));
    const burnPct = Math.min(1, Math.max(0, (Number(burnKcal) || 0) / burnGoal));
    const overBudget = (Number(intakeKcal) || 0) > budget;
    const remain = budget - (Number(intakeKcal) || 0);

    const rOuter = 54;
    const cOuter = 2 * Math.PI * rOuter;
    const offsetOuter = cOuter * (1 - intakePct);

    const rInner = 39;
    const cInner = 2 * Math.PI * rInner;
    const offsetInner = cInner * (1 - burnPct);

    const outerColor = overBudget ? '#FF9500' : '#34C759';
    const outerTrack = overBudget ? '#FFF3E0' : '#E8F8EC';

    return `
      <div class="ring-container">
        <svg viewBox="0 0 136 136" class="dual-ring-svg">
          <circle cx="68" cy="68" r="${rOuter}" fill="none" stroke="${outerTrack}" stroke-width="11" />
          <circle cx="68" cy="68" r="${rOuter}" fill="none" stroke="${outerColor}" stroke-width="11" stroke-linecap="round"
            stroke-dasharray="${cOuter.toFixed(1)}" stroke-dashoffset="${offsetOuter.toFixed(1)}" />
          <circle cx="68" cy="68" r="${rInner}" fill="none" stroke="#FFEBEB" stroke-width="9.5" />
          <circle cx="68" cy="68" r="${rInner}" fill="none" stroke="#FF3B30" stroke-width="9.5" stroke-linecap="round"
            stroke-dasharray="${cInner.toFixed(1)}" stroke-dashoffset="${offsetInner.toFixed(1)}" />
        </svg>
        <div class="ring-center-label">
          <div class="ring-main-num ${overBudget ? 'text-warn' : ''}">${remain >= 0 ? remain : '+' + Math.abs(remain)}</div>
          <div class="ring-sub-txt">${remain >= 0 ? '剩余 kcal' : '已超 kcal'}</div>
        </div>
      </div>
    `;
  }

  function renderWeightTrendSvg(series, targetWeightKg) {
    const valid = (series || []).filter((s) => s.rawWeight != null || s.ma7 != null);
    if (valid.length === 0) {
      return '<div class="empty-chart-hint">暂无体重记录，去「今日」记录晨起体重后自动生成 7 日均线</div>';
    }
    const vals = [];
    for (const s of series) {
      if (s.rawWeight != null) vals.push(s.rawWeight);
      if (s.ma7 != null) vals.push(s.ma7);
    }
    const minVal = Math.floor((Math.min(...vals) - 0.5) * 2) / 2;
    const maxVal = Math.ceil((Math.max(...vals) + 0.5) * 2) / 2;
    const span = Math.max(1, maxVal - minVal);

    const W = 320;
    const H = 148;
    const padL = 36;
    const padR = 12;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = Math.max(1, series.length - 1);

    const xOf = (idx) => padL + (series.length === 1 ? plotW / 2 : (idx / n) * plotW);
    const yOf = (val) => padT + ((maxVal - val) / span) * plotH;

    const rawPts = [];
    const maPts = [];
    series.forEach((s, idx) => {
      if (s.rawWeight != null) rawPts.push({ x: xOf(idx), y: yOf(s.rawWeight), v: s.rawWeight });
      if (s.ma7 != null) maPts.push({ x: xOf(idx), y: yOf(s.ma7), v: s.ma7 });
    });

    const rawPolyline = rawPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const maPath = maPts.length > 0
      ? maPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
      : '';
    const areaPath = maPts.length > 1
      ? `${maPath} L${maPts[maPts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${maPts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';

    const yTicks = [maxVal, Number(((maxVal + minVal) / 2).toFixed(1)), minVal];
    const xIndexes = series.length <= 4
      ? series.map((_, i) => i)
      : [0, Math.floor(series.length / 3), Math.floor((series.length * 2) / 3), series.length - 1];

    const lastMa = maPts[maPts.length - 1];
    const showTargetLine = targetWeightKg != null && targetWeightKg >= minVal && targetWeightKg <= maxVal;

    return `
      <svg viewBox="0 0 ${W} ${H}" class="trend-svg">
        <defs>
          <linearGradient id="weightMaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#34C759" stop-opacity="0.22" />
            <stop offset="100%" stop-color="#34C759" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${yTicks.map((tv) => {
          const y = yOf(tv).toFixed(1);
          return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EFEFF4" stroke-width="1" />
            <text x="2" y="${(Number(y) + 3.5).toFixed(1)}" fill="#8E8E93" font-size="10">${tv.toFixed(1)}</text>`;
        }).join('')}
        ${showTargetLine ? `<line x1="${padL}" y1="${yOf(targetWeightKg).toFixed(1)}" x2="${W - padR}" y2="${yOf(targetWeightKg).toFixed(1)}" stroke="#007AFF" stroke-dasharray="4 3" stroke-width="1.2" />` : ''}
        ${rawPts.length > 1 ? `<polyline fill="none" stroke="#C7C7CC" stroke-width="1.4" stroke-dasharray="3 3" points="${rawPolyline}" />` : ''}
        ${rawPts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.4" fill="#AEAEB2" />`).join('')}
        ${areaPath ? `<path d="${areaPath}" fill="url(#weightMaGrad)" />` : ''}
        ${maPath ? `<path d="${maPath}" fill="none" stroke="#34C759" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${lastMa ? `<circle cx="${lastMa.x.toFixed(1)}" cy="${lastMa.y.toFixed(1)}" r="4.5" fill="#34C759" stroke="#FFFFFF" stroke-width="2" />` : ''}
        ${xIndexes.map((idx) => {
          const lbl = series[idx].date.slice(5).replace('-', '/');
          return `<text x="${xOf(idx).toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#8E8E93" font-size="10">${lbl}</text>`;
        }).join('')}
      </svg>
    `;
  }

  function renderBodyFatTrendSvg(series, targetBodyFatPct) {
    const valid = (series || []).filter((s) => s.bodyFatPct != null);
    if (valid.length === 0) {
      return '<div class="empty-chart-hint">暂无体脂率记录，去「今日」或下方记录体脂率后自动生成趋势图</div>';
    }
    const vals = valid.map((s) => s.bodyFatPct);
    const minVal = Math.max(3, Math.floor((Math.min(...vals) - 0.8) * 2) / 2);
    const maxVal = Math.ceil((Math.max(...vals) + 0.8) * 2) / 2;
    const span = Math.max(1, maxVal - minVal);

    const W = 320;
    const H = 136;
    const padL = 36;
    const padR = 12;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = Math.max(1, series.length - 1);

    const xOf = (idx) => padL + (series.length === 1 ? plotW / 2 : (idx / n) * plotW);
    const yOf = (val) => padT + ((maxVal - val) / span) * plotH;

    const pts = [];
    series.forEach((s, idx) => {
      if (s.bodyFatPct != null) pts.push({ x: xOf(idx), y: yOf(s.bodyFatPct), v: s.bodyFatPct });
    });

    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = pts.length > 1
      ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';
    const yTicks = [maxVal, Number(((maxVal + minVal) / 2).toFixed(1)), minVal];
    const xIndexes = series.length <= 4
      ? series.map((_, i) => i)
      : [0, Math.floor(series.length / 3), Math.floor((series.length * 2) / 3), series.length - 1];
    const lastPt = pts[pts.length - 1];
    const showTarget = targetBodyFatPct != null && targetBodyFatPct >= minVal && targetBodyFatPct <= maxVal;

    return `
      <svg viewBox="0 0 ${W} ${H}" class="trend-svg">
        <defs>
          <linearGradient id="bfTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FF9500" stop-opacity="0.22" />
            <stop offset="100%" stop-color="#FF9500" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${yTicks.map((tv) => {
          const y = yOf(tv).toFixed(1);
          return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EFEFF4" stroke-width="1" />
            <text x="2" y="${(Number(y) + 3.5).toFixed(1)}" fill="#8E8E93" font-size="10">${tv.toFixed(1)}%</text>`;
        }).join('')}
        ${showTarget ? `<line x1="${padL}" y1="${yOf(targetBodyFatPct).toFixed(1)}" x2="${W - padR}" y2="${yOf(targetBodyFatPct).toFixed(1)}" stroke="#007AFF" stroke-dasharray="4 3" stroke-width="1.2" />` : ''}
        ${areaPath ? `<path d="${areaPath}" fill="url(#bfTrendGrad)" />` : ''}
        ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="#FF9500" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#FF9500" />`).join('')}
        ${lastPt ? `<circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="4.6" fill="#FF9500" stroke="#FFFFFF" stroke-width="2" />` : ''}
        ${xIndexes.map((idx) => {
          const lbl = series[idx].date.slice(5).replace('-', '/');
          return `<text x="${xOf(idx).toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#8E8E93" font-size="10">${lbl}</text>`;
        }).join('')}
      </svg>
    `;
  }

  function renderCalorieBarSvg(dailyItems, budgetKcal) {
    if (!dailyItems || dailyItems.length === 0) {
      return '<div class="empty-chart-hint">暂无饮食与消耗记录</div>';
    }
    const W = 320;
    const H = 136;
    const padL = 34;
    const padR = 10;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxKcal = Math.max(budgetKcal * 1.25, ...dailyItems.map((d) => Math.max(d.intakeKcal, d.totalExpenditure || 0)), 1800);
    const barSlot = plotW / dailyItems.length;
    const barW = Math.max(4, Math.min(16, barSlot * 0.56));
    const yOf = (v) => padT + plotH - (Math.max(0, v) / maxKcal) * plotH;
    const budgetY = yOf(budgetKcal).toFixed(1);

    return `
      <svg viewBox="0 0 ${W} ${H}" class="trend-svg">
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="#EFEFF4" />
        <line x1="${padL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${W - padR}" y2="${(padT + plotH / 2).toFixed(1)}" stroke="#EFEFF4" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#E5E5EA" />
        <text x="2" y="${padT + 4}" fill="#8E8E93" font-size="9.5">${Math.round(maxKcal)}</text>
        <text x="2" y="${(padT + plotH / 2 + 3).toFixed(1)}" fill="#8E8E93" font-size="9.5">${Math.round(maxKcal / 2)}</text>
        <line x1="${padL}" y1="${budgetY}" x2="${W - padR}" y2="${budgetY}" stroke="#007AFF" stroke-width="1.2" stroke-dasharray="4 3" />
        ${dailyItems.map((item, idx) => {
          const cx = padL + idx * barSlot + barSlot / 2;
          const x = (cx - barW / 2).toFixed(1);
          const h = Math.max(2, (item.intakeKcal / maxKcal) * plotH);
          const y = (padT + plotH - h).toFixed(1);
          const over = item.intakeKcal > budgetKcal + 80;
          const fill = item.intakeKcal === 0 ? '#E5E5EA' : (over ? '#FF9500' : '#34C759');
          const showLbl = dailyItems.length <= 7 || idx === 0 || idx === dailyItems.length - 1 || idx === Math.floor(dailyItems.length / 2);
          return `
            <rect x="${x}" y="${y}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${fill}" />
            ${showLbl ? `<text x="${cx.toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#8E8E93" font-size="9.5">${item.date.slice(8)}日</text>` : ''}
          `;
        }).join('')}
      </svg>
    `;
  }

  function renderGpsRouteSvg(routePoints, opts) {
    const o = opts || {};
    const W = o.width || 300;
    const H = o.height || 170;
    const pts = (routePoints || []).map((p) => (Array.isArray(p) ? { lat: p[0], lon: p[1] } : p));

    // Stylized Apple-map-inspired subtle road/grid background
    const bgLayer = `
      <rect width="${W}" height="${H}" fill="#F4F6F4" />
      <path d="M-10,40 Q80,20 150,70 T310,55" fill="none" stroke="#FFFFFF" stroke-width="10" />
      <path d="M40,-10 L110,180" fill="none" stroke="#FFFFFF" stroke-width="7" />
      <path d="M210,-10 Q190,85 245,180" fill="none" stroke="#FFFFFF" stroke-width="8" />
      <path d="M-10,130 Q140,115 310,145" fill="none" stroke="#DCE9F9" stroke-width="12" opacity="0.7" />
      <rect x="18" y="18" width="54" height="36" rx="10" fill="#E3F2E5" opacity="0.85" />
      <rect x="218" y="22" width="62" height="44" rx="12" fill="#E3F2E5" opacity="0.8" />
    `;

    if (pts.length < 2) {
      return `
        <svg viewBox="0 0 ${W} ${H}" class="route-svg">
          ${bgLayer}
          <circle cx="${W / 2}" cy="${H / 2}" r="22" fill="rgba(52,199,89,0.16)" />
          <circle cx="${W / 2}" cy="${H / 2}" r="9" fill="#34C759" stroke="#FFFFFF" stroke-width="3" />
        </svg>
      `;
    }

    const lats = pts.map((p) => p.lat);
    const lons = pts.map((p) => p.lon);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const spanLat = Math.max(0.0005, maxLat - minLat);
    const spanLon = Math.max(0.0005, maxLon - minLon);
    const pad = 26;

    const coords = pts.map((p) => {
      const x = pad + ((p.lon - minLon) / spanLon) * (W - pad * 2);
      const y = (H - pad) - ((p.lat - minLat) / spanLat) * (H - pad * 2);
      return [x, y];
    });
    const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    const start = coords[0];
    const end = coords[coords.length - 1];

    return `
      <svg viewBox="0 0 ${W} ${H}" class="route-svg">
        ${bgLayer}
        <path d="${pathD}" fill="none" stroke="rgba(52,199,89,0.22)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" />
        <path d="${pathD}" fill="none" stroke="#34C759" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="${start[0].toFixed(1)}" cy="${start[1].toFixed(1)}" r="5" fill="#007AFF" stroke="#FFFFFF" stroke-width="2" />
        <circle cx="${end[0].toFixed(1)}" cy="${end[1].toFixed(1)}" r="6" fill="#34C759" stroke="#FFFFFF" stroke-width="2.5" />
      </svg>
    `;
  }

  // openGym-inspired clean front/back minimalist human muscle recovery SVG map
  function renderMuscleMapSvg(muscleMap) {
    const map = muscleMap || {};
    const colorOf = (id) => {
      const st = map[id] ? map[id].status : 'detrained';
      if (st === 'fatigued') return '#FF5E57';
      if (st === 'recovered') return '#34C759';
      return '#D1D1D6';
    };

    return `
      <div class="muscle-map-wrap">
        <svg viewBox="0 0 260 176" class="muscle-svg" aria-label="人体肌群恢复热力图">
          <!-- Front Silhouette -->
          <g transform="translate(22, 8)">
            <text x="42" y="10" text-anchor="middle" fill="#8E8E93" font-size="10" font-weight="600">正面</text>
            <circle cx="42" cy="26" r="9" fill="#E5E5EA" />
            <!-- Shoulders -->
            <ellipse cx="22" cy="45" rx="7" ry="6" fill="${colorOf('shoulders')}" />
            <ellipse cx="62" cy="45" rx="7" ry="6" fill="${colorOf('shoulders')}" />
            <!-- Chest -->
            <rect x="27" y="40" width="14" height="15" rx="5" fill="${colorOf('chest')}" />
            <rect x="43" y="40" width="14" height="15" rx="5" fill="${colorOf('chest')}" />
            <!-- Biceps -->
            <rect x="14" y="52" width="8" height="22" rx="4" fill="${colorOf('biceps')}" />
            <rect x="62" y="52" width="8" height="22" rx="4" fill="${colorOf('biceps')}" />
            <!-- Core -->
            <rect x="31" y="58" width="22" height="28" rx="6" fill="${colorOf('core')}" />
            <!-- Quads -->
            <rect x="26" y="90" width="14" height="36" rx="6" fill="${colorOf('quads')}" />
            <rect x="44" y="90" width="14" height="36" rx="6" fill="${colorOf('quads')}" />
            <!-- Calves front hint -->
            <rect x="28" y="130" width="10" height="26" rx="5" fill="${colorOf('calves')}" opacity="0.65" />
            <rect x="46" y="130" width="10" height="26" rx="5" fill="${colorOf('calves')}" opacity="0.65" />
          </g>

          <!-- Back Silhouette -->
          <g transform="translate(152, 8)">
            <text x="42" y="10" text-anchor="middle" fill="#8E8E93" font-size="10" font-weight="600">背面</text>
            <circle cx="42" cy="26" r="9" fill="#E5E5EA" />
            <!-- Shoulders rear -->
            <ellipse cx="22" cy="45" rx="7" ry="6" fill="${colorOf('shoulders')}" />
            <ellipse cx="62" cy="45" rx="7" ry="6" fill="${colorOf('shoulders')}" />
            <!-- Back -->
            <path d="M26,40 L58,40 L53,74 L31,74 Z" rx="6" fill="${colorOf('back')}" />
            <!-- Triceps -->
            <rect x="14" y="52" width="8" height="22" rx="4" fill="${colorOf('triceps')}" />
            <rect x="62" y="52" width="8" height="22" rx="4" fill="${colorOf('triceps')}" />
            <!-- Glutes -->
            <rect x="26" y="77" width="15" height="18" rx="7" fill="${colorOf('glutes')}" />
            <rect x="43" y="77" width="15" height="18" rx="7" fill="${colorOf('glutes')}" />
            <!-- Hamstrings -->
            <rect x="27" y="98" width="13" height="29" rx="6" fill="${colorOf('hamstrings')}" />
            <rect x="44" y="98" width="13" height="29" rx="6" fill="${colorOf('hamstrings')}" />
            <!-- Calves -->
            <rect x="28" y="131" width="10" height="26" rx="5" fill="${colorOf('calves')}" />
            <rect x="46" y="131" width="10" height="26" rx="5" fill="${colorOf('calves')}" />
          </g>
        </svg>
        <div class="muscle-legend">
          <span><i class="dot dot-fatigued"></i>恢复中 (48h内)</span>
          <span><i class="dot dot-recovered"></i>已恢复可练</span>
          <span><i class="dot dot-detrained"></i>久未刺激</span>
        </div>
      </div>
    `;
  }

  root.FitApp = root.FitApp || {};
  root.FitApp.Charts = {
    renderDualRingSvg,
    renderWeightTrendSvg,
    renderBodyFatTrendSvg,
    renderCalorieBarSvg,
    renderGpsRouteSvg,
    renderMuscleMapSvg
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
