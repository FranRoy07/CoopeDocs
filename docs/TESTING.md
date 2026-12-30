# Coope Docs — Pruebas

## Estado actual (2026-12-29, tras Entregas UX 1-3)

- Backend (SQLite e2e): **151 tests en verde** (`pytest --ds=config.settings_e2e -q`).
- Frontend: **typecheck + lint + 10 tests (3 archivos) + build en verde**.
- Colaboración: **7 tests + typecheck/lint/build en verde**.
- Playwright E2E: **31/31 en verde** (16 funcionales + 3 axe accesibilidad/contraste de temas + 2 ensayo multiusuario/offline + 6 responsive/editor + 3 historial/guardado invitado + 1 PWA offline + 2 paginación de párrafos largos) (`frontend`, Chromium).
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
npm run build
npx playwright test --reporter=list
# o directamente: npm run test:e2e  (compila y luego ejecuta Playwright)
```
> El proyecto `pwa.spec.ts` usa `vite preview` sobre `dist/`; por eso hay que compilar antes (lo hace `npm run test:e2e`). Playwright levanta backend e2e, colaboración, Vite dev (5173) y preview (4173).

## Cobertura E2E actual

- `mvp.spec.ts`: carga de app + modo invitado local, registro + workspace + contextos aislados, flujo UX/dashboard, plantilla invitado, importación + enlaces públicos/invitación, export invitado, enlace con contraseña/comentarios y colección compartida, exportar datos.
- `fase2.spec.ts`: importación invitado→cuenta, búsqueda avanzada, exportaciones, papelera, admin, colaboración real/offline/restauración/revocación.
- `multiuser.spec.ts`: ensayo de 3 usuarios (compartir, editar, comentar, roles en vivo, retirar acceso) y reconexión offline.
- `a11y.spec.ts`: axe (landing, login, editor invitado, dashboard, documentos, perfil).
- `responsive.spec.ts`: 360×800 y 768×1024 sin scroll horizontal en landing/auth/invitado/dashboard/páginas públicas; ThemePicker bottom sheet con los 16 temas y scroll; editor con panel inferior en móvil, rail/drawer en escritorio, tipografía h1-h3, tamaño de letra A−/A+, separadores no editables (widgets de página) y badge de páginas, WikiFields sin solapamiento, y cabecera unificada sticky sin solapamiento al hacer scroll con estado alineado al título.
- `history.spec.ts`: invitado guarda y reabre desde “Documentos recientes” (incluso saliendo inmediatamente); historial local con guardar versión, vista previa y restauración; historial en nube desde barra superior con timeline y vista previa.
- `pwa.spec.ts`: build de producción + service worker + Vite preview; recarga completa sin conexión de documento en la nube (IndexedDB + caché de sesión/metadatos), edición offline, reconexión y sincronización; modo invitado offline tras recarga.
- `pagination.spec.ts`: párrafo único largo creado pegando/escribiendo repetidamente avanza a varias páginas con huecos inline no editables y sin perder/duplicar texto; párrafos normales con Enter también paginan.
- `a11y.spec.ts`: además de axe base, verifica contraste legible con temas claros (menta/rosa) en inicio, workspace y editor invitado.
- Smoke productivo (`frontend/scripts/smoke-prod.mjs`): salud, registro, documento UI, WSS 2 usuarios, presencia, comentario/notificación, enlace público con contraseña/comentarios, correo Brevo, portada S3; base configurable con `SMOKE_BASE`.

## Pendiente de pruebas / mejoras futuras

- Exportaciones HTML/PDF/DOCX que conserven tamaños de fuente personalizados del editor.
- Pruebas de carga/escala con Redis/Upstash cuando se pase a plan pago.

## Incidencias resueltas en esta sesión

- Fallo CI backend por `WorkspaceActivityView` (403 para usuario con permiso directo) corregido.
- `ActivityEvent.success` agregado como campo dedicado con migración.

## Actualización Etapa C — responsive y seguridad (2026-12-30)

- **Backend:** `pytest --ds=config.settings_e2e -q` → **161 tests** (nuevo `tests/test_stage21_security.py`: cuotas de creación, throttle por email entre IPs, `Content-Length` firmado y limpieza de asset inválido, rechazo 413 de Yjs, DOCX bomba/inválido, fail-fast de secreto, docs restringidas, purga de analytics, rate limit de admin, búsqueda con payload SQLi/HTML). `ruff check` y `ruff format --check` limpios.
- **Frontend:** `npm run typecheck`, `npm run lint`, `npm test` → **17 tests** (nuevos `sanitizeHighlight.test.ts` con XSS/entidades) y `npm run build` OK. `npm audit --omit=dev` → 0 vulnerabilidades de producción (`vite-plugin-pwa` movido a devDependencies).
- **Colaboración:** typecheck/lint → **7 tests** y build OK.
- **Playwright E2E:** **37/37** con backend e2e + colaboración + Vite dev + preview PWA. Novedades en `responsive.spec.ts`:
  - notificaciones con contenido largo en 320×568, 360×800, 800×360 y 1280×720: panel dentro del viewport, lista desplazable, cierre con Escape y backdrop en móvil;
  - vista previa de plantilla centrada y acotada en 320×568 y 800×360, cierre con Escape;
  - contexto táctil (`hasTouch`, `isMobile`) verifica `pointer: coarse` y objetivos ≥44px en cabecera/toolbar del editor;
  - rutas autenticadas a 320px (`/app`, `/app/espacios`, `/app/perfil`) sin overflow horizontal, además de 360 y 768.
- **Matriz de auditoría de layout:** 222 mediciones en móviles (320×568, 360×800, 375×812, 390×844, 412×915, 430×932), tablets (600×960, 768×1024, 820×1180, 1024×768), landscape (800×360, 844×390, 915×412, 1024×600) y PC (1280×720, 1366×768, 1440×900, 1536×864, 1920×1080) sobre landing, auth, invitado, dashboard, editor, receta, diseñador y páginas públicas.
- **Limitación declarada:** Playwright emula viewports/touch; no sustituye pruebas en iPhone/Android físicos con teclado virtual, safe areas reales ni PWA instalada. Tampoco se ejecutó pentest externo ni restauración real de Neon; esos puntos siguen en pendientes de `SECURITY_REVIEW.md`.

### Regresión de paginación móvil (2026-12-30)

- `pagination.spec.ts` agrega un caso que abre un Markdown largo mediante `/open-file` en 390×844 y comprueba que `paperHeight`, `paperTop`, posiciones de todos los `.doc-page-gap` y el badge de página no cambian entre dos mediciones separadas por 1,5 s (antes oscilaban por el redondeo de gaps + `ResizeObserver`).
- Playwright **37/37**; typecheck/lint/build OK.

### Apertura directa desde el sistema operativo (2026-12-30)

- **Unitarias frontend (`launchFiles.test.ts`):** cola y consumo de pendientes, notificación a suscriptores, no reemisión de pendientes viejos al suscribirse y resolución de `File` + `FileSystemFileHandle` (con handle que falla sin bloquear al resto). Total frontend: **17 tests**.
- **E2E (`open-file.spec.ts`):**
  - app ya abierta en landing → `launchQueue` con `.md` → importación directa en invitado sin recargar (marcador en `window` intacto) y segunda apertura con la app ya en el editor;
  - apertura en frío en `/open-file` con `launchQueue` tardío y `FileSystemFileHandle` simulado;
  - sesión activa → `.md` lanzado por `launchQueue` → documento importado directo a la nube y abierto en `/app/doc/:id`.
- Playwright **37/37** (suite completa). La simulación con `window.launchQueue` reproduce el contrato de la File Handling API; la asociación real del SO solo puede probarse en una PWA instalada, por lo que queda pendiente validación manual en dispositivo/equipo físico tras actualizar la PWA.
