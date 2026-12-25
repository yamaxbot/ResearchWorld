/**
 * Единая приглушённо-современная городская палитра для всех 70 ассетов.
 * Все цвета подобраны в одном low-poly minimalist стиле.
 */

export const PALETTE = {
  // Нейтральные архитектурные тона
  concreteLight: 0xd6d1c7,
  concreteMid: 0xb7b2a8,
  concreteDark: 0x7b7872,
  plasterWarm: 0xe2d6c3,
  plasterCool: 0xd8dde2,
  plasterCream: 0xe8e0d0,
  plasterSage: 0xc2cbc2,
  plasterSand: 0xd9c7a8,
  brickTerracotta: 0xb05b46,
  brickOchre: 0xc28652,
  brickBrown: 0x865345,
  facadeSlate: 0x4b5563,
  facadeCharcoal: 0x353c45,
  facadeBlueGray: 0x5c6f82,
  facadeTeal: 0x436a73,
  facadeWhite: 0xeaecef,
  accentRust: 0xc96442,
  accentMustard: 0xd19f47,
  accentSteel: 0x9aa6b2,
  roofDark: 0x3b4048,
  roofSlate: 0x4d5560,
  roofTerracotta: 0x8e4a3b,
  podiumDark: 0x3d434d,
  glassDark: 0x263849,
  glassBlue: 0x325169,
  glassTint: 0x1f2d38,
  metalSilver: 0xb8c2cc,
  metalDark: 0x2f353d,

  // Машины
  carCrimson: 0xb83b3b,
  carCobalt: 0x345c8a,
  carSilver: 0xbcc4cc,
  carGraphite: 0x424a54,
  carWhite: 0xe6e8eb,
  carOlive: 0x566b52,
  carSand: 0xc9ab76,
  carTaxi: 0xe6b42e,
  carPoliceBlue: 0x243b5e,
  carTeal: 0x34757a,
  carOrange: 0xd46a34,
  carBurgundy: 0x7a303f,
  tire: 0x23262a,
  rim: 0xc2cad2,
  headlight: 0xfff4cc,
  taillight: 0xd93636,
  sirenRed: 0xe53935,
  sirenBlue: 0x2b7de9,

  // Люди (кожа, волосы, одежда)
  skins: [0xf0c7a8, 0xe2b08d, 0xc9926c, 0x9c6b4e, 0xf5d4bc],
  hairs: [0x2e231c, 0x543825, 0x8a643d, 0x222428, 0xb8b4ae, 0x7c3b29],
  clothes: {
    navy: 0x2f4562,
    slate: 0x485461,
    charcoal: 0x2f343b,
    teal: 0x34787d,
    coral: 0xc95b50,
    olive: 0x5b6e4e,
    mustard: 0xd4a13b,
    cream: 0xe7dfd1,
    denim: 0x3f5d80,
    burgundy: 0x783542,
    hiVisOrange: 0xe86c25,
    hiVisYellow: 0xe6c229,
    courierGreen: 0x3c8a57,
    khaki: 0xa69474,
    lavender: 0x776e8c,
    brown: 0x5e4332,
  },
};

/** Наборы расцветок для зданий (кнопка "Сменить расцветку") */
export const BUILDING_COLOR_SCHEMES = [
  { name: 'Тёплый бетон', primary: PALETTE.plasterWarm, secondary: PALETTE.concreteMid, accent: PALETTE.accentRust, base: PALETTE.concreteDark, roof: PALETTE.roofDark },
  { name: 'Холодный сланец', primary: PALETTE.plasterCool, secondary: PALETTE.facadeSlate, accent: PALETTE.facadeTeal, base: PALETTE.facadeCharcoal, roof: PALETTE.roofDark },
  { name: 'Кирпич и камень', primary: PALETTE.brickTerracotta, secondary: PALETTE.plasterCream, accent: PALETTE.brickBrown, base: PALETTE.concreteMid, roof: PALETTE.roofSlate },
  { name: 'Песочный модерн', primary: PALETTE.plasterSand, secondary: PALETTE.facadeCharcoal, accent: PALETTE.accentMustard, base: PALETTE.podiumDark, roof: PALETTE.roofDark },
  { name: 'Светлый минимал', primary: PALETTE.facadeWhite, secondary: PALETTE.facadeBlueGray, accent: PALETTE.accentSteel, base: PALETTE.facadeSlate, roof: PALETTE.roofSlate },
  { name: 'Оливковый квартал', primary: PALETTE.plasterSage, secondary: PALETTE.concreteLight, accent: PALETTE.brickOchre, base: PALETTE.concreteDark, roof: PALETTE.roofDark },
  { name: 'Деловой стеклянный', primary: PALETTE.facadeBlueGray, secondary: PALETTE.metalSilver, accent: PALETTE.facadeTeal, base: PALETTE.facadeCharcoal, roof: PALETTE.roofDark },
  { name: 'Охра и графит', primary: PALETTE.brickOchre, secondary: PALETTE.facadeCharcoal, accent: PALETTE.plasterCream, base: PALETTE.podiumDark, roof: PALETTE.roofTerracotta },
];

