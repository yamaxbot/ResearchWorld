# Карта кода

Актуально на 2026-12-26. Точки входа: [CLI](../signal-search/researchworld/cli.py), [веб-клиент](../game/web/src/main.js), [просмотрщик моделей](../models/src/main.js). Все пути в таблицах — от корня проекта.

## Сервер и аналитика

| Модуль `signal-search/researchworld/` | Ответственность |
| --- | --- |
| `config.py` | Пути ROOT/DATA, загрузка `.env`, 20 направлений и квоты по годам |
| `cli.py` | Команды limits/update/texts/index/publish/serve |
| `openalex.py` | HTTP-клиент, бюджет, повторы, кэш, допустимость работ, аннотации |
| `store.py` | SQLite, FTS5, атомарный JSON и стабильные номера участков |
| `metrics.py` | Аналитические индексы и нормализация |
| `pipeline.py` | Блокировка, сбор, поколения анализа, публикация согласованного выпуска |
| `narratives.py` | Локальный Qwen либо совместимый endpoint, тексты и их кэш |
| `search.py` | Encoder, рабочие/релизные индексы, FTS и объединение рангов |
| `specialization.py` | Отнесение тем к профильным направлениям |
| `observations.py`, `external.py`, `jobs.py` | Сбор научных показателей, внешних измерений и данных о вакансиях |
| `insights.py`, `reports.json` | Обогащение карточек, правила гипотез и отобранные отраслевые наблюдения |
| `corpus.py` | Отдельный расширенный архив OpenAlex с курсорами продолжения |
| `server.py` | Публичные GET API, разрешённая статика, фоновый прогрев поиска и ежедневный цикл |

SQLite содержит `works`, `memberships`, `state`, `plots` и `technologies_fts`. Большая часть вычисленного состояния хранится JSON-значениями в `state`; это не реализованные PostgreSQL-таблицы из целевой архитектуры. Сбор не выполняется в обработчике пользовательского поиска. Подробности — [аналитика](../signal-search/README.md), эксплуатация — [operations](operations.md).

## Клиент

| Модули `game/web/src/` | Ответственность |
| --- | --- |
| `main.js` | Маршруты, запросы/отмена, жизненный цикл, выбранная тема, синхронизация UI и временной проекции |
| `data/catalog.js` | Каталог направлений |
| `data/liveCity.js`, `natureBelt.js` | Bundle live-карты, кварталы/графы/участки и детерминированное природное окружение |
| `domain/buildingState.js` | Высота, модель, нейтральное состояние, проверка envelope |
| `domain/activity.js`, `simulation.js`, `routing.js`, `parking.js` | Бюджеты, движение, маршруты и резервации парковок |
| `domain/timeline.js`, `customCity.js` | Чистые временные проекции, выбор лидеров/пинов; локальное хранение подборки и JSON-перенос |
| `scene/cityScene.js`, `cameraController.js`, `picking.js` | WebGL, создание/обновление/освобождение сцены, камера, наведение и выбор |
| `scene/liveEnvironment.js`, `natureBelt.js`, `liveAgentRenderer.js` | Live-окружение, природный пояс, пакетная отрисовка населения |
| `ui/shell.js`, `techList.js`, `techCard.js` | Каталог, районы, фильтры и карточки тем |
| `ui/layers.js`, `ui/insights.js`, `scene/layerProfiles.js`, `scene/analyticalDetails.js` | Слои показателей, дополнительные данные карточек и их применение к сцене |
| `ui/timelinePlayer.js`, `leaderboard.js`, `floatingPins.js`, `customCityPanel.js` | Плеер, лидеры, экранные подписи и редактор состава подборки |

`game/web/index.html` задаёт DOM и importmap; `styles.css` — базовые компоненты; `explorer.css` — текущую светлую оболочку и адаптивные переопределения. Three.js игры хранится в `game/web/vendor/three/` с LICENSE. Нет шага bundler/build. Контракты — [API клиента](../game/web/API.md), смысл поведения — [руководство](../game/web/FEATURES.md).

## Модели

`models/src/assets/` содержит процедурные каталоги buildings/vehicles/characters; `palette.js` — расцветки, `materials.js` — общие материалы и текстуры окон, `exporter.js` — GLB, `main.js` — отдельный просмотрщик. Игра импортирует фабрики напрямую; предварительно экспортировать GLB не требуется. Кэшированные материалы принадлежат библиотеке, а объекты сцены и их геометрия — конкретной сцене. Описание — [models/README](../models/README.md).

## Тесты и границы

Python-тесты лежат в `signal-search/tests/`, браузерные модули и прогонщик — в `game/web/tests/`. `signal-search/tests/check_city_ui.py` проверяет рабочие маршруты на реальном выпуске через Chrome и Playwright. [Команды запуска](operations.md#проверка).
