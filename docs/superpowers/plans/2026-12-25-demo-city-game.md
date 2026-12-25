# Демо-город ResearchWorld (`game/web/`) — План реализации

> Исторический план из присланного архива. Демо уже импортировано: незакрытые пункты ниже не являются актуальным списком оставшихся задач. Реализация и ограничения — в [API демо](../../../game/web/API.md), запуск — в [README клиента](../../../game/web/README.md). В локальной среде проверено с Python 3.13; Python 3.14 не является обязательным.

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Реализовать работающий интерактивный 3D-прототип демонстрационного города «Искусственный интеллект» внутри веб-оболочки ResearchWorld (`game/web/`) на чистых ES-модулях и Three.js с переиспользованием 70 моделей из `models/src/`, полным покрытием доменных контрактов из `game/docs/functions.md`, локальным запуском через Python и актуализацией всей документации проекта.

**Architecture:** Чистая доменная логика (`game/web/src/domain/`) полностью отделена от Three.js и DOM, работает с неизменяемыми демо-снимками (`demoAiCity.js`) и проверяется модульными тестами в браузерном прогонщике `tests/test-runner.html`. 3D-слой (`game/web/src/scene/`) рендерит карту `220×220` м, напрямую импортирует модели зданий, машин и персонажей из `../../../models/src/assets/*.js`, а UI-слой (`game/web/src/ui/`) реализует маршруты `#/` (каталог 20 городов) и `#/demo` (3D-сцена), карточки технологий, демо-переключатели интереса, режим уменьшенной анимации и доступный список/поиск.

**Tech Stack:** ES Modules (JavaScript), Three.js `0.170.0` (через `<script type="importmap">` с `unpkg.com`), HTML5/CSS3, `models/src/` (70 low-poly моделей), Python `3.14` (`python -m http.server 8124` из корня `ResearchWorld/`).

**Spec:** [docs/superpowers/specs/2026-12-25-demo-city-game-design.md](../specs/2026-12-25-demo-city-game-design.md)

## Global Constraints

- Окружение: Windows, Python `3.14.10`; `node`, `npm` и `git` отсутствуют — шаги `git commit` пропускаются, все проверки выполняются через локальный Python HTTP-сервер и браузер.
- Сервер запускается из корня `D:\проект\ResearchWorld` на порту `8124`, чтобы относительные импорты `../../../models/src/...` работали без копирования файлов `models/`.
- Исходники `models/` не изменяются; папка `signal-search/` не затрагивается.
- Three.js `0.170.0` подключается через `importmap` (`https://unpkg.com/three@0.170.0/build/three.module.js` и `examples/jsm/`).
- Все тексты интерфейса и документации — по-русски; идентификаторы, имена файлов и API-функций — по-английски, в соответствии с `game/docs/functions.md`.
- Синтетические данные и тексты всегда помечены как демонстрационные (`mode: 'demo'`, `isSynthetic: true`); пропуск передаётся как `null`, никогда не как `0`.
- Весь пользовательский/текстовый контент в карточках рендерится безопасно (`textContent`), без вставки произвольного HTML.
- Размер карты `220 × 220` м (`X ∈ [-110, 110]`, `Z ∈ [-110, 110]`, Y — высота, 1 ед. = 1 м).

## Review Focus

