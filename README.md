# Coope Docs

Link de la página --> https://coopedocs.onrender.com



Plataforma web de documentos colaborativos (tipo Google Docs) con enfoque en colaboración real, persistencia en base de datos y trabajo offline.

> **Estado actual (2026-12-29):** Fases 1, 2, 3, **Fase B (deploy demo en Render)** y **Entregas UX 1-3** completadas. Demo: https://coopedocs.onrender.com (API: https://coopedocs-api.onrender.com · colaboración WSS: wss://coopedocs-collaboration.onrender.com, plan free).  
> **Validado localmente:** backend `151 passed` + `ruff` OK; frontend `10 tests` + build; collaboration `7 tests` + build; Playwright E2E `31/31`. **Smoke productivo (dominio nuevo + CSP enforce):** registro, edición colaborativa WSS con 2 usuarios, notificaciones, enlace público con contraseña/comentarios, correo real Brevo y portada en Neon Object Storage OK.  
> **Pendiente / próximo:** dominio propio, Redis/Upstash para cuando se escale a plan pago y promoción de staff para `/app/admin`; ver `docs/DEPLOY_RENDER.md` y `docs/AUDIT_2026-12-29.md`.

## Fuente de verdad documental

- **Funcionalidades/requisitos completos (spec):** [`ERS-CoopeDocs.md`](ERS-CoopeDocs.md)
- **Estado real del proyecto:** [`docs/PROJECT_PROGRESS.md`](docs/PROJECT_PROGRESS.md)
- **Arquitectura técnica:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Pruebas:** [`docs/TESTING.md`](docs/TESTING.md)

## Qué incluye hoy (implementado)

