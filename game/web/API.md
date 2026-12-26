# Фактический API веб-клиента

Справочник реализованных функций веб-клиента. Запросы к серверу описаны в [HTTP API](../../signal-search/README.md#хранение-и-api), пользовательские сценарии — в [руководстве интерфейса](FEATURES.md).

## Сцена и навигация

`mountCityScene(initialBundle, containerEl, callbacks = {})` из [cityScene.js](src/scene/cityScene.js) создаёт сцену, окружение, камеру, здания, симуляцию и цикл отрисовки. Возвращает handle со следующими методами:

| Метод handle | Для чего |
| --- | --- |
| `focusBuilding(technologyId)` | Перемещает камеру к существующему зданию |
| `focusDistrict(districtId)` | Перемещает камеру к району |
| `resetOverview()` | Возвращает стартовый ракурс с городом и зелёным поясом |
| `setCameraMode(mode)` | Переключает `overview` / `freeFly` |
| `setNightMode(night)` | Меняет освещение, фасады и палитру окружения |
| `setReducedMotion(enabled)` | Останавливает локальное движение и упрощает переходы |
| `setSelectedTechnology(techId)` | Выделяет выбранное здание |
| `getMetricsSnapshot()` | Возвращает текущие счётчики агентов и парковок; это не научная статистика |
| `applyTimelineSnapshot(projectedBundle, options = {})` | Обновляет показатели и здания на текущей карте. Опция `instant` отключает плавный переход |
| `getCameraTelemetry()` | Возвращает положение камеры, направление, высоту и масштаб |
| `projectBuildingAnchors(techIds)` | Возвращает экранные координаты и видимость меток зданий |
| `dispose()` | Останавливает цикл и освобождает сцену, окружение и обработчики |

При смене маршрута [main.js](src/main.js) освобождает предыдущую сцену и монтирует новый город. Временная шкала обновляет здания в пределах текущей карты.

## Здания и данные

| Реальная сигнатура | Файл | Результат и назначение |
| --- | --- | --- |
| `deriveBuildingState(metrics, rules, plot, assetManifest)` | [buildingState.js](src/domain/buildingState.js) | Чистый расчёт целевой высоты, масштаба, качества и ограничения габаритов |
| `selectBuildingAsset(state, assetManifest, styleProfile)` | [buildingState.js](src/domain/buildingState.js) | ID модели, цветовая схема и признаки fallback/neutral |
| `validateBuildingEnvelope(footprint, buildingState, plot)` | [buildingState.js](src/domain/buildingState.js) | `{ok, errors, warnings}`; проверяет размеры в envelope участка, а не все коллизии карты |

Сервер подготавливает снимки, клиент адаптирует их к сцене и отдельно вычисляет временные проекции. Текущий `assetTier` зависит от популярности; полноценная проверенная методика архитектурной зрелости ещё не реализована.


## Выбор и рассказ

| Реальная сигнатура | Файл | Назначение |
| --- | --- | --- |
| `pickTechnology(pointerNDC, camera, selectableRegistry)` | [picking.js](src/scene/picking.js) | ID технологии либо null; координаты указателя нормализованы в диапазон [-1, 1] |
| `attachScenePicker(domElement, camera, getSelectableRegistry, callbacks)` | [picking.js](src/scene/picking.js) | Подключает выбор и наведение, возвращает `dispose()` |
| `loadTechnologyNarrative(technologyId, bundle)` | [techCard.js](src/ui/techCard.js) | Синхронно читает текст из bundle; возвращает `{ok, ...}`, не делает HTTP-запрос |
| `createTechCardController(panelEl, callbacks)` | [techCard.js](src/ui/techCard.js) | Контроллер с `openTechnologyCard(technologyId, bundle, sceneMetrics)` и `closeTechnologyCard()` |

В карточках нет настоящей истории редакций и серверных разрешений. Карточки содержат подготовленные описания Qwen, исходные темы и источники OpenAlex. Природные объекты не входят в selectableRegistry и не открывают карточки технологий.

## Люди, машины, парковки

| Реальная сигнатура | Файл | Назначение |
| --- | --- | --- |
| `deriveInterestActivity(metrics, activityRules)` | [activity.js](src/domain/activity.js) | Цели активности и качество, независимые от FPS |
| `allocateActivityBudget(targets, budget)` | [activity.js](src/domain/activity.js) | Распределение ограниченного числа видимых агентов; аргумента visibility сейчас нет |
| `deriveParkingDemand(targetsByTechId, serviceWeights, capacity)` | [activity.js](src/domain/activity.js) | Ограниченный спрос для общей парковки |
| `findRoute(graph, startNodeId, endNodeId, agentType = 'car')` | [routing.js](src/domain/routing.js) | Путь по графу либо no_path |
| `createParkingState(parkingLots)` | [parking.js](src/domain/parking.js) | Начальное локальное состояние мест |
| `reserveParkingSlot(parkingState, agentId, lotId)` | [parking.js](src/domain/parking.js) | Резервация без двойного занятия; меняет локальное состояние |
| `releaseParkingSlot(parkingState, reservationId)` | [parking.js](src/domain/parking.js) | Идемпотентное освобождение места |
| `getParkingSummary(parkingState)` | [parking.js](src/domain/parking.js) | Сводка текущей занятости |
| `createSimulation(bundle, allocation, seed = 2026)` | [simulation.js](src/domain/simulation.js) | Локальная симуляция и начальные агенты |
| `spawnAgents(simulation, allocation)` | [simulation.js](src/domain/simulation.js) | Создаёт агентов в существующей симуляции |
| `updateTraffic(simulation, rawDeltaSeconds)` | [simulation.js](src/domain/simulation.js) | Изменяет положения агентов; ограничивает шаг до 0.05 с |
| `reconcileAgents(simulation, newAllocation)` | [simulation.js](src/domain/simulation.js) | Приводит число агентов к новому бюджету, освобождает ненужные резервации |

## Окружение

[buildLiveEnvironment](src/scene/liveEnvironment.js) создаёт городское окружение. [createNatureBeltPlan](src/data/natureBelt.js) рассчитывает природный пояс относительно границ застройки. При смене маршрута сцена освобождает ресурсы WebGL.

## Пока отсутствует

`placeBuildings`, `moveBuilding`, `rotateBuilding`, `resizePlot`, `createLayoutDraft`, `validateLayoutDraft`, `publishLayoutRevision`, `loadCityBundle`, `switchCity`, `resolveHistoricalRelease` — проектные интерфейсы. Клиент рассчитывает координаты по номерам участков в опубликованном выпуске. Готового пользовательского редактора нет.

## Подготовка данных и интерфейс

| Функция | Модуль | Назначение |
| --- | --- | --- |
| `createLiveCityBundle(raw)` | [liveCity.js](src/data/liveCity.js) | Адаптирует снимок города к сцене и рассчитывает планировку, графы и границы |
| `extractTimelineBounds(bundle)`, `projectBundleAtYear(baseBundle, year)` | [timeline.js](src/domain/timeline.js) | Находит доступные годы и рассчитывает проекцию показателей |
| `selectTopLeaders(bundle, limit)`, `selectGrowthPins(bundle, limit)` | [timeline.js](src/domain/timeline.js) | Выбирает темы для рейтинга и меток роста |
| `createTimelinePlayer(containerEl, callbacks)` | [timelinePlayer.js](src/ui/timelinePlayer.js) | Управляет выбором года, скоростью, воспроизведением и повтором |
| `createCustomCityStore(storage)`, `buildCustomCityRaw(state)` | [customCity.js](src/domain/customCity.js) | Хранит подборку в браузере и подготавливает её снимок для сцены |
| `exportCustomCityJson(state)`, `parseCustomCityImport(text)` | [customCity.js](src/domain/customCity.js) | Экспортирует и проверяет переносимый JSON |
| `setupLayers(bundle, render)`, `syncLayers(bundle)` | [layers.js](src/ui/layers.js) | Связывает доступные измерения, текущий год, слой и список тем |
| `appendInsights(body, tech, bundle, callbacks)` | [insights.js](src/ui/insights.js) | Добавляет на карточку доступные измерения, ссылки и связи |
