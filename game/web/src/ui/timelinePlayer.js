import {
  TIMELINE_SPEEDS,
  BASE_YEARS_PER_SECOND,
  extractTimelineBounds,
  formatTimelineDate,
} from '../domain/timeline.js';

/**
 * Чистый автомат состояния воспроизведения временной шкалы.
 * Вынесен отдельно от DOM для детерминированного модульного тестирования.
 *
 * @param {{
 *   minYear?: number,
 *   maxYear?: number,
 *   initialYear?: number,
 *   speed?: number,
 *   loop?: boolean
 * }} [options]
 */
export function createTimelineState(options = {}) {
  const minYear = Number.isFinite(options.minYear) ? options.minYear : 2020;
  const maxYear = Number.isFinite(options.maxYear) ? Math.max(minYear, options.maxYear) : minYear;
  let year = Number.isFinite(options.initialYear)
    ? Math.min(maxYear, Math.max(minYear, options.initialYear))
    : maxYear;
  let speed = Number.isFinite(options.speed) && options.speed > 0 ? options.speed : 1;
  let playing = false;
  let loop = Boolean(options.loop);

  const clampYear = (val) => Math.min(maxYear, Math.max(minYear, Number.isFinite(val) ? val : maxYear));

  return {
    getSnapshot() {
      return { year, minYear, maxYear, speed, playing, loop };
    },
    play() {
      if (maxYear <= minYear) {
        playing = false;
        return;
      }
      if (year >= maxYear - 0.001) {
        year = minYear;
      }
      playing = true;
    },
    pause() {
      playing = false;
    },
    togglePlay() {
      if (playing) this.pause();
      else this.play();
      return playing;
    },
    setSpeed(nextSpeed) {
      if (Number.isFinite(nextSpeed) && nextSpeed > 0 && nextSpeed <= 50) {
        speed = nextSpeed;
      }
      return speed;
    },
    setLoop(enabled) {
      loop = Boolean(enabled);
      return loop;
    },
    seek(targetYear) {
      year = clampYear(targetYear);
      return year;
    },
    stepYear(delta) {
      playing = false;
      const base = Math.round(year);
      year = clampYear(base + delta);
      return year;
    },
    advance(dtSeconds) {
      if (!playing || maxYear <= minYear || !Number.isFinite(dtSeconds) || dtSeconds <= 0) {
        return { changed: false, reachedEnd: false, year };
      }
      const next = year + dtSeconds * BASE_YEARS_PER_SECOND * speed;
      if (next >= maxYear) {
        if (loop) {
          const span = maxYear - minYear;
          year = minYear + ((next - minYear) % span);
          return { changed: true, reachedEnd: false, year };
        }
        year = maxYear;
        playing = false;
        return { changed: true, reachedEnd: true, year };
      }
      year = next;
      return { changed: true, reachedEnd: false, year };
    },
  };
}

/**
 * Интерактивная панель управления временем в стиле Felt (плавающая карточка у нижней кромки):
 * Play/Pause, пошаговая перемотка по годам, плавный ползунок с метками лет,
 * выбор скорости (0.5x, 1x, 2x, 3x, 5x, 10x), повтор и горячие клавиши.
 *
 * @param {HTMLElement} containerEl
 * @param {{ onTimeChange?: (year: number, meta: { playing: boolean, speed: number, scrubbing: boolean }) => void }} [callbacks]
 */
