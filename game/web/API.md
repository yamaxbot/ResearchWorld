# Фактический API веб-клиента

Актуально на 2026-12-26. Общие модули обслуживают live-города, демо и личную подборку. Реальный атлас использует [HTTP API аналитики](../../signal-search/README.md). Поведение и ограничения новых функций — в [FEATURES](FEATURES.md). Разделы с пометкой «демо» относятся только к синтетическому набору.

Обновлено: 2026-12-25. Это справочник **реализованных** функций. Проектные интерфейсы полной системы описаны отдельно в [целевых контрактах](../docs/functions.md). Серверных запросов и сохранения изменений в БД в демо нет.

## Сцена и навигация

`mountCityScene(initialBundle, containerEl, callbacks = {})` из [cityScene.js](src/scene/cityScene.js) создаёт сцену, окружение, камеру, здания, симуляцию и цикл отрисовки. Возвращает handle со следующими методами:

| Метод handle | Для чего |
| --- | --- |
| `applyWorldRelease(newBundle)` | Обновляет показатели и здания текущей карты при демо-пресетах; это не загрузчик произвольных новых карт |
| `focusBuilding(technologyId)` | Перемещает камеру к существующему зданию |
| `focusDistrict(districtId)` | Перемещает камеру к району |
| `resetOverview()` | Возвращает стартовый ракурс с городом и зелёным поясом |
| `setCameraMode(mode)` | Переключает `overview` / `freeFly` |
| `setNightMode(night)` | Меняет освещение, фасады и палитру окружения |
| `setReducedMotion(enabled)` | Останавливает локальное движение и упрощает переходы |
| `setSelectedTechnology(techId)` | Выделяет выбранное здание |
| `getMetricsSnapshot()` | Возвращает текущие счётчики агентов и парковок; это не научная статистика |
| `dispose()` | Останавливает цикл и освобождает сцену, окружение и обработчики |

Переход между каталогом и городом сейчас выполняется обработчиком hash-маршрута в [main.js](src/main.js). Публичной `switchCity` пока нет. Для произвольной новой карты нужно уничтожить старую сцену и смонтировать новую; `applyWorldRelease` не перестраивает дорожные графы и планировку.

## Здания и данные

| Реальная сигнатура | Файл | Результат и назначение |
| --- | --- | --- |
| `createDemoAiCityBundle()` | [demoAiCity.js](src/data/demoAiCity.js) | Новый изолированный синтетический bundle |
| `applyDemoPresetToBundle(baseBundle, preset = 'base', scopeTechnologyId = null, currentBundle = null)` | [demoAiCity.js](src/data/demoAiCity.js) | Копия bundle с пресетом; при scopeTechnologyId сохраняет остальные технологии из currentBundle |
| `deriveBuildingState(metrics, rules, plot, assetManifest)` | [buildingState.js](src/domain/buildingState.js) | Чистый расчёт целевой высоты, масштаба, качества и ограничения габаритов |
| `selectBuildingAsset(state, assetManifest, styleProfile)` | [buildingState.js](src/domain/buildingState.js) | ID модели, цветовая схема и признаки fallback/neutral |
| `validateBuildingEnvelope(footprint, buildingState, plot)` | [buildingState.js](src/domain/buildingState.js) | `{ok, errors, warnings}`; проверяет размеры в envelope участка, а не все коллизии карты |

В демо расчёты выполняются в браузере на синтетических данных. Для live-карт сервер уже подготавливает снимки, клиент адаптирует их к сцене и отдельно вычисляет временные проекции. Текущий `assetTier` зависит от популярности; полноценная проверенная методика архитектурной зрелости ещё не реализована.

Чтобы увеличить дом по демо-данным: получить новый bundle через пресет → вызвать `handle.applyWorldRelease(bundle)`. Внутри пересчитываются `deriveBuildingState`, выбор модели и локальный переход масштаба через `inst.transition` в цикле `animate`. Отдельной функции `animateBuildingTransition` сейчас нет: это проектное название механики. Прямой `mesh.scale` не изменяет показатель технологии.

## Выбор и рассказ

| Реальная сигнатура | Файл | Назначение |
| --- | --- | --- |
| `pickTechnology(pointerNDC, camera, selectableRegistry)` | [picking.js](src/scene/picking.js) | ID технологии либо null; координаты указателя нормализованы в диапазон [-1, 1] |
| `attachScenePicker(domElement, camera, getSelectableRegistry, callbacks)` | [picking.js](src/scene/picking.js) | Подключает выбор и наведение, возвращает `dispose()` |
| `loadTechnologyNarrative(technologyId, bundle)` | [techCard.js](src/ui/techCard.js) | Синхронно читает текст из bundle; возвращает `{ok, ...}`, не делает HTTP-запрос |
| `createTechCardController(panelEl, callbacks)` | [techCard.js](src/ui/techCard.js) | Контроллер с `openTechnologyCard(technologyId, bundle, sceneMetrics)` и `closeTechnologyCard()` |

В карточках нет настоящей истории редакций и серверных разрешений. Демо-рассказы и значения синтетические; live-карточки содержат подготовленные описания Qwen, исходные темы и источники OpenAlex. Природные объекты не входят в selectableRegistry и не открывают карточки технологий.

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

`buildCityEnvironment(bundle)` из [environment.js](src/scene/environment.js) создаёт землю, дороги, парки, парковки и подписи. Возвращает `group`, `setNightMode(isNight)` и `dispose()`. `dispose()` освобождает разделяемые геометрии, материалы, текстуры и буферы экземпляров один раз; его вызывает сцена при уходе из города.