- **Cuentas y acceso:** registro, login, logout, sesión, CSRF, recuperación de contraseña, cambio de contraseña, cambio de correo con token, exportar datos y eliminar cuenta (anonimización).
- **Workspaces y permisos:** workspaces, membresías, roles, invitaciones por correo y por enlace, gestión de miembros y control de acceso.
- **Documentos y colecciones:** CRUD, colecciones, 26 plantillas con estructura inicial y campos tipados (receta, wiki, presupuesto, inventario, tareas, acta, CV, etc.), vista previa, favoritas y plantillas guardadas por el usuario; diseño de colección configurable.
- **Editor local/cloud:** editor TipTap + Yjs, persistencia local (IndexedDB), modo invitado; rediseño estilo Google Docs con barra compacta, toolbar unificada (selector de estilo y tamaño A−/A+ con atajos de teclado), títulos h1-h3 con tamaños reales, panel lateral de iconos/drawer inferior en móvil y hojas A4 con separadores y número de página.
- **Modo invitado + importación:** documentos locales invitado guardados en IndexedDB, sección "Documentos recientes" en el inicio para reabrirlos, historial de versiones local (automático/manual/restauración) e importación a cuenta (flujo de registro/importación).
- **PWA / offline:** app instalable; online funciona todo; offline el shell se sirve desde caché (service worker custom `src/sw.ts` con Workbox `injectManifest`), modo invitado completo e historial local, y documentos en la nube ya abiertos o con metadatos en caché se pueden abrir y editar sin conexión (IndexedDB) y sincronizar al volver.
- **Abrir archivos del sistema:** en PC (Chrome/Edge) `file_handlers` + `launchQueue` abre MD/TXT/HTML/DOCX/PDF directo con `/open-file`; el parseo es local y no espera al backend (DOCX con `mammoth` hasta 2 MB; PDF con texto con `pdfjs-dist` hasta 10 MB y 100 páginas). En Android la única vía de una PWA es `share_target` POST (`/share-target` → `sw.ts` → IndexedDB → `/open-file`), con accept ampliado a `application/msword`, `application/pdf` y `application/octet-stream` (Drive/file managers suelen etiquetar .md/.txt/.pdf como binario genérico), lo que permite "Compartir → Coope Docs". `.doc` legado no es parseable (ni `mammoth` ni `python-docx`): aparece y muestra error claro pidiendo convertir a `.docx`. `file_handlers` es desktop-only (Android lo ignora); "Abrir con" nativo requeriría un TWA/APK aparte. En iOS no existe share target de archivos: se mantiene la importación manual desde la app. El bundle inicial se cargó por code-splitting (~319 kB vs 1.231 kB previos). En Windows, el icono de los archivos asociados se corrige con `scripts/fix-windows-file-icons.ps1` (Chromium no implementa `file_handlers.icons`; el icono lo controla el registro del SO).
- **Colaboración:** JWT de colaboración, sincronización realtime (Hocuspocus/Yjs), persistencia y restauración de estado.
- **Comentarios e historial:** comentarios/hilos y versiones/restauración; historial tipo Google Docs accesible desde la barra superior del editor, con línea de tiempo agrupada por día, vista previa, versiones automáticas (cada 50 revisiones o 5 minutos) y manuales, y autor. En invitado el historial es local (IndexedDB) con restauración.
- **Búsqueda avanzada:** filtros, resaltado, orden, paginación / cargar más.
- **Papelera y actividad:** borrado lógico, restauración, purga, registro de actividad.
- **Exportación:** Markdown/HTML/TXT/JSON/PDF/DOCX/CSV con campos estructurados, tablas, ingredientes, pasos y relaciones; CSV neutraliza fórmulas; PDF descargable desde «Descargar / exportar» (se retiró el botón «Imprimir» que dependía de `window.print()` y del ajuste de encabezados/pies del navegador); la descarga usa un enlace `download` sin abrir pestañas (en PC, si el navegador tiene activado «Preguntar dónde guardar cada archivo», aparece el diálogo Guardar como); invitado puede exportar `.md`, `.html` y `.json`.
- **Panel de administración (staff):** gestión básica de usuarios, logs (con export CSV), config y health.
- **UI/UX:** AppShell compartido, 16 temas (selector adaptable con bottom sheet y scroll en móvil), accesibilidad, responsive auditado a 360/768 px, toasts/confirmaciones, perfil con avatar local e iniciales, dashboard por secciones y onboarding descartable.
- **Cabecera unificada del editor:** barra del documento y toolbar comparten una única cabecera sticky (estilo Google Docs), sin solapamientos al hacer scroll; estado de guardado alineado con el título.
- **Paginación en párrafos largos:** el texto continuo (sin Enter) se divide por líneas entre páginas mediante huecos inline no editables, manteniendo el contenido Yjs intacto; tipografía/contraste de los temas claros ajustado para legibilidad.

## Estructura del repositorio

```text
CoopeDocs/
- `backend/`         # Django + DRF (API, auth, workspaces, documents, activity, adminpanel)
- `collaboration/`   # Hocuspocus/Yjs (colaboración realtime)
- `frontend/`        # React + TypeScript + Vite + Tailwind
- `docs/`            # Arquitectura, progreso, testing, decisiones, changelog
- `ERS-CoopeDocs.md` # Especificación de requisitos (fuente funcional)
- `README.md`
```

## Requisitos

- **Node.js 24+** y npm
- **Python 3.12+**
- (Opcional para validación real) **Neon PostgreSQL**
- Docker no es requerido para el flujo local actual

## Ejecución local (Windows / PowerShell)

### Opción rápida (local con SQLite, recomendada para desarrollo)

> Esta opción usa `config.settings_e2e` (SQLite). No borra datos por s— sola.

#### 1) Backend (terminal 1)
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate --settings=config.settings_e2e
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000 --settings=config.settings_e2e
```

#### 2) Frontend (terminal 2)
```powershell
cd frontend
npm install
npm run dev
```

Abrir: `http://127.0.0.1:5173/`

#### 3) Colaboración realtime (opcional, terminal 3)
```powershell
cd collaboration
npm install
$env:COLLAB_PORT="1234"
npm run dev
```