export function createTimelinePlayer(containerEl, callbacks = {}) {
  let state = createTimelineState({ minYear: 2020, maxYear: 2026, initialYear: 2026, speed: 1 });
  let rafId = 0;
  let lastNow = 0;
  let active = false;
  let scrubbing = false;
  let summaryText = '';

  // Ссылки на живые DOM-узлы, чтобы не пересобирать DOM на каждом кадре rAF
  let playBtn = null;
  let rangeInput = null;
  let dateLabelEl = null;
  let summaryEl = null;
  let loopBtn = null;
  let speedButtons = new Map();
  let tickButtons = new Map();

  function emit(isScrubbing = false) {
    const snap = state.getSnapshot();
    syncVisuals(snap);
    callbacks.onTimeChange?.(snap.year, {
      playing: snap.playing,
      speed: snap.speed,
      scrubbing: isScrubbing,
    });
  }

  function syncVisuals(snap = state.getSnapshot()) {
    if (!playBtn || !rangeInput || !dateLabelEl) return;

    playBtn.setAttribute('aria-pressed', String(snap.playing));
    playBtn.setAttribute('aria-label', snap.playing ? 'Пауза (Пробел)' : 'Воспроизвести рост (Пробел)');
    playBtn.classList.toggle('playing', snap.playing);
    playBtn.textContent = snap.playing ? '❚❚ Пауза' : '▶ Пуск';

    const span = Math.max(0.0001, snap.maxYear - snap.minYear);
    const pct = Math.min(100, Math.max(0, ((snap.year - snap.minYear) / span) * 100));
    rangeInput.value = snap.year.toFixed(3);
    rangeInput.style.setProperty('--timeline-progress', `${pct.toFixed(2)}%`);
    rangeInput.setAttribute('aria-valuetext', formatTimelineDate(snap.year));

    dateLabelEl.textContent = formatTimelineDate(snap.year);
    if (summaryEl) {
      summaryEl.textContent = summaryText;
    }

    if (loopBtn) {
      loopBtn.setAttribute('aria-pressed', String(snap.loop));
      loopBtn.classList.toggle('active', snap.loop);
    }

    for (const [spd, btn] of speedButtons.entries()) {
      const isCurrent = Math.abs(spd - snap.speed) < 0.001;
      btn.classList.toggle('active', isCurrent);
      btn.setAttribute('aria-pressed', String(isCurrent));
    }

    const nearest = Math.round(snap.year);
    for (const [yr, btn] of tickButtons.entries()) {
      btn.classList.toggle('active', yr === nearest);
    }
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function tick(now) {
    if (!active) return;
    const dt = lastNow ? Math.min(0.06, Math.max(0, (now - lastNow) / 1000)) : 0;
    lastNow = now;

    const snapBefore = state.getSnapshot();
    if (!snapBefore.playing) {
      rafId = 0;
      return;
    }

    const res = state.advance(dt);
    if (res.changed) {
      emit(false);
    }
    if (state.getSnapshot().playing) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
      syncVisuals();
    }
  }

  function startLoop() {
    stopLoop();
    lastNow = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function buildDom(bounds) {
    containerEl.replaceChildren();
    speedButtons = new Map();
    tickButtons = new Map();

    // Верхняя строка: транспорт, текущая дата/сводка и скорости
    const topRow = document.createElement('div');
    topRow.className = 'timeline-top';

    const transport = document.createElement('div');
    transport.className = 'timeline-transport';

    playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.id = 'btn-timeline-play';
    playBtn.className = 'tl-play-btn';
    playBtn.title = 'Запустить или приостановить рост технологий (Пробел)';
    playBtn.addEventListener('click', () => {
      const nowPlaying = state.togglePlay();
      if (nowPlaying) {
        emit(false);
        startLoop();
      } else {
        stopLoop();
        emit(false);
      }
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'tl-icon-btn';
    resetBtn.title = `В начало (${bounds.minYear})`;
    resetBtn.setAttribute('aria-label', `Перейти к ${bounds.minYear} году`);
    resetBtn.textContent = '⏮';
    resetBtn.addEventListener('click', () => {
      state.pause();
      stopLoop();
      state.seek(bounds.minYear);
      emit(false);
    });

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'tl-icon-btn';
    prevBtn.title = 'На год назад (клавиша ,)';
    prevBtn.setAttribute('aria-label', 'На год назад');
    prevBtn.textContent = '−1г';
    prevBtn.addEventListener('click', () => {
      stopLoop();
      state.stepYear(-1);
      emit(false);
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'tl-icon-btn';
    nextBtn.title = 'На год вперёд (клавиша .)';
    nextBtn.setAttribute('aria-label', 'На год вперёд');
    nextBtn.textContent = '+1г';
    nextBtn.addEventListener('click', () => {
      stopLoop();
      state.stepYear(1);
      emit(false);
    });

    loopBtn = document.createElement('button');
    loopBtn.type = 'button';
    loopBtn.className = 'tl-icon-btn tl-loop-btn';
    loopBtn.title = 'Повторять анимацию по кругу';
    loopBtn.setAttribute('aria-label', 'Повтор по кругу');
    loopBtn.setAttribute('aria-pressed', 'false');
    loopBtn.textContent = '↻';
    loopBtn.addEventListener('click', () => {
      state.setLoop(!state.getSnapshot().loop);
      syncVisuals();
    });

    transport.append(playBtn, resetBtn, prevBtn, nextBtn, loopBtn);

    const readout = document.createElement('div');
    readout.className = 'timeline-readout';

    const kicker = document.createElement('span');
    kicker.className = 'tl-kicker';
    kicker.textContent = 'СРЕЗ ВРЕМЕНИ';

    dateLabelEl = document.createElement('time');
    dateLabelEl.id = 'timeline-current-date';
    dateLabelEl.className = 'tl-date';

    summaryEl = document.createElement('span');
    summaryEl.id = 'timeline-summary';
    summaryEl.className = 'tl-summary';

    readout.append(kicker, dateLabelEl, summaryEl);

    const speedGroup = document.createElement('div');
    speedGroup.className = 'timeline-speeds';
    speedGroup.setAttribute('role', 'group');
    speedGroup.setAttribute('aria-label', 'Скорость воспроизведения');

    const speedLabel = document.createElement('span');
    speedLabel.className = 'tl-speed-label';
    speedLabel.textContent = 'СКОРОСТЬ';
    speedGroup.appendChild(speedLabel);

    for (const spd of TIMELINE_SPEEDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tl-speed-btn';
      btn.dataset.speed = String(spd);
      btn.textContent = `${spd}x`;
      btn.addEventListener('click', () => {
        state.setSpeed(spd);
        emit(false);
      });
      speedButtons.set(spd, btn);
      speedGroup.appendChild(btn);
    }

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.id = 'btn-collapse-timeline';
    collapseBtn.className = 'icon-btn tl-collapse-btn';
    collapseBtn.setAttribute('aria-expanded', 'true');
    collapseBtn.setAttribute('aria-label', 'Свернуть панель времени');
    collapseBtn.title = 'Свернуть / развернуть шкалу времени';
    collapseBtn.textContent = '−';
    collapseBtn.addEventListener('click', () => {
      const collapsed = containerEl.classList.toggle('collapsed');
      collapseBtn.textContent = collapsed ? '+' : '−';
      collapseBtn.setAttribute('aria-expanded', String(!collapsed));
      collapseBtn.setAttribute('aria-label', collapsed ? 'Развернуть панель времени' : 'Свернуть панель времени');
    });

    topRow.append(transport, readout, speedGroup, collapseBtn);

    // Нижняя строка: ползунок и кликабельные метки лет
    const trackWrap = document.createElement('div');
    trackWrap.className = 'timeline-track-wrap';

    rangeInput = document.createElement('input');
    rangeInput.type = 'range';
    rangeInput.id = 'timeline-scrubber';
    rangeInput.className = 'timeline-scrubber';
    rangeInput.min = String(bounds.minYear);
    rangeInput.max = String(bounds.maxYear);
    rangeInput.step = '0.01';
    rangeInput.setAttribute('aria-label', 'Перемотка времени по годам');

    rangeInput.addEventListener('pointerdown', () => {
      scrubbing = true;
      state.pause();
      stopLoop();
    });
    rangeInput.addEventListener('input', () => {
      state.pause();
      stopLoop();
      state.seek(Number(rangeInput.value));
      emit(true);
    });
    rangeInput.addEventListener('change', () => {
      scrubbing = false;
      state.seek(Number(rangeInput.value));
      emit(false);
    });

    const ticksRow = document.createElement('div');
    ticksRow.className = 'timeline-ticks';
    for (const yr of bounds.years) {
      const tickBtn = document.createElement('button');
      tickBtn.type = 'button';
      tickBtn.className = 'tl-tick';
      tickBtn.dataset.year = String(yr);
      tickBtn.textContent = String(yr);
      tickBtn.addEventListener('click', () => {
        state.pause();
        stopLoop();
        state.seek(yr);
        emit(false);
      });
      tickButtons.set(yr, tickBtn);
      ticksRow.appendChild(tickBtn);
    }

    trackWrap.append(rangeInput, ticksRow);
    containerEl.append(topRow, trackWrap);
  }

  function onKeyDown(e) {
    if (document.body.dataset.flight) return;
    if (!active || containerEl.hidden) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) && e.target !== rangeInput) return;

    if (e.code === 'Space' && e.target !== rangeInput && e.target?.tagName !== 'BUTTON') {
      e.preventDefault();
      const nowPlaying = state.togglePlay();
      if (nowPlaying) {
        emit(false);
        startLoop();
      } else {
        stopLoop();
        emit(false);
      }
    } else if (e.key === ',' || e.key === 'б') {
      stopLoop();
      state.stepYear(-1);
      emit(false);
    } else if (e.key === '.' || e.key === 'ю') {
      stopLoop();
      state.stepYear(1);
      emit(false);
    } else if (e.key === '[' || e.key === 'х') {
      const idx = TIMELINE_SPEEDS.indexOf(state.getSnapshot().speed);
      if (idx > 0) {
        state.setSpeed(TIMELINE_SPEEDS[idx - 1]);
        emit(false);
      }
    } else if (e.key === ']' || e.key === 'ъ') {
      const idx = TIMELINE_SPEEDS.indexOf(state.getSnapshot().speed);
      if (idx >= 0 && idx < TIMELINE_SPEEDS.length - 1) {
        state.setSpeed(TIMELINE_SPEEDS[idx + 1]);
        emit(false);
      }
    }
  }

  addEventListener('keydown', onKeyDown);

  return {
    /**
     * Подключает плеер к новому городу и сбрасывает состояние на последний доступный год.
     *
     * @param {object} bundle
     */
    mount(bundle) {
      stopLoop();
      const bounds = extractTimelineBounds(bundle);
      active = bounds.hasHistory;
      containerEl.hidden = !active;
      if (!active) {
        containerEl.replaceChildren();
        return bounds;
      }
      const prevSpeed = state.getSnapshot().speed;
      const prevLoop = state.getSnapshot().loop;
      state = createTimelineState({
        minYear: bounds.minYear,
        maxYear: bounds.maxYear,
        initialYear: bounds.maxYear,
        speed: prevSpeed,
        loop: prevLoop,
      });
      summaryText = '';
      buildDom(bounds);
      syncVisuals();
      return bounds;
    },
    setSummary(text) {
      summaryText = text || '';
      if (summaryEl) summaryEl.textContent = summaryText;
    },
    setYear(year) {
      state.seek(year);
      emit(false);
    },
    play() {
      state.play();
      emit(false);
      startLoop();
    },
    pause() {
      state.pause();
      stopLoop();
      emit(false);
    },
    setSpeed(spd) {
      state.setSpeed(spd);
      emit(false);
    },
    getState() {
      return state.getSnapshot();
    },
    isScrubbing() {
      return scrubbing;
    },
    unmount() {
      active = false;
      stopLoop();
      state.pause();
      containerEl.hidden = true;
    },
    dispose() {
      active = false;
      stopLoop();
      removeEventListener('keydown', onKeyDown);
      containerEl.replaceChildren();
    },
  };
}
