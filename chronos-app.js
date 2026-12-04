(function () {
  'use strict';

  const E = window.ChronosEngine;
  const engine = E.createEngine();

  let selectedDateKey = E.formatDateKey(Date.now());
  let selectedYearMonth = E.formatYearMonth(Date.now());
  let analyticsMode = 'month'; // 'month' | 'rolling30'
  let showAll24Hours = false;
  let wakeLockSentinel = null;
  let worker = null;

  // Modals state
  let newCatGroup = 'WORK';
  let newCatEmoji = '📝';
  let newCatColor = '#38bdf8';

  let segModalMode = 'edit'; // 'edit' | 'add'
  let editingSegId = null;
  let modalCatId = 'work_job';

  const pipController = window.ChronosPip.createPipController({
    engine,
    pipCanvas: document.getElementById('pip-canvas'),
    previewCanvas: document.getElementById('preview-canvas'),
    pipVideo: document.getElementById('pip-video'),
    onAction: () => renderAll(),
    onPipStateChange: (isOpen) => {
      const btn = document.getElementById('btn-toggle-pip');
      btn.textContent = isOpen ? '🖼️ ミニ小窓 (PiP) を閉じる' : '🖼️ 時計横ミニ小窓 (PiP) を表示';
      btn.classList.toggle('active', isOpen);
    },
    onNotify: (msg) => showToast(msg)
  });

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function vibrate(ms) {
    if (!engine.getSettings().hapticsEnabled) return;
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (_) {}
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyTheme(theme) {
    document.body.classList.remove('theme-navy', 'theme-oled', 'theme-light');
    document.body.classList.add('theme-' + (theme || 'navy'));
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#f1f5f9' : (theme === 'oled' ? '#000000' : '#070b14'));
    }
  }

  function startWorkerTicker() {
    if (worker) return;
    const src = `
      let id = null;
      self.onmessage = function(e) {
        if (e.data === 'start' && !id) id = setInterval(() => self.postMessage('t'), 200);
        else if (e.data === 'stop' && id) { clearInterval(id); id = null; }
      };
    `;
    const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    worker = new Worker(url);
    worker.onmessage = () => renderLive();
    worker.postMessage('start');
  }

  function renderLive() {
    const now = Date.now();
    const snap = engine.getSnapshot(now);
    const todayKey = E.formatDateKey(now);
    const todaySummary = engine.computeDailySummary(todayKey, now);
    const settings = engine.getSettings();

    // Topbar goal badge
    const goalH = Math.floor((settings.dailyGoalMinutes || 360) / 60);
    const goalM = (settings.dailyGoalMinutes || 360) % 60;
    document.getElementById('topbar-goal-badge').textContent =
      `目標 ${goalH}h${goalM < 10 ? '0' + goalM : goalM}m (${todaySummary.goalProgressPercent}%)`;

    // Top 4 live cards
    document.getElementById('val-today-work').textContent = E.formatDurationHms(todaySummary.totalWorkMs, false);
    document.getElementById('val-goal-pct').textContent = `${todaySummary.goalProgressPercent}%`;
    document.getElementById('bar-goal-fill').style.width = `${Math.min(100, todaySummary.goalProgressPercent)}%`;

    document.getElementById('val-work-streak').textContent = E.formatDurationHms(snap.continuousWorkElapsedMs, false);
    document.getElementById('val-today-break').textContent = E.formatDurationHms(todaySummary.totalBreakMs, false);
    document.getElementById('val-work-ratio').textContent = `稼働率 ${todaySummary.workRatioPercent}%`;
    document.getElementById('val-today-other').textContent = E.formatDurationHms(todaySummary.totalOtherMs, false);

    document.getElementById('card-today-work').classList.toggle('active-work', snap.isRunning && snap.currentCategory.group === 'WORK');
    document.getElementById('card-work-streak').classList.toggle('active-streak', snap.isRunning && snap.currentCategory.group === 'WORK');
    document.getElementById('card-today-break').classList.toggle('active-break', snap.isRunning && snap.currentCategory.group === 'BREAK');
    document.getElementById('card-today-other').classList.toggle('active-other', snap.isRunning && snap.currentCategory.group === 'OTHER');

    // Cockpit card & Dual-Ring SVG Dial
    const cockpit = document.getElementById('cockpit-card');
    cockpit.style.borderColor = snap.currentCategory.color;

    const badge = document.getElementById('active-cat-badge');
    badge.textContent = `${snap.currentCategory.emoji} ${snap.currentCategory.name} • ラップ #${snap.lapNumber}`;
    badge.style.backgroundColor = snap.currentCategory.color + '33';
    badge.style.border = `1px solid ${snap.currentCategory.color}`;

    const pill = document.getElementById('status-pill');
    if (snap.isRunning) {
      pill.textContent = '● 計測中';
      pill.classList.add('running');
    } else if (snap.isPaused) {
      pill.textContent = '⏸ 一時停止';
      pill.classList.remove('running');
    } else {
      pill.textContent = '待機中';
      pill.classList.remove('running');
    }

    // Outer arc: daily goal progress (or session progress)
    const outerCirc = 666.02;
    const outerRatio = Math.min(1, todaySummary.totalWorkMs / todaySummary.goalMs);
    document.getElementById('dial-outer-arc').style.strokeDashoffset = (outerCirc * (1 - outerRatio)).toFixed(2);

    // Inner arc: 60s lap sweep (resets to 0 on lap!)
    const innerCirc = 552.92;
    const secInMin = (snap.currentLapElapsedMs % 60000) / 60000;
    const innerRatio = snap.currentLapElapsedMs > 0 ? (secInMin === 0 ? 1 : secInMin) : 0;
    const innerArc = document.getElementById('dial-inner-arc');
    innerArc.style.stroke = snap.currentCategory.color;
    innerArc.style.strokeDashoffset = (innerCirc * (1 - innerRatio)).toFixed(2);

    document.getElementById('lap-readout').textContent = E.formatDurationHms(snap.currentLapElapsedMs, true);
    document.getElementById('total-readout').textContent = `総計測 ${E.formatDurationHms(snap.totalSessionElapsedMs, false)}`;

    const memoInput = document.getElementById('input-live-memo');
    if (document.activeElement !== memoInput && memoInput.value !== snap.currentMemo) {
      memoInput.value = snap.currentMemo;
    }

    const btnSP = document.getElementById('btn-start-pause');
    btnSP.textContent = snap.isRunning ? '⏸ 一時停止' : (snap.isPaused ? '▶ 再開' : '▶ スタート');
    btnSP.classList.toggle('btn-pause', snap.isRunning);
    btnSP.classList.toggle('btn-primary', !snap.isRunning);

    document.getElementById('btn-lap').disabled = !snap.hasActiveSession;
    document.getElementById('btn-stop-reset').disabled = !snap.hasActiveSession;

    const btnBreak = document.getElementById('btn-toggle-break');
    if (snap.currentCategory.group === 'BREAK') {
      btnBreak.textContent = '💼 稼働に戻る';
      btnBreak.classList.remove('btn-outline-amber');
      btnBreak.classList.add('btn-outline-cyan');
    } else {
      btnBreak.textContent = '☕ 休憩に切替';
      btnBreak.classList.remove('btn-outline-cyan');
      btnBreak.classList.add('btn-outline-amber');
    }

    document.title = snap.hasActiveSession
      ? `${snap.currentCategory.emoji} ${E.formatCompactTime(snap.currentLapElapsedMs)} | CHRONOS PRO`
      : 'CHRONOS PRO — 稼働インテリジェンス時計';

    pipController.updateFrames(snap, todaySummary, settings);

    if (document.getElementById('tab-timetable').classList.contains('active') && selectedDateKey === todayKey) {
      renderTimetable(now);
    }
    if (document.getElementById('tab-analytics').classList.contains('active')) {
      renderAnalytics(now);
    }
  }

  function renderCategories() {
    const snap = engine.getSnapshot();
    const wrap = document.getElementById('category-chips');
    wrap.innerHTML = '';
    for (const cat of engine.getCategories()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (cat.id === snap.currentCategory.id ? ' selected' : '');
      b.textContent = `${cat.emoji} ${cat.name}`;
      if (cat.id === snap.currentCategory.id) {
        b.style.backgroundColor = cat.color + '33';
        b.style.borderColor = cat.color;
      }
      b.addEventListener('click', () => {
        vibrate(15);
        engine.switchCategory(cat.id);
        renderAll();
      });
      wrap.appendChild(b);
    }
  }

  function renderSessionLaps() {
    const laps = engine.getCurrentSessionSegments();
    document.getElementById('session-lap-heading').textContent = `今回セッションのラップ履歴 (${laps.length}件)`;
    const list = document.getElementById('session-laps-list');
    list.innerHTML = '';
    if (laps.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'log-sub';
      empty.textContent = 'まだ記録されたラップはありません。「🏁 ラップ (0へ)」またはカテゴリ切替で時刻・通算付きで記録されます。';
      list.appendChild(empty);
      return;
    }
    for (const seg of laps) {
      const item = document.createElement('div');
      item.className = 'log-item';
      item.innerHTML = `
        <div class="log-left">
          <div class="dot" style="background:${seg.color}"></div>
          <div>
            <div class="log-title">#${seg.lapNumber} ${seg.emoji} ${escapeHtml(seg.categoryName)}</div>
            <div class="log-sub">${E.formatWallTime(seg.startWallMs)} 〜 ${E.formatWallTime(seg.endWallMs)}</div>
            ${seg.note ? `<div class="log-note">${escapeHtml(seg.note)}</div>` : ''}
          </div>
        </div>
        <div class="log-dur">
          <div>${E.formatDurationHms(seg.durationMs, false)}</div>
          <div class="log-sub">通算 ${E.formatDurationHms(seg.cumulativeSessionMs || seg.durationMs, false)}</div>
        </div>
      `;
      list.appendChild(item);
    }
  }

  function renderTimetable(nowOverride) {
    const now = nowOverride != null ? nowOverride : Date.now();
    const todayKey = E.formatDateKey(now);
    const summary = engine.computeDailySummary(selectedDateKey, now);

    document.getElementById('tt-date-title').textContent = E.formatDateDisplay(selectedDateKey);
    document.getElementById('tt-today-badge').style.display = selectedDateKey === todayKey ? 'block' : 'none';
    const jump = document.getElementById('input-jump-date');
    if (jump && jump.value !== selectedDateKey) jump.value = selectedDateKey;

    const chips = document.getElementById('recent-dates-chips');
    chips.innerHTML = '';
    for (const dk of engine.getRecentDateKeys(now).slice(0, 35)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (dk === selectedDateKey ? ' selected' : '');
      b.textContent = dk === todayKey ? '今日' : dk.slice(5);
      if (dk === selectedDateKey) {
        b.style.backgroundColor = 'rgba(56, 189, 248, 0.2)';
        b.style.borderColor = 'var(--cyan)';
      }
      b.addEventListener('click', () => {
        selectedDateKey = dk;
        selectedYearMonth = dk.slice(0, 7);
        renderTimetable();
      });
      chips.appendChild(b);
    }

    document.getElementById('tt-work').textContent = E.formatDurationHms(summary.totalWorkMs, false);
    document.getElementById('tt-break').textContent = E.formatDurationHms(summary.totalBreakMs, false);
    document.getElementById('tt-other').textContent = E.formatDurationHms(summary.totalOtherMs, false);

    renderBreakdown('tt-stacked-bar', 'tt-cat-breakdown', summary.categoryTotals, summary.totalTrackedMs, 'この日の記録はまだありません。');

    // Hourly 24h Vertical Timetable
    const ttWrap = document.getElementById('hourly-timetable');
    ttWrap.innerHTML = '';
    const activeHours = summary.hourlySlots.filter((s) => s.totalMs > 0).map((s) => s.hour);
    const minH = showAll24Hours ? 0 : (activeHours.length ? Math.max(0, Math.min(...activeHours) - 1) : 6);
    const maxH = showAll24Hours ? 23 : (activeHours.length ? Math.min(23, Math.max(...activeHours) + 1) : 23);

    for (let h = minH; h <= maxH; h++) {
      const slot = summary.hourlySlots[h];
      const row = document.createElement('div');
      row.className = 'hour-row';
      const blocksHtml = slot.blocks.map((b) => {
        const leftPct = (b.startMinInHour / 60) * 100;
        const widthPct = Math.max(2, ((b.endMinInHour - b.startMinInHour) / 60) * 100);
        return `<div class="hour-block" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%;background:${b.color};"></div>`;
      }).join('');
      const workMin = Math.round(slot.workMs / 60000);
      const totalMin = Math.round(slot.totalMs / 60000);
      const valText = slot.totalMs > 0
        ? (workMin > 0 ? `稼${workMin}m` : `${totalMin}m`)
        : '-';
      row.innerHTML = `
        <div class="hour-lbl">${h < 10 ? '0' + h : h}:00</div>
        <div class="hour-track">${blocksHtml}</div>
        <div class="hour-val" style="color:${workMin > 0 ? 'var(--cyan)' : 'var(--muted)'}">${valText}</div>
      `;
      ttWrap.appendChild(row);
    }

    // Chronological logs
    document.getElementById('tt-log-heading').textContent =
      `時間帯別詳細ログ (${summary.timelineBlocks.length}件 • タップで修正)`;
    const logList = document.getElementById('tt-logs-list');
    logList.innerHTML = '';
    for (const blk of summary.timelineBlocks) {
      const item = document.createElement('div');
      item.className = 'log-item' + (blk.isLive ? ' live' : ' clickable');
      if (blk.isLive) item.style.borderColor = blk.color;
      item.innerHTML = `
        <div class="log-left">
          <div class="color-bar" style="background:${blk.color}"></div>
          <div>
            <div class="log-title">
              ${blk.emoji} ${escapeHtml(blk.categoryName)}
              <span style="font-size:10px;padding:1px 6px;border-radius:6px;background:${blk.color}33;margin-left:4px;">
                ${blk.isLive ? '計測中' : (E.GROUP_LABELS[blk.group] || blk.group)}
              </span>
            </div>
            <div class="log-sub">${E.formatWallTime(blk.startWallMs)} 〜 ${E.formatWallTime(blk.endWallMs)}</div>
            ${blk.note ? `<div class="log-note">${escapeHtml(blk.note)}</div>` : ''}
          </div>
        </div>
        <div class="log-dur">${E.formatDurationJa(blk.durationMs)}</div>
      `;
      if (!blk.isLive && blk.segmentId !== 'live') {
        item.addEventListener('click', () => openEditSegmentModal(blk.segmentId));
      }
      logList.appendChild(item);
    }
  }

  function renderAnalytics(nowOverride) {
    const now = nowOverride != null ? nowOverride : Date.now();
    const todayKey = E.formatDateKey(now);
    const currentYm = E.formatYearMonth(now);
    const stats = engine.getStorageStats();

    document.getElementById('btn-mode-month').classList.toggle('active', analyticsMode === 'month');
    document.getElementById('btn-mode-rolling30').classList.toggle('active', analyticsMode === 'rolling30');
    document.getElementById('month-nav-bar').style.display = analyticsMode === 'month' ? 'flex' : 'none';
    document.getElementById('calendar-card').style.display = analyticsMode === 'month' ? 'block' : 'none';

    document.getElementById('storage-status-pill').textContent =
      `1ヶ月分以上 自動二重保存中${stats.storagePersisted ? ' (永続保護ON)' : ''} • 記録 ${stats.recordedDays}日 / ${stats.totalSegments}件`;

    const summary = analyticsMode === 'month'
      ? engine.computeMonthlySummary(selectedYearMonth, now)
      : engine.computeRollingDaysSummary(todayKey, 30, now);

    if (analyticsMode === 'month') {
      document.getElementById('month-title').textContent = E.formatYearMonthDisplay(selectedYearMonth);
      document.getElementById('month-current-badge').style.display = selectedYearMonth === currentYm ? 'block' : 'none';
    }

    document.getElementById('an-work').textContent = E.formatDurationHms(summary.totalWorkMs, false);
    document.getElementById('an-avg').textContent = `${summary.activeWorkDays}日 / ${E.formatCompactTime(summary.avgWorkMsPerActiveDay)}`;
    document.getElementById('an-break').textContent = E.formatDurationHms(summary.totalBreakMs, false);
    document.getElementById('an-best').textContent = summary.bestDay
      ? `${summary.bestDay.dateKey.slice(5)} (${E.formatTinyDuration(summary.bestDay.workMs)})`
      : '-';

    renderBreakdown('an-stacked-bar', 'an-cat-breakdown', summary.categoryTotals, summary.totalTrackedMs, 'この期間の記録はまだありません。');

    if (analyticsMode === 'month') {
      renderCalendarGrid(summary, todayKey);
    }
    renderDailyTrendChart(summary);
    renderHourlyRhythmChart(summary.hourlyDistribution);
  }

  function renderCalendarGrid(mSummary, todayKey) {
    const grid = document.getElementById('month-calendar-grid');
    grid.innerHTML = '';
    for (let b = 0; b < mSummary.firstWeekday; b++) {
      const empty = document.createElement('div');
      empty.className = 'cal-cell empty';
      grid.appendChild(empty);
    }
    for (const dayInfo of mSummary.days) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-cell' +
        (dayInfo.dateKey === todayKey ? ' today' : '') +
        (dayInfo.dateKey === selectedDateKey ? ' selected' : '');

      if (dayInfo.workMs > 0 && dayInfo.dateKey !== selectedDateKey) {
        const heatAlpha = Math.min(0.32, 0.06 + (dayInfo.workMs / mSummary.goalMs) * 0.24);
        cell.style.backgroundColor = `rgba(56, 189, 248, ${heatAlpha.toFixed(2)})`;
      }

      const workLabel = dayInfo.workMs > 0 ? E.formatTinyDuration(dayInfo.workMs) : '';
      let barHtml = '<div class="cal-mini-bar"></div>';
      if (dayInfo.totalMs > 0) {
        const wPct = (dayInfo.workMs / dayInfo.totalMs) * 100;
        const bPct = (dayInfo.breakMs / dayInfo.totalMs) * 100;
        const oPct = (dayInfo.otherMs / dayInfo.totalMs) * 100;
        barHtml = `<div class="cal-mini-bar">` +
          (wPct > 0 ? `<div style="width:${wPct}%;background:var(--cyan)"></div>` : '') +
          (bPct > 0 ? `<div style="width:${bPct}%;background:var(--amber)"></div>` : '') +
          (oPct > 0 ? `<div style="width:${oPct}%;background:var(--violet)"></div>` : '') +
          `</div>`;
      }
      cell.innerHTML = `<span class="cal-day-num">${dayInfo.day}</span><span class="cal-work-txt">${workLabel}</span>${barHtml}`;
      cell.addEventListener('click', () => {
        selectedDateKey = dayInfo.dateKey;
        switchTab('tab-timetable');
      });
      grid.appendChild(cell);
    }
  }

  function renderDailyTrendChart(summary) {
    const svg = document.getElementById('daily-trend-svg');
    const days = summary.days;
    const W = 640;
    const H = 180;
    const padL = 36;
    const padR = 10;
    const padT = 14;
    const padB = 24;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const maxMs = Math.max(summary.goalMs * 1.15, ...days.map((d) => d.totalMs), 3600000);

    const step = chartW / days.length;
    const barW = Math.max(4, step * 0.65);

    let parts = [];
    // Goal dashed line
    const goalY = padT + chartH * (1 - summary.goalMs / maxMs);
    parts.push(`<line x1="${padL}" y1="${goalY.toFixed(1)}" x2="${W - padR}" y2="${goalY.toFixed(1)}" stroke="#34d399" stroke-dasharray="4 4" stroke-width="1.5" />`);
    const goalHrs = (summary.goalMs / 3600000).toFixed(1).replace('.0', '');
    parts.push(`<text x="4" y="${(goalY + 4).toFixed(1)}" fill="#34d399" font-size="10">${goalHrs}h</text>`);

    days.forEach((d, idx) => {
      const x = padL + idx * step + (step - barW) / 2;
      let yCur = padT + chartH;

      const drawSeg = (ms, color) => {
        if (ms <= 0) return;
        const bh = (ms / maxMs) * chartH;
        yCur -= bh;
        parts.push(`<rect x="${x.toFixed(1)}" y="${yCur.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${color}" />`);
      };
      drawSeg(d.workMs, '#38bdf8');
      drawSeg(d.breakMs, '#fbbf24');
      drawSeg(d.otherMs, '#a78bfa');

      if (idx === 0 || idx === days.length - 1 || (idx + 1) % 5 === 0) {
        parts.push(`<text x="${(x + barW / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="#94a3b8" font-size="10">${d.day}</text>`);
      }
    });

    svg.innerHTML = parts.join('');
  }

  function renderHourlyRhythmChart(hourlyDist) {
    const svg = document.getElementById('hourly-rhythm-svg');
    const W = 640;
    const H = 160;
    const padL = 10;
    const padR = 10;
    const padT = 12;
    const padB = 22;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const maxMs = Math.max(600000, ...hourlyDist.map((h) => h.totalMs));
    const step = chartW / 24;
    const barW = step * 0.68;

    const parts = [];
    hourlyDist.forEach((hd, idx) => {
      const x = padL + idx * step + (step - barW) / 2;
      let yCur = padT + chartH;
      const drawSeg = (ms, color) => {
        if (ms <= 0) return;
        const bh = (ms / maxMs) * chartH;
        yCur -= bh;
        parts.push(`<rect x="${x.toFixed(1)}" y="${yCur.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${color}" />`);
      };
      drawSeg(hd.workMs, '#38bdf8');
      drawSeg(hd.breakMs, '#fbbf24');
      drawSeg(hd.otherMs, '#a78bfa');

      if (idx % 3 === 0) {
        parts.push(`<text x="${(x + barW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#94a3b8" font-size="10">${idx}時</text>`);
      }
    });
    svg.innerHTML = parts.join('');
  }

  function renderBreakdown(barId, listId, catTotals, totalMs, emptyMsg) {
    const barEl = document.getElementById(barId);
    const listEl = document.getElementById(listId);
    barEl.innerHTML = '';
    listEl.innerHTML = '';
    if (totalMs <= 0) {
      listEl.innerHTML = `<div class="log-sub">${emptyMsg}</div>`;
      return;
    }
    for (const ct of catTotals) {
      const pct = (ct.durationMs / totalMs) * 100;
      const seg = document.createElement('div');
      seg.style.width = `${Math.max(1.5, pct)}%`;
      seg.style.backgroundColor = ct.color;
      barEl.appendChild(seg);

      const row = document.createElement('div');
      row.className = 'cat-row';
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="dot" style="background:${ct.color}"></span>
          <span>${ct.emoji} ${escapeHtml(ct.categoryName)} (${E.GROUP_LABELS[ct.group] || ct.group})</span>
        </div>
        <div style="font-variant-numeric:tabular-nums;font-weight:700;">
          ${E.formatDurationHms(ct.durationMs, false)} (${Math.round(pct)}%)
        </div>
      `;
      listEl.appendChild(row);
    }
  }

  function renderSettings() {
    const s = engine.getSettings();
    applyTheme(s.theme);

    document.querySelectorAll('.skin-pill[data-skin]').forEach((b) => {
      b.classList.toggle('selected', b.getAttribute('data-skin') === s.pipSkin);
    });
    document.querySelectorAll('.skin-pill[data-cap-metric]').forEach((b) => {
      b.classList.toggle('selected', b.getAttribute('data-cap-metric') === (s.pipCapsuleMetric || 'LAP'));
    });
    const capMetricRow = document.getElementById('capsule-metric-row');
    if (capMetricRow) {
      capMetricRow.style.display = s.pipSkin === 'CAPSULE' ? 'flex' : 'none';
    }
    document.querySelectorAll('.skin-pill[data-theme]').forEach((b) => {
      b.classList.toggle('selected', b.getAttribute('data-theme') === s.theme);
    });

    document.querySelectorAll('input[name="pip-skin"]').forEach((r) => {
      const chk = r.value === s.pipSkin;
      r.checked = chk;
      r.closest('.radio-row').classList.toggle('checked', chk);
    });
    document.querySelectorAll('input[name="pip-audio"]').forEach((r) => {
      const chk = (r.value === 'coexist') === s.pipCoexistAudio;
      r.checked = chk;
      r.closest('.radio-row').classList.toggle('checked', chk);
    });
    document.querySelectorAll('input[name="pip-fmt"]').forEach((r) => {
      const chk = r.value === s.pipDisplayFormat;
      r.checked = chk;
      r.closest('.radio-row').classList.toggle('checked', chk);
    });

    document.getElementById('btn-aspect-slim').classList.toggle('selected', s.pipAspect === 'SLIM');
    document.getElementById('btn-aspect-compact').classList.toggle('selected', s.pipAspect === 'COMPACT');

    const goalMin = s.dailyGoalMinutes || 360;
    document.getElementById('range-daily-goal').value = goalMin;
    const gh = Math.floor(goalMin / 60);
    const gm = goalMin % 60;
    document.getElementById('lbl-goal-hours').textContent = `${gh}時間${gm < 10 ? '0' + gm : gm}分`;

    document.getElementById('chk-haptics').checked = Boolean(s.hapticsEnabled);
    document.getElementById('chk-wakelock').checked = Boolean(s.wakeLockEnabled);
    const inlineCtrl = document.getElementById('chk-inline-pip-controls');
    if (inlineCtrl) inlineCtrl.checked = !s.pipCoexistAudio;
  }

  function switchTab(targetId) {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === targetId));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === targetId));
    if (targetId === 'tab-timetable') renderTimetable();
    if (targetId === 'tab-analytics') renderAnalytics();
    if (targetId === 'tab-settings') renderLive();
  }

  function openAddCategoryModal() {
    document.getElementById('input-cat-name').value = '';
    const groups = [{ id: 'WORK', label: '稼働' }, { id: 'BREAK', label: '休憩' }, { id: 'OTHER', label: 'その他' }];
    const gWrap = document.getElementById('add-cat-group-chips');
    gWrap.innerHTML = '';
    groups.forEach((g) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (newCatGroup === g.id ? ' selected' : '');
      b.textContent = g.label;
      if (newCatGroup === g.id) { b.style.backgroundColor = 'rgba(56,189,248,0.22)'; b.style.borderColor = 'var(--cyan)'; }
      b.onclick = () => { newCatGroup = g.id; openAddCategoryModal(); };
      gWrap.appendChild(b);
    });

    const emojis = ['📝', '💻', '📖', '🎓', '🏃', '☕', '🍱', '🚃', '🧹', '🎯'];
    const eWrap = document.getElementById('add-cat-emoji-chips');
    eWrap.innerHTML = '';
    emojis.forEach((em) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (newCatEmoji === em ? ' selected' : '');
      b.textContent = em;
      if (newCatEmoji === em) { b.style.backgroundColor = 'rgba(56,189,248,0.22)'; b.style.borderColor = 'var(--cyan)'; }
      b.onclick = () => { newCatEmoji = em; openAddCategoryModal(); };
      eWrap.appendChild(b);
    });

    const colors = ['#38bdf8', '#2dd4bf', '#818cf8', '#34d399', '#fbbf24', '#4ade80', '#a78bfa', '#ec4899'];
    const cWrap = document.getElementById('add-cat-color-chips');
    cWrap.innerHTML = '';
    colors.forEach((col) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.width = '28px';
      b.style.height = '28px';
      b.style.borderRadius = '50%';
      b.style.backgroundColor = col;
      b.style.border = newCatColor === col ? '2.5px solid #fff' : '1px solid #475569';
      b.onclick = () => { newCatColor = col; openAddCategoryModal(); };
      cWrap.appendChild(b);
    });
    document.getElementById('modal-add-cat').classList.add('open');
  }

  function renderModalSegCats() {
    const wrap = document.getElementById('seg-cat-chips');
    wrap.innerHTML = '';
    for (const cat of engine.getCategories()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (cat.id === modalCatId ? ' selected' : '');
      b.textContent = `${cat.emoji} ${cat.name}`;
      if (cat.id === modalCatId) {
        b.style.backgroundColor = cat.color + '33';
        b.style.borderColor = cat.color;
      }
      b.onclick = () => { modalCatId = cat.id; renderModalSegCats(); };
      wrap.appendChild(b);
    }
  }

  function openEditSegmentModal(segId) {
    const seg = engine.getSegmentById(segId);
    if (!seg) return;
    segModalMode = 'edit';
    editingSegId = seg.id;
    modalCatId = seg.categoryId;
    document.getElementById('modal-seg-title').textContent = '記録の修正・削除';
    document.getElementById('btn-delete-seg').style.display = 'inline-flex';
    document.getElementById('input-seg-start').value = E.formatWallTime(seg.startWallMs);
    document.getElementById('input-seg-end').value = E.formatWallTime(seg.endWallMs);
    document.getElementById('input-seg-note').value = seg.note || '';
    renderModalSegCats();
    document.getElementById('modal-seg').classList.add('open');
  }

  function openAddManualSegmentModal() {
    segModalMode = 'add';
    editingSegId = null;
    modalCatId = engine.getCategories()[0].id;
    document.getElementById('modal-seg-title').textContent = `${E.formatDateDisplay(selectedDateKey)} に記録を手動追加`;
    document.getElementById('btn-delete-seg').style.display = 'none';
    document.getElementById('input-seg-start').value = '09:00:00';
    document.getElementById('input-seg-end').value = '10:00:00';
    document.getElementById('input-seg-note').value = '';
    renderModalSegCats();
    document.getElementById('modal-seg').classList.add('open');
  }

  function parseDateAndTimeToMs(dateKey, timeStr) {
    const dParts = dateKey.split('-').map(Number);
    const tParts = String(timeStr || '00:00:00').split(':').map(Number);
    return new Date(dParts[0], dParts[1] - 1, dParts[2], tParts[0] || 0, tParts[1] || 0, tParts[2] || 0).getTime();
  }

  function downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function syncWakeLock(enabled) {
    if (!('wakeLock' in navigator)) return;
    try {
      if (enabled && !wakeLockSentinel) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
      } else if (!enabled && wakeLockSentinel) {
        await wakeLockSentinel.release();
        wakeLockSentinel = null;
      }
    } catch (_) {}
  }

  function renderAll() {
    renderCategories();
    renderLive();
    renderSessionLaps();
    renderTimetable();
    renderAnalytics();
    renderSettings();
  }

  function bindEvents() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('input-live-memo').addEventListener('input', (ev) => {
      engine.setCurrentMemo(ev.target.value);
    });

    document.getElementById('btn-start-pause').addEventListener('click', () => {
      vibrate(20);
      engine.toggleStartPause();
      renderAll();
    });
    document.getElementById('btn-lap').addEventListener('click', () => {
      vibrate([15, 25, 15]);
      engine.lap();
      renderAll();
      showToast('ラップを記録し、00:00から再スタートしました');
    });
    document.getElementById('btn-toggle-break').addEventListener('click', () => {
      vibrate(20);
      engine.toggleBreak();
      renderAll();
    });
    document.getElementById('btn-stop-reset').addEventListener('click', () => {
      document.getElementById('modal-stop-confirm').classList.add('open');
    });
    document.getElementById('btn-cancel-stop').addEventListener('click', () => {
      document.getElementById('modal-stop-confirm').classList.remove('open');
    });
    document.getElementById('btn-confirm-stop').addEventListener('click', () => {
      document.getElementById('modal-stop-confirm').classList.remove('open');
      vibrate(30);
      engine.stopAndResetSession();
      renderAll();
      showToast('セッションを保存してリセットしました');
    });

    document.getElementById('btn-toggle-pip').addEventListener('click', () => {
      const now = Date.now();
      pipController.toggle(engine.getSnapshot(now), engine.computeDailySummary(E.formatDateKey(now), now));
    });

    document.querySelectorAll('.skin-pill[data-skin]').forEach((b) => {
      b.addEventListener('click', () => {
        engine.updateSettings({ pipSkin: b.getAttribute('data-skin') });
        renderSettings();
        renderLive();
      });
    });

    document.querySelectorAll('.skin-pill[data-cap-metric]').forEach((b) => {
      b.addEventListener('click', () => {
        engine.updateSettings({ pipCapsuleMetric: b.getAttribute('data-cap-metric') });
        renderSettings();
        renderLive();
      });
    });

    const inlineCtrl = document.getElementById('chk-inline-pip-controls');
    if (inlineCtrl) {
      inlineCtrl.addEventListener('change', (ev) => {
        engine.updateSettings({ pipCoexistAudio: !ev.target.checked });
        pipController.ensureStream(engine.getSettings());
        renderSettings();
        renderLive();
      });
    }

    // Add category modal
    document.getElementById('btn-open-add-cat').addEventListener('click', openAddCategoryModal);
    document.getElementById('btn-cancel-add-cat').addEventListener('click', () => {
      document.getElementById('modal-add-cat').classList.remove('open');
    });
    document.getElementById('btn-save-add-cat').addEventListener('click', () => {
      const name = document.getElementById('input-cat-name').value;
      if (engine.addCategory(name, newCatGroup, newCatColor, newCatEmoji)) {
        document.getElementById('modal-add-cat').classList.remove('open');
        renderAll();
      }
    });

    // Timetable controls
    document.getElementById('btn-prev-day').addEventListener('click', () => {
      selectedDateKey = E.shiftDateKey(selectedDateKey, -1);
      selectedYearMonth = selectedDateKey.slice(0, 7);
      renderTimetable();
    });
    document.getElementById('btn-next-day').addEventListener('click', () => {
      selectedDateKey = E.shiftDateKey(selectedDateKey, 1);
      selectedYearMonth = selectedDateKey.slice(0, 7);
      renderTimetable();
    });
    document.getElementById('input-jump-date').addEventListener('change', (ev) => {
      if (ev.target.value) {
        selectedDateKey = ev.target.value;
        selectedYearMonth = selectedDateKey.slice(0, 7);
        renderTimetable();
      }
    });
    document.getElementById('btn-toggle-all-hours').addEventListener('click', () => {
      showAll24Hours = !showAll24Hours;
      document.getElementById('btn-toggle-all-hours').textContent = showAll24Hours ? '稼働帯のみ' : '全24時間表示';
      renderTimetable();
    });
    document.getElementById('btn-open-manual-seg').addEventListener('click', openAddManualSegmentModal);

    // Segment modal save/delete
    document.getElementById('btn-cancel-seg').addEventListener('click', () => {
      document.getElementById('modal-seg').classList.remove('open');
    });
    document.getElementById('btn-save-seg').addEventListener('click', () => {
      const sMs = parseDateAndTimeToMs(selectedDateKey, document.getElementById('input-seg-start').value);
      const eMs = parseDateAndTimeToMs(selectedDateKey, document.getElementById('input-seg-end').value);
      const note = document.getElementById('input-seg-note').value;
      if (eMs <= sMs) {
        showToast('終了時刻は開始時刻より後にしてください');
        return;
      }
      if (segModalMode === 'add') {
        engine.addManualSegment({ categoryId: modalCatId, startWallMs: sMs, endWallMs: eMs, note });
        showToast('記録を追加しました');
      } else {
        engine.updateSegment(editingSegId, { categoryId: modalCatId, startWallMs: sMs, endWallMs: eMs, note });
        showToast('記録を更新しました');
      }
      document.getElementById('modal-seg').classList.remove('open');
      renderAll();
    });
    document.getElementById('btn-delete-seg').addEventListener('click', () => {
      if (editingSegId) engine.deleteSegment(editingSegId);
      document.getElementById('modal-seg').classList.remove('open');
      renderAll();
      showToast('記録を削除しました');
    });

    // Analytics controls
    document.getElementById('btn-mode-month').addEventListener('click', () => {
      analyticsMode = 'month';
      renderAnalytics();
    });
    document.getElementById('btn-mode-rolling30').addEventListener('click', () => {
      analyticsMode = 'rolling30';
      renderAnalytics();
    });
    document.getElementById('btn-prev-month').addEventListener('click', () => {
      selectedYearMonth = E.shiftYearMonth(selectedYearMonth, -1);
      selectedDateKey = selectedYearMonth + '-01';
      renderAnalytics();
    });
    document.getElementById('btn-next-month').addEventListener('click', () => {
      selectedYearMonth = E.shiftYearMonth(selectedYearMonth, 1);
      selectedDateKey = selectedYearMonth + '-01';
      renderAnalytics();
    });
    document.getElementById('btn-this-month').addEventListener('click', () => {
      const now = Date.now();
      selectedYearMonth = E.formatYearMonth(now);
      selectedDateKey = E.formatDateKey(now);
      renderAnalytics();
    });

    document.getElementById('btn-export-month-csv').addEventListener('click', () => {
      downloadTextFile(`CHRONOS_明細_${selectedYearMonth}.csv`, engine.exportDetailedCsv(selectedYearMonth), 'text/csv;charset=utf-8');
      showToast(`${E.formatYearMonthDisplay(selectedYearMonth)}の明細CSVを保存しました`);
    });
    document.getElementById('btn-export-daily-csv').addEventListener('click', () => {
      downloadTextFile(`CHRONOS_日別集計_${selectedYearMonth}.csv`, engine.exportDailySummaryCsv(selectedYearMonth), 'text/csv;charset=utf-8');
      showToast(`${E.formatYearMonthDisplay(selectedYearMonth)}の日別集計CSVを保存しました`);
    });
    document.getElementById('btn-export-all-csv').addEventListener('click', () => {
      downloadTextFile(`CHRONOS_全期間_${E.formatDateKey(Date.now())}.csv`, engine.exportDetailedCsv(), 'text/csv;charset=utf-8');
      showToast('全期間CSVを保存しました');
    });
    document.getElementById('btn-export-json').addEventListener('click', () => {
      downloadTextFile(`chronos_pro_backup_${E.formatDateKey(Date.now())}.json`, engine.exportJsonBackup(), 'application/json');
      showToast('バックアップJSONを保存しました');
    });
    document.getElementById('btn-import-json').addEventListener('click', () => {
      document.getElementById('file-import-json').click();
    });
    document.getElementById('file-import-json').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const count = engine.importJsonBackup(r.result);
          renderAll();
          showToast(`バックアップを読み込みました（全${count}件）`);
        } catch (err) {
          showToast('読込エラー: ' + err.message);
        }
      };
      r.readAsText(file);
      ev.target.value = '';
    });

    // Settings
    document.querySelectorAll('input[name="pip-skin"]').forEach((r) => {
      r.addEventListener('change', () => {
        engine.updateSettings({ pipSkin: r.value });
        renderSettings();
        renderLive();
      });
    });
    document.querySelectorAll('input[name="pip-audio"]').forEach((r) => {
      r.addEventListener('change', () => {
        engine.updateSettings({ pipCoexistAudio: r.value === 'coexist' });
        pipController.ensureStream(engine.getSettings());
        renderSettings();
      });
    });
    document.querySelectorAll('input[name="pip-fmt"]').forEach((r) => {
      r.addEventListener('change', () => {
        engine.updateSettings({ pipDisplayFormat: r.value });
        renderSettings();
        renderLive();
      });
    });
    document.getElementById('btn-aspect-slim').addEventListener('click', () => {
      engine.updateSettings({ pipAspect: 'SLIM' });
      renderSettings();
      renderLive();
    });
    document.getElementById('btn-aspect-compact').addEventListener('click', () => {
      engine.updateSettings({ pipAspect: 'COMPACT' });
      renderSettings();
      renderLive();
    });
    document.getElementById('range-daily-goal').addEventListener('input', (ev) => {
      engine.updateSettings({ dailyGoalMinutes: Number(ev.target.value) });
      renderSettings();
      renderLive();
    });
    document.querySelectorAll('.skin-pill[data-theme]').forEach((b) => {
      b.addEventListener('click', () => {
        engine.updateSettings({ theme: b.getAttribute('data-theme') });
        renderSettings();
      });
    });
    document.getElementById('chk-haptics').addEventListener('change', (ev) => {
      engine.updateSettings({ hapticsEnabled: ev.target.checked });
    });
    document.getElementById('chk-wakelock').addEventListener('change', (ev) => {
      engine.updateSettings({ wakeLockEnabled: ev.target.checked });
      syncWakeLock(ev.target.checked);
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && engine.getSettings().wakeLockEnabled) syncWakeLock(true);
      renderLive();
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  bindEvents();
  renderAll();
  startWorkerTicker();
  registerServiceWorker();
  engine.hydrateFromPersistentStorage().then((restored) => {
    renderAll();
    if (restored) showToast('保存済み履歴を復元しました');
  });
  if (engine.getSettings().wakeLockEnabled) syncWakeLock(true);
})();
