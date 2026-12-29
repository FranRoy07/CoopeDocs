# Coope Docs — Pruebas

## Estado actual (2026-12-29, tras Entregas UX 1-3)

- Backend (SQLite e2e): **151 tests en verde** (`pytest --ds=config.settings_e2e -q`).
- Frontend: **typecheck + lint + 10 tests (3 archivos) + build en verde**.
- Colaboración: **7 tests + typecheck/lint/build en verde**.
- Playwright E2E: **23/23 en verde** (16 funcionales + 2 axe accesibilidad + 2 ensayo multiusuario/offline + 5 responsive/editor) (`frontend`, Chromium).
- Smoke productivo: OK en https://coopedocs.onrender.com con CSP enforce.
- CI ejecuta tests backend (`pytest --ds=config.settings_e2e`), frontend y collaboration.

> Nota: la configuraci�n E2E levanta backend con `backend/run_e2e.bat`, que recrea `backend/e2e_test.sqlite3`.

## Comandos

### Backend (`backend/`)
```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe -m pytest --ds=config.settings_e2e -q
```

### Frontend (`frontend/`)
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

### Colaboración (`collaboration/`)
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

### E2E (`frontend/`)
```powershell
npx playwright test --reporter=list
```

## Cobertura E2E actual

- `mvp.spec.ts`: carga de app + modo invitado local, registro + workspace + contextos aislados, flujo UX/dashboard, plantilla invitado, importación + enlaces públicos/invitación, export invitado, enlace con contraseña/comentarios y colección compartida, exportar datos.
- `fase2.spec.ts`: importación invitado→cuenta, búsqueda avanzada, exportaciones, papelera, admin, colaboración real/offline/restauración/revocación.
- `multiuser.spec.ts`: ensayo de 3 usuarios (compartir, editar, comentar, roles en vivo, retirar acceso) y reconexión offline.
- `a11y.spec.ts`: axe (landing, login, editor invitado, dashboard, documentos, perfil).
- `responsive.spec.ts`: 360×800 y 768×1024 sin scroll horizontal en landing/auth/invitado/dashboard/páginas públicas; ThemePicker bottom sheet con los 16 temas y scroll; editor con panel inferior en móvil, rail/drawer en escritorio, tipografía h1-h3, tamaño de letra A−/A+, separadores y badge de páginas, y WikiFields sin solapamiento.
- Smoke productivo (`frontend/scripts/smoke-prod.mjs`): salud, registro, documento UI, WSS 2 usuarios, presencia, comentario/notificación, enlace público con contraseña/comentarios, correo Brevo, portada S3; base configurable con `SMOKE_BASE`.

## Pendiente de pruebas / mejoras futuras

- Exportaciones HTML/PDF/DOCX que conserven tamaños de fuente personalizados del editor.
- Pruebas de carga/escala con Redis/Upstash cuando se pase a plan pago.

## Incidencias resueltas en esta sesión

- Fallo CI backend por `WorkspaceActivityView` (403 para usuario con permiso directo) corregido.
- `ActivityEvent.success` agregado como campo dedicado con migración.