1. **Пропуск данных (`no_data`) под массовыми пресетами:** при переключении «Весь город → Высокий/Низкий интерес» здание с `popularity: null, interest: null` должно оставаться `no_data` с нейтральной высотой и нулевым аналитическим весом, не превращаясь в числовое значение → тест в Task 2.
2. **Утечка или двойное бронирование парковочного места:** при отмене маршрута, удалении машины в `reconcileAgents` или заполненной парковке слот не может быть занят двумя машинами и обязан освобождаться идемпотентно → тест в Task 3.
3. **Скачок времени после скрытой вкладки (`dt = 120s`):** `updateTraffic` должен ограничивать шаг времени (`MAX_DT = 0.05s`), не телепортируя агентов за пределы сегментов и не ломая интервалы → тест в Task 3.
4. **Превышение габарита участка при пресете «Высокий интерес»:** при `popularity * 1.45 > 1.0` `deriveBuildingState` обязан ограничивать высоту `plot.maxHeight`, выставлять `capped: true` и сохранять `rawPopularity` для карточки, а `validateBuildingEnvelope` не должен пропускать выход за участок → тест в Task 2.
5. **Ложный клик при вращении камеры или клике по UI:** перетаскивание мыши (`> 5px`) или нажатие по элементам UI-панелей не должно вызывать `pickTechnology` и открывать карточку → проверка в Task 4 и Task 5.

---

### Task 1: Каталог 20 городов и изолированный демо-набор «Искусственный интеллект»

**Files:**
- Create: `D:\проект\ResearchWorld\game\web\src\data\catalog.js`
- Create: `D:\проект\ResearchWorld\game\web\src\data\demoAiCity.js`
- Create: `D:\проект\ResearchWorld\game\web\tests\test-runner.html`
- Create: `D:\проект\ResearchWorld\game\web\tests\data.test.js`

**Interfaces:**
- Consumes: список 20 городов из `docs/technology-catalog.md`, ID моделей `buildings/building_01..50` из `models/src/assets/buildings.js`.
- Produces:
  - `CITY_CATALOG`: массив из 20 объектов `{ id, name, ready, route, summary, statusLabel }`, где `ready: true` только у `artificial-intelligence`.
  - `createDemoAiCityBundle()`: возвращает согласованный неизменяемый объект `{ mode: 'demo', isSynthetic: true, datasetId: 'demo-ai-2026-v1', releaseId: 'demo-release-1', mapRevision: 'demo-map-1', cityId: 'artificial-intelligence', cityName: 'Искусственный интеллект', generatedAt: '2026-12-25', bounds, startCamera, districts, plots, technologies, roadGraph, pedestrianGraph, parkingLots, parks, assetManifest }`.
  - `applyDemoPresetToBundle(baseBundle, preset, scopeTechnologyId)`: чистая функция, возвращающая новый bundle с обновлённым `releaseId` и скорректированными `popularity`/`interest`/`spread` (`low: ×0.45`, `base: ×1.0`, `high: ×1.45`), не изменяя `no_data` (`null`), `maturity`, `lifecycle`, `dynamics`.

- [ ] **Step 1: Создать `game/web/tests/test-runner.html` и failing test `game/web/tests/data.test.js`**
  - `test-runner.html` — лёгкая HTML-страница с простым assert-раннером (`test(name, fn)`, `assertEqual`, `assertTrue`, итог в `#summary` и `window.__TEST_RESULTS__`).
  - В `data.test.js` проверить:
    - `CITY_CATALOG.length === 20`, ровно 1 город имеет `ready === true` (`artificial-intelligence`), остальные 19 имеют `ready === false`.
    - `createDemoAiCityBundle()` возвращает `mode === 'demo'`, `isSynthetic === true`, 4 района, 12 технологий, 12 участков, 4 парковки (вместимость 6–8 мест каждая).
    - Ровно одна технология имеет `lifecycle === 'construction'`, ровно одна имеет `metrics.popularity === null && metrics.interest === null` (`no_data`), ровно одна имеет `metrics.dynamics === 'decline'`.
    - У каждого участка есть валидный `buildableEnvelope`, вход (`entranceNodeId`) существует в `pedestrianGraph.nodes`, а каждая парковка ссылается на существующие узлы `roadGraph` и `pedestrianGraph` и суммарный вес обслуживания > 0.
    - `applyDemoPresetToBundle(bundle, 'high', null)` увеличивает `popularity` у измеренных технологий и **сохраняет `null`** у `no_data`.
