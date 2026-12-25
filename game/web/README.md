# ResearchWorld — Веб-клиент демо-города (`game/web/`)

Дата: 2026-12-25

Статус: реализован интерактивный 3D-прототип одного демонстрационного города («Искусственный интеллект») на изолированном синтетическом наборе данных.

## Как запустить

### Windows (в один клик)
Дважды кликните по [START_GAME.bat](../../START_GAME.bat) в корне `ResearchWorld/`. Скрипт запустит локальный Python-сервер на порту `8124` и откроет `http://localhost:8124/game/web/`.

### Вручную (любая ОС с Python 3)
Запустите сервер **из корня `ResearchWorld/`** (это необходимо, чтобы клиент напрямую импортировал 3D-модели из `models/src/`):

```powershell
python -m http.server 8124 --directory "D:\проект\ResearchWorld"
```

Затем откройте в браузере:
- Стартовый каталог 20 городов: `http://localhost:8124/game/web/` (`#/`)
- Демо-город «Искусственный интеллект»: `http://localhost:8124/game/web/#/demo`
- Модульные тесты чистой логики: `http://localhost:8124/game/web/tests/test-runner.html`

> Примечание: Three.js `0.170.0` загружается через `<script type="importmap">` с `unpkg.com` (как в [models/index.html](../../models/index.html)).

## Структура модулей

- `index.html`, `styles.css` — веб-оболочка ResearchWorld, маршруты `#/` и `#/demo`, адаптивный интерфейс и fallback при отсутствии WebGL.
- `src/main.js` — маршрутизация (`#/` ↔ `#/demo`), жизненный цикл сцены (`mountCityScene` / `dispose`), горячие клавиши (`R`, `Esc`).
- `src/data/catalog.js` — каталог всех 20 технологических городов из [technology-catalog.md](../../docs/technology-catalog.md) (доступен только демо-город ИИ, остальные 19 помечены «В разработке»).
- `src/data/demoAiCity.js` — изолированный синтетический набор (`mode: 'demo'`, `isSynthetic: true`) с 4 районами, 12 технологиями (включая стройплощадку, технологию с измеренным спадом и технологию с пропуском данных `null`), картой `220×220` м, дорожным и пешеходным графами и 4 парковками.
- `src/domain/` — чистые функции без зависимости от Three.js и DOM (контракты из [game/docs/functions.md](../docs/functions.md)):
  - `buildingState.js` — `deriveBuildingState`, `selectBuildingAsset`, `validateBuildingEnvelope`.
  - `activity.js` — `deriveInterestActivity`, `allocateActivityBudget`, `deriveParkingDemand`.
  - `routing.js` — `findRoute` (Дейкстра по направленному `RoadGraph` с правосторонними полосами и `PedestrianGraph`).
  - `parking.js` — `createParkingState`, `reserveParkingSlot`, `releaseParkingSlot`, `getParkingSummary`.
  - `simulation.js` — `createSimulation`, `spawnAgents`, `updateTraffic` (ограничение шага `MAX_DT = 0.05s`), `reconcileAgents`.
- `src/scene/` — Three.js-слой поверх готовых 70 моделей из `models/src/`:
  - `environment.js` — дороги, разметка, зебры, тротуары, парки, деревья, фонари, парковочные карманы, таблички районов.
  - `cameraController.js` — обзорная `OrbitControls`-камера, режим свободного полёта (`WASD`), плавный фокус и возврат к общему виду.
  - `picking.js` — `pickTechnology` с защитой от перетаскивания (`> 5px`) и кликов по UI.
  - `agentRenderer.js` — отрисовка машин (`VEHICLE_CATALOG`, вращение колёс) и пешеходов (`CHARACTER_CATALOG`, анимация ходьбы).
  - `cityScene.js` — `mountCityScene`, `applyWorldRelease`, `animateBuildingTransition`, переключение День/Ночь (`setMaterialsNightMode`), пауза при скрытой вкладке и `reducedMotion`.
- `src/ui/` — каталог (`shell.js`), панель демо-переключателей (`demoControls.js`), безопасная карточка технологии через `textContent` (`techCard.js`), доступный список и поиск (`techList.js`).
- `tests/` — браузерный прогонщик `test-runner.html` и 14 модульных тестов (`data.test.js`, `domain-buildings-activity.test.js`, `domain-simulation.test.js`).

## Результаты проверок (2026-12-25)

- **Модульные тесты (`test-runner.html`):** `14/14 PASS`, `0 FAIL` (включая проверки `no_data`, ограничения высоты `capped: true`, сохранения других зданий при пресете одного здания, отсутствия двойного бронирования парковок, освобождения слотов в `reconcileAgents`, разделения машин на одном ребре и ограничения шага `dt` после скрытой вкладки).
- **Живая проверка в браузере (`http://localhost:8124/game/web/`):** `0` ошибок консоли, `0` сетевых ошибок; пройдены все 7 сценариев из [game/docs/demo-city.md](../docs/demo-city.md) (каталог 20 городов → вход в `#/demo` → 3D-сцена с камерой → карточки и `no_data` → переключение «Высокий»/«Низкий»/«Сбросить» → «Ночь» и «Уменьшенная анимация» → «Общий вид»).

## Известные границы этапа

- Остальные 19 городов, серверная часть (FastAPI/PostgreSQL), `signal-search`, редактор карт, исторический архив и прогнозы не входят в этот демо-этап.
- Данные в демо-городе синтетические и явно помечены в интерфейсе.
