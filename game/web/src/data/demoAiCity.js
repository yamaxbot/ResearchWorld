/**
 * Изолированный демонстрационный набор города «Искусственный интеллект».
 * Все метрики и тексты синтетические (mode: 'demo', isSynthetic: true).
 *
 * Система координат: X/Z — горизонтальная плоскость, Y — высота, 1 ед. = 1 м.
 * Границы карты: X ∈ [-110, 110], Z ∈ [-110, 110].
 */

const DISTRICTS = [
  {
    id: 'cv',
    name: 'Компьютерное зрение',
    shortName: 'Зрение',
    description: 'Анализ изображений, медицинская диагностика, мультимодальное восприятие и 3D-реконструкция.',
    quadrant: { sx: -1, sz: -1 },
    accentColor: '#38bdf8',
    labelPos: { x: -46, z: -42 },
    cameraTarget: { x: -46, y: 8, z: -42 },
  },
  {
    id: 'llm',
    name: 'Языковые и генеративные модели',
    shortName: 'Язык и генерация',
    description: 'Большие языковые модели, генерация и верификация кода, синтез речи и мультимедиа.',
    quadrant: { sx: 1, sz: -1 },
    accentColor: '#818cf8',
    labelPos: { x: 46, z: -42 },
    cameraTarget: { x: 46, y: 10, z: -42 },
  },
  {
    id: 'ml-core',
    name: 'Обучение и архитектура ИИ',
    shortName: 'Архитектура ИИ',
    description: 'Эффективное дообучение, квантизация, нейросимволические методы и энергоэффективные вычисления.',
    quadrant: { sx: -1, sz: 1 },
    accentColor: '#34d399',
    labelPos: { x: -46, z: 42 },
    cameraTarget: { x: -46, y: 8, z: 42 },
  },
  {
    id: 'applied-ai',
    name: 'Прикладной и автономный ИИ',
    shortName: 'Прикладной ИИ',
    description: 'Автономная навигация, научные ИИ-ассистенты и классические системы поддержки решений.',
    quadrant: { sx: 1, sz: 1 },
    accentColor: '#f59e0b',
    labelPos: { x: 46, z: 42 },
    cameraTarget: { x: 46, y: 8, z: 42 },
  },
];

/**
 * Построение направленного графа дорог (правостороннее движение).
 * Центральный крест (X = 0, Z = 0) + внешнее кольцо (X = ±84, Z = ±84) + точки заезда в 4 парковки (|X| = 36, Z = ±2.5).
 */
function buildRoadGraph() {
  const nodes = [
    // Внешнее кольцо — 8 ключевых узлов (углы + середины сторон)
    { id: 'r_nw', x: -84, z: -84, kind: 'intersection' },
    { id: 'r_n', x: 0, z: -84, kind: 'intersection' },
    { id: 'r_ne', x: 84, z: -84, kind: 'intersection' },
    { id: 'r_e', x: 84, z: 0, kind: 'intersection' },
    { id: 'r_se', x: 84, z: 84, kind: 'intersection' },
    { id: 'r_s', x: 0, z: 84, kind: 'intersection' },
    { id: 'r_sw', x: -84, z: 84, kind: 'intersection' },
    { id: 'r_w', x: -84, z: 0, kind: 'intersection' },
    // Центр
    { id: 'r_c', x: 0, z: 0, kind: 'intersection' },
    // Точки подключения 4 парковок на проспекте Z = 0 (|X| = 36)
    { id: 'r_w_park', x: -36, z: 0, kind: 'junction' },
    { id: 'r_e_park', x: 36, z: 0, kind: 'junction' },
    // Въезды/выезды самих парковок (внутри заездов)
    { id: 'r_lot_cv_in', x: -36, z: -9, kind: 'parking_entry' },
    { id: 'r_lot_llm_in', x: 36, z: -9, kind: 'parking_entry' },
    { id: 'r_lot_ml_in', x: -36, z: 9, kind: 'parking_entry' },
    { id: 'r_lot_app_in', x: 36, z: 9, kind: 'parking_entry' },
  ];

  const edges = [];
  const addBidirectional = (a, b, speed = 11) => {
    edges.push({ from: a, to: b, speedLimit: speed, laneOffset: 2.3 });
    edges.push({ from: b, to: a, speedLimit: speed, laneOffset: 2.3 });
  };

  // Внешнее кольцо
  addBidirectional('r_nw', 'r_n', 13);
  addBidirectional('r_n', 'r_ne', 13);
  addBidirectional('r_ne', 'r_e', 13);
  addBidirectional('r_e', 'r_se', 13);
  addBidirectional('r_se', 'r_s', 13);
  addBidirectional('r_s', 'r_sw', 13);
  addBidirectional('r_sw', 'r_w', 13);
  addBidirectional('r_w', 'r_nw', 13);

  // Центральный проспект N-S
  addBidirectional('r_n', 'r_c', 11);
  addBidirectional('r_c', 'r_s', 11);

  // Центральный проспект W-E через парковочные узлы
  addBidirectional('r_w', 'r_w_park', 11);
  addBidirectional('r_w_park', 'r_c', 11);
  addBidirectional('r_c', 'r_e_park', 11);
  addBidirectional('r_e_park', 'r_e', 11);

  // Заезды на 4 парковки
  addBidirectional('r_w_park', 'r_lot_cv_in', 6);
  addBidirectional('r_w_park', 'r_lot_ml_in', 6);
  addBidirectional('r_e_park', 'r_lot_llm_in', 6);
  addBidirectional('r_e_park', 'r_lot_app_in', 6);

  return {
    version: 'demo-road-v1',
    nodes,
    edges,
    entryNodeIds: ['r_nw', 'r_ne', 'r_se', 'r_sw', 'r_n', 'r_s', 'r_e', 'r_w'],
  };
}

