export const layers = ['popularity', 'potential', 'fwci', 'funding', 'investment', 'patents', 'vacancies'];

export function isSnapshot(bundle) {
  return bundle.mode === 'live' && (!bundle.timeline || bundle.timeline.year === bundle.timeline.maxYear);
}

// Compare only observations in the same unit and period. Preserve actual zeros.
function relativeScale(technologies, key) {
  const maxima = new Map();
  const group = metric => JSON.stringify([metric.unit, metric.period]);
  for (const tech of technologies) {
    const metric = tech.insights?.metrics?.[key];
    if (!Number.isFinite(metric?.value)) continue;
    maxima.set(group(metric), Math.max(maxima.get(group(metric)) ?? 0, metric.value));
  }
  return tech => {
    const metric = tech.insights?.metrics?.[key];
    if (!Number.isFinite(metric?.value) || metric.value < 0) return null;
    const max = maxima.get(group(metric));
    return max ? Math.sqrt(metric.value / max) : 0;
  };
}

export function buildLayerProfiles(bundle, layer) {
  const profiles = new Map();
  if (!isSnapshot(bundle)) return profiles;
  const { technologies } = bundle;
  const grants = relativeScale(technologies, 'funding');
  const scale = relativeScale(technologies, layer);
  const activity = tech => tech.insights?.activity?.find(a => a.days === 90)?.count;
  const maxActivity = Math.max(1, ...technologies.map(t => activity(t) ?? 0));
  for (const tech of technologies) {
    const { insights, analytics } = tech;
    const score = analytics?.[layer];
    const height = layer === 'popularity' || layer === 'potential'
      ? Number.isFinite(score) ? score / 100 : tech.metrics.popularity ?? null
      : scale(tech);
    const [now, prev] = analytics?.windows || [];
    const crane = prev?.count > 0 && now?.count >= 1.5 * prev.count;
    const emerging = now?.count > 0 && prev?.count === 0;
    const fading = prev?.count > 0 && now?.count <= 0.5 * prev.count;
    const count = activity(tech);
    profiles.set(tech.id, {
      height, crane, emerging, fading, freshness: grants(tech),
      light: Number.isFinite(count) ? Math.sqrt(count / maxActivity) : null,
      cars: indicators(insights?.companyCount, 3),
      trl: insights?.metrics?.trl?.value,
      links: insights?.links || [],
    });
  }
  return profiles;
}

function indicators(count, limit) {
  return Number.isFinite(count) && count > 0 ? Math.min(limit, Math.ceil(Math.log2(count + 1))) : 0;
}
