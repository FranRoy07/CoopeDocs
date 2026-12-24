# Coope Docs — Registro de cambios

Formato inspirado en *Keep a Changelog*. Este registro solo incluye cambios reales del repositorio. No hay versiones publicadas ni releases. El estado operativo está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## [Sin publicar] — 2026-12-24 — 23.3: cierre de Etapa 0 y base de Etapa 1 (en curso por Neon)

Implementación de la base de la Etapa 1 y cierre de la preparación (Etapa 0). La Etapa 1 queda **en curso/bloqueada por Neon**: faltan credenciales, ramas/rol, migraciones reales, arranque con `runserver` y readiness `200`. No se inició la Etapa 2.

### Añadido

- **Backend (`backend/`):** proyecto Django 5.2.20 + DRF 3.18.3 con `config/settings.py` (carga `.env` raíz, CORS, Neon con `DISABLE_SERVER_SIDE_CURSORS=True`), `config/health.py` (liveness sin base y readiness con `SELECT 1`), `config/urls.py` en `/api/v1/health/` y `/api/v1/health/ready/`, `manage.py`, WSGI/ASGI, `requirements.txt`, `requirements-dev.txt`, `pyproject.toml` y `tests/test_health.py` + `tests/test_settings.py`.
- **Selección pooler/directa:** `settings.resolve_database_url()` usa `DATABASE_URL_DIRECT` para `migrate`, `makemigrations`, `showmigrations`, `sqlmigrate` y `dbshell`, y `DATABASE_URL` (pooler) para ejecución normal; con pruebas unitarias.
- **Colaboración (`collaboration/`):** `src/app.ts` con Hocuspocus 4.11 + crossws sobre `node:http`, `GET /health/`, 404/400 JSON y cierre ordenado (`hocuspocus.destroy()` + `adapter.close()`); `src/server.ts` con carga opcional de `.env` raíz, señales de apagado y mensajes de arranque; `tests/server.test.ts` con health, 404 y sincronización Yjs entre dos providers reales.
- **Frontend (`frontend/`):** SPA base React 19.3.1 + TypeScript 6.0.3 + Vite 8.4.5 + Tailwind 4.3.5, proxy `/api` → `127.0.0.1:8000`, panel de estado de API con estados de carga/ok/error y botón «Reintentar», estilos oscuros; pruebas RTL/Vitest (`src/App.test.tsx`).
- **Raíz:** `.env.example` (variables de Etapa 1 y previstas, con placeholders), `README.md` (requisitos, configuración, arranque, comandos, endpoints y checklist de Neon), `docs/TESTING.md` (estrategia, resultados y pendientes).
- **Documentación:** actualizaciones en `docs/PROJECT_PROGRESS.md` (reescrito conforme a ERS §0.2), `docs/DECISIONS.md` (ADR-014 y estados), `docs/ARCHITECTURE.md` (estado real, entorno, estructura, variables, apagado, etapas), `docs/COLLABORATION.md` (solo esqueleto base implementado) y este `CHANGELOG.md`.

### Cambiado

- `.gitignore`: añade `.env`/`.env.*` (salvo `.env.example`), `.venv`, `__pycache__`, caches de pytest/Ruff/cobertura, `node_modules`, `frontend/dist`, `collaboration/dist`, `*.tsbuildinfo` y logs; conserva las entradas originales.
- `docs/DECISIONS.md`: D-3 confirmada (Ohio, `us-east-2`); ADR-014 ampliado con Node 24, versiones instaladas, estrategia de ramas Neon y Docker postergado.
- `docs/ARCHITECTURE.md`: estado actualizado tras 23.3; D-3 confirmada; estructura real de `frontend/`, `backend/`, `collaboration/`, `docs/TESTING.md`, `.env.example` y README; `DATABASE_URL_DIRECT` para migraciones; apagado de Hocuspocus según implementación base.
- `docs/COLLABORATION.md`: encabezado y notas de estado aclaran que solo existe el esqueleto de Etapa 1, sin auth, persistencia, proyección ni C1–C4.

### Verificado

