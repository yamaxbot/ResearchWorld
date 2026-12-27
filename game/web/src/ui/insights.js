// Статистика относится к дате выпуска. При перемотке не переносим её в прошлое.
export function syncInsightDate(panel, bundle) {
  const insights = panel.querySelector('.rw-insights');
  if (!insights) return;
  const past = bundle.timeline?.year < (bundle.timeline?.maxYear ?? bundle.referenceYear);
  insights.hidden = past;
  panel.querySelector('.rw-history-note').hidden = !past;
}

const labels = {
  fwci: 'Цитируемость · FWCI',
  funding: 'Гранты на исследования',
  investment: 'Инвестиции в компании',
  market: 'Объём рынка',
  profit: 'Прибыль',
  patents: 'Патенты',
  commercialization: 'Коммерциализация',
  vacancies: 'Открытые вакансии',
  salary: 'Зарплата',
  specialists: 'Специалисты',
  public: 'Общественный интерес',
  github: 'Активность GitHub',
  trl: 'Зрелость технологии',
};
const region = new Intl.DisplayNames('ru', { type: 'region' });
const format = (n) => Number.isFinite(n) ? n.toLocaleString('ru-RU', {
  maximumFractionDigits: 4,
}) : 'Нет данных';

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function source(name, url) {
  if (!/^https?:\/\//i.test(url)) return node('span', name);
  const link = node('a', name + '\u00a0↗');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function row(label, value, tag = 'div') {
  const line = node(tag, null, 'rw-line');
  line.append(node('span', label), node('b', value));
  return line;
}

function section(label, value) {
  const group = node('details');
  group.append(row(label, value, 'summary'));
  return group;
}

function metric(key, data) {
  const label = labels[key];
  if (!Number.isFinite(data?.value)) return row(label, 'Нет данных');
  const group = section(label, [format(data.value), data.unit].filter(Boolean).join(' '));
  group.dataset.insight = key;
  const info = node('div', null, 'rw-info');
  info.append(source(data.source || 'Источник', data.url));
  if (data.period) info.append(' · ' + data.period);
  if (data.scope) info.append(node('div', data.scope));
  if (data.observedAt) info.append(node('div', 'Получено · ' + data.observedAt));
  if (Number.isFinite(data.previous)) {
    const delta = data.previous > 0 ? 100 * (data.value - data.previous) / data.previous : null;
    const change = delta == null ? '' : ' (' + (delta > 0 ? '+' : '') + format(Number(delta.toFixed(1))) + '%)';
    const period = data.previousPeriod || 'Предыдущий период';
    info.append(node('div', period + ' · ' + format(data.previous) + ' ' + (data.unit || '') + change));
  }
  if (data.confidence != null) info.append(node('div', 'Достоверность · ' + data.confidence));
  group.append(info);
  return group;
}

function activitySection(activity) {
  const group = section('Активность публикаций', '90 / 180 / 365 дней');
  group.append(node('p', 'OpenAlex · основная тема, без отозванных работ. Слева предыдущий период той же длины, справа текущий. Обновление базы и фильтр отзыва могут дать расхождение с рейтингом.', 'rw-info'));
  for (const days of [90, 180, 365]) {
    const point = activity?.find((p) => p.days === days);
    const line = row(days + ' дней', point ? format(point.previous) + ' → ' + format(point.count) : 'Нет данных');
    if (Number.isFinite(point?.previous) && Number.isFinite(point?.count)) {
      const bars = node('div', null, 'rw-bars');
      const max = Math.max(point.previous, point.count, 1);
      for (const n of [point.previous, point.count]) {
        const bar = node('i');
        bar.style.width = (n / max) * 100 + '%';
        bars.append(bar);
      }
      line.firstChild.after(bars);
    }
    group.append(line);
  }
  return group;
}

function sampleSection(data) {
  const archived = data.sampleSource === 'openalex-archive';
  const group = section(archived ? 'Архив OpenAlex' : 'Выборка OpenAlex', Number.isFinite(data.sample) ? 'Работ · ' + format(data.sample) : 'Нет данных');
  const scope = archived
    ? 'Загруженные работы по основной теме за ' + data.sampleYears + ' до даты среза. Охват частичный.'
    : 'Локальная выборка работ по основной теме.';
  group.append(node('p', scope + ' Числа у стран и организаций показывают количество публикаций с их участием.', 'rw-info'));
  if (!data.sample) return group;
  group.append(
    row('Цитирований', format(data.citations)),
    row('Работ с цитированиями', format(data.cited)),
    row('Авторов', format(data.authors)),
    row('Компаний среди организаций', format(data.companyCount)),
  );
  for (const [label, entries, total] of [
    ['Страны', data.countries, data.countryCount],
    ['Организации', data.organizations, data.organizationCount],
  ]) {
    const leaders = section(label, format(total ?? entries?.length));
    if (total > entries?.length) leaders.append(node('p', 'Показаны лидеры · ' + entries.length + ' из ' + total, 'rw-info'));
    for (const { name, count } of entries || []) {
      const display = entries === data.countries && /^[A-Z]{2}$/.test(name) ? region.of(name) : name;
      leaders.append(row(display, format(count)));
    }
    group.append(leaders);
  }
  group.append(
    row('Концентрация · HHI', format(data.hhi)),
    node('p', 'Сумма квадратов долей организаций в парах «организация — работа». Чем ближе к 1, тем сильнее зависимость от одного участника.', 'rw-info'),
  );
  return group;
}

// Каждый узел открывает локальную карточку либо страницу темы в OpenAlex.
function graph(tech, bundle, onSelect) {
  const links = tech.insights.links || [];
  const group = section('Связи технологий', links.length ? 'Показано · ' + links.length : 'Нет данных');
  if (!links.length) {
    group.append(node('p', 'В выборке нет доступных связей.', 'rw-info'));
    return group;
  }
  group.append(node('p', 'Самые частые пересечения в выборке. Толщина линии и число справа показывают количество общих работ. Выберите тему для перехода.', 'rw-info'));
  const tree = node('div', null, 'rw-graph');
  tree.append(node('strong', tech.name));
  const max = Math.max(1, ...links.map((link) => link.count));
  for (const link of links) {
    const local = bundle.technologies.find((t) => t.id === link.id);
    let item;
    if (local && onSelect) {
      item = node('button', local.name);
      item.type = 'button';
      item.addEventListener('click', () => onSelect(link.id));
    } else {
      item = source(link.name || link.id, 'https://openalex.org/topics/' + encodeURIComponent(link.id));
    }
    const branch = node('div');
    branch.style.setProperty('--weight', 1 + 3 * link.count / max + 'px');
    branch.append(item, node('b', format(link.count)));
    tree.append(branch);
  }
  group.append(tree);
  return group;
}

export function appendInsights(body, tech, bundle, callbacks) {
  const data = tech.insights;
  if (!data || bundle.isSynthetic) return;
  const root = node('section', null, 'rw-insights');
  const date = data.asOf ? data.asOf.split('-').reverse().join('.') : '';
  root.append(node('h3', ['Аналитика', date].filter(Boolean).join(' · ')));
  if (data.observedAt) root.append(node('p', 'Запрос OpenAlex · ' + data.observedAt.slice(0, 10) + '. У внешних данных свои периоды.', 'rw-info'));
  for (const signal of data.signals || []) {
    const box = node('div', null, 'rw-hypothesis');
    box.append(node('strong', 'Гипотеза · ' + signal.title), node('div', signal.reason));
    root.append(box);
  }
  const metrics = data.metrics || {};
  const extra = Object.keys(labels).filter((key) => key !== 'fwci' && key !== 'funding');
  const market = section('Рынок и внедрение', extra.filter((key) => Number.isFinite(metrics[key]?.value)).length + ' из ' + extra.length);
  market.append(node('p', 'Раскройте показатель, чтобы проверить источник и период. Пропуски не означают нулевые значения.', 'rw-info'));
  for (const key of extra) market.append(metric(key, metrics[key]));
  const risk = section('Колебания роста', format(data.volatility));
  risk.append(node('p', 'Стандартное отклонение годовых темпов роста публикаций в шкале log₂. Чем выше значение, тем менее устойчив рост.', 'rw-info'));
  if (Number.isFinite(tech.analytics?.popularity) && Number.isFinite(tech.analytics?.potential)) {
    const score = section('Популярность и потенциал', format(tech.analytics.popularity) + ' · ' + format(tech.analytics.potential));
    score.append(
      row('Научная популярность', format(tech.analytics.popularity) + ' из 100'),
      row('Потенциал роста', format(tech.analytics.potential) + ' из 100'),
      node('p', 'OpenAlex · ' + (tech.analytics.windowLabel || date) + '. Оценки по скользящим окнам публикаций. Потенциал не является прогнозом вероятности роста.', 'rw-info'),
    );
    root.append(score);
  }
  root.append(
    metric('fwci', metrics.fwci), metric('funding', metrics.funding),
    activitySection(data.activity), sampleSection(data), graph(tech, bundle, callbacks.onSelectRelated),
    risk, market,
  );
  body.append(root, node('p', 'Дополнительная аналитика доступна на последнем срезе.', 'rw-history-note'));
  syncInsightDate(body, bundle);
}