- [ ] **Step 2: Реализовать `game/web/src/data/catalog.js` и `game/web/src/data/demoAiCity.js`**
  - В `catalog.js` перенести все 20 городов из `docs/technology-catalog.md` с точными ID и русскими названиями.
  - В `demoAiCity.js` спроектировать геометрию карты `220×220` м без пересечений:
    - Центральный крест дорог (`X = 0`, `Z = 0`), внешнее кольцо (`X = ±84`, `Z = ±84`), направленный `roadGraph` (узлы + рёбра с полосами и допустимой скоростью).
    - `pedestrianGraph` (тротуары по периметру 4 кварталов, переходы через проспекты, дорожки через центральный парк `[-24..24]`, подходы к входам 12 зданий и 4 парковок).
    - 4 района в 4 квадрантах (`cv`, `llm`, `ml-core`, `applied-ai`), по 3 просторных участка `Plot` (`maxWidth: 28, maxDepth: 24, maxHeight: 72`) и по 1 парковке `ParkingLot` (6–8 слотов) в каждом квадранте.
    - 12 технологий с полноценными понятными русскими рассказами (`title`, `shortDescription`, `narrative`, `applications[]`, `limitations[]`, `sources[]` с пометкой «Демонстрационные данные», `relatedIds[]`) и 3-ступенчатыми семействами моделей из `BUILDING_CATALOG` (низкий / средний / высокий этаж).
    - Реализовать `applyDemoPresetToBundle(baseBundle, preset, scopeTechnologyId)`.
- [ ] **Step 3: Запустить локальный Python-сервер и проверить `data.test.js` в `test-runner.html`**
  - Expected: все тесты `data.test.js` — PASS.

---

### Task 2: Чистая доменная логика зданий и аналитической активности

**Files:**
- Create: `D:\проект\ResearchWorld\game\web\src\domain\buildingState.js`
- Create: `D:\проект\ResearchWorld\game\web\src\domain\activity.js`
- Create: `D:\проект\ResearchWorld\game\web\tests\domain-buildings-activity.test.js`
- Modify: `D:\проект\ResearchWorld\game\web\tests\test-runner.html` (подключить новый тест-файл)

**Interfaces:**
- Consumes: структура `technology`, `plot`, `assetManifest` из Task 1.
- Produces:
  - `deriveBuildingState(metrics, rules, plot, assetManifest)` → `BuildingState` (`{ technologyId, targetHeight, targetScaleXZ, targetScaleY, assetTier, maturity, dynamics, lifecycle, quality, capped, rawPopularity, rulesVersion }`).
  - `selectBuildingAsset(state, assetManifest, styleProfile)` → `{ assetId, schemeIdx, isFallback, isNeutral }`.
  - `validateBuildingEnvelope(placement, buildingState, plot)` → `{ ok, errors, warnings }`.
  - `deriveInterestActivity(metrics, activityRules)` → `InterestActivity` (`{ technologyId, interest, targetPedestrianDensity, targetCarRate, targetParkingOccupancy, quality, rulesVersion }`).
  - `allocateActivityBudget(targets, budget)` → `ActivityAllocation` (`{ backgroundCars, backgroundPedestrians, byTechnology: Map/Object, totalCars, totalPedestrians }`).
  - `deriveParkingDemand(targets, serviceWeights, capacity)` → `{ targetOccupancy, occupiedSlotsTarget, overflow }`.