`buildLandscape()` из [landscape.js](src/scene/landscape.js) создаёт декоративный зелёный пояс с детерминированным seed: смешанные рощи, луга, холмы, ручей, береговые камни, камыш, дорожку и три мостика. Возвращает `group` и `setNightMode(night)`, ресурсы принадлежат окружению. Массовые деревья, камни и цветы используют InstancedMesh. Вода статична, уменьшенная анимация не меняет ландшафт.

Основные настройки в `landscape.js`: `streamZ(x)` — линия ручья, `pathZ(x)` — дорожка, `nearWalkway(x,z)` — запрет деревьев у дорожек, seed — стабильность расстановки. Центральный квадрат |x| < 98, |z| < 98 зарезервирован под город. Новые природные дорожки декоративны: текущие агенты продолжают использовать только городские графы и не гуляют по мостикам. Для будущей произвольной карты требуется отдельная конфигурация ландшафта; текущий пояс рассчитан на демо-карту.

## Пока отсутствует

`placeBuildings`, `moveBuilding`, `rotateBuilding`, `resizePlot`, `createLayoutDraft`, `validateLayoutDraft`, `publishLayoutRevision`, `loadCityBundle`, `switchCity`, `resolveHistoricalRelease` — проектные интерфейсы. Фактические позиции сейчас заданы в `demoAiCity.js`; чтобы переместить дом, нужно согласованно изменить данные участка, входы, графы и парковку, затем проверить тесты и сцену. Готового пользовательского редактора нет.


## ?????????? ?????? 2026-12-26

| ???????? ????????? | ?????? | ???????? |
| --- | --- | --- |
| `createLiveCityBundle(raw)` | [liveCity.js](src/data/liveCity.js) | ????? city JSON ? bundle ? plots, districts, ???????, bounds, natureBelt ? explorationBounds |
| `createNatureBeltPlan(bounds, seed)` | [data/natureBelt.js](src/data/natureBelt.js) | ?????? ??????????????? ???? ????, ?????, ????? ? ???? ?? ???????? ????????? |
| `buildLiveEnvironment(bundle)` | [liveEnvironment.js](src/scene/liveEnvironment.js) | ????????? live-?????; group/setNightMode/dispose |
| `extractTimelineBounds(bundle)` | [timeline.js](src/domain/timeline.js) | `{minYear,maxYear,years,hasHistory}` ?? ??????? ????????? |
| `projectTechnologyAtYear(tech, year, options = {})` | [timeline.js](src/domain/timeline.js) | ??????, ??????? ? ?????????? ?????, ???? ? ???????? ????? ???? |
| `projectBundleAtYear(baseBundle, year)` | [timeline.js](src/domain/timeline.js) | ????? ? metrics, timelineStats ? ?????????? timeline; ??????? bundle ?? ???????? |
| `selectTopLeaders(bundle, limit = 5)`, `selectGrowthPins(bundle, limit = 5)` | [timeline.js](src/domain/timeline.js) | ????? ???????? ? ????? ???????? ???????? |
| `createTimelineState(options = {})` | [timelinePlayer.js](src/ui/timelinePlayer.js) | ????????? ??????: seek/play/pause/togglePlay, stepYear, setSpeed, setLoop, advance, getSnapshot |
| `createTimelinePlayer(containerEl, callbacks = {})` | [timelinePlayer.js](src/ui/timelinePlayer.js) | DOM-?????: mount, unmount, dispose, setYear, play, pause, setSpeed, getState, isScrubbing, setSummary; callback onTimeChange(year, meta) |
| `createCustomCityStore(storage)` | [customCity.js](src/domain/customCity.js) | load/getName/setName/getItems/hasTechnology/addTechnology/removeTechnology/clear/importState; storage ????? ????????? ??? ?????? |
| `exportCustomCityJson(state)`, `parseCustomCityImport(text)` | [customCity.js](src/domain/customCity.js) | JSON-?????? ? ????????? `{ok,...}`; ???????? ??????? ? ??????????? ? FEATURES |
| `buildCustomCityRaw(state)` | [customCity.js](src/domain/customCity.js) | ????? bundle ?????? ????????, ????? ?????????? createLiveCityBundle |
| `createLeaderboardController(panelEl, callbacks = {})` | [leaderboard.js](src/ui/leaderboard.js) | ???????: update, setVisible, isVisible, setSelected, hide |

????? ?????? handle ?????:

- `applyTimelineSnapshot(projectedBundle, options = {})`: ????????? ??????? ?????? ???????????? ?????; `instant` ?????? ?????????? ???????, `reconcileTraffic` ????????????? ??????? ?????? ?????????????? ????. ?? ?????????/??????? ??????? ? ?? ?????? ?????.
- `getCameraTelemetry()`: ????????? `x`, `z`, `bearingDeg`, `altitude`, ???????? `zoom`.
- `projectBuildingAnchors(techIds)`: Map ID ? ???????? ??????? `{x,y,visible}` ??? ?????.

?????????? [floatingPins.js](src/ui/floatingPins.js) ??????? HTML-??????? ? ???????? ???????? ???? ?? ?????. [customCityPanel.js](src/ui/customCityPanel.js) ????????? ???????, ???????? ? JSON-????????? ????? callbacks; ?????????? endpoint ?????????? ???????? ???. [main.js](src/main.js) ????????? ??? ??????????? ? ???????? bundle ? ????????? ?????? ????????.
