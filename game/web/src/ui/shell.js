/**
 * Веб-оболочка ResearchWorld: каталог 20 городов (#/) и верхняя панель навигации.
 */
export function renderCatalogView(containerEl, cities) {
  containerEl.innerHTML = '';
  for (const city of cities) {
    const card = document.createElement('article');
    card.className = city.ready ? 'city-card ready' : 'city-card';

    const head = document.createElement('div');
    head.className = 'city-card-head';

    const title = document.createElement('h3');
    title.textContent = city.name;

    const badge = document.createElement('span');
    badge.className = city.ready ? 'status-badge ready' : 'status-badge wip';
    badge.textContent = city.statusLabel;

    head.append(title, badge);

    const desc = document.createElement('p');
    desc.textContent = city.summary;

    card.append(head, desc);

    if (city.ready && city.route) {
      const link = document.createElement('a');
      link.href = city.route;
      link.className = 'nav-btn primary';
      link.textContent = 'Открыть демо-город →';
      card.appendChild(link);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn';
      btn.disabled = true;
      btn.textContent = 'Недоступно на демо-этапе';
      card.appendChild(btn);
    }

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
