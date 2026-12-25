import { selectTopLeaders, formatTimelineDate } from '../domain/timeline.js';

/**
 * Живой рейтинг «Лидеры года» (Bar Chart Race в стиле Felt):
 * синхронно с временной шкалой перестраивает топ-5 технологий города,
 * показывая смену лидеров и процент роста; клик по строке подводит камеру к зданию.
 *
 * @param {HTMLElement} panelEl
 * @param {{ onSelect?: (techId: string) => void, onClose?: () => void }} [callbacks]
 */
export function createLeaderboardController(panelEl, callbacks = {}) {
  let visible = true;
  let selectedId = null;
  let yearBadgeEl = null;
  let listEl = null;

  function buildShell() {
    panelEl.replaceChildren();

    const head = document.createElement('div');
    head.className = 'lb-head';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'lb-title-group';

    const kicker = document.createElement('span');
    kicker.className = 'lb-kicker';
    kicker.textContent = 'ЛИДЕРЫ ГОДА';

    yearBadgeEl = document.createElement('span');
    yearBadgeEl.id = 'leaderboard-year';
    yearBadgeEl.className = 'lb-year';
    yearBadgeEl.textContent = '2026';

    titleGroup.append(kicker, yearBadgeEl);

    const actions = document.createElement('div');
    actions.className = 'lb-head-actions';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.id = 'btn-collapse-leaders';
    collapseBtn.className = 'icon-btn lb-close-btn';
    collapseBtn.setAttribute('aria-expanded', 'true');
    collapseBtn.setAttribute('aria-label', 'Свернуть рейтинг лидеров');
    collapseBtn.title = 'Свернуть / развернуть рейтинг';
    collapseBtn.textContent = '−';
    collapseBtn.addEventListener('click', () => {
      const collapsed = panelEl.classList.toggle('collapsed');
      collapseBtn.textContent = collapsed ? '+' : '−';
      collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn lb-close-btn';
    closeBtn.setAttribute('aria-label', 'Скрыть рейтинг лидеров');
    closeBtn.title = 'Скрыть рейтинг лидеров';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => {
      visible = false;
      panelEl.hidden = true;
      callbacks.onClose?.();
    });

    actions.append(collapseBtn, closeBtn);
    head.append(titleGroup, actions);

    listEl = document.createElement('div');
    listEl.id = 'leaderboard-list';
    listEl.className = 'lb-list';

    panelEl.append(head, listEl);
  }

  buildShell();

  return {
    setVisible(nextVisible, hasItems = true) {
      visible = Boolean(nextVisible);
      panelEl.hidden = !visible || !hasItems;
      return visible;
    },
    isVisible() {
      return visible;
    },
    setSelected(techId) {
      selectedId = techId || null;
      if (!listEl) return;
      for (const row of listEl.querySelectorAll('.lb-row')) {
        row.classList.toggle('active', row.dataset.techId === selectedId);
      }
    },
    update(bundle) {
      const leaders = selectTopLeaders(bundle, 5);
      if (leaders.length === 0) {
        panelEl.hidden = true;
        return;
      }
      panelEl.hidden = !visible;

      if (yearBadgeEl) {
        const yr = bundle?.timeline?.year ?? bundle?.referenceYear ?? 2026;
        yearBadgeEl.textContent = formatTimelineDate(yr);
      }

      const maxScore = Math.max(1, leaders[0]?.score || 100);
      listEl.replaceChildren();

      for (const item of leaders) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = item.id === selectedId ? 'lb-row active' : 'lb-row';
        row.dataset.techId = item.id;

        const topLine = document.createElement('div');
        topLine.className = 'lb-row-top';

        const rank = document.createElement('span');
        rank.className = 'lb-rank';
        rank.textContent = String(item.rank);

        const name = document.createElement('span');
        name.className = 'lb-name';
        name.textContent = item.name;

        const stat = document.createElement('span');
        stat.className = `lb-stat ${item.dynamics}`;
        stat.textContent =
          item.growthPct >= 10
            ? `+${item.growthPct}%`
            : item.growthPct <= -10
              ? `${item.growthPct}%`
              : `${Math.round(item.score)}`;

        topLine.append(rank, name, stat);

        const track = document.createElement('div');
        track.className = 'lb-track';
        const fill = document.createElement('i');
        fill.className = item.rank === 1 ? 'lb-fill top1' : 'lb-fill';
        fill.style.width = `${Math.max(6, Math.min(100, (item.score / maxScore) * 100))}%`;
        track.appendChild(fill);

        row.append(topLine, track);
        row.addEventListener('click', () => callbacks.onSelect?.(item.id));
        listEl.appendChild(row);
      }
    },
    hide() {
      panelEl.hidden = true;
    },
  };
}