- [ ] **Step 1: Написать failing tests в `game/web/tests/domain-buildings-activity.test.js`**
  - Проверить монотонность `deriveBuildingState` при росте `popularity` (`0.2 < 0.6 < 0.95`).
  - **Review Focus #1:** при `popularity: null` возвращается `quality: 'no_data'`, нейтральная высота и `selectBuildingAsset` возвращает нейтральный шаблон; `deriveInterestActivity` возвращает `quality: 'no_data'` и нулевой аналитический вес; `allocateActivityBudget` выделяет только фон, не добавляя аналитических агентов для `no_data`.
  - **Review Focus #4:** при `popularity: 1.35` (после пресета «Высокий») `deriveBuildingState` ограничивает `targetHeight <= plot.buildableEnvelope.maxHeight`, выставляет `capped: true` и сохраняет `rawPopularity: 1.35`; `validateBuildingEnvelope` возвращает `ok: false` с кодом `'out_of_bounds'` при искусственном превышении габарита.
  - Проверить, что `allocateActivityBudget` никогда не превышает `budget.maxCars` и `budget.maxPedestrians`, и детерминирован при одинаковых входах.
  - Проверить `deriveParkingDemand`: взвешенное среднее без двойного подсчёта, `targetOccupancy ∈ [0, 1]`, `overflow: true` только когда спрос превышает вместимость.
- [ ] **Step 2: Реализовать `game/web/src/domain/buildingState.js` и `game/web/src/domain/activity.js`**
  - Реализовать все 6 чистых функций строго без мутации входных аргументов.
  - Для выбора ступени модели (`assetTier`: `0 | 1 | 2`) использовать пороги `popularity < 0.42` → tier 0, `0.42..0.74` → tier 1, `> 0.74` → tier 2; `targetScaleY` ограничивать диапазоном `[0.88, 1.14]`, `targetScaleXZ` — `[0.85, 1.05]`.
- [ ] **Step 3: Проверить прохождение тестов в `test-runner.html`**
  - Expected: все тесты `data.test.js` и `domain-buildings-activity.test.js` — PASS.

---

### Task 3: Графы маршрутов, парковки и чистая локальная симуляция агентов

**Files:**
- Create: `D:\проект\ResearchWorld\game\web\src\domain\routing.js`
- Create: `D:\проект\ResearchWorld\game\web\src\domain\parking.js`
- Create: `D:\проект\ResearchWorld\game\web\src\domain\simulation.js`
- Create: `D:\проект\ResearchWorld\game\web\tests\domain-simulation.test.js`
- Modify: `D:\проект\ResearchWorld\game\web\tests\test-runner.html` (подключить новый тест-файл)

**Interfaces:**
- Consumes: `roadGraph`, `pedestrianGraph`, `parkingLots` из Task 1; `ActivityAllocation` из Task 2.
- Produces:
  - `findRoute(graph, startNodeId, endNodeId, agentType)` → `{ ok, code?, segments, totalLength, graphVersion }`.
  - `createParkingState(parkingLots)` → `ParkingState`.
  - `reserveParkingSlot(parkingState, agentId, lotId)` → `{ ok, code?, reservationId?, slotId?, position?, yaw? }`.
  - `releaseParkingSlot(parkingState, reservationId)` → `{ ok, released }`.
  - `createSimulation(bundle, allocation, seed)` → `SimulationState`.
  - `spawnAgents(simulation, allocation)` → `{ spawnedCars, spawnedPedestrians, skipped }`.
  - `updateTraffic(simulation, deltaSeconds)` → обновляет позиции, состояния (`entering → drivingToParking → parked → exiting → removed` и `walking → dwelling → leaving → removed`), освобождает парковки по выезду.
  - `reconcileAgents(simulation, newAllocation)` → плавно добавляет или помечает на выезд/удаляет лишних агентов с обязательным освобождением резерваций.

- [ ] **Step 1: Написать failing tests в `game/web/tests/domain-simulation.test.js`**
  - Проверить `findRoute` на `roadGraph` и `pedestrianGraph`: находит связный путь из рёбер графа, возвращает `{ ok: false, code: 'no_path' }` при несуществующем/отрезанном узле.
  - **Review Focus #2:** `reserveParkingSlot` не позволяет двум машинам занять один слот; при заполнении парковки возвращает `{ ok: false, code: 'parking_full' }`; повторный вызов `releaseParkingSlot` идемпотентен; при уменьшении лимита в `reconcileAgents` все резервации удалённых машин освобождаются.
  - **Review Focus #3:** при передаче `deltaSeconds = 120` в `updateTraffic` шаг ограничивается `MAX_DT = 0.05`, координаты всех агентов остаются конечными и внутри границ карты `[-110, 110]`.
  - Проверить воспроизводимость `createSimulation` при одинаковом `seed`.