/** Наборы расцветок для машин */
export const VEHICLE_COLORS = [
  { name: 'Кармин', body: PALETTE.carCrimson, accent: PALETTE.carGraphite },
  { name: 'Кобальт', body: PALETTE.carCobalt, accent: PALETTE.metalSilver },
  { name: 'Серебро', body: PALETTE.carSilver, accent: PALETTE.carGraphite },
  { name: 'Графит', body: PALETTE.carGraphite, accent: PALETTE.metalSilver },
  { name: 'Белый', body: PALETTE.carWhite, accent: PALETTE.carGraphite },
  { name: 'Олива', body: PALETTE.carOlive, accent: PALETTE.carSand },
  { name: 'Бирюза', body: PALETTE.carTeal, accent: PALETTE.carWhite },
  { name: 'Оранжевый', body: PALETTE.carOrange, accent: PALETTE.carGraphite },
  { name: 'Бордо', body: PALETTE.carBurgundy, accent: PALETTE.carSilver },
  { name: 'Такси', body: PALETTE.carTaxi, accent: PALETTE.carGraphite },
];

/** Наборы расцветок для людей */
export const CHARACTER_SCHEMES = [
  { name: 'Городской бирюзовый', top: PALETTE.clothes.teal, bottom: PALETTE.clothes.denim, accent: PALETTE.clothes.cream, shoes: PALETTE.clothes.charcoal },
  { name: 'Офисный синий', top: PALETTE.clothes.navy, bottom: PALETTE.clothes.charcoal, accent: PALETTE.clothes.cream, shoes: PALETTE.clothes.brown },
  { name: 'Коралловый кэжуал', top: PALETTE.clothes.coral, bottom: PALETTE.clothes.charcoal, accent: PALETTE.clothes.cream, shoes: PALETTE.clothes.brown },
  { name: 'Оливковый спорт', top: PALETTE.clothes.olive, bottom: PALETTE.clothes.slate, accent: PALETTE.clothes.mustard, shoes: PALETTE.clothes.cream },
  { name: 'Горчичный уличный', top: PALETTE.clothes.mustard, bottom: PALETTE.clothes.denim, accent: PALETTE.clothes.navy, shoes: PALETTE.clothes.charcoal },
  { name: 'Бордо и хаки', top: PALETTE.clothes.burgundy, bottom: PALETTE.clothes.khaki, accent: PALETTE.clothes.cream, shoes: PALETTE.clothes.brown },
  { name: 'Рабочий сигнальный', top: PALETTE.clothes.hiVisOrange, bottom: PALETTE.clothes.charcoal, accent: PALETTE.clothes.hiVisYellow, shoes: PALETTE.clothes.brown },
  { name: 'Курьер зелёный', top: PALETTE.clothes.courierGreen, bottom: PALETTE.clothes.slate, accent: PALETTE.clothes.hiVisYellow, shoes: PALETTE.clothes.charcoal },
  { name: 'Лавандовый кэжуал', top: PALETTE.clothes.lavender, bottom: PALETTE.clothes.denim, accent: PALETTE.clothes.cream, shoes: PALETTE.clothes.cream },
  { name: 'Бежевый классик', top: PALETTE.clothes.khaki, bottom: PALETTE.clothes.navy, accent: PALETTE.clothes.burgundy, shoes: PALETTE.clothes.brown },
];