/**
 * Пешеходный граф: тротуары по периметру всех 4 кварталов, переходы через проспекты,
 * парковые точки, выходы с парковок и входы к 12 зданиям.
 */
function buildPedestrianGraph() {
  const nodes = [];
  const edges = [];

  const addNode = (id, x, z, kind = 'sidewalk') => nodes.push({ id, x, z, kind });
  const link = (a, b) => {
    edges.push({ from: a, to: b, speedLimit: 1.6 });
    edges.push({ from: b, to: a, speedLimit: 1.6 });
  };

  for (const d of DISTRICTS) {
    const { sx, sz } = d.quadrant;
    const p = d.id;

    // 4 угла тротуара квартала (внутренний 7.2, внешний 77.2) + выход из парка на тротуар (24, 7.2)
    addNode(`p_${p}_in`, sx * 7.2, sz * 7.2, 'crosswalk');
    addNode(`p_${p}_park_edge`, sx * 24, sz * 7.2, 'sidewalk');
    addNode(`p_${p}_x_park`, sx * 36, sz * 7.2, 'sidewalk');
    addNode(`p_${p}_x_a`, sx * 59, sz * 7.2, 'sidewalk');
    addNode(`p_${p}_out_x`, sx * 77.2, sz * 7.2, 'sidewalk');
    addNode(`p_${p}_out_c`, sx * 77.2, sz * 58, 'sidewalk');
    addNode(`p_${p}_out_corner`, sx * 77.2, sz * 77.2, 'sidewalk');
    addNode(`p_${p}_out_b`, sx * 23, sz * 77.2, 'sidewalk');
    addNode(`p_${p}_out_z`, sx * 7.2, sz * 77.2, 'sidewalk');
    addNode(`p_${p}_z_b`, sx * 7.2, sz * 58, 'sidewalk');

    // Точка в зелёном сквере квартала
    addNode(`p_${p}_park`, sx * 18, sz * 18, 'park');

    // Выход с парковки на тротуар
    addNode(`p_${p}_lot_exit`, sx * 36, sz * 10.2, 'parking_exit');

    // Входы к 3 зданиям квартала (A, B, C)
    addNode(`p_${p}_ent_a`, sx * 59, sz * 10.5, 'entrance');
    addNode(`p_${p}_ent_b`, sx * 10.5, sz * 58, 'entrance');
    addNode(`p_${p}_ent_c`, sx * 73.5, sz * 58, 'entrance');

    // Связи периметра квартала
    link(`p_${p}_in`, `p_${p}_park_edge`);
    link(`p_${p}_park_edge`, `p_${p}_x_park`);
    link(`p_${p}_x_park`, `p_${p}_x_a`);
    link(`p_${p}_x_a`, `p_${p}_out_x`);
    link(`p_${p}_out_x`, `p_${p}_out_c`);
    link(`p_${p}_out_c`, `p_${p}_out_corner`);
    link(`p_${p}_out_corner`, `p_${p}_out_b`);
    link(`p_${p}_out_b`, `p_${p}_out_z`);
    link(`p_${p}_out_z`, `p_${p}_z_b`);
    link(`p_${p}_z_b`, `p_${p}_in`);

    // Парк (без пересечения парковки), парковка и входы зданий
    link(`p_${p}_in`, `p_${p}_park`);
    link(`p_${p}_park`, `p_${p}_park_edge`);
    link(`p_${p}_x_park`, `p_${p}_lot_exit`);
    link(`p_${p}_x_a`, `p_${p}_ent_a`);
    link(`p_${p}_z_b`, `p_${p}_ent_b`);
    link(`p_${p}_out_c`, `p_${p}_ent_c`);
  }

  // Пешеходные переходы (зебры) через центральные проспекты
  link('p_cv_in', 'p_llm_in');
  link('p_ml-core_in', 'p_applied-ai_in');
  link('p_cv_in', 'p_ml-core_in');
  link('p_llm_in', 'p_applied-ai_in');

  link('p_cv_x_park', 'p_ml-core_x_park');
  link('p_llm_x_park', 'p_applied-ai_x_park');
  link('p_cv_z_b', 'p_llm_z_b');
  link('p_ml-core_z_b', 'p_applied-ai_z_b');

  return {
    version: 'demo-ped-v1',
    nodes,
    edges,
  };
}