### Opción E2E/local limpia (resetea DB SQLite e2e)
```powershell
cd backend
.\run_e2e.bat
```
En otra terminal:
```powershell
cd frontend
npm run dev
```

> **Advertencia:** `backend\run_e2e.bat` elimina y recrea `backend\e2e.sqlite3`.

## Comandos de verificación

### Backend
```powershell
cd backend
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe -m pytest --ds=config.settings_e2e -q
```

### Frontend
```powershell
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

### Colaboración
```powershell
cd collaboration
npm run lint
npm run typecheck
npm test
npm run build
```

### E2E (Playwright)
```powershell
cd frontend
npx playwright test --reporter=list
```
> El config de Playwright levanta backend con `backend/run_e2e.bat` y frontend con Vite (y reinicia la DB e2e).

## Deploy demo (Fase B, Render free)

- Blueprint `render.yaml` con 3 servicios free: `coopedocs-api` (Django/gunicorn + migraciones al arrancar), `coopedocs-collaboration` (Hocuspocus/Yjs) y `coopedocs` (sitio estático en https://coopedocs.onrender.com con rewrite `/api/*` → API). Los secretos van declarados con `sync: false` y se cargan en Render.
- Guía y estado del deploy: [`docs/DEPLOY_RENDER.md`](docs/DEPLOY_RENDER.md); smoke productivo reutilizable: `frontend/scripts/smoke-prod.mjs` (por defecto contra https://coopedocs.onrender.com, configurable con `SMOKE_BASE`).
- Neon PostgreSQL (main), Neon Object Storage (`coopedocs-covers` con CORS restringido a https://coopedocs.onrender.com + localhost) y Brevo SMTP por puerto 2525 (Render free bloquea 25/465/587).
- CSP aplicada en el sitio estático (`Content-Security-Policy` en modo enforce) tras validar en `Report-Only` con cero violaciones en el smoke productivo completo.
- Límites Render free: API y colaboración se duermen tras 15 min de inactividad (despertar ~1 min); el frontend estático siempre está disponible y no consume horas-instancia. Neon Free escala el compute a cero a los 5 min y despierta solo en la siguiente consulta (los datos no se borran; no usar keep-alive).

## Llegada (Fase 3)

- Enlaces públicos con vencimiento configurable, contraseña opcional y comentarios públicos; enlaces públicos de colecciones (`/c/:token/`).
- Invitaciones por enlace, gestión de miembros, mover documentos entre colecciones, eliminar colecciones vacías y exportar/eliminar cuenta desde el perfil.
- Notificaciones in-app (campana), comentarios anclados a selección y menciones `@correo`, presencia colaborativa con avatares.
- Analítica de embudo anónima (eventos + resumen en panel admin), PWA con `share_target` POST (archivos compartidos en Android) y `file_handlers` (`/open-file`), i18n ES/EN con **selector de idioma reactivado** (español por defecto; superficies principales y controles del editor/dashboard traducidos; textos secundarios y catálogo de plantillas aún en español) y pruebas axe.
- PWA instalable con apertura directa de archivos: code-splitting por ruta (bundle inicial ~319 kB), parseo local de DOCX con `mammoth` para invitados y cuentas, service worker custom (`src/sw.ts`, Workbox `injectManifest`). En Android se puede **Compartir → Coope Docs** un archivo; en iOS no existe share target de archivos y se mantiene la importación manual.
- Auditoría completa del proyecto: `docs/AUDIT_2026-12-29.md`.

- Enlaces públicos de solo lectura para documentos (revocables, 30 días) con página pública `/s/:token/`.
- Invitaciones por enlace para espacios (`/invite/:token/`) y gestión de miembros/roles.
- Importación de archivos MD, TXT, HTML, DOCX y PDF (con texto seleccionable) a documentos editables.
- PWA con iconos 192/512/maskable, apple-touch-icon, shortcuts y metadatos OG/Twitter.
- Páginas estáticas SEO por plantilla en `/plantillas/`, `robots.txt`, `sitemap.xml` y CTA `/?plantilla=<key>` que abre la plantilla como invitado.
- Generación SEO en build (`SITE_URL` configurable para el dominio real en Fase B).

## Notas y limitaciones actuales

- **Deploy/demo en Render:** activo en https://coopedocs.onrender.com (ver [`docs/DEPLOY_RENDER.md`](docs/DEPLOY_RENDER.md)); la URL histórica `coopedocs-frontend.onrender.com` quedó retirada (404).
- **Exportación PDF/DOCX/HTML:** incluye campos estructurados, tablas, ingredientes/pasos y relaciones; desde 2027-01 conserva los **tamaños de fuente personalizados** del editor (`bodyHtml` en la proyección → HTML inline, PDF con `<font size>` y DOCX con `run.font.size`). El cuerpo rico se exporta con párrafos y marcas básicas; las imágenes embebidas aún no se incluyen.
- **Escalado futuro:** Redis/Upstash para throttles/caché compartidos queda pendiente para cuando se pase a un plan pago con varios workers; y dominio propio más adelante (por ahora se mantiene el subdominio gratuito de Render).
- **PWA offline:** en navegadores/plataformas con service worker se puede abrir sin conexión el shell, documentos invitados y documentos en la nube cacheados (con último usuario/sesión local y metadatos en `localStorage`); login, compartir, correos, exportaciones del servidor y comentarios siguen requiriendo conexión.
- **Imágenes cloud/portadas:** requieren storage configurado; las URLs de assets ya son estables vía proxy autenticado.
- **Batch 2 UX (2027-01):** toolbar flotante al seleccionar texto (negrita/cursiva/tachado/enlace/comentar), lista de documentos con orden (recientes/título/creados) y «Cargar más» (paginación de 20), selección múltiple con acciones en lote (mover a colección / enviar a papelera con confirmación), breadcrumb clicable Espacio › Colección › Documento y buscar/reemplazar completo (resaltado de todas las coincidencias, Anterior/Siguiente, reemplazar actual/todo, atajos Ctrl+F / Ctrl+H).
- **Batch 3 UX (2027-01):** panel de atajos con `Ctrl/Cmd+/` (diálogo en invitado/dashboard, pestaña Ayuda en el editor cloud), **zoom del documento 50–200%** persistente en `localStorage` (control en pestaña Ver del cloud y en la barra de herramientas del invitado; la paginación mantiene el mismo corte al escalar), **tabla de contenidos clicable** en pestaña Ver, **numeración «Página X de Y»** en PDF exportado y en el pie del DOCX, y textos secundarios mínimos de 12px (`text-xs`) en lugar de 10–11px.
- **E2E:** 48 escenarios Playwright en verde localmente (incluye accesibilidad axe, ensayo multiusuario, responsive/móvil, historial/guardado invitado, apertura directa de archivos con `launchQueue`, DOCX local con `mammoth`, PDF local con `pdfjs-dist`, error claro para `.doc`, descarga directa sin pestañas, PWA offline, Web Share Target —incluido MIME `application/octet-stream`—, Batch 2: burbuja de selección, orden/paginación/lote/breadcrumb de documentos y buscar/reemplazar, y Batch 3: atajos, zoom/TOC con paginación estable, con build de producción y service worker). `npm run test:e2e` compila antes de correr Playwright.
- **Documentación:** `ERS-CoopeDocs.md` queda como especificación histórica local; el estado operativo está en `docs/PROJECT_PROGRESS.md`.
- **Documentación**: esta etapa actualiza la documentación; seguir revisando coherencia al cerrar pendientes.

## Seguridad / operación (resumen)

- CSRF y sesión por cookies en backend.
- Permisos por workspace/documento y control de acceso en endpoints.
- Actividad registra eventos (incluye campo `success`).
- No subir secretos (`.env` fuera de git).
