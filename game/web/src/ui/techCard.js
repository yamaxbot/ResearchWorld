import { deriveBuildingState } from '../domain/buildingState.js';
import { deriveInterestActivity } from '../domain/activity.js';
import { formatTimelineDate } from '../domain/timeline.js';

const DYNAMICS_LABELS = {
  growth: 'Рост интереса',
  stable: 'Стабильно',
  decline: 'Измеренный спад',
  no_data: 'Нет данных',
};

const MATURITY_LABELS = {
  1: '1 / 4 — Исследовательская',
  2: '2 / 4 — Ранняя',
  3: '3 / 4 — Развивающаяся',
  4: '4 / 4 — Зрелая',
};

/**
 * Безопасная загрузка текста рассказа (loadTechnologyNarrative из game/docs/functions.md §4).
 */
export function loadTechnologyNarrative(technologyId, bundle) {
  const tech = bundle.technologies.find((t) => t.id === technologyId);
  if (!tech) return { ok: false, code: 'historical_content_unavailable' };
  return {
    ok: true,
    releaseId: bundle.releaseId,
    generatedAt: bundle.generatedAt,
    isSynthetic: bundle.isSynthetic,
    narrative: tech.narrative,
  };
}

/**
 * Вычисляет форматированные подписи метрик технологии с учётом активного среза таймлайна.
 */
function formatTechCardMetrics(tech, bundle, bState, activity) {
  const popText =
    bState.quality === 'no_data'
      ? 'Нет данных'
      : `${Math.round(bState.rawPopularity * 100)} / 100${bState.capped ? ' (огр. на 3D)' : ''}`;
  const spreadText =
    tech.metrics.spread === null ? 'Нет данных' : `${Math.round(tech.metrics.spread * 100)}%`;
  const maturityText =
    tech.metrics.maturity === null
      ? 'Нет данных'
      : MATURITY_LABELS[tech.metrics.maturity] || String(tech.metrics.maturity);
  const interestText =
    activity.quality === 'no_data'
      ? 'Нет данных (только фон)'
      : `${Math.round(activity.interest * 100)}% · высота ~${Math.round(bState.targetHeight)} м`;

  const ts = tech.timelineStats;
  const activeYear = bundle.timeline?.year;
  const annualText = ts
    ? ts.annualCount.toLocaleString('ru-RU')
    : (tech.analytics?.recentVolume ?? 0).toLocaleString('ru-RU');
  const twoYearText = ts
    ? ts.twoYearVolume.toLocaleString('ru-RU')
    : (tech.analytics?.recentVolume ?? 0).toLocaleString('ru-RU');
  const growthVal = ts ? ts.growth : (tech.analytics?.growth ?? 0);
  const growthText = `${((2 ** growthVal - 1) * 100).toFixed(1)}%`;

  return {
    popText,
    spreadText,
    maturityText,
    interestText,
    annualText,
    twoYearText,
    growthText,
    timelineLabel: Number.isFinite(activeYear) ? `Срез: ${formatTimelineDate(activeYear)}` : null,
  };
}

/**
 * Управление карточкой технологии (openTechnologyCard / closeTechnologyCard / updateTimelineMetrics).
 * Все тексты отображаются через textContent (защита от произвольного HTML).
 */