/**
 * 12 участков (по 3 в каждом районе) с жёсткими границами buildableEnvelope.
 */
function buildPlots() {
  const plots = [];
  for (const d of DISTRICTS) {
    const { sx, sz } = d.quadrant;
    plots.push(
      {
        id: `plot_${d.id}_a`,
        districtId: d.id,
        position: { x: sx * 59, z: sz * 22 },
        yaw: sz < 0 ? 0 : Math.PI,
        buildableEnvelope: { maxWidth: 26, maxDepth: 22, maxHeight: 72 },
        entranceNodeId: `p_${d.id}_ent_a`,
      },
      {
        id: `plot_${d.id}_b`,
        districtId: d.id,
        position: { x: sx * 23, z: sz * 58 },
        yaw: sx < 0 ? Math.PI / 2 : -Math.PI / 2,
        buildableEnvelope: { maxWidth: 24, maxDepth: 24, maxHeight: 72 },
        entranceNodeId: `p_${d.id}_ent_b`,
      },
      {
        id: `plot_${d.id}_c`,
        districtId: d.id,
        position: { x: sx * 59, z: sz * 58 },
        yaw: sx < 0 ? -Math.PI / 2 : Math.PI / 2,
        buildableEnvelope: { maxWidth: 26, maxDepth: 24, maxHeight: 74 },
        entranceNodeId: `p_${d.id}_ent_c`,
      }
    );
  }
  return plots;
}

/**
 * 4 парковки (по 1 на район, 8 мест каждая, 2 ряда по 4).
 */
function buildParkingLots() {
  const lotConfigs = [
    {
      id: 'lot_cv',
      name: 'Парковка «Компьютерное зрение»',
      districtId: 'cv',
      sx: -1,
      sz: -1,
      roadEntryNodeId: 'r_lot_cv_in',
      roadExitNodeId: 'r_lot_cv_in',
      pedestrianExitNodeId: 'p_cv_lot_exit',
      serviceWeights: {
        'tech-cv-medseg': 0.45,
        'tech-cv-multimodal': 0.35,
        'tech-cv-3dvideo': 0.2,
      },
    },
    {
      id: 'lot_llm',
      name: 'Парковка «Языковые модели»',
      districtId: 'llm',
      sx: 1,
      sz: -1,
      roadEntryNodeId: 'r_lot_llm_in',
      roadExitNodeId: 'r_lot_llm_in',
      pedestrianExitNodeId: 'p_llm_lot_exit',
      serviceWeights: {
        'tech-llm-core': 0.5,
        'tech-llm-code': 0.3,
        'tech-llm-audio': 0.2,
      },
    },
    {
      id: 'lot_ml-core',
      name: 'Парковка «Архитектура ИИ»',
      districtId: 'ml-core',
      sx: -1,
      sz: 1,
      roadEntryNodeId: 'r_lot_ml_in',
      roadExitNodeId: 'r_lot_ml_in',
      pedestrianExitNodeId: 'p_ml-core_lot_exit',
      serviceWeights: {
        'tech-ml-quant': 0.6,
        'tech-ml-neurosym': 0.4,
      },
    },
    {
      id: 'lot_applied-ai',
      name: 'Парковка «Прикладной ИИ»',
      districtId: 'applied-ai',
      sx: 1,
      sz: 1,
      roadEntryNodeId: 'r_lot_app_in',
      roadExitNodeId: 'r_lot_app_in',
      pedestrianExitNodeId: 'p_applied-ai_lot_exit',
      serviceWeights: {
        'tech-app-nav': 0.4,
        'tech-app-science': 0.4,
        'tech-app-expert': 0.2,
      },
    },
  ];

  return lotConfigs.map((cfg) => {
    const cx = cfg.sx * 36;
    const cz = cfg.sz * 19;
    const slots = [];
    let idx = 1;
    // 2 колонки по 4 места по краям парковочного кармана (ширина 14, глубина 20)
    for (const colOffset of [-4.2, 4.2]) {
      for (let row = 0; row < 4; row++) {
        const z = cfg.sz * (12.5 + row * 4.3);
        const x = cx + colOffset;
        slots.push({
          slotId: `${cfg.id}_slot_${idx++}`,
          x,
          z,
          yaw: colOffset < 0 ? Math.PI / 2 : -Math.PI / 2,
        });
      }
    }
    return {
      id: cfg.id,
      name: cfg.name,
      districtId: cfg.districtId,
      center: { x: cx, z: cz },
      width: 14,
      depth: 20,
      capacity: slots.length,
      slots,
      roadEntryNodeId: cfg.roadEntryNodeId,
      roadExitNodeId: cfg.roadExitNodeId,
      pedestrianExitNodeId: cfg.pedestrianExitNodeId,
      serviceWeights: cfg.serviceWeights,
    };
  });
}

