(function (global) {
  'use strict';

  function createPipController(options) {
    const E = global.ChronosEngine;
    const engine = options.engine;
    const pipCanvas = options.pipCanvas;
    const previewCanvas = options.previewCanvas;
    const pipVideo = options.pipVideo;
    const onAction = options.onAction || function () {};
    const onPipStateChange = options.onPipStateChange || function () {};
    const onNotify = options.onNotify || function () {};

    let pipStream = null;
    let pipVideoTrack = null;
    let pipAudioCtx = null;
    let lastMediaMetaSec = -1;

    function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2.5; ctx.stroke(); }
    }

    function drawHud(canvas, snap, todaySummary, settings) {
      if (!canvas) return;
      const w = settings.pipAspect === 'COMPACT' ? 720 : 952;
      const h = 400;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      const isBreak = snap.currentCategory.group === 'BREAK';
      const isOther = snap.currentCategory.group === 'OTHER';
      const catColor = snap.currentCategory.color || (isBreak ? '#fbbf24' : '#38bdf8');

      // Background gradient (subtle amber tint when on Break)
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, isBreak ? '#161106' : '#070b14');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Top accent strip + border
      ctx.fillStyle = catColor;
      ctx.fillRect(0, 0, w, 12);
      ctx.strokeStyle = catColor + '99';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);

      const skin = settings.pipSkin || 'CAPSULE';
      const lapStr = E.formatCompactTime(snap.currentLapElapsedMs);
      const totalStr = E.formatCompactTime(snap.totalSessionElapsedMs);
      const workStr = E.formatCompactTime(todaySummary.totalWorkMs);
      const breakStr = E.formatCompactTime(todaySummary.totalBreakMs);
      const otherStr = E.formatCompactTime(todaySummary.totalOtherMs);
      const streakStr = E.formatCompactTime(snap.continuousWorkElapsedMs);
      const goalPct = Math.min(100, todaySummary.goalProgressPercent);

      if (skin === 'CAPSULE') {
        // Exact Android 16 Status-Bar Pill style: ( ⏱ 5:13:02 )
        ctx.fillStyle = '#0b0f16';
        ctx.fillRect(0, 0, w, h);

        const pillW = w - 76;
        const pillH = 264;
        const pillX = (w - pillW) / 2;
        const pillY = (h - pillH) / 2;
        const radius = pillH / 2;
        const borderCol = isBreak ? '#b45309' : (snap.isRunning ? '#3f444c' : '#2d3138');
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, radius, '#141519', borderCol);

        const metric = settings.pipCapsuleMetric || 'LAP';
        const displayStr = metric === 'DAILY_WORK'
          ? workStr
          : (metric === 'TOTAL' ? totalStr : lapStr);

        // Vector Stopwatch Icon (⏱) on the left inside capsule
        const iconCol = isBreak ? '#fbbf24' : '#e8eaed';
        const cy = pillY + pillH / 2 + 8;
        const r = 46;
        const icx = pillX + (displayStr.length >= 7 ? 128 : 158);

        ctx.strokeStyle = iconCol;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(icx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        // Top crown stem & cap
        ctx.fillStyle = iconCol;
        ctx.fillRect(icx - 17, cy - r - 20, 34, 10);
        ctx.fillRect(icx - 6, cy - r - 12, 12, 12);

        // 45 deg top-right pusher
        ctx.save();
        ctx.translate(icx + Math.cos(-Math.PI / 4) * (r + 8), cy + Math.sin(-Math.PI / 4) * (r + 8));
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-10, -5, 20, 10);
        ctx.restore();

        // Vertical hand inside dial
        ctx.fillRect(icx - 5, cy - r + 16, 10, r - 10);

        // Bold geometric sans readout matching screenshot
        ctx.fillStyle = isBreak ? '#fde68a' : '#f1f3f4';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const fontSize = displayStr.length >= 7 ? (w >= 900 ? 142 : 108) : (w >= 900 ? 156 : 124);
        ctx.font = `700 ${fontSize}px Roboto, "Segoe UI", system-ui, sans-serif`;
        ctx.fillText(displayStr, icx + r + 32, cy - 2);

        // Subtle pause / mode indicator if paused
        if (snap.isPaused) {
          ctx.fillStyle = '#fbbf24';
          ctx.font = '700 24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('⏸ 一時停止中', w / 2, h - 22);
        }
        return;
      }

      // Header bar
      ctx.fillStyle = isBreak ? '#fde68a' : '#e2e8f0';
      ctx.font = '700 34px sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      const modeTag = isBreak ? '☕休憩計測中' : (isOther ? '📌その他' : '●稼働中');
      const statusTxt = snap.isRunning ? modeTag : (snap.isPaused ? '⏸一時停止' : '■待機');
      ctx.fillText(`${snap.currentCategory.emoji} ${snap.currentCategory.name} #${snap.lapNumber}`, 28, 28);

      ctx.textAlign = 'right';
      if (skin === 'QUAD') {
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 30px monospace';
        ctx.fillText(`総 ${totalStr}`, w - 28, 30);
      } else {
        ctx.fillStyle = snap.isRunning ? (isBreak ? '#fbbf24' : '#34d399') : '#94a3b8';
        ctx.font = '700 32px sans-serif';
        ctx.fillText(statusTxt, w - 28, 28);
      }

      if (skin === 'QUAD') {
        // Left: Giant Lap/Break Timer + Status + Continuous Work Streak
        const splitX = Math.round(w * 0.56);
        ctx.textAlign = 'left';
        ctx.fillStyle = snap.isRunning ? (isBreak ? '#fbbf24' : '#34d399') : '#94a3b8';
        ctx.font = '700 26px sans-serif';
        ctx.fillText(
          isBreak ? `▶ 今回の休憩時間 (${statusTxt})` : `▶ 現在ラップ (${statusTxt})`,
          28,
          88
        );

        ctx.fillStyle = isBreak ? '#fef3c7' : '#ffffff';
        ctx.font = `800 ${w >= 900 ? 116 : 90}px monospace`;
        ctx.textBaseline = 'middle';
        ctx.fillText(lapStr, 26, 206);

        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 26px monospace';
        const subLeft = isBreak
          ? `総計測 ${totalStr} ｜ 達成 ${todaySummary.goalProgressPercent}%`
          : `連続稼働 ${streakStr} ｜ 達成 ${todaySummary.goalProgressPercent}%`;
        ctx.fillText(subLeft, 28, 300);

        // Right: 3 Color-Coded Metric Tiles (Work, Break, Other)
        const boxX = splitX + 10;
        const boxW = w - boxX - 24;
        const boxH = 82;
        const tiles = [
          { label: '💼 本日稼働', val: workStr, color: '#38bdf8', active: snap.isRunning && !isBreak && !isOther, y: 80 },
          { label: '☕ 休憩合計', val: breakStr, color: '#fbbf24', active: snap.isRunning && isBreak, y: 172 },
          { label: '📌 その他', val: otherStr, color: '#a78bfa', active: snap.isRunning && isOther, y: 264 }
        ];
        tiles.forEach((t) => {
          drawRoundedRect(
            ctx,
            boxX,
            t.y,
            boxW,
            boxH,
            14,
            t.active ? t.color + '2e' : 'rgba(30, 41, 59, 0.72)',
            t.active ? t.color : 'rgba(51, 65, 85, 0.8)'
          );
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '700 22px sans-serif';
          ctx.fillText(t.label, boxX + 14, t.y + 10);

          ctx.textAlign = 'right';
          ctx.fillStyle = t.color;
          ctx.font = '800 32px monospace';
          ctx.fillText(t.val, boxX + boxW - 14, t.y + 40);
        });
      } else if (skin === 'DUAL') {
        const midX = w / 2;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(midX, 88);
        ctx.lineTo(midX, h - 86);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 26px sans-serif';
        ctx.fillText(isBreak ? '今回の休憩 (0起点)' : '現在ラップ (0起点)', midX / 2, 98);
        ctx.fillText('総計測時間 (継続)', midX + midX / 2, 98);

        ctx.fillStyle = isBreak ? '#fde68a' : '#ffffff';
        ctx.font = `800 ${w >= 900 ? 102 : 82}px monospace`;
        ctx.fillText(lapStr, midX / 2, 162);

        ctx.fillStyle = '#38bdf8';
        ctx.fillText(totalStr, midX + midX / 2, 162);

        ctx.font = '700 28px monospace';
        ctx.fillStyle = '#38bdf8';
        ctx.textAlign = 'left';
        ctx.fillText(`稼 ${workStr}`, 34, h - 72);
        ctx.fillStyle = '#fbbf24';
        ctx.textAlign = 'center';
        ctx.fillText(`休 ${breakStr}`, w / 2, h - 72);
        ctx.fillStyle = '#a78bfa';
        ctx.textAlign = 'right';
        ctx.fillText(`他 ${otherStr}`, w - 34, h - 72);
      } else if (skin === 'GAUGE') {
        const ringCx = 162;
        const ringCy = 222;
        const ringR = 100;

        ctx.lineWidth = 20;
        ctx.strokeStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const sweep = (Math.PI * 2 * goalPct) / 100;
        ctx.strokeStyle = catColor;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ringCx, ringCy, ringR, -Math.PI / 2, -Math.PI / 2 + sweep);
        ctx.stroke();
        ctx.lineCap = 'butt';

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 42px monospace';
        ctx.fillText(`${todaySummary.goalProgressPercent}%`, ringCx, ringCy - 8);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 22px sans-serif';
        ctx.fillText('目標達成', ringCx, ringCy + 34);

        const rightX = w - 34;
        ctx.textAlign = 'right';
        ctx.fillStyle = isBreak ? '#fde68a' : '#ffffff';
        ctx.font = `800 ${w >= 900 ? 116 : 90}px monospace`;
        ctx.fillText(lapStr, rightX, 174);

        ctx.font = '700 32px monospace';
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(`総 ${totalStr}  ｜  稼 ${workStr}`, rightX, 272);
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(`☕ 休憩合計 ${breakStr}`, rightX, 322);
      } else {
        // MINIMAL sleek clock-side HUD with Work & Break
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isBreak ? '#fde68a' : '#ffffff';
        if (settings.pipDisplayFormat === 'LAP_ONLY') {
          ctx.font = `800 ${w >= 900 ? 176 : 140}px monospace`;
          ctx.fillText(lapStr, w / 2, 210);
        } else {
          ctx.font = `800 ${w >= 900 ? 142 : 114}px monospace`;
          ctx.fillText(lapStr, w / 2, 188);

          ctx.font = '700 32px monospace';
          const bottomTxt = settings.pipDisplayFormat === 'LAP_AND_DAILY_WORK'
            ? `稼 ${workStr}  ｜  ☕休 ${breakStr}  ｜  総 ${totalStr}`
            : `総 ${totalStr}  ｜  稼 ${workStr}  ｜  ☕休 ${breakStr}`;
          ctx.fillStyle = '#93c5fd';
          ctx.fillText(bottomTxt, w / 2, h - 68);
        }
      }

      // Optional bottom MediaSession legend when in Controls mode
      if (!settings.pipCoexistAudio) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(0, h - 42, w, 30);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 20px sans-serif';
        ctx.fillText('⏮ 休憩⇄稼働   |   ⏯ 一時停止/再開   |   ⏭ ラップ(0へ)', w / 2, h - 27);
      }

      // Bottom 3-color proportional daily bar (Work / Break / Other)
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, h - 12, w, 12);
      const tracked = todaySummary.totalTrackedMs;
      if (tracked > 0) {
        const wW = (todaySummary.totalWorkMs / tracked) * w;
        const bW = (todaySummary.totalBreakMs / tracked) * w;
        const oW = (todaySummary.totalOtherMs / tracked) * w;
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(0, h - 12, wW, 12);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(wW, h - 12, bW, 12);
        ctx.fillStyle = '#a78bfa';
        ctx.fillRect(wW + bW, h - 12, oW, 12);
      }
    }

    function updateMediaMetadata(snap, todaySummary) {
      if (!('mediaSession' in navigator)) return;
      const sec = Math.floor(snap.totalSessionElapsedMs / 1000);
      if (sec === lastMediaMetaSec) return;
      lastMediaMetaSec = sec;
      try {
        const lapStr = E.formatCompactTime(snap.currentLapElapsedMs);
        const workStr = E.formatCompactTime(todaySummary.totalWorkMs);
        const breakStr = E.formatCompactTime(todaySummary.totalBreakMs);
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `${snap.currentCategory.emoji} ${snap.currentCategory.name} ${lapStr}`,
          artist: `稼 ${workStr} / ☕休 ${breakStr} ｜ ⏮休憩切替 ⏭ラップ0`,
          album: 'CHRONOS PRO'
        });
      } catch (_) {}
    }

    function updateFrames(snap, todaySummary, settings) {
      drawHud(pipCanvas, snap, todaySummary, settings);
      if (previewCanvas) {
        drawHud(previewCanvas, snap, todaySummary, settings);
      }
      if (!settings.pipCoexistAudio) {
        updateMediaMetadata(snap, todaySummary);
      }
      if (pipVideoTrack && typeof pipVideoTrack.requestFrame === 'function') {
        try { pipVideoTrack.requestFrame(); } catch (_) {}
      }
    }

    function ensureStream(settings) {
      if (!pipStream) {
        pipStream = pipCanvas.captureStream(4);
        pipVideoTrack = pipStream.getVideoTracks()[0] || null;
      }

      const audioTracks = pipStream.getAudioTracks();
      if (settings.pipCoexistAudio) {
        audioTracks.forEach((t) => {
          pipStream.removeTrack(t);
          t.stop();
        });
        pipVideo.muted = true;
      } else {
        if (audioTracks.length === 0) {
          try {
            const AC = global.AudioContext || global.webkitAudioContext;
            if (AC) {
              pipAudioCtx = pipAudioCtx || new AC();
              if (pipAudioCtx.state === 'suspended') pipAudioCtx.resume();
              const osc = pipAudioCtx.createOscillator();
              const gain = pipAudioCtx.createGain();
              gain.gain.value = 0.00001;
              const dest = pipAudioCtx.createMediaStreamDestination();
              osc.connect(gain);
              gain.connect(dest);
              osc.start();
              dest.stream.getAudioTracks().forEach((t) => pipStream.addTrack(t));
            }
          } catch (_) {}
        }
        pipVideo.muted = false;
        setupMediaSession();
      }

      if (pipVideo.srcObject !== pipStream) {
        pipVideo.srcObject = pipStream;
      }
    }

    function setupMediaSession() {
      if (!('mediaSession' in navigator)) return;
      try {
        navigator.mediaSession.setActionHandler('play', () => {
          engine.startOrResume();
          onAction();
          try { pipVideo.play(); } catch (_) {}
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          engine.pause();
          onAction();
        });
        navigator.mediaSession.setActionHandler('nexttrack', () => {
          engine.lap();
          onAction();
        });
        navigator.mediaSession.setActionHandler('previoustrack', () => {
          engine.toggleBreak();
          onAction();
        });
      } catch (_) {}
    }

    async function toggle(snap, todaySummary) {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        onPipStateChange(false);
        return false;
      }

      if (!document.pictureInPictureEnabled || typeof pipVideo.requestPictureInPicture !== 'function') {
        onNotify('このブラウザは小窓(PiP)に非対応です。AndroidのChromeでお試しください。');
        return false;
      }

      const settings = engine.getSettings();
      updateFrames(snap, todaySummary, settings);
      ensureStream(settings);

      try {
        await pipVideo.play();
        await pipVideo.requestPictureInPicture();
        onPipStateChange(true);
        onNotify('PiP小窓を表示しました。2本指ピンチ縮小して時計横へドラッグできます');
        return true;
      } catch (err) {
        onNotify('小窓を開けませんでした: ' + (err && err.message ? err.message : err));
        return false;
      }
    }

    if (pipVideo) {
      pipVideo.addEventListener('leavepictureinpicture', () => onPipStateChange(false));
    }

    return {
      drawHud,
      updateFrames,
      ensureStream,
      toggle,
      isOpen: () => Boolean(document.pictureInPictureElement)
    };
  }

  global.ChronosPip = { createPipController };
})(typeof window !== 'undefined' ? window : globalThis);