- [ ] **Step 2: Реализовать `routing.js`, `parking.js` и `simulation.js`**
  - В `routing.js`: алгоритм Дейкстры по направленным рёбрам графа с евклидовой длиной сегментов.
  - В `parking.js`: строгий учёт `slot.reservedBy`, `reservationsById`, проверка `agentId` (одна резервация на агента).
  - В `simulation.js`: детерминированный PRNG (`mulberry32`), машины соблюдают безопасную дистанцию на общем сегменте дороги и переходят по состояниям, пешеходы идут только по `pedestrianGraph` между входами, парковками и парком.
- [ ] **Step 3: Проверить прохождение всех модульных тестов в `test-runner.html`**
  - Expected: все тесты (`data`, `domain-buildings-activity`, `domain-simulation`) — PASS.

---

### Task 4: 3D-сцена демо-города, окружение, камера, выбор зданий и отрисовка агентов

**Files:**
- Create: `D:\проект\ResearchWorld\game\web\src\scene\environment.js`
- Create: `D:\проект\ResearchWorld\game\web\src\scene\cameraController.js`
- Create: `D:\проект\ResearchWorld\game\web\src\scene\picking.js`
- Create: `D:\проект\ResearchWorld\game\web\src\scene\agentRenderer.js`
- Create: `D:\проект\ResearchWorld\game\web\src\scene\cityScene.js`

**Interfaces:**
- Consumes: `BUILDING_CATALOG` (`../../../models/src/assets/buildings.js`), `VEHICLE_CATALOG` (`../../../models/src/assets/vehicles.js`), `CHARACTER_CATALOG` (`../../../models/src/assets/characters.js`), `setMaterialsNightMode` (`../../../models/src/materials.js`), `PALETTE` (`../../../models/src/palette.js`); bundle из Task 1; `domain/*` из Task 2–3.
- Produces:
  - `mountCityScene(bundle, containerEl, callbacks)` → `sceneHandle` с методами:
    - `applyWorldRelease(newBundle, options)`
    - `focusBuilding(technologyId)`
    - `focusDistrict(districtId)`
    - `resetOverview()`
    - `setCameraMode(mode)` (`'overview' | 'freeFly'`)
    - `setNightMode(isNight)`
    - `setReducedMotion(enabled)`
    - `setSelectedTechnology(technologyId | null)`
    - `getMetricsSnapshot()` (для отображения статистики парковок/агентов в UI)
    - `dispose()` (`disposeCityScene`)

- [ ] **Step 1: Реализовать `game/web/src/scene/environment.js`**
  - Построить землю, асфальтовые дороги с разметкой полос и зебрами, приподнятые тротуары, центральный парк с дорожками, процедурными low-poly деревьями, скамьями и уличными фонарями (светятся ночью), разметку 4 парковок (белые линии слотов, знак P), а также аккуратные 3D-плашки/подписи районов (через `CanvasTexture` на лёгких спрайтах/табличках). Ни один декоративный объект не регистрируется в `selectableRegistry`.
- [ ] **Step 2: Реализовать `game/web/src/scene/cameraController.js`**
  - `OrbitControls` в режиме `overview` (ограничение полярного угла, зум `25..240`, удержание target в границах карты `[-95, 95]`), плавный отменяемый перелёт `focusBuilding` / `focusDistrict` / `resetOverview` (в `reducedMotion` — мгновенный переход).
  - Второй режим `freeFly` (`WASD` / стрелки + вращение мышью, ограничения высоты `Y ∈ [8, 160]` и границ карты).