/**
 * 12 технологий демо-города «Искусственный интеллект».
 * Включает:
 *  - 1 стройплощадку (lifecycle: 'construction') — «3D-реконструкция по видео»
 *  - 1 нейтральное здание без данных (popularity: null, interest: null) — «Энергоэффективные нейроморфные сети»
 *  - 1 технологию с измеренным спадом (dynamics: 'decline') — «Классические экспертные системы»
 */
const BASE_TECHNOLOGIES = [
  // --- Район 1: Компьютерное зрение (cv) ---
  {
    id: 'tech-cv-medseg',
    districtId: 'cv',
    plotId: 'plot_cv_c',
    name: 'Сегментация медицинских изображений',
    shortDescription: 'Автоматическое выделение органов и патологий на КТ, МРТ и рентгеновских снимках.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_12', 'buildings/building_24', 'buildings/building_42'],
      schemeIdx: 1,
    },
    metrics: {
      popularity: 0.78,
      spread: 0.72,
      maturity: 4,
      pace: 0.65,
      dynamics: 'growth',
      interest: 0.78,
    },
    narrative: {
      overview: 'Алгоритмы глубокого обучения выделяют контуры опухолей, сосудов и тканей на медицинских снимках с точностью, помогающей врачу ускорять диагностику.',
      tasks: 'Снижение времени анализа КТ/МРТ, поиск ранних признаков заболеваний, контроль динамики лечения.',
      applications: ['Онкология и радиология', 'Кардиологический скрининг', 'Предоперационное 3D-планирование'],
      limitations: ['Требуется клиническая валидация и сертификация', 'Чувствительность к различиям оборудования разных клиник'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-cv-multimodal', 'tech-app-science'],
    },
  },
  {
    id: 'tech-cv-multimodal',
    districtId: 'cv',
    plotId: 'plot_cv_a',
    name: 'Мультимодальное распознавание сцен',
    shortDescription: 'Совместный анализ видео, изображений и текстовых запросов в единой модели.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_10', 'buildings/building_23', 'buildings/building_39'],
      schemeIdx: 4,
    },
    metrics: {
      popularity: 0.68,
      spread: 0.58,
      maturity: 3,
      pace: 0.82,
      dynamics: 'growth',
      interest: 0.68,
    },
    narrative: {
      overview: 'Модели объединяют визуальные признаки и естественный язык, позволяя задавать сложные вопросы о происходящем в кадре без отдельного обучения под каждый класс объектов.',
      tasks: 'Понимание контекста видеопотока, поиск нестандартных ситуаций, визуальные ассистенты.',
      applications: ['Контроль качества на производстве', 'Системы помощи водителю', 'Анализ видеоархивов и документов'],
      limitations: ['Высокая вычислительная стоимость в реальном времени', 'Риск визуальных галлюцинаций при редких ракурсах'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-core', 'tech-app-nav'],
    },
  },
  {
    id: 'tech-cv-3dvideo',
    districtId: 'cv',
    plotId: 'plot_cv_b',
    name: '3D-реконструкция по видео',
    shortDescription: 'Восстановление трёхмерных сцен и динамики объектов из обычной видеосъёмки.',
    lifecycle: 'construction',
    assetFamily: {
      tiers: ['buildings/building_07', 'buildings/building_17', 'buildings/building_33'],
      schemeIdx: 0,
    },
    metrics: {
      popularity: 0.34,
      spread: 0.25,
      maturity: 2,
      pace: 0.88,
      dynamics: 'growth',
      interest: 0.34,
    },
    narrative: {
      overview: 'Направление находится на ранней стадии активного формирования (стройплощадка): методы гауссова сплэттинга и нейронных полей позволяют быстро получать 3D-геометрию из короткого ролика.',
      tasks: 'Создание цифровых двойников помещений, реконструкция дорожных сцен и захват движений без датчиков.',
      applications: ['Картография и архитектура', 'Симуляторы для робототехники', 'Кино и визуальные эффекты'],
      limitations: ['Артефакты на отражающих и прозрачных поверхностях', 'Нестабильная точность геометрии для инженерных расчётов'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-cv-multimodal', 'tech-app-nav'],
    },
  },

  // --- Район 2: Языковые и генеративные модели (llm) ---
  {
    id: 'tech-llm-core',
    districtId: 'llm',
    plotId: 'plot_llm_c',
    name: 'Большие языковые модели',
    shortDescription: 'Универсальные модели обработки текста, рассуждений и работы с инструментами.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_24', 'buildings/building_40', 'buildings/building_50'],
      schemeIdx: 6,
    },
    metrics: {
      popularity: 0.94,
      spread: 0.9,
      maturity: 4,
      pace: 0.9,
      dynamics: 'growth',
      interest: 0.94,
    },
    narrative: {
      overview: 'Флагманское направление современного ИИ: трансформерные модели обобщают знания из больших корпусов данных и служат основой для агентных и аналитических систем.',
      tasks: 'Анализ и синтез документов, многошаговое рассуждение, оркестрация программных инструментов.',
      applications: ['Корпоративный поиск и аналитика', 'Разработка ПО', 'Поддержка пользователей и автоматизация'],
      limitations: ['Высокие затраты на обучение и инференс', 'Необходимость проверки фактов и контроля безопасности'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-code', 'tech-ml-quant', 'tech-app-science'],
    },
  },
  {
    id: 'tech-llm-code',
    districtId: 'llm',
    plotId: 'plot_llm_a',
    name: 'Генерация и проверка кода',
    shortDescription: 'Автоматическое написание, рефакторинг, тестирование и аудит программного кода.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_14', 'buildings/building_32', 'buildings/building_46'],
      schemeIdx: 7,
    },
    metrics: {
      popularity: 0.82,
      spread: 0.8,
      maturity: 3,
      pace: 0.86,
      dynamics: 'growth',
      interest: 0.82,
    },
    narrative: {
      overview: 'Специализированные кодовые модели и агентные среды работают с целыми репозиториями, пишут тесты и помогают находить уязвимости до релиза.',
      tasks: 'Ускорение разработки, автоматизация миграций, генерация модульных тестов и ревью.',
      applications: ['IDE-ассистенты', 'CI/CD-проверка безопасности', 'Модернизация устаревших систем'],
      limitations: ['Риск скрытых логических ошибок без строгого тестирования', 'Вопросы лицензирования и приватности кода'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-core', 'tech-ml-neurosym'],
    },
  },
  {
    id: 'tech-llm-audio',
    districtId: 'llm',
    plotId: 'plot_llm_b',
    name: 'Синтез речи и аудио',
    shortDescription: 'Естественная генерация речи в реальном времени, перевод голоса и обработка звука.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_09', 'buildings/building_21', 'buildings/building_36'],
      schemeIdx: 3,
    },
    metrics: {
      popularity: 0.56,
      spread: 0.64,
      maturity: 3,
      pace: 0.52,
      dynamics: 'stable',
      interest: 0.56,
    },
    narrative: {
      overview: 'Нейросетевые модели синтезируют выразительную речь с минимальной задержкой и сохранением интонации при переводе между языками.',
      tasks: 'Голосовые интерфейсы, дубляж, доступность контента для людей с нарушениями зрения и слуха.',
      applications: ['Контакт-центры и ассистенты', 'Озвучивание образовательных курсов', 'Синхронный голосовой перевод'],
      limitations: ['Риски подделки голоса (нужны водяные знаки и верификация)', 'Сложности в шумной акустической среде'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-core', 'tech-cv-multimodal'],
    },
  },

  // --- Район 3: Обучение и архитектура ИИ (ml-core) ---
  {
    id: 'tech-ml-quant',
    districtId: 'ml-core',
    plotId: 'plot_ml-core_c',
    name: 'Эффективное дообучение и квантизация',
    shortDescription: 'Сжатие моделей и адаптация к узким задачам с малыми вычислительными затратами.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_13', 'buildings/building_26', 'buildings/building_41'],
      schemeIdx: 5,
    },
    metrics: {
      popularity: 0.74,
      spread: 0.76,
      maturity: 4,
      pace: 0.78,
      dynamics: 'growth',
      interest: 0.74,
    },
    narrative: {
      overview: 'Методы LoRA, дистилляции и низкобитной квантизации (INT4/FP8) позволяют запускать мощные модели на локальных серверах и ноутбуках без кратной потери качества.',
      tasks: 'Снижение стоимости инференса, локальное развёртывание в закрытых контурах, быстрая доменная адаптация.',
      applications: ['Локальные корпоративные модели', 'Мобильные и встроенные устройства', 'Оптимизация дата-центров'],
      limitations: ['Снижение точности на сложных задачах рассуждения при агрессивном сжатии', 'Зависимость от аппаратной поддержки форматов'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-core', 'tech-ml-neuromorphic'],
    },
  },
  {
    id: 'tech-ml-neurosym',
    districtId: 'ml-core',
    plotId: 'plot_ml-core_a',
    name: 'Нейросимволические рассуждения',
    shortDescription: 'Сочетание нейросетей с формальной логикой, графами знаний и проверяемыми правилами.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_06', 'buildings/building_19', 'buildings/building_35'],
      schemeIdx: 2,
    },
    metrics: {
      popularity: 0.36,
      spread: 0.28,
      maturity: 2,
      pace: 0.48,
      dynamics: 'stable',
      interest: 0.36,
    },
    narrative: {
      overview: 'Гибридный подход объединяет гибкость нейросетей с доказуемой строгостью символьных решателей для задач, где важна объяснимость и гарантия корректности.',
      tasks: 'Формальная верификация, математические доказательства, планирование с жёсткими ограничениями.',
      applications: ['Верификация критического ПО', 'Инженерное проектирование', 'Научный вывод гипотез'],
      limitations: ['Сложность ручного описания предметных ограничений', 'Трудность масштабирования символьного поиска'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-code', 'tech-app-expert'],
    },
  },
  {
    id: 'tech-ml-neuromorphic',
    districtId: 'ml-core',
    plotId: 'plot_ml-core_b',
    name: 'Энергоэффективные нейроморфные сети',
    shortDescription: 'Импульсные нейросети для сверхнизкого энергопотребления на специализированных чипах.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_08', 'buildings/building_16', 'buildings/building_28'],
      schemeIdx: 4,
    },
    metrics: {
      popularity: null,
      spread: null,
      maturity: null,
      pace: null,
      dynamics: 'no_data',
      interest: null,
    },
    narrative: {
      overview: 'Направление включено в каталог города, но в данном демонстрационном срезе аналитические метрики популярности и интереса отсутствуют (пропуск данных). Здание отображается нейтральным шаблоном и не участвует в ранжировании.',
      tasks: 'Обработка событийных сенсоров с минимальным энергопотреблением на периферийных устройствах.',
      applications: ['Автономные датчики', 'Событийные камеры', 'Носимая электроника'],
      limitations: ['Недостаточно сопоставимых данных в текущем срезе (статус: нет данных)'],
      sources: ['Демонстрационный синтетический набор ResearchWorld — пример пропуска данных (null)'],
      relatedIds: ['tech-ml-quant', 'tech-app-nav'],
    },
  },

  // --- Район 4: Прикладной и автономный ИИ (applied-ai) ---
  {
    id: 'tech-app-nav',
    districtId: 'applied-ai',
    plotId: 'plot_applied-ai_c',
    name: 'Автономная навигация и планирование',
    shortDescription: 'Построение безопасных маршрутов и принятие решений в динамической среде.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_15', 'buildings/building_27', 'buildings/building_43'],
      schemeIdx: 3,
    },
    metrics: {
      popularity: 0.64,
      spread: 0.55,
      maturity: 3,
      pace: 0.7,
      dynamics: 'growth',
      interest: 0.64,
    },
    narrative: {
      overview: 'Системы планирования траекторий и предсказания поведения участников движения позволяют автономным платформам безопасно действовать на складах, дорогах и в городах.',
      tasks: 'Локализация, прогнозирование манёвров, обход препятствий в реальном времени.',
      applications: ['Складская логистика', 'Беспилотный городской транспорт', 'Инспекционные дроны'],
      limitations: ['Редкие граничные ситуации (edge cases) в сложной погоде', 'Регуляторные требования безопасности'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-cv-multimodal', 'tech-cv-3dvideo'],
    },
  },
  {
    id: 'tech-app-science',
    districtId: 'applied-ai',
    plotId: 'plot_applied-ai_a',
    name: 'ИИ-ассистенты научных исследований',
    shortDescription: 'Ускорение поиска гипотез, обзора литературы и моделирования экспериментов.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_18', 'buildings/building_30', 'buildings/building_48'],
      schemeIdx: 5,
    },
    metrics: {
      popularity: 0.72,
      spread: 0.52,
      maturity: 3,
      pace: 0.85,
      dynamics: 'growth',
      interest: 0.72,
    },
    narrative: {
      overview: 'Инструменты синтезируют научные публикации, помогают планировать лабораторные эксперименты и предсказывают свойства новых молекул и материалов.',
      tasks: 'Выявление слабых сигналов в публикациях, скрининг соединений, автоматизация анализа данных.',
      applications: ['Фармацевтика и биоинформатика', 'Поиск новых материалов', 'Наукометрия и форсайт'],
      limitations: ['Необходимость экспериментального подтверждения гипотез', 'Ограничения доступа к полным базам публикаций'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-llm-core', 'tech-cv-medseg'],
    },
  },
  {
    id: 'tech-app-expert',
    districtId: 'applied-ai',
    plotId: 'plot_applied-ai_b',
    name: 'Классические экспертные системы',
    shortDescription: 'Системы на жёстких базах правил «если–то», постепенно уступающие гибридным моделям.',
    lifecycle: 'active',
    assetFamily: {
      tiers: ['buildings/building_02', 'buildings/building_11', 'buildings/building_22'],
      schemeIdx: 2,
    },
    metrics: {
      popularity: 0.24,
      spread: 0.45,
      maturity: 4,
      pace: 0.15,
      dynamics: 'decline',
      interest: 0.24,
    },
    narrative: {
      overview: 'Зрелое историческое направление ИИ с высокой предсказуемостью, демонстрирующее измеренный спад интереса на фоне перехода к обучаемым и нейросимволическим системам. Сохраняется в каталоге и используется в унаследованных контурах.',
      tasks: 'Детерминированная проверка регламентов, диагностика типовых неисправностей.',
      applications: ['Регламентный комплаенс', 'Унаследованные промышленные контроллеры'],
      limitations: ['Высокая трудоёмкость ручного обновления правил', 'Слабая адаптация к неструктурированным данным'],
      sources: ['Демонстрационный синтетический набор ResearchWorld (v1, 2026-12-25)'],
      relatedIds: ['tech-ml-neurosym'],
    },
  },
];