- Backend: `ruff check .` y `ruff format --check .` correctos; `manage.py check` sin issues; `pytest` → **11 passed** (3 health + 8 selección de URL; `11 passed in 0.72s` en la verificación final).
- Colaboración: `npm run typecheck`, `npm run lint`, `npm test` → **3 passed**, `npm run build` correctos (tras añadir la carga de `.env` en `server.ts`).
- Frontend: `npm run typecheck`, `npm run lint`, `npm test` → **3 passed**, `npm run build` correctos.
- Integración HTTP local (arnés temporal con Django WSGI real + colaboración compilada + Vite + proxy): liveness API `200`, readiness sin Neon `503`, collab health `200`, collab 404 JSON, frontend `200` HTML, proxy `/api` `200`. Ver `docs/TESTING.md` §3.2. Reejecutada en la verificación final con los mismos 6 resultados.
- Verificación documental final: enlaces relativos y anclas, bloques de código, 12 encabezados de ERS §0.2 y caracteres corruptos sin errores; `.env` local idéntico a `.env.example` (solo placeholders, sin secretos).
- `manage.py runserver` sin Neon falló antes de abrir el puerto por `check_migrations()` contra `127.0.0.1:5432` sin SSL; no se parcheó el comportamiento.

### No realizado / bloqueado

- No hay credenciales de Neon; el `.env` local es una copia exacta de `.env.example` con placeholders; no se crearon ramas `dev`/`test` ni el rol `coopedocs_collab`; no se ejecutaron migraciones reales ni se obtuvo readiness `200`; la Etapa 1 no está cerrada.
- No se instalaron ni implementaron dependencias de etapas futuras (Tiptap, PWA, router, query, formularios, zod, drf-spectacular, JWT, Playwright, S3).
- No se ejecutaron pruebas de concurrencia L1–L5, E2E, de seguridad §10.4 ni con Neon real.
- No se creó `docker-compose.yml` (Docker postergado), no hay `shared/`, `infra/` ni `scripts/`, y no se inicializó Git ni se hicieron commits (decisión del usuario).
- No se resolvieron D-1, D-2, D-4, D-5, D-7 ni los supuestos S-1 a S-6; no se inició la Etapa 2.

---

## [Sin publicar] — 2026-12-24 — 23.1/23.2: análisis inicial y diseño documental

Sesión histórica de análisis (23.1) y diseño colaborativo (23.2), sin implementación.

### Añadido

- `docs/ARCHITECTURE.md`: análisis de partida con estado del repositorio y entorno, resumen del MVP, arquitectura lógica, fuentes de verdad, stack, versiones candidatas consultadas sin instalar, dependencias previstas, carpetas propuestas, límites de Neon y hosting, variables previstas, seguridad, riesgos, plan de etapas y pendientes.
- `docs/COLLABORATION.md`: diseño de arquitectura colaborativa (23.2) con conexión, reconexión, JWT, `onAuthenticate`, autorización y revocación, sincronización, forma del Y.Doc, awareness, persistencia y proyección, inicialización única, guardado confirmado, restauración/`content_epoch` [V1], contrato C1–C4, secuencias, fallos, 26 escenarios de prueba, fuentes y trazabilidad §17.
- `docs/DECISIONS.md`: 13 decisiones aceptadas en la ERS, 12 propuestas de 23.2, pendientes D-1 a D-5/D-7 y supuestos S-1 a S-6; D-6 y D-8 decididos.
- `docs/PROJECT_PROGRESS.md`: primer estado operativo (todo 0 %, sin código).
- `docs/CHANGELOG.md`: primer registro del repositorio.

### No realizado en esa sesión

- No se implementó código, no se instalaron dependencias, no se ejecutaron pruebas de aplicación ni se creó `docs/TESTING.md`.
- No se inicializó Git ni se configuraron credenciales, ramas Neon o buckets S3.
- No se resolvieron D-1, D-2, D-3, D-4, D-5, D-7 ni S-1 a S-6.

---

No hubo entradas anteriores al 2026-12-24: la ERS v2.1 era el único documento de referencia.