- [ ] **Step 3: Реализовать `game/web/src/scene/picking.js`**
  - `pickTechnology(pointerNDC, camera, selectableRegistry)` — raycast только по аналитическим зданиям.
  - **Review Focus #5:** отслеживание `pointerdown` → `pointerup` с порогом смещения `<= 5px` и игнорированием событий, начавшихся внутри UI-элементов (не canvas), чтобы вращение камеры и клики по панелям никогда не открывали карточку.
  - Подсветка при наведении (hover) и выделенная рамка для выбранного здания.
- [ ] **Step 4: Реализовать `game/web/src/scene/agentRenderer.js`**
  - Синхронизация пула 3D-экземпляров машин (`VEHICLE_CATALOG`) и пешеходов (`CHARACTER_CATALOG`) с массивом агентов `simulation`.
  - Вращение 4 колёс (`wheel_FL/FR/RL/RR.rotation.x`) пропорционально скорости машины; синусоидальная ходьба (`leftLeg`, `rightLeg`, `leftArm`, `rightArm`) у идущих пешеходов; корректное удаление и освобождение геометрии.
- [ ] **Step 5: Реализовать `game/web/src/scene/cityScene.js`**
  - Сборка сцены, освещения (день/ночь синхронизировано с `setMaterialsNightMode`), 12 технологических зданий через `deriveBuildingState` + `selectBuildingAsset`, визуальный маркер стройплощадки (`construction`: ограждение + мини-кран) и цокольные рамки динамики (`growth`/`stable`/`decline`/`no_data`).
  - `animateBuildingTransition` — плавная анимация смены ступени модели и масштаба (`0.75s`, мгновенно при `reducedMotion`).
  - Пауза симуляции при `document.hidden` (`visibilitychange`), остановка движения агентов в `reducedMotion` (с сохранением статичной расстановки), полное освобождение ресурсов в `dispose()`.

---

### Task 5: Веб-оболочка ResearchWorld, UI-панели, карточки, демо-переключатели, доступность и запуск

**Files:**
- Create: `D:\проект\ResearchWorld\game\web\index.html`
- Create: `D:\проект\ResearchWorld\game\web\styles.css`
- Create: `D:\проект\ResearchWorld\game\web\src\ui\shell.js`
- Create: `D:\проект\ResearchWorld\game\web\src\ui\demoControls.js`
- Create: `D:\проект\ResearchWorld\game\web\src\ui\techCard.js`
- Create: `D:\проект\ResearchWorld\game\web\src\ui\techList.js`
- Create: `D:\проект\ResearchWorld\game\web\src\main.js`
- Create: `D:\проект\ResearchWorld\START_GAME.bat`

**Interfaces:**
- Consumes: `CITY_CATALOG`, `createDemoAiCityBundle`, `applyDemoPresetToBundle` (Task 1); `deriveBuildingState`, `deriveInterestActivity`, `deriveParkingDemand` (Task 2); `mountCityScene` (Task 4).
- Produces: работающее веб-приложение с маршрутами `#/` и `#/demo`, доступное по `http://localhost:8124/game/web/`.

- [ ] **Step 1: Создать `game/web/index.html` и `game/web/styles.css`**
  - В `index.html` подключить `importmap` для `three@0.170.0`, семантическую разметку (верхняя навигация, контейнер стартового каталога `#/`, контейнер 3D-сцены `#/demo`, левая панель списка/поиска, правая карточка технологии, нижняя панель демо-переключателей, легенда, всплывающая подсказка при наведении).
  - В `styles.css` оформить сдержанную современную дизайн-систему (согласованную с `models/palette.js`), чёткие контрастные бейджи «ДЕМО · синтетические данные», адаптацию под узкий экран (полноэкранная карточка на мобильных) и поддержку `prefers-reduced-motion`.