function buildAssetManifest() {
  const manifest = {
    version: 'demo-assets-v1',
    neutralAssetId: 'buildings/building_08',
    neutralSchemeIdx: 4,
    byTechnology: {},
  };
  for (const tech of BASE_TECHNOLOGIES) {
    manifest.byTechnology[tech.id] = {
      tiers: [...tech.assetFamily.tiers],
      schemeIdx: tech.assetFamily.schemeIdx,
    };
  }
  return manifest;
}

function buildParks() {
  return DISTRICTS.map((d) => ({
    id: `park_${d.id}`,
    districtId: d.id,
    center: { x: d.quadrant.sx * 17.5, z: d.quadrant.sz * 17.5 },
    width: 17,
    depth: 17,
  }));
}

/**
 * Генерирует детерминированный синтетический ряд публикаций (2020–2026) для демо-технологии,
 * чтобы перемотка времени работала и в изолированном демо-городе.
 * Технологии с `popularity === null` (no_data) остаются без ряда.
 */
function buildSyntheticYearCounts(tech) {
  if (tech.metrics.popularity === null || tech.metrics.popularity === undefined) return {};
  const endVol = Math.max(120, Math.round(tech.metrics.popularity * 12000));
  const dyn = tech.metrics.dynamics;
  // Кривые траекторий от 2020 к 2026 в зависимости от заданной динамики демо-технологии
  const curve =
    dyn === 'growth'
      ? [0.12, 0.19, 0.31, 0.48, 0.67, 0.85, 1.0]
      : dyn === 'decline'
        ? [1.32, 1.38, 1.34, 1.24, 1.15, 1.07, 1.0]
        : [0.76, 0.81, 0.86, 0.9, 0.94, 0.97, 1.0];
  const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
  const counts = {};
  for (let i = 0; i < years.length; i++) {
    counts[String(years[i])] = Math.max(15, Math.round(endVol * curve[i]));
  }
  return counts;
}

