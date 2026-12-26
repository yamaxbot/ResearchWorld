import { isSnapshot } from '../scene/layerProfiles.js';

const labels = {
  popularity: 'Популярность', potential: 'Потенциал', fwci: 'Влияние · FWCI',
  funding: 'Гранты', investment: 'Инвестиции', patents: 'Патенты', vacancies: 'Вакансии',
};
const select = document.getElementById('rw-layer');
const signals = document.getElementById('signal-filter');

function measurement(tech, key) {
  if (key === 'potential' || key === 'popularity') {
    return { value: tech.analytics?.[key], unit: '/ 100' };
  }
  return tech.insights?.metrics?.[key];
}

export function layerLabel(tech, bundle) {
  if (!isSnapshot(bundle)) return null;
  const m = measurement(tech, select.value);
  const result = Number.isFinite(m?.value) ? m.value.toLocaleString('ru-RU') + ' ' + m.unit : 'нет данных';
  return labels[select.value] + ' · ' + result;
}

export function syncLayers(bundle) {
  const active = isSnapshot(bundle);
  const caption = document.getElementById('rw-coverage');
  const note = active ? select.selectedOptions[0]?.title : 'Исторический срез';
  if (caption.textContent !== note) caption.textContent = note || '';
  select.disabled = !active;
  signals.hidden = !active || signals.options.length < 2;
  select.title = active ? 'Высота зданий по выбранному показателю' : 'Вернитесь к последнему году';
}

export function setupLayers(bundle, render) {
  document.getElementById('rw-layer-control').hidden = bundle.mode !== 'live';
  const topics = bundle.technologies;
  select.replaceChildren();
  for (const [key, name] of Object.entries(labels)) {
    const n = topics.filter(t => Number.isFinite(measurement(t, key)?.value)).length;
    const option = new Option(n ? name : name + ' · нет данных', key);
    option.disabled = !n;
    option.title = 'Данные · ' + n + ' из ' + topics.length;
    select.add(option);
  }
  select.value = 'popularity';
  document.documentElement.dataset.rwLayer = select.value;
  select.onchange = () => {
    document.documentElement.dataset.rwLayer = select.value;
    syncLayers(bundle);
    document.dispatchEvent(new CustomEvent('rw-layer', { detail: select.value }));
    render();
  };
  signals.replaceChildren(new Option('Все технологии', ''));
  const marked = topics.filter(t => t.insights?.signals?.length);
  if (marked.length) {
    signals.add(new Option('С гипотезами · ' + marked.length, '*'));
    for (const title of new Set(marked.flatMap(t => t.insights.signals.map(s => s.title)))) {
      signals.add(new Option(title, title));
    }
  }
  syncLayers(bundle);
}
