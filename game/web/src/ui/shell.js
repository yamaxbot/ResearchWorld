/**
 * Веб-оболочка ResearchWorld: каталог 20 городов (#/) и верхняя панель навигации.
 */
export function renderCatalogView(containerEl, cities) {
  containerEl.innerHTML = '';
  for (const [index, city] of cities.entries()) {
    const card = document.createElement('article');
    card.className = city.liveReady ? 'city-card ready' : 'city-card';
    const sector = document.createElement('div');
    sector.className = 'city-sector';
    const number = document.createElement('span');
    number.textContent = `НАПРАВЛЕНИЕ / ${String(index + 1).padStart(2, '0')}`;
    const symbol = document.createElement('span');
    symbol.className = 'sector-symbol';
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = ['◈', '⌘', '◇', '⊞', '◎'][index % 5];
    sector.append(number, symbol);
    card.appendChild(sector);

    const head = document.createElement('div');
    head.className = 'city-card-head';

    const title = document.createElement('h3');
    title.textContent = city.name;

    const badge = document.createElement('span');
    badge.className = city.liveReady ? 'status-badge ready' : 'status-badge wip';
    badge.textContent = city.liveReady
      ? `${city.counts.weak + city.counts.popular} зданий`
      : 'Подготовка данных';

    head.append(title, badge);

    const desc = document.createElement('p');
    desc.textContent = city.summary;

    card.append(head, desc);

    const actions = document.createElement('div');
    actions.className = 'city-actions';
    for (const [mode, label] of [
      ['weak', 'Слабые сигналы'],
      ['popular', 'Научная популярность'],
    ]) {
      const link = document.createElement('a');
      link.href = `#/city/${city.id}/${mode}`;
      link.className = `city-mode-link ${mode}`;
      const name = document.createElement('span');
      name.textContent = label;
      const count = document.createElement('strong');
      count.textContent = city.liveReady ? city.counts[mode] : '—';
      link.append(name, count);
      actions.appendChild(link);
    }
    card.appendChild(actions);
    const coverage = document.createElement('p');
    coverage.className = 'coverage-note';
    coverage.textContent = city.liveReady
      ? `Корпус: ${Object.values(city.coverage)
          .reduce((s, v) => s + v.actual, 0)
          .toLocaleString('ru-RU')} работ · OpenAlex`
      : 'Города появятся после первой загрузки OpenAlex.';
    card.appendChild(coverage);

    containerEl.appendChild(card);
  }
}

export function renderDistrictBar(containerEl, districts, onSelectDistrict) {
  containerEl.innerHTML = '';
  for (const d of districts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'district-chip';
    btn.dataset.districtId = d.id;

    const dot = document.createElement('span');
    dot.className = 'district-dot';
    dot.style.background = d.accentColor;

    const label = document.createElement('span');
    label.textContent = d.shortName;

    btn.append(dot, label);
    btn.addEventListener('click', () => onSelectDistrict(d.id));
    containerEl.appendChild(btn);
  }
}