export function createDemoAiCityBundle() {
  return {
    mode: 'demo',
    isSynthetic: true,
    datasetId: 'demo-ai-2026-v1',
    releaseId: 'demo-release-base',
    mapRevision: 'demo-map-1',
    cityId: 'artificial-intelligence',
    cityName: 'Искусственный интеллект',
    generatedAt: '2026-12-25',
    referenceYear: 2026,
    bounds: { minX: -110, maxX: 110, minZ: -110, maxZ: 110 },
    startCamera: {
      position: { x: 148, y: 128, z: 154 },
      target: { x: 0, y: 8, z: 0 },
    },
    districts: DISTRICTS.map((d) => ({ ...d, quadrant: { ...d.quadrant }, labelPos: { ...d.labelPos }, cameraTarget: { ...d.cameraTarget } })),
    plots: buildPlots(),
    technologies: BASE_TECHNOLOGIES.map((t) => ({
      ...t,
      score: t.metrics.popularity === null ? 0 : Math.round(t.metrics.popularity * 100),
      yearCounts: buildSyntheticYearCounts(t),
      assetFamily: { tiers: [...t.assetFamily.tiers], schemeIdx: t.assetFamily.schemeIdx },
      metrics: { ...t.metrics },
      narrative: {
        ...t.narrative,
        applications: [...t.narrative.applications],
        limitations: [...t.narrative.limitations],
        sources: [...t.narrative.sources],
        relatedIds: [...t.narrative.relatedIds],
      },
    })),
    roadGraph: buildRoadGraph(),
    pedestrianGraph: buildPedestrianGraph(),
    parkingLots: buildParkingLots(),
    parks: buildParks(),
    assetManifest: buildAssetManifest(),
  };
}

