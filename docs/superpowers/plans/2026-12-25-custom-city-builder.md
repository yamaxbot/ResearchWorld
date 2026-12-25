# Custom City («Мой город») Builder Implementation Plan

**Goal:** Add a dedicated «Мой город» button and `#/my-city` 3D city where users persistently search all 746 local technologies, curate their favorite technologies into a personal saved city (`localStorage`), watch them grow on the 2020–2026 timeline, and also add/remove technologies directly from any city's Tech Card.

**Architecture:**
1. `game/web/src/domain/customCity.js` provides a pure, storage-injected `createCustomCityStore` (persisted in `localStorage`) and `buildCustomCityRaw` which normalizes cross-direction technologies onto a shared city scale and groups districts by scientific direction for `createLiveCityBundle` + `timeline.js`.
2. `game/web/src/ui/customCityPanel.js` renders a Felt-style floating builder panel on `#/my-city` with editable city name, persistent cross-atlas search (`/api/search`), quick topic chips, one-click add/remove, and saved building list.
3. `index.html`, `explorer.css`, `techCard.js`, and `main.js` add the dedicated `✦ Мой город` navigation & hero buttons with live count badge, `#/my-city` routing, live 3D scene + timeline updates on add/remove, and a `+ В мой город` button inside every live Tech Card.
