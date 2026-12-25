/**
 * Чистая доменная логика состояния и подбора 3D-зданий
 * (соответствует контрактам game/docs/functions.md §3 и docs/visualization.md).
 */

const DEFAULT_RULES = {
  version: 'demo-building-rules-v1',
  minHeight: 14,
  neutralHeight: 18,
};

/**
 * Рассчитывает целевое визуальное состояние здания из метрик без мутации входных объектов.
 */
export function deriveBuildingState(metrics, rules = DEFAULT_RULES, plot, assetManifest = null) {
  const r = { ...DEFAULT_RULES, ...rules };
  const maxHeight = plot?.buildableEnvelope?.maxHeight ?? 72;

  // Пропуск данных (null) не превращается в 0
  if (metrics.popularity === null || metrics.popularity === undefined) {
    return {
      technologyId: metrics.technologyId,
      targetHeight: Math.min(r.neutralHeight, maxHeight),
      targetScaleXZ: 0.94,
      targetScaleY: 1.0,
      assetTier: 0,
      maturity: null,
      dynamics: 'no_data',
      lifecycle: metrics.lifecycle || 'active',
      quality: 'no_data',
      capped: false,
      rawPopularity: null,
      rawSpread: metrics.spread ?? null,
      rulesVersion: r.version,
    };
  }

  const rawPopularity = metrics.popularity;
  const capped = rawPopularity > 1.0;
  const clampedPop = Math.min(1.0, Math.max(0.0, rawPopularity));

  // Монотонная шкала высоты строго в пределах участка
  const targetHeight = Math.min(
    maxHeight,
    Number((r.minHeight + clampedPop * (maxHeight - r.minHeight)).toFixed(2))
  );

  // 3 ступени этажности моделей без сильного искажения UV фасадов
  let assetTier = 0;
  let tierLocal = clampedPop / 0.42;
  if (clampedPop >= 0.74) {
    assetTier = 2;
    tierLocal = (clampedPop - 0.74) / 0.26;
  } else if (clampedPop >= 0.42) {
    assetTier = 1;
    tierLocal = (clampedPop - 0.42) / 0.32;
  }
  const clampedLocal = Math.min(1, Math.max(0, tierLocal));
  const targetScaleY = Number((0.9 + clampedLocal * 0.22).toFixed(3)); // [0.90 .. 1.12]

  // Ширина основания из spread (если null — нейтральный коэффициент)
  const rawSpread = metrics.spread ?? null;
  const clampedSpread = rawSpread === null ? 0.5 : Math.min(1.0, Math.max(0.0, rawSpread));
  const targetScaleXZ = Number((0.85 + clampedSpread * 0.2).toFixed(3)); // [0.85 .. 1.05]

  return {
    technologyId: metrics.technologyId,
    targetHeight,
    targetScaleXZ,
    targetScaleY,
    assetTier,
    maturity: metrics.maturity ?? null,
    dynamics: metrics.dynamics || 'stable',
    lifecycle: metrics.lifecycle || 'active',
    quality: 'measured',
    capped,
    rawPopularity,
    rawSpread,
    rulesVersion: r.version,
  };
}

/**
 * Подбирает совместимую 3D-модель из assetManifest (ссылается на BUILDING_CATALOG).
 */
export function selectBuildingAsset(state, assetManifest, styleProfile = {}) {
  const fallbackAssetId = assetManifest?.neutralAssetId || 'buildings/building_08';
  const neutralSchemeIdx = styleProfile.neutralSchemeIdx ?? assetManifest?.neutralSchemeIdx ?? 4;

  if (state.quality === 'no_data') {
    return {
      assetId: fallbackAssetId,
      schemeIdx: neutralSchemeIdx,
      isFallback: false,
      isNeutral: true,
    };
  }

  const entry = assetManifest?.byTechnology?.[state.technologyId];
  if (!entry || !Array.isArray(entry.tiers) || entry.tiers.length === 0) {
    return {
      assetId: fallbackAssetId,
      schemeIdx: neutralSchemeIdx,
      isFallback: true,
      isNeutral: false,
    };
  }

  const tierIdx = Math.min(entry.tiers.length - 1, Math.max(0, state.assetTier));
  return {
    assetId: entry.tiers[tierIdx],
    schemeIdx: entry.schemeIdx ?? 0,
    isFallback: false,
    isNeutral: false,
  };
}

/**
 * Проверяет, что габарит здания (с учётом масштаба) не выходит за buildableEnvelope участка.
 */
export function validateBuildingEnvelope(footprint, buildingState, plot) {
  const errors = [];
  const warnings = [];
  const env = plot?.buildableEnvelope;
  if (!env) {
    errors.push({ code: 'out_of_bounds', objectId: buildingState.technologyId, message: 'Отсутствует buildableEnvelope участка' });
    return { ok: false, errors, warnings };
  }

  const scaledW = (footprint?.width ?? 0) * (buildingState.targetScaleXZ ?? 1);
  const scaledD = (footprint?.depth ?? 0) * (buildingState.targetScaleXZ ?? 1);
  const height = buildingState.targetHeight ?? 0;

  if (scaledW > env.maxWidth + 0.01 || scaledD > env.maxDepth + 0.01 || height > env.maxHeight + 0.01) {
    errors.push({
      code: 'out_of_bounds',
      objectId: buildingState.technologyId,
      message: `Габарит (${scaledW.toFixed(1)}×${scaledD.toFixed(1)}×${height.toFixed(1)}) превышает участок (${env.maxWidth}×${env.maxDepth}×${env.maxHeight})`,
    });
  }

  if (buildingState.capped) {
    warnings.push({
      code: 'visual_scale_capped',
      objectId: buildingState.technologyId,
      message: 'Показатель превышает визуальный предел шкалы и ограничен высотой участка',
    });
  }

  return { ok: errors.length === 0, errors, warnings };
}