const PRESET_MULTIPLIERS = {
  low: { pop: 0.45, spreadDelta: -0.12 },
  base: { pop: 1.0, spreadDelta: 0.0 },
  high: { pop: 1.45, spreadDelta: 0.12 },
};

/**
 * Применяет локальный демо-пресет интереса («low» | «base» | «high») к копии bundle.
 * Если задан scopeTechnologyId, пересчитывает только выбранное здание от baselineBundle,
 * сохраняя текущее состояние остальных зданий в currentBundle.
 * Не изменяет maturity, lifecycle, dynamics и сохраняет null у технологий с no_data.
 */
export function applyDemoPresetToBundle(baseBundle, preset = 'base', scopeTechnologyId = null, currentBundle = null) {
  const cfg = PRESET_MULTIPLIERS[preset] || PRESET_MULTIPLIERS.base;
  const scopeTag = scopeTechnologyId ? `tech-${scopeTechnologyId}` : 'city';
  const sourceById = currentBundle
    ? new Map(currentBundle.technologies.map((t) => [t.id, t]))
    : null;

  return {
    ...baseBundle,
    releaseId: `demo-release-${preset}-${scopeTag}-${Date.now().toString(36)}`,
    activePreset: preset,
    activePresetScope: scopeTechnologyId || 'city',
    technologies: baseBundle.technologies.map((tech) => {
      const inScope = !scopeTechnologyId || tech.id === scopeTechnologyId;
      if (!inScope && sourceById?.has(tech.id)) {
        const preserved = sourceById.get(tech.id);
        return { ...preserved, metrics: { ...preserved.metrics } };
      }

      const m = { ...tech.metrics };
      if (inScope && m.popularity !== null && m.interest !== null) {
        const nextPop = Math.max(0.08, Number((m.popularity * cfg.pop).toFixed(3)));
        const nextSpread =
          m.spread === null
            ? null
            : Math.min(1.0, Math.max(0.15, Number((m.spread + cfg.spreadDelta).toFixed(3))));
        m.popularity = nextPop;
        m.interest = nextPop;
        m.spread = nextSpread;
      }

      return {
        ...tech,
        metrics: m,
      };
    }),
  };
}