export function createTechCardController(panelEl, callbacks) {
  let currentTechId = null;

  function closeTechnologyCard() {
    currentTechId = null;
    panelEl.hidden = true;
    panelEl.innerHTML = '';
    callbacks.onClose?.();
  }

  function openTechnologyCard(technologyId, bundle, sceneMetrics = null) {
    const tech = bundle.technologies.find((t) => t.id === technologyId);
    if (!tech) return;
    currentTechId = technologyId;

    const district = bundle.districts.find((d) => d.id === tech.districtId);
    const plot = bundle.plots.find((p) => p.id === tech.plotId);
    const bState = deriveBuildingState(
      { technologyId: tech.id, ...tech.metrics, lifecycle: tech.lifecycle },
      { version: 'demo-v1', minHeight: 14 },
      plot,
      bundle.assetManifest,
    );
    const activity = deriveInterestActivity(
      { technologyId: tech.id, interest: tech.metrics.interest },
      { version: 'demo-v1' },
    );
    const lot = (bundle.parkingLots || []).find((l) => l.districtId === tech.districtId);
    const lotLive = lot && sceneMetrics?.parking?.[lot.id];
    const narRes = loadTechnologyNarrative(technologyId, bundle);
    const fmt = formatTechCardMetrics(tech, bundle, bState, activity);

    panelEl.innerHTML = '';

    // Шапка карточки
    const head = document.createElement('div');
    head.className = 'panel-head';

    const title = document.createElement('h2');
    title.textContent = tech.name;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.id = 'btn-close-card';
    closeBtn.setAttribute('aria-label', 'Закрыть карточку');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', closeTechnologyCard);

    head.append(title, closeBtn);
    panelEl.appendChild(head);

    const body = document.createElement('div');
    body.className = 'card-body';

    // Бейджи контекста
    const badges = document.createElement('div');
    badges.className = 'card-badges';

    const mkTag = (text, cls = '', key = '') => {
      const s = document.createElement('span');
      s.className = cls ? `tag ${cls}` : 'tag';
      if (key) s.dataset.tagKey = key;
      s.textContent = text;
      return s;
    };

    badges.appendChild(mkTag(`Район: ${district?.name || tech.districtId}`));
    badges.appendChild(
      mkTag(DYNAMICS_LABELS[bState.dynamics] || bState.dynamics, bState.dynamics, 'dynamics'),
    );
    if (fmt.timelineLabel) {
      badges.appendChild(mkTag(fmt.timelineLabel, 'timeline-tag', 'timeline'));
    }
    if (tech.lifecycle === 'construction') {
      badges.appendChild(mkTag('Стройплощадка · новое направление', 'construction'));
    }
    if (bState.capped) {
      badges.appendChild(mkTag('Выше визуальной шкалы', 'capped'));
    }
    badges.appendChild(
      mkTag(
        `${bundle.isSynthetic ? 'Демо-данные' : 'OpenAlex'} · ${new Date(bundle.generatedAt).toLocaleDateString('ru-RU')}`,
      ),
    );
    body.appendChild(badges);

    // Кнопки действий: приближение камеры + добавление в «Мой город» (для реальных технологий)
    const actionRow = document.createElement('div');
    actionRow.className = 'card-action-row';

    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'nav-btn primary';
    focusBtn.id = 'btn-focus-building';
    focusBtn.textContent = 'Приблизить камеру';
    focusBtn.addEventListener('click', () => callbacks.onFocus?.(tech.id));
    actionRow.appendChild(focusBtn);

    if (!bundle.isSynthetic && callbacks.onToggleCustomCity) {
      const saved = Boolean(callbacks.isInCustomCity?.(tech.id));
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.id = 'btn-save-custom-city';
      saveBtn.className = saved ? 'nav-btn custom-save-btn saved' : 'nav-btn custom-save-btn';
      saveBtn.textContent = saved ? '✓ В моём городе' : '+ В мой город';
      saveBtn.addEventListener('click', () => {
        const nowSaved = callbacks.onToggleCustomCity?.(tech, bundle);
        saveBtn.classList.toggle('saved', Boolean(nowSaved));
        saveBtn.textContent = nowSaved ? '✓ В моём городе' : '+ В мой город';
      });
      actionRow.appendChild(saveBtn);
    }

    body.appendChild(actionRow);

    // Сетка метрик
    const metricsGrid = document.createElement('div');
    metricsGrid.className = 'metrics-grid';

    const addMetric = (label, val, key = '') => {
      const box = document.createElement('div');
      box.className = 'metric-box';
      const l = document.createElement('div');
      l.className = 'metric-label';
      l.textContent = label;
      const v = document.createElement('div');
      v.className = 'metric-val';
      if (key) v.dataset.metricKey = key;
      v.textContent = val;
      box.append(l, v);
      metricsGrid.appendChild(box);
    };

    addMetric(
      bundle.sourceMode === 'weak' ? 'Потенциал сигнала (высота)' : 'Индекс высоты на срезе',
      fmt.popText,
      'pop',
    );
    if (bundle.isSynthetic) {
      addMetric('Распространение (основание)', fmt.spreadText, 'spread');
      addMetric('Зрелость (архитектура)', fmt.maturityText, 'maturity');
      addMetric('Относительный интерес', fmt.interestText, 'interest');
    } else {
      addMetric('Публикаций в выбранный год', fmt.annualText, 'annual');
      addMetric('Объём за 2 года на срезе', fmt.twoYearText, 'twoYear');
      addMetric('Сглаженный рост к прошлым годам', fmt.growthText, 'growth');
    }

    if (lotLive) {
      addMetric('Парковка района', `${lotLive.occupied} / ${lotLive.capacity} мест занято`);
      addMetric(
        'Статус данных',
        bundle.isSynthetic ? 'Синтетический демо-набор' : 'Публикационная статистика',
      );
    }

    body.appendChild(metricsGrid);

    // Рассказ о направлении
    if (narRes.ok) {
      const nar = narRes.narrative;

      const addTextSec = (heading, text) => {
        const sec = document.createElement('section');
        sec.className = 'card-section';
        const h = document.createElement('h3');
        h.textContent = heading;
        const p = document.createElement('p');
        p.textContent = text;
        sec.append(h, p);
        body.appendChild(sec);
      };

      const addListSec = (heading, items) => {
        if (!items || items.length === 0) return;
        const sec = document.createElement('section');
        sec.className = 'card-section';
        const h = document.createElement('h3');
        h.textContent = heading;
        const ul = document.createElement('ul');
        for (const item of items) {
          const li = document.createElement('li');
          li.textContent = item;
          ul.appendChild(li);
        }
        sec.append(h, ul);
        body.appendChild(sec);
      };

      addTextSec('О направлении', nar.overview);
      addTextSec(bundle.isSynthetic ? 'Какие задачи решает' : 'Исходная тема OpenAlex', nar.tasks);
      addListSec('Где применяется', nar.applications);
      addListSec('Ограничения и риски', nar.limitations);

      // Связанные технологии
      if (nar.relatedIds && nar.relatedIds.length > 0) {
        const relSec = document.createElement('section');
        relSec.className = 'card-section';
        const h = document.createElement('h3');
        h.textContent = 'Связанные направления';
        const list = document.createElement('div');
        list.className = 'related-list';
        for (const relId of nar.relatedIds) {
          const relTech = bundle.technologies.find((t) => t.id === relId);
          if (!relTech) continue;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tool-btn';
          btn.textContent = relTech.name;
          btn.addEventListener('click', () => callbacks.onSelectRelated?.(relTech.id));
          list.appendChild(btn);
        }
        relSec.append(h, list);
        body.appendChild(relSec);
      }

      if (bundle.isSynthetic) {
        addListSec('Источники (демо)', nar.sources);
      } else {
        addTextSec(
          'Как читать оценку',
          bundle.sourceMode === 'weak'
            ? 'Индекс учитывает рост, ускорение и достаточность публикаций небольшого направления. Он не является вероятностью будущей популярности. Список кандидатов ограничен покрытием собранного корпуса.'
            : 'Высота отражает объём публикаций по теме на фиксированной шкале этого направления в выбранный момент времени. Это научный интерес, а не число внедрений.',
        );
        if (tech.analytics?.windowLabel) addTextSec('Окно последнего среза', tech.analytics.windowLabel);
        addTextSec(
          'Описание',
          tech.textStatus === 'qwen'
            ? `Подготовлено локальной моделью ${tech.textModel}. Проверьте содержание по первоисточникам.`
            : 'Русское описание пока не подготовлено. Исходная тема и источники доступны.',
        );

        const timeline = document.createElement('section');
        timeline.className = 'card-section';
        const heading = document.createElement('h3');
        heading.textContent = 'Публикации по годам (2020–2026)';
        timeline.appendChild(heading);

        const activeIntYear = Number.isFinite(bundle.timeline?.year)
          ? Math.round(bundle.timeline.year)
          : bundle.referenceYear;
        const max = Math.max(1, ...Object.values(tech.yearCounts || {}));

        for (const [year, count] of Object.entries(tech.yearCounts || {}).sort()) {
          const row = document.createElement('div');
          row.className = Number(year) === activeIntYear ? 'year-row active-year' : 'year-row';
          row.dataset.year = year;

          const label = document.createElement('span');
          label.textContent = `${year}${Number(year) === bundle.referenceYear ? ' *' : ''}`;

          const track = document.createElement('div');
          track.className = 'year-track';
          const bar = document.createElement('i');
          bar.style.width = `${(count / max) * 100}%`;
          track.appendChild(bar);

          const value = document.createElement('span');
          value.textContent = count.toLocaleString('ru-RU');
          row.append(label, track, value);
          timeline.appendChild(row);
        }

        const note = document.createElement('p');
        note.className = 'card-note';
        note.textContent =
          '* Неполный год. Числа — годовые агрегаты OpenAlex по основной теме, а не размер нашей выборки.';
        timeline.appendChild(note);
        body.appendChild(timeline);

        const evidence = document.createElement('section');
        evidence.className = 'card-section';
        const h = document.createElement('h3');
        h.textContent = 'Публикации-источники';
        evidence.appendChild(h);
        for (const item of tech.evidence || []) {
          let url;
          try {
            url = new URL(item.url);
          } catch {
            continue;
          }
          if (!['http:', 'https:'].includes(url.protocol)) continue;
          const a = document.createElement('a');
          a.className = 'evidence-link';
          a.href = url.href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = `${item.title} (${item.year}) ↗`;
          evidence.appendChild(a);
        }
        const topicLink = document.createElement('a');
        topicLink.className = 'evidence-link';
        topicLink.href = `https://openalex.org/topics/${encodeURIComponent(tech.id)}`;
        topicLink.target = '_blank';
        topicLink.rel = 'noopener noreferrer';
        topicLink.textContent = 'Тема в OpenAlex ↗';
        evidence.appendChild(topicLink);
        body.appendChild(evidence);
      }
    }

    panelEl.appendChild(body);
    panelEl.hidden = false;
  }

  /**
   * Обновляет живые показатели открытой карточки при перемотке времени без перестройки DOM
   * и без сброса положения прокрутки пользователя.
   *
   * @param {object} bundle - Спроектированный на текущий момент снимок города.
   */
  function updateTimelineMetrics(bundle) {
    if (!currentTechId || panelEl.hidden) return;
    const tech = bundle.technologies.find((t) => t.id === currentTechId);
    if (!tech) return;
    const plot = bundle.plots.find((p) => p.id === tech.plotId);
    const bState = deriveBuildingState(
      { technologyId: tech.id, ...tech.metrics, lifecycle: tech.lifecycle },
      { version: 'demo-v1', minHeight: 14 },
      plot,
      bundle.assetManifest,
    );
    const activity = deriveInterestActivity(
      { technologyId: tech.id, interest: tech.metrics.interest },
      { version: 'demo-v1' },
    );
    const fmt = formatTechCardMetrics(tech, bundle, bState, activity);

    const setMetric = (key, text) => {
      const el = panelEl.querySelector(`[data-metric-key="${key}"]`);
      if (el) el.textContent = text;
    };
    setMetric('pop', fmt.popText);
    setMetric('annual', fmt.annualText);
    setMetric('twoYear', fmt.twoYearText);
    setMetric('growth', fmt.growthText);
    setMetric('interest', fmt.interestText);

    const dynTag = panelEl.querySelector('[data-tag-key="dynamics"]');
    if (dynTag) {
      dynTag.className = `tag ${bState.dynamics}`;
      dynTag.textContent = DYNAMICS_LABELS[bState.dynamics] || bState.dynamics;
    }
    const tlTag = panelEl.querySelector('[data-tag-key="timeline"]');
    if (tlTag && fmt.timelineLabel) {
      tlTag.textContent = fmt.timelineLabel;
    }

    const activeIntYear = Number.isFinite(bundle.timeline?.year)
      ? Math.round(bundle.timeline.year)
      : bundle.referenceYear;
    for (const row of panelEl.querySelectorAll('.year-row[data-year]')) {
      row.classList.toggle('active-year', Number(row.dataset.year) === activeIntYear);
    }
  }

  return {
    openTechnologyCard,
    closeTechnologyCard,
    updateTimelineMetrics,
    getCurrentId: () => currentTechId,
  };
}