- [ ] **Step 2: Реализовать `shell.js`, `demoControls.js`, `techCard.js`, `techList.js`**
  - `shell.js`: стартовый экран каталога 20 городов (`#/`) с явными бейджами «Демо доступно» для ИИ и «В разработке» для остальных 19; верхняя панель навигации с переходом `#/` ↔ `#/demo`, кнопками «Общий вид» (`R`), «Обзор / Полёт», «День / Ночь», «Уменьшенная анимация», «Список», «Легенда».
  - `demoControls.js`: переключатели «Низкий интерес», «Базовый», «Высокий интерес», «Сбросить пример» и выбор области («Весь город» / «Выбранное здание»); блокировка пресетов с пояснением при выборе здания `no_data`.
  - `techCard.js`: `openTechnologyCard`, `closeTechnologyCard`, `loadTechnologyNarrative` — безопасный рендер всех текстов через `textContent`, отображение рассказа, применений, ограничений, метрик (включая пометку «Ограничено шкалой» при `capped: true` и «Нет данных» при `no_data`), статуса парковки/активности, кнопки «Приблизить камеру» и кликабельных связанных технологий.
  - `techList.js`: поиск по названию/району, фильтр по 4 районам, клавиатурная навигация, работающий fallback без WebGL.
- [ ] **Step 3: Реализовать `game/web/src/main.js` и `START_GAME.bat`**
  - Связать роутер (`hashchange` `#/` и `#/demo`), `mountCityScene` / `disposeCityScene`, состояние демо-пресетов, горячие клавиши (`Esc` закрывает карточку, `R` возвращает общий вид) и fallback при отсутствии WebGL.
  - В `START_GAME.bat` (в корне `ResearchWorld\`) запустить `python -m http.server 8124` и открыть `http://localhost:8124/game/web/`.

---

### Task 6: Документация проекта, ADR и полная живая верификация в браузере

**Files:**
- Create: `D:\проект\ResearchWorld\game\web\README.md`
- Modify: `D:\проект\ResearchWorld\game\README.md`
- Modify: `D:\проект\ResearchWorld\game\docs\demo-city.md`
- Modify: `D:\проект\ResearchWorld\README.md`
- Modify: `D:\проект\ResearchWorld\docs\decisions.md`

- [ ] **Step 1: Обновить всю документацию по правилам `docs/documentation.md`**
  - Создать `game/web/README.md`: как запустить (`START_GAME.bat` / `python -m http.server 8124`), структура модулей, контракты, как запустить тесты (`tests/test-runner.html`) и известные ограничения демо-этапа.
  - Добавить ADR в `docs/decisions.md` о выборе чистого ES Modules + Three.js (`importmap`) для первого демо-прототипа и переиспользовании `models/src/`.
  - Обновить статусы, ссылки и команды запуска в `game/README.md`, `game/docs/demo-city.md` и корневом `README.md` (с сохранением границ: остальные 19 городов, бэкенд и `signal-search` остаются нереализованными).
- [ ] **Step 2: Запустить локальный сервер и выполнить полную проверку**
  - Открыть `http://localhost:8124/game/web/tests/test-runner.html` в браузерном субагенте и убедиться, что 100% модульных тестов проходят (0 ошибок).
  - Открыть `http://localhost:8124/game/web/` в браузерном субагенте и пройти все 7 пунктов ручной проверки из `game/docs/demo-city.md`:
    1. Стартовый экран каталога 20 городов (19 помечены «В разработке») → вход в демо-город `#/demo`.
    2. Осмотр 3D-города, зум/вращение/перемещение камеры.
    3. Клик по нескольким зданиям, чтение разных карточек, закрытие карточки.
    4. Проверка движения машин по дорогам, людей по тротуарам, парковок с местами.
    5. Переключение демо-интереса («Высокий» / «Низкий») — видимое изменение зданий и активности без пересечений и без ошибок в консоли.
    6. «Сбросить пример» и «Общий вид».
    7. Включение «Уменьшенная анимация» и выбор технологии через список/поиск.
  - Зафиксировать фактические результаты проверок в итоговом отчёте и `game/web/README.md`.
