(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    ACTIVE: 'chronos_pro_active_v1',
    SEGMENTS: 'chronos_pro_segments_v1',
    CATEGORIES: 'chronos_pro_categories_v1',
    SETTINGS: 'chronos_pro_settings_v1'
  };

  const GROUP_LABELS = {
    WORK: '稼働',
    BREAK: '休憩',
    OTHER: 'その他'
  };

  const DEFAULT_CATEGORIES = [
    { id: 'work_job', name: '仕事', group: 'WORK', color: '#38bdf8', emoji: '💼', builtIn: true },
    { id: 'work_study', name: '勉強', group: 'WORK', color: '#2dd4bf', emoji: '📚', builtIn: true },
    { id: 'work_research', name: '集中研究', group: 'WORK', color: '#818cf8', emoji: '🧠', builtIn: true },
    { id: 'work_reading', name: '読書・インプット', group: 'WORK', color: '#34d399', emoji: '📖', builtIn: true },
    { id: 'break_rest', name: '休憩', group: 'BREAK', color: '#fbbf24', emoji: '☕', builtIn: true },
    { id: 'break_meal', name: '食事・仮眠', group: 'BREAK', color: '#4ade80', emoji: '🍙', builtIn: true },
    { id: 'other_misc', name: 'その他・移動', group: 'OTHER', color: '#a78bfa', emoji: '📌', builtIn: true }
  ];

  const DEFAULT_SETTINGS = {
    pipCoexistAudio: true,
    pipDisplayFormat: 'LAP_AND_TOTAL',
    pipAspect: 'SLIM',
    pipSkin: 'CAPSULE',        // CAPSULE | QUAD | MINIMAL | DUAL | GAUGE
    pipCapsuleMetric: 'LAP',   // LAP | DAILY_WORK | TOTAL
    dailyGoalMinutes: 360,     // 6 hours
    theme: 'navy',             // navy | oled | light
    hapticsEnabled: true,
    wakeLockEnabled: false
  };

  function createMemoryStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  }

  function makeId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDateKey(wallMs) {
    const d = new Date(wallMs);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatYearMonth(wallMs) {
    const d = new Date(wallMs);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function formatYearMonthDisplay(ym) {
    const p = String(ym).split('-').map(Number);
    if (p.length !== 2 || p.some(isNaN)) return ym;
    return `${p[0]}年${pad2(p[1])}月`;
  }

  function shiftYearMonth(ym, deltaMonths) {
    const p = String(ym).split('-').map(Number);
    const d = new Date(p[0], (p[1] - 1) + deltaMonths, 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function formatDateDisplay(dateKey) {
    const p = String(dateKey).split('-').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return dateKey;
    const d = new Date(p[0], p[1] - 1, p[2]);
    const days = ['日', '月', '火', '水', '木', '金', '土'];
    return `${p[0]}/${pad2(p[1])}/${pad2(p[2])} (${days[d.getDay()]})`;
  }

  function shiftDateKey(dateKey, deltaDays) {
    const p = String(dateKey).split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    d.setDate(d.getDate() + deltaDays);
    return formatDateKey(d.getTime());
  }

  function formatWallTime(wallMs) {
    const d = new Date(wallMs);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function formatWallTimeShort(wallMs) {
    const d = new Date(wallMs);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatDurationHms(ms, includeTenths) {
    const safe = Math.max(0, Math.floor(ms));
    const totalSec = Math.floor(safe / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const tenths = Math.floor((safe % 1000) / 100);
    const base = `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    return includeTenths ? `${base}.${tenths}` : base;
  }

  function formatCompactTime(ms) {
    const safe = Math.max(0, Math.floor(ms));
    const totalSec = Math.floor(safe / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
  }

  function formatTinyDuration(ms) {
    const totalMin = Math.floor(Math.max(0, ms) / 60000);
    if (totalMin <= 0) {
      return ms >= 1000 ? `${Math.floor(ms / 1000)}s` : '';
    }
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0) return m > 0 ? `${h}h${pad2(m)}` : `${h}h`;
    return `${m}m`;
  }

  function formatDurationJa(ms) {
    const safe = Math.max(0, Math.floor(ms));
    const totalSec = Math.floor(safe / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}時間${pad2(m)}分${pad2(s)}秒`;
    if (m > 0) return `${m}分${pad2(s)}秒`;
    return `${s}秒`;
  }

  function splitIntervalByMidnight(startWallMs, endWallMs) {
    if (endWallMs <= startWallMs) return [];
    const slices = [];
    let cursor = startWallMs;
    while (cursor < endWallMs) {
      const curDate = new Date(cursor);
      const dayStart = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate()).getTime();
      const nextDayStart = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate() + 1).getTime();
      const sliceEnd = Math.min(endWallMs, nextDayStart);
      slices.push({
        dateKey: formatDateKey(cursor),
        dayStartMs: dayStart,
        sliceStartWallMs: cursor,
        sliceEndWallMs: sliceEnd,
        durationMs: sliceEnd - cursor,
        startMinuteOfDay: Math.max(0, Math.min(1440, (cursor - dayStart) / 60000)),
        endMinuteOfDay: Math.max(0, Math.min(1440, (sliceEnd - dayStart) / 60000))
      });
      cursor = sliceEnd;
    }
    return slices;
  }

  function splitSliceByHour(dayStartMs, sliceStartWallMs, sliceEndWallMs) {
    const hourSlices = [];
    let cursor = sliceStartWallMs;
    while (cursor < sliceEndWallMs) {
      const offsetMs = cursor - dayStartMs;
      const hour = Math.max(0, Math.min(23, Math.floor(offsetMs / 3600000)));
      const hourStartMs = dayStartMs + hour * 3600000;
      const hourEndMs = hourStartMs + 3600000;
      const partEnd = Math.min(sliceEndWallMs, hourEndMs);
      hourSlices.push({
        hour,
        durationMs: partEnd - cursor,
        startMinInHour: Math.max(0, Math.min(60, (cursor - hourStartMs) / 60000)),
        endMinInHour: Math.max(0, Math.min(60, (partEnd - hourStartMs) / 60000))
      });
      cursor = partEnd;
    }
    return hourSlices;
  }

  function createIdbMirror() {
    const hasIdb = typeof indexedDB !== 'undefined';
    let dbPromise = null;

    function getDb() {
      if (!hasIdb) return Promise.resolve(null);
      if (!dbPromise) {
        dbPromise = new Promise((resolve) => {
          try {
            const req = indexedDB.open('chronos_pro_idb', 1);
            req.onupgradeneeded = () => {
              const db = req.result;
              if (!db.objectStoreNames.contains('kv')) {
                db.createObjectStore('kv', { keyPath: 'key' });
              }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
          } catch (_) {
            resolve(null);
          }
        });
      }
      return dbPromise;
    }

    async function put(key, val) {
      const db = await getDb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({ key, val });
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    }

    async function get(key) {
      const db = await getDb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction('kv', 'readonly');
          const req = tx.objectStore('kv').get(key);
          req.onsuccess = () => resolve(req.result ? req.result.val : null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    }

    return { put, get };
  }

  function createEngine(storageOverride) {
    const storage = storageOverride || (typeof localStorage !== 'undefined' ? localStorage : createMemoryStorage());
    const idb = storageOverride ? null : createIdbMirror();
    let storagePersisted = false;

    function loadJson(key, fallback) {
      try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (_) {
        return fallback;
      }
    }

    function saveJson(key, val) {
      storage.setItem(key, JSON.stringify(val));
      if (idb) idb.put(key, val);
    }

    let categories = loadJson(STORAGE_KEYS.CATEGORIES, null);
    if (!Array.isArray(categories) || categories.length === 0) {
      categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
      saveJson(STORAGE_KEYS.CATEGORIES, categories);
    }

    let segments = loadJson(STORAGE_KEYS.SEGMENTS, []);
    if (!Array.isArray(segments)) segments = [];

    let settings = { ...DEFAULT_SETTINGS, ...loadJson(STORAGE_KEYS.SETTINGS, {}) };

    let activeState = loadJson(STORAGE_KEYS.ACTIVE, null);
    if (!activeState || typeof activeState !== 'object') {
      activeState = {
        isRunning: false,
        isPaused: false,
        sessionId: '',
        lapNumber: 1,
        currentCategoryId: 'work_job',
        lastWorkCategoryId: 'work_job',
        currentMemo: '',
        lapAccumulatedMs: 0,
        totalSessionAccumulatedMs: 0,
        continuousWorkAccumulatedMs: 0,
        activeSliceStartWallMs: 0
      };
    }

    function getCategoryById(id) {
      return categories.find((c) => c.id === id) || categories[0] || DEFAULT_CATEGORIES[0];
    }

    function persistActive() {
      saveJson(STORAGE_KEYS.ACTIVE, activeState);
    }

    function persistSegments() {
      saveJson(STORAGE_KEYS.SEGMENTS, segments);
    }

    function setCurrentMemo(text) {
      activeState.currentMemo = String(text || '');
      persistActive();
    }

    function getSnapshot(nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      const cat = getCategoryById(activeState.currentCategoryId);
      const runningDelta = activeState.isRunning && activeState.activeSliceStartWallMs > 0
        ? Math.max(0, now - activeState.activeSliceStartWallMs)
        : 0;
      const workDelta = activeState.isRunning && cat.group === 'WORK' ? runningDelta : 0;
      const totalElapsed = activeState.totalSessionAccumulatedMs + runningDelta;

      return {
        isRunning: activeState.isRunning,
        isPaused: activeState.isPaused,
        hasActiveSession: activeState.isRunning || activeState.isPaused || totalElapsed > 0,
        sessionId: activeState.sessionId,
        lapNumber: activeState.lapNumber,
        currentCategory: cat,
        lastWorkCategoryId: activeState.lastWorkCategoryId,
        currentMemo: activeState.currentMemo || '',
        currentLapElapsedMs: activeState.lapAccumulatedMs + runningDelta,
        totalSessionElapsedMs: totalElapsed,
        continuousWorkElapsedMs: activeState.continuousWorkAccumulatedMs + workDelta,
        activeSliceStartWallMs: activeState.activeSliceStartWallMs
      };
    }

    function commitSliceIfRunning(now, cumulativeTotalAtEnd) {
      if (!activeState.isRunning || activeState.activeSliceStartWallMs <= 0) return null;
      const delta = Math.max(0, now - activeState.activeSliceStartWallMs);
      if (delta < 200) return null;
      const cat = getCategoryById(activeState.currentCategoryId);
      const seg = {
        id: makeId('seg'),
        sessionId: activeState.sessionId,
        lapNumber: activeState.lapNumber,
        categoryId: cat.id,
        categoryName: cat.name,
        group: cat.group,
        color: cat.color,
        emoji: cat.emoji,
        startWallMs: activeState.activeSliceStartWallMs,
        endWallMs: now,
        durationMs: delta,
        cumulativeSessionMs: cumulativeTotalAtEnd != null ? cumulativeTotalAtEnd : (activeState.totalSessionAccumulatedMs + delta),
        note: (activeState.currentMemo || '').trim()
      };
      segments.push(seg);
      persistSegments();
      return seg;
    }

    function startOrResume(nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      if (activeState.isRunning) return getSnapshot(now);
      const cat = getCategoryById(activeState.currentCategoryId);
      if (!activeState.sessionId) activeState.sessionId = makeId('sess');
      if (cat.group === 'WORK') activeState.lastWorkCategoryId = cat.id;
      activeState.isRunning = true;
      activeState.isPaused = false;
      activeState.activeSliceStartWallMs = now;
      persistActive();
      return getSnapshot(now);
    }

    function pause(nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      if (!activeState.isRunning) return getSnapshot(now);
      const delta = Math.max(0, now - activeState.activeSliceStartWallMs);
      const cat = getCategoryById(activeState.currentCategoryId);
      const nextTotal = activeState.totalSessionAccumulatedMs + delta;
      commitSliceIfRunning(now, nextTotal);
      activeState.isRunning = false;
      activeState.isPaused = true;
      activeState.lapAccumulatedMs += delta;
      activeState.totalSessionAccumulatedMs = nextTotal;
      if (cat.group === 'WORK') {
        activeState.continuousWorkAccumulatedMs += delta;
      }
      activeState.activeSliceStartWallMs = 0;
      persistActive();
      return getSnapshot(now);
    }

    function toggleStartPause(nowWallMs) {
      return activeState.isRunning ? pause(nowWallMs) : startOrResume(nowWallMs);
    }

    function lap(nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      if (!activeState.isRunning && !activeState.isPaused && activeState.totalSessionAccumulatedMs === 0) {
        return getSnapshot(now);
      }
      const delta = activeState.isRunning ? Math.max(0, now - activeState.activeSliceStartWallMs) : 0;
      const nextTotal = activeState.totalSessionAccumulatedMs + delta;
      const cat = getCategoryById(activeState.currentCategoryId);
      if (activeState.isRunning) {
        commitSliceIfRunning(now, nextTotal);
      }
      activeState.lapNumber += 1;
      activeState.lapAccumulatedMs = 0;
      activeState.totalSessionAccumulatedMs = nextTotal;
      activeState.currentMemo = '';
      if (activeState.isRunning && cat.group === 'WORK') {
        activeState.continuousWorkAccumulatedMs += delta;
      }
      activeState.activeSliceStartWallMs = activeState.isRunning ? now : 0;
      persistActive();
      return getSnapshot(now);
    }

    function switchCategory(newCategoryId, nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      const nextCat = getCategoryById(newCategoryId);
      if (nextCat.id === activeState.currentCategoryId) return getSnapshot(now);

      const prevCat = getCategoryById(activeState.currentCategoryId);
      const delta = activeState.isRunning ? Math.max(0, now - activeState.activeSliceStartWallMs) : 0;
      const nextTotal = activeState.totalSessionAccumulatedMs + delta;
      if (activeState.isRunning) {
        commitSliceIfRunning(now, nextTotal);
      }
      const hadProgress = activeState.isRunning || activeState.isPaused || activeState.totalSessionAccumulatedMs > 0;
      if (hadProgress && activeState.lapAccumulatedMs + delta > 0) {
        activeState.lapNumber += 1;
      }
      activeState.totalSessionAccumulatedMs = nextTotal;
      activeState.lapAccumulatedMs = 0;
      activeState.currentMemo = '';

      if (nextCat.group !== 'WORK') {
        activeState.continuousWorkAccumulatedMs = 0;
      } else if (prevCat.group === 'WORK') {
        activeState.continuousWorkAccumulatedMs += delta;
      } else {
        activeState.continuousWorkAccumulatedMs = 0;
      }

      activeState.currentCategoryId = nextCat.id;
      if (nextCat.group === 'WORK') {
        activeState.lastWorkCategoryId = nextCat.id;
      }
      activeState.activeSliceStartWallMs = activeState.isRunning ? now : 0;
      persistActive();
      return getSnapshot(now);
    }

    function toggleBreak(nowWallMs) {
      const cur = getCategoryById(activeState.currentCategoryId);
      if (cur.group === 'BREAK') {
        const lastWork = categories.find((c) => c.id === activeState.lastWorkCategoryId && c.group === 'WORK')
          || categories.find((c) => c.group === 'WORK')
          || DEFAULT_CATEGORIES[0];
        return switchCategory(lastWork.id, nowWallMs);
      }
      const firstBreak = categories.find((c) => c.group === 'BREAK') || DEFAULT_CATEGORIES[4];
      return switchCategory(firstBreak.id, nowWallMs);
    }

    function stopAndResetSession(nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      if (activeState.isRunning) {
        const delta = Math.max(0, now - activeState.activeSliceStartWallMs);
        commitSliceIfRunning(now, activeState.totalSessionAccumulatedMs + delta);
      }
      activeState = {
        isRunning: false,
        isPaused: false,
        sessionId: '',
        lapNumber: 1,
        currentCategoryId: activeState.currentCategoryId,
        lastWorkCategoryId: activeState.lastWorkCategoryId,
        currentMemo: '',
        lapAccumulatedMs: 0,
        totalSessionAccumulatedMs: 0,
        continuousWorkAccumulatedMs: 0,
        activeSliceStartWallMs: 0
      };
      persistActive();
      return getSnapshot(now);
    }

    function addCategory(name, group, color, emoji) {
      const clean = String(name || '').trim();
      if (!clean) return null;
      const cat = {
        id: makeId('cat'),
        name: clean,
        group: GROUP_LABELS[group] ? group : 'WORK',
        color: color || '#38bdf8',
        emoji: (emoji || '🏷️').trim(),
        builtIn: false
      };
      categories.push(cat);
      saveJson(STORAGE_KEYS.CATEGORIES, categories);
      return cat;
    }

    function addManualSegment(params) {
      const startWallMs = Number(params.startWallMs);
      const endWallMs = Number(params.endWallMs);
      if (!Number.isFinite(startWallMs) || !Number.isFinite(endWallMs) || endWallMs <= startWallMs) {
        return null;
      }
      const cat = getCategoryById(params.categoryId);
      const seg = {
        id: makeId('seg'),
        sessionId: 'manual',
        lapNumber: 1,
        categoryId: cat.id,
        categoryName: cat.name,
        group: cat.group,
        color: cat.color,
        emoji: cat.emoji,
        startWallMs,
        endWallMs,
        durationMs: endWallMs - startWallMs,
        cumulativeSessionMs: endWallMs - startWallMs,
        note: String(params.note || '').trim()
      };
      segments.push(seg);
      persistSegments();
      return seg;
    }

    function updateSegment(segmentId, patchOrCatId, noteArg) {
      const idx = segments.findIndex((s) => s.id === segmentId);
      if (idx === -1) return false;
      const old = segments[idx];
      const patch = typeof patchOrCatId === 'object' && patchOrCatId !== null
        ? patchOrCatId
        : { categoryId: patchOrCatId, note: noteArg };

      const cat = getCategoryById(patch.categoryId != null ? patch.categoryId : old.categoryId);
      const nextStart = patch.startWallMs != null && Number.isFinite(patch.startWallMs) ? patch.startWallMs : old.startWallMs;
      const nextEnd = patch.endWallMs != null && Number.isFinite(patch.endWallMs) ? patch.endWallMs : old.endWallMs;
      if (nextEnd <= nextStart) return false;

      segments[idx] = {
        ...old,
        categoryId: cat.id,
        categoryName: cat.name,
        group: cat.group,
        color: cat.color,
        emoji: cat.emoji,
        startWallMs: nextStart,
        endWallMs: nextEnd,
        durationMs: nextEnd - nextStart,
        note: patch.note != null ? String(patch.note).trim() : (old.note || '')
      };
      persistSegments();
      return true;
    }

    function deleteSegment(segmentId) {
      const before = segments.length;
      segments = segments.filter((s) => s.id !== segmentId);
      if (segments.length !== before) {
        persistSegments();
        return true;
      }
      return false;
    }

    function getCurrentSessionSegments() {
      if (!activeState.sessionId) return [];
      return segments
        .filter((s) => s.sessionId === activeState.sessionId)
        .slice()
        .sort((a, b) => b.startWallMs - a.startWallMs);
    }

    function getSegmentById(segmentId) {
      return segments.find((s) => s.id === segmentId) || null;
    }

    function computeDailySummary(dateKey, nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      let totalWorkMs = 0;
      let totalBreakMs = 0;
      let totalOtherMs = 0;
      const catTotalsMap = new Map();
      const timelineBlocks = [];
      const hourlySlots = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        workMs: 0,
        breakMs: 0,
        otherMs: 0,
        totalMs: 0,
        blocks: []
      }));

      function addBlock(seg, isLive) {
        const slices = splitIntervalByMidnight(seg.startWallMs, seg.endWallMs);
        for (const sl of slices) {
          if (sl.dateKey !== dateKey) continue;
          if (seg.group === 'WORK') totalWorkMs += sl.durationMs;
          else if (seg.group === 'BREAK') totalBreakMs += sl.durationMs;
          else totalOtherMs += sl.durationMs;

          const existing = catTotalsMap.get(seg.categoryId);
          if (existing) {
            existing.durationMs += sl.durationMs;
          } else {
            catTotalsMap.set(seg.categoryId, {
              categoryId: seg.categoryId,
              categoryName: seg.categoryName,
              group: seg.group,
              color: seg.color,
              emoji: seg.emoji,
              durationMs: sl.durationMs
            });
          }

          timelineBlocks.push({
            segmentId: seg.id,
            lapNumber: seg.lapNumber,
            categoryId: seg.categoryId,
            categoryName: seg.categoryName,
            group: seg.group,
            color: seg.color,
            emoji: seg.emoji,
            startWallMs: sl.sliceStartWallMs,
            endWallMs: sl.sliceEndWallMs,
            durationMs: sl.durationMs,
            startMinuteOfDay: sl.startMinuteOfDay,
            endMinuteOfDay: sl.endMinuteOfDay,
            note: seg.note || '',
            isLive
          });

          const hSlices = splitSliceByHour(sl.dayStartMs, sl.sliceStartWallMs, sl.sliceEndWallMs);
          for (const hs of hSlices) {
            const slot = hourlySlots[hs.hour];
            if (seg.group === 'WORK') slot.workMs += hs.durationMs;
            else if (seg.group === 'BREAK') slot.breakMs += hs.durationMs;
            else slot.otherMs += hs.durationMs;
            slot.totalMs += hs.durationMs;
            slot.blocks.push({
              segmentId: seg.id,
              categoryName: seg.categoryName,
              emoji: seg.emoji,
              group: seg.group,
              color: seg.color,
              startMinInHour: hs.startMinInHour,
              endMinInHour: hs.endMinInHour,
              durationMs: hs.durationMs,
              isLive
            });
          }
        }
      }

      for (const seg of segments) {
        addBlock(seg, false);
      }

      if (activeState.isRunning && activeState.activeSliceStartWallMs > 0 && now > activeState.activeSliceStartWallMs) {
        const cat = getCategoryById(activeState.currentCategoryId);
        addBlock(
          {
            id: 'live',
            lapNumber: activeState.lapNumber,
            categoryId: cat.id,
            categoryName: cat.name,
            group: cat.group,
            color: cat.color,
            emoji: cat.emoji,
            startWallMs: activeState.activeSliceStartWallMs,
            endWallMs: now,
            note: activeState.currentMemo || ''
          },
          true
        );
      }

      timelineBlocks.sort((a, b) => a.startWallMs - b.startWallMs);
      const categoryTotals = Array.from(catTotalsMap.values()).sort((a, b) => b.durationMs - a.durationMs);
      const totalTrackedMs = totalWorkMs + totalBreakMs + totalOtherMs;
      const goalMs = Math.max(60000, (settings.dailyGoalMinutes || 360) * 60000);
      const goalProgressPercent = Math.min(999, Math.round((totalWorkMs / goalMs) * 100));
      const workAndBreak = totalWorkMs + totalBreakMs;
      const workRatioPercent = workAndBreak > 0 ? Math.round((totalWorkMs / workAndBreak) * 100) : 0;

      return {
        dateKey,
        totalWorkMs,
        totalBreakMs,
        totalOtherMs,
        totalTrackedMs,
        goalMs,
        goalProgressPercent,
        workRatioPercent,
        categoryTotals,
        timelineBlocks,
        hourlySlots
      };
    }

    function computeAggregateFromDateBuckets(dayBuckets, orderedDateKeys, prefixFilter, nowWallMs) {
      const now = nowWallMs != null ? nowWallMs : Date.now();
      const goalMs = Math.max(60000, (settings.dailyGoalMinutes || 360) * 60000);
      let totalWorkMs = 0;
      let totalBreakMs = 0;
      let totalOtherMs = 0;
      const catTotalsMap = new Map();
      const hourlyDistribution = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        workMs: 0,
        breakMs: 0,
        otherMs: 0,
        totalMs: 0
      }));

      function accumulate(seg) {
        const slices = splitIntervalByMidnight(seg.startWallMs, seg.endWallMs);
        for (const sl of slices) {
          if (prefixFilter && !sl.dateKey.startsWith(prefixFilter)) continue;
          const bucket = dayBuckets.get(sl.dateKey);
          if (!bucket) continue;

          if (seg.group === 'WORK') {
            bucket.workMs += sl.durationMs;
            totalWorkMs += sl.durationMs;
          } else if (seg.group === 'BREAK') {
            bucket.breakMs += sl.durationMs;
            totalBreakMs += sl.durationMs;
          } else {
            bucket.otherMs += sl.durationMs;
            totalOtherMs += sl.durationMs;
          }
          bucket.totalMs += sl.durationMs;

          const ex = catTotalsMap.get(seg.categoryId);
          if (ex) ex.durationMs += sl.durationMs;
          else {
            catTotalsMap.set(seg.categoryId, {
              categoryId: seg.categoryId,
              categoryName: seg.categoryName,
              group: seg.group,
              color: seg.color,
              emoji: seg.emoji,
              durationMs: sl.durationMs
            });
          }

          const hSlices = splitSliceByHour(sl.dayStartMs, sl.sliceStartWallMs, sl.sliceEndWallMs);
          for (const hs of hSlices) {
            const hd = hourlyDistribution[hs.hour];
            if (seg.group === 'WORK') hd.workMs += hs.durationMs;
            else if (seg.group === 'BREAK') hd.breakMs += hs.durationMs;
            else hd.otherMs += hs.durationMs;
            hd.totalMs += hs.durationMs;
          }
        }
      }

      for (const seg of segments) accumulate(seg);

      if (activeState.isRunning && activeState.activeSliceStartWallMs > 0 && now > activeState.activeSliceStartWallMs) {
        const cat = getCategoryById(activeState.currentCategoryId);
        accumulate({
          categoryId: cat.id,
          categoryName: cat.name,
          group: cat.group,
          color: cat.color,
          emoji: cat.emoji,
          startWallMs: activeState.activeSliceStartWallMs,
          endWallMs: now
        });
      }

      const days = orderedDateKeys.map((dk) => {
        const b = dayBuckets.get(dk);
        b.goalMet = b.workMs >= goalMs;
        return b;
      });
      const activeWorkDays = days.filter((d) => d.workMs > 0).length;
      const avgWorkMsPerActiveDay = activeWorkDays > 0 ? Math.round(totalWorkMs / activeWorkDays) : 0;
      let bestDay = null;
      for (const d of days) {
        if (d.workMs > 0 && (!bestDay || d.workMs > bestDay.workMs)) bestDay = d;
      }

      return {
        days,
        totalWorkMs,
        totalBreakMs,
        totalOtherMs,
        totalTrackedMs: totalWorkMs + totalBreakMs + totalOtherMs,
        activeWorkDays,
        avgWorkMsPerActiveDay,
        bestDay,
        goalMs,
        categoryTotals: Array.from(catTotalsMap.values()).sort((a, b) => b.durationMs - a.durationMs),
        hourlyDistribution
      };
    }

    function computeMonthlySummary(yearMonth, nowWallMs) {
      const p = String(yearMonth).split('-').map(Number);
      const year = p[0];
      const month = p[1];
      const daysInMonth = new Date(year, month, 0).getDate();
      const firstWeekday = new Date(year, month - 1, 1).getDay();
      const prefix = `${year}-${pad2(month)}-`;

      const buckets = new Map();
      const orderedKeys = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const dk = `${prefix}${pad2(d)}`;
        orderedKeys.push(dk);
        buckets.set(dk, { dateKey: dk, day: d, workMs: 0, breakMs: 0, otherMs: 0, totalMs: 0, goalMet: false });
      }
      const agg = computeAggregateFromDateBuckets(buckets, orderedKeys, prefix, nowWallMs);
      return {
        yearMonth: `${year}-${pad2(month)}`,
        daysInMonth,
        firstWeekday,
        ...agg
      };
    }

    function computeRollingDaysSummary(endDateKey, numDays, nowWallMs) {
      const count = Math.max(1, numDays || 30);
      const buckets = new Map();
      const orderedKeys = [];
      for (let i = count - 1; i >= 0; i--) {
        const dk = shiftDateKey(endDateKey, -i);
        const dayNum = Number(dk.slice(8, 10));
        orderedKeys.push(dk);
        buckets.set(dk, { dateKey: dk, day: dayNum, workMs: 0, breakMs: 0, otherMs: 0, totalMs: 0, goalMet: false });
      }
      const agg = computeAggregateFromDateBuckets(buckets, orderedKeys, null, nowWallMs);
      return {
        startDateKey: orderedKeys[0],
        endDateKey,
        numDays: count,
        ...agg
      };
    }

    function getRecentDateKeys(nowWallMs) {
      const today = formatDateKey(nowWallMs != null ? nowWallMs : Date.now());
      const set = new Set([today]);
      for (const seg of segments) {
        set.add(formatDateKey(seg.startWallMs));
        set.add(formatDateKey(Math.max(seg.startWallMs, seg.endWallMs - 1)));
      }
      return Array.from(set).sort().reverse();
    }

    function exportDetailedCsv(yearMonthFilter) {
      const lines = ['\uFEFFID,SessionID,Lap,Group,Category,StartDateTime,EndDateTime,DurationSec,DurationFormatted,CumulativeSessionFormatted,Note'];
      const sorted = segments
        .filter((s) => {
          if (!yearMonthFilter) return true;
          return formatYearMonth(s.startWallMs) === yearMonthFilter ||
            formatYearMonth(Math.max(s.startWallMs, s.endWallMs - 1)) === yearMonthFilter;
        })
        .slice()
        .sort((a, b) => a.startWallMs - b.startWallMs);
      for (const s of sorted) {
        const startStr = `${formatDateKey(s.startWallMs)} ${formatWallTime(s.startWallMs)}`;
        const endStr = `${formatDateKey(s.endWallMs)} ${formatWallTime(s.endWallMs)}`;
        const durSec = Math.floor(s.durationMs / 1000);
        const durFmt = formatDurationHms(s.durationMs, false);
        const cumFmt = formatDurationHms(s.cumulativeSessionMs || s.durationMs, false);
        const safeCat = String(s.categoryName).replace(/"/g, '""');
        const safeNote = String(s.note || '').replace(/"/g, '""');
        lines.push(
          `${s.id},${s.sessionId},${s.lapNumber},${GROUP_LABELS[s.group] || s.group},"${safeCat}",${startStr},${endStr},${durSec},${durFmt},${cumFmt},"${safeNote}"`
        );
      }
      return lines.join('\r\n');
    }

    function exportDailySummaryCsv(yearMonth, nowWallMs) {
      const m = computeMonthlySummary(yearMonth, nowWallMs);
      const lines = ['\uFEFFDate,WorkFormatted,WorkMinutes,BreakFormatted,BreakMinutes,OtherFormatted,TotalFormatted,GoalPercent'];
      for (const d of m.days) {
        const wMin = Math.round(d.workMs / 60000);
        const bMin = Math.round(d.breakMs / 60000);
        const pct = Math.round((d.workMs / m.goalMs) * 100);
        lines.push(
          `${d.dateKey},${formatDurationHms(d.workMs, false)},${wMin},${formatDurationHms(d.breakMs, false)},${bMin},${formatDurationHms(d.otherMs, false)},${formatDurationHms(d.totalMs, false)},${pct}%`
        );
      }
      return lines.join('\r\n');
    }

    function exportJsonBackup() {
      return JSON.stringify(
        {
          app: 'CHRONOS_PRO',
          version: 2,
          exportedAt: new Date().toISOString(),
          categories,
          segments,
          settings
        },
        null,
        2
      );
    }

    function importJsonBackup(rawText) {
      const parsed = JSON.parse(rawText);
      if (!parsed || !Array.isArray(parsed.segments)) {
        throw new Error('有効なバックアップJSONではありません。');
      }
      if (Array.isArray(parsed.categories) && parsed.categories.length > 0) {
        const existingCatIds = new Set(categories.map((c) => c.id));
        for (const c of parsed.categories) {
          if (c && c.id && !existingCatIds.has(c.id)) {
            categories.push(c);
            existingCatIds.add(c.id);
          }
        }
        saveJson(STORAGE_KEYS.CATEGORIES, categories);
      }
      const existingIds = new Set(segments.map((s) => s.id));
      for (const seg of parsed.segments) {
        if (seg && seg.id && !existingIds.has(seg.id)) {
          segments.push(seg);
          existingIds.add(seg.id);
        }
      }
      persistSegments();
      return segments.length;
    }

    async function hydrateFromPersistentStorage() {
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
        try {
          storagePersisted = await navigator.storage.persist();
        } catch (_) {}
      }
      if (!idb) return false;
      let changed = false;
      try {
        const idbSegments = await idb.get(STORAGE_KEYS.SEGMENTS);
        if (segments.length === 0 && Array.isArray(idbSegments) && idbSegments.length > 0) {
          segments = idbSegments;
          storage.setItem(STORAGE_KEYS.SEGMENTS, JSON.stringify(segments));
          changed = true;
        } else if (segments.length > 0 && (!Array.isArray(idbSegments) || idbSegments.length < segments.length)) {
          await idb.put(STORAGE_KEYS.SEGMENTS, segments);
        }

        const idbCats = await idb.get(STORAGE_KEYS.CATEGORIES);
        if (Array.isArray(idbCats) && idbCats.length > categories.length) {
          categories = idbCats;
          storage.setItem(STORAGE_KEYS.CATEGORIES, JSON.stringify(categories));
          changed = true;
        } else {
          await idb.put(STORAGE_KEYS.CATEGORIES, categories);
        }

        const idbActive = await idb.get(STORAGE_KEYS.ACTIVE);
        if (!activeState.sessionId && idbActive && idbActive.sessionId) {
          activeState = idbActive;
          storage.setItem(STORAGE_KEYS.ACTIVE, JSON.stringify(activeState));
          changed = true;
        } else {
          await idb.put(STORAGE_KEYS.ACTIVE, activeState);
        }
      } catch (_) {}
      return changed;
    }

    function getStorageStats() {
      const recordedDays = new Set();
      for (const seg of segments) {
        recordedDays.add(formatDateKey(seg.startWallMs));
        recordedDays.add(formatDateKey(Math.max(seg.startWallMs, seg.endWallMs - 1)));
      }
      return {
        totalSegments: segments.length,
        recordedDays: recordedDays.size,
        storagePersisted
      };
    }

    function getCategories() {
      return categories.slice();
    }

    function getSettings() {
      return { ...settings };
    }

    function updateSettings(patch) {
      settings = { ...settings, ...patch };
      saveJson(STORAGE_KEYS.SETTINGS, settings);
      return getSettings();
    }

    return {
      getCategories,
      getSettings,
      updateSettings,
      setCurrentMemo,
      getSnapshot,
      startOrResume,
      pause,
      toggleStartPause,
      lap,
      switchCategory,
      toggleBreak,
      stopAndResetSession,
      addCategory,
      addManualSegment,
      updateSegment,
      deleteSegment,
      getSegmentById,
      getCurrentSessionSegments,
      computeDailySummary,
      computeMonthlySummary,
      computeRollingDaysSummary,
      getRecentDateKeys,
      getStorageStats,
      hydrateFromPersistentStorage,
      exportDetailedCsv,
      exportDailySummaryCsv,
      exportJsonBackup,
      importJsonBackup
    };
  }

  global.ChronosEngine = {
    GROUP_LABELS,
    DEFAULT_CATEGORIES,
    createMemoryStorage,
    createEngine,
    formatDateKey,
    formatYearMonth,
    formatYearMonthDisplay,
    shiftYearMonth,
    formatDateDisplay,
    shiftDateKey,
    formatWallTime,
    formatWallTimeShort,
    formatDurationHms,
    formatCompactTime,
    formatTinyDuration,
    formatDurationJa,
    splitIntervalByMidnight,
    splitSliceByHour
  };
})(typeof window !== 'undefined' ? window : globalThis);
