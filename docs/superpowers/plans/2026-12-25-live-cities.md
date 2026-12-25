# ResearchWorld Live Cities Implementation Plan

> **For agentic workers:** use superpowers:executing-plans; work in the existing checkout on feature/openalex-twin-cities.

**Goal:** 20 направлений × два города с реальными данными, локальным поиском и ежедневной обработкой.
**Architecture:** Python + SQLite/FTS5 + cached embeddings + immutable JSON releases; existing Three.js client.
**Tech Stack:** Python 3.13, requests, NumPy, SentenceTransformers, local Qwen/Transformers, Three.js 0.170.
**Spec:** docs/superpowers/specs/2026-12-25-live-cities-design.md

## Global Constraints

- 20 исходных ID направлений сохранены; равная целевая квота 2000/направление, пять лет.
- Секреты и корпус исключены из Git и статической раздачи.
- Qwen локально; LLM и OpenAlex не вызываются пользовательским поиском.
- Потенциал слабого сигнала не подписывается вероятностью; зрелость неизвестна.

## Review Focus

- Ключи и SQLite не доступны по HTTP; traversal запрещён.
- Частичный или упавший сбор не заменяет готовый release.
- Текущий год не создаёт искусственный спад.
- При смене города устаревший ответ не монтируется.
- Рост числа технологий расширяет карту, а не скрывает здания.

### Task 1: корпус и аналитика
Files: signal-search/researchworld/{config,openalex,store,metrics,pipeline,cli}.py; signal-search/tests/test_core.py.
Interfaces: config.DIRECTIONS; Store; OpenAlex.get(); compute_metrics(counts, reference_year); pipeline.run().
- [x] Написать тесты равных квот, повторного импорта, окон и классификации; проверить RED.
- [x] Реализовать повторяемый сбор, кэш, агрегаты, расчёт и атомарные снимки; проверить GREEN.
- [x] Проверить ключ, запустить сбор равных квот; сохранить сведения о покрытии.

### Task 2: локальный поиск и тексты
Files: signal-search/researchworld/{search,narratives}.py; requirements.txt.
Interfaces: build_index(); search(query, direction, mode); NarrativeGenerator.generate().
- [x] Проверить локальный поиск, ссылку на неизменяемую версию и отсутствие выдуманных чисел.
- [x] Рассчитать векторы и описания локальными моделями на GPU, сохранять их по хэшу содержимого.

### Task 3: сервер и 40 городов
Files: signal-search/researchworld/server.py; game/web/src/{main,data/liveCity,scene/liveEnvironment,ui/shell,ui/techCard,ui/techList}.js; index.html; styles.css; START_GAME.bat.
Interfaces: /api/catalog, /api/cities/{direction}/{mode}, /api/search, /api/status.
- [x] Добавить тесты разрешённых HTTP-путей и динамической планировки, проверить RED.
- [x] Реализовать API, ежедневный цикл, две кнопки/направление, карточки и растущую карту.
- [x] Проверить GREEN, все прежние тесты, реальные маршруты и браузер.

### Task 4: проверка и документация
Files: README.md, ARCHITECTURE.md, docs/{data-model,visualization,technology-catalog,decisions}.md, signal-search/README.md.
- [x] Обновить источники истины краткими ссылками и формулами, зафиксировать фактические ограничения.
- [x] Независимый обзор, исправления, итоговый прогон тестов и проверка всех 40 городов.
