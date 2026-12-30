# Auditoría responsive y de seguridad — Etapa A/B (2026-12-30)

Estado: **Etapa A/B (inspección y diagnóstico) y Etapa C (correcciones) completadas el 2026-12-30**; verificación en Etapa D registrada en `docs/TESTING.md` y detalle en `docs/PROJECT_PROGRESS.md`.

## Metodología

- Revisión de estructura frontend: React 19 + TypeScript + Vite + Tailwind 4 + CSS global (`frontend/src/styles/index.css`); componentes reutilizables (`AppShell`, `NotificationBell`, `ThemePicker`, `ConfirmDialog`, `CommandPalette`, `ToastProvider`, `TemplateGallery`, `DocPaper`, `EditorToolbar`, `DocumentDrawer`, `DocumentTools`).
- Barrido automatizado Playwright con medición de `scrollWidth`/viewport, bounding boxes de overlays y capturas:
  - móviles: 320×568, 360×800, 375×812, 390×844, 412×915, 430×932;
  - tablets: 600×960, 768×1024, 820×1180, 1024×768;
  - landscape: 800×360, 844×390, 915×412, 1024×600;
  - PC/notebook: 1280×720, 1366×768, 1440×900, 1536×864, 1920×1080.
  - rutas: landing, login, registro, modo invitado (workspace y editor), dashboard (`/app` y subsecciones), editor en la nube (documento libre y receta), diseñador, páginas públicas.
  - 222 mediciones de layout: **sin overflow horizontal global** en páginas medidas; los defectos encontrados son de overlays/posicionamiento y altura de cabecera.
- Inspección estática de backend, colaboración, S3, cabeceras, configuración de Render, dependencias (`npm audit --omit=dev`, `pip check`) y pruebas existentes (151 backend, 31 E2E).

## Etapa B — Diagnóstico UI/responsive

| Prioridad | Problema | Componente / archivo | Resolución afectada | Causa probable |
|---|---|---|---|---|
| Crítico | El modal de vista previa de plantilla queda fuera de pantalla | `frontend/src/components/TemplateGallery.tsx`, `frontend/src/styles/index.css` | 320×568 (y pantallas bajas) | `position: fixed` dentro de `<section>` con animación `ui-section-in` que deja `transform` activo (`animation-fill-mode: both`); un ancestro transformado crea containing block para `fixed`. Medición: dialog en x=41.5, y=725.8, h=406 con viewport 568 → completamente fuera de pantalla. |
| Crítico | Panel de notificaciones cortado/desplazado a la izquierda y más alto que el viewport | `frontend/src/components/NotificationBell.tsx`, `AppShell.tsx` | 320–430, 600, 768–820, landscape 800×360/844×390, 915×412 | Panel `absolute right-0` anclado a la campana cuando el header envuelve; `w-80 max-w-[85vw]` se extiende hacia la izquierda. Medición 320: left=-170, right=102 (272 px); 430: left=-258; 768: left=-253; 800×360: top=142, bottom=567 (>360). `AppShell` tiene `overflow-hidden` y recorta el panel. Lista con `max-h-80` fija sin `dvh`, sin portal/backdrop, sin cierre Escape y z-index 40. |
| Alto | `AppShell` recorta descendientes absolutos/fijos | `frontend/src/components/AppShell.tsx` | Todas, especialmente móvil | Raíz `overflow-hidden`; combinado con animaciones de secciones, recorta popovers/modales. Debe pasar a un manejo explícito de overflow/portales. |
| Alto | Cabecera del editor ocupa demasiado alto en móvil | `CloudEditor.tsx`, `GuestEditor.tsx`, `styles/index.css` | 320×568, 360×800, landscape | En 320 el header invitado ocupa ~326 px de 568 (~57%) por wrap de título, estado, tema, historial, exportar, cuenta y toolbar; en nube ocurre algo similar. Reduce el área de edición y agrava el teclado virtual. |
| Medio | `ConfirmDialog` sin `max-height`/scroll interno | `frontend/src/components/ConfirmDialog.tsx` | Pantallas bajas/landscape o mensajes largos | El contenedor `max-w-md p-5` no limita altura ni tiene `overflow-y-auto`; hoy cabe en 320×568 pero no está garantizado. |
| Medio | `CommandPalette` corta parcialmente el último resultado visible | `frontend/src/components/CommandPalette.tsx` | 320×568 | Caja con `pt-[10vh]` y lista `max-h-80`; el último ítem queda cortado por el footer sin indicador claro de scroll (funciona scroll interno, caja dentro de viewport: x=18, y=56.8, w=284, h=448). |
| Medio | Cabecera del dashboard y landing con demasiadas filas en móvil | `AppShell.tsx`, `WorkspaceDashboard.tsx` | 320–430 | Acciones + idioma + tema + badge envuelven en 3 filas; nav horizontal funciona con scroll pero deja poco espacio visible. |
| Medio | Objetivos táctiles inconsistentes | `styles/index.css`, varios componentes | coarse pointer | Existe regla para `.btn-sm/.btn-xs` (44px) pero no para `.app-nav-item`, `.doc-icon-btn`, `.toolbar-btn`, tabs de panel, acciones de notificaciones, favoritos de plantillas, etc. |
| Medio | Teclado virtual no verificado en dispositivo | `frontend/index.html`, editores | Android/iOS real | Falta `interactive-widget=resizes-content` (compatibilidad Chromium) y no hay prueba en dispositivo físico; riesgo de que el teclado tape el campo activo/editor. |
| Bajo | Landmarks/árbol de modales duplicados por implementaciones separadas | `TemplateGallery`, `CommandPalette`, `ConfirmDialog`, `ThemePicker`, `NotificationBell` | Todas | Cada overlay implementa su propio backdrop/focus/scroll; conviene un patrón común con portal. |
| Bajo | Tablas con scroll local | `TemplateFields.tsx`, `AdminPanel.tsx` | móvil/tablet | `min-w-[560px]/[640px]/[760px]` dentro de `overflow-x-auto`: no rompen la página (verificado), pero en admin requieren scroll horizontal; evaluar vista resumida si crece. |

También verificado sin defectos: ThemePicker bottom sheet/scroll en móvil; ConfirmDialog en 320×568 cabe; CommandPalette dentro de viewport; diseñador sin overflow global en 320/768/1280; editor libre/receta y hoja sin overflow en 320–1920; tema claro/oscuro legible (axe 3/3); páginas públicas sin overflow en 360.

## Etapa B — Diagnóstico de seguridad

| Prioridad | Hallazgo | Ubicación | Impacto / causa | Acción propuesta (Etapa C) |
|---|---|---|---|---|
| Alto | Sin límites/cuotas en mutaciones autenticadas (workspaces, documentos, colecciones, assets, comentarios, notificaciones, enlaces) | `backend/apps/**/views.py` | Un usuario/bot autenticado puede crear datos masivamente y llenar DB/S3; solo auth/invitaciones/import/público tienen throttle, y `AuthRateThrottle` es solo por IP (sin límite por email). | Agregar throttles por usuario/endpoint y cuotas de creación; throttle adicional por email normalizado en login/registro; límites de payload y tests. |
| Alto | URL prefirmada S3 sin límite de tamaño y objetos huérfanos | `backend/apps/documents/views.py` (`CoverUploadView`, `DocumentImageUploadView`, `AssetConfirmView`) | La firma `put_object` no firma `ContentLength`; un editor puede subir un objeto enorme dentro de 5 min y, aunque `confirm` rechace >5 MB, el objeto queda en el bucket. Confirmación repetible. | Usar POST policy/condición de longitud, lifecycle para `pending`, validar estado/transición, cuota y throttle de assets. |
| Alto | Posible arranque inseguro si faltan variables en producción | `backend/config/settings.py` | `SECRET_KEY` cae a `dev-insecure-secret-key-change-me`; `DJANGO_SECURE_SSL_REDIRECT` por defecto `false`; sin fail-fast si falta secreto en `DEBUG=false`. | Fail-fast de `DJANGO_SECRET_KEY` y secretos obligatorios en producción; activar SSL redirect/HSTS en Render; test de configuración. |
| Medio | Endpoints internos de persistencia sin tope explícito de estado Yjs | `backend/apps/documents/views.py` (`CollabPersistView`) | `yjsState` se decodifica sin validar tamaño (más allá de límites generales de request); superficie de abuso desde servicio interno o error. | Validar tamaño base64/bytes explícito, tipo de campos y límites; tests de rechazo 413/400. |
| Medio | `dangerouslySetInnerHTML` en resultados de búsqueda | `frontend/src/features/workspaces/WorkspaceDashboard.tsx` | Backend escapa HTML y agrega `<mark>`, pero el frontend confía ciegamente en el HTML; defensa en profundidad y test de XSS necesarios. | Sanear/validar en frontend o renderizar marcas con React; tests con `<img onerror>`, `<script>`, `javascript:`. |
| Medio | Documentación API y admin Django expuestos públicamente | `backend/config/urls.py` | `/api/v1/schema/` respondió 200 público; `/api/v1/docs/` y `/admin/` (login) accesibles; enumeración de endpoints/superficie de fuerza bruta al admin. | Restringir docs a staff/dev o deshabilitar en prod; limitar/renombrar admin o proteger con throttle/WAF; monitoreo. |
| Medio | Importación DOCX sin límite de descompresión | `backend/apps/documents/file_import.py` | DOCX de 2 MB puede descomprimirse a gran tamaño (zip bomb) y consumir CPU/RAM. | Validar tamaño descomprimido/entradas y timeout; test de DOCX malicioso. |
| Medio | Datos offline persistentes sin cifrado y sin limpieza al cerrar sesión | `frontend/src/lib/offlineCache.ts`, IndexedDB (`guest` y `cloud`) | En dispositivos compartidos, contenido y metadatos quedan legibles localmente; logout no borra cachés de documentos. | Documentar riesgo; opción de limpiar caché de nube al cerrar sesión/“borrar datos locales”; considerar expiración. |
| Medio | Rol DB y backups/PITR no verificados | Neon/Postgres | No hay evidencia de rol runtime de mínimo privilegio separado de migraciones ni prueba de restauración. | Verificar/definir roles de Neon y procedimiento de restauración en rama test; documentar. |
| Bajo | `npm audit` reporta 4 moderadas de build/PWA | `frontend/package.json` (`vite-plugin-pwa` en `dependencies`) | `glob`/`minimatch`/`workbox-build`; afectan cadena de build, no runtime del usuario. | Mover `vite-plugin-pwa` a devDependencies/actualizar; mantener `npm audit --omit=dev` en CI. |
| Bajo | Analytics público con batch grande y sin retención | `backend/apps/activity/analytics.py`, comando de purga | 20 eventos por request × 120/min/IP y sin purga automática de `AnalyticsEvent`; posible crecimiento de DB. | Tope por sesión/IP más estricto, purga por retención y métrica de abuso. |
| Bueno | Controles existentes verificados | Backend/frontend/infra | ORM en todas las consultas (solo `SELECT 1` estático), CSRF en mutaciones, cookies HttpOnly/Secure/SameSite, CSP/HSTS/X-Frame-Options/nosniff, roles y scoping, JWT EdDSA con audiencia/documento/epoch, revocación en vivo, tokens de share/invitación hasheados, sanitización HTML y CSV injection, CORS S3 restringido, pruebas 151 backend / 31 E2E / pip check limpio. | Mantener y ampliar con tests de SQLi/XSS/IDOR/rate limits. |

## Etapa B — Orden de corrección (Etapa C)

1. **UI crítica:** portal + bottom sheet responsive de notificaciones; portal/contención de modales (vista previa de plantilla, confirm, command palette); eliminar causa de `fixed` dentro de `transform`; `AppShell` sin recorte de overlays.
2. **Cabeceras y táctil:** compactar header móvil de landing/dashboard/editores; objetivos táctiles ≥44px; panel de notificaciones y acciones accesibles por teclado/tacto.
3. **Seguridad:** throttles/cuotas, fail-fast de configuración, límites de assets/Yjs/DOCX, restricción de docs/admin, limpieza/defensa XSS.
4. **Verificación:** tests E2E responsive/overlays, tests backend de seguridad (SQLi/XSS/IDOR/rate limits/uploads/config), axe, build y smoke productivo.
5. **Documentación:** actualizar `PROJECT_PROGRESS.md`, `DECISIONS.md`, `TESTING.md`, `SECURITY_REVIEW.md`, `CHANGELOG.md`.

## Limitaciones de esta etapa

- No se probó en dispositivos físicos iOS/Android; las pruebas usan viewports/touch emulados en Chromium. Teclado virtual real, safe areas físicas y PWA instalada en dispositivo quedan pendientes de validación física.
- No se ejecutó auditoría externa ni test de penetración; hallazgos de seguridad son revisión estática + controles automatizados existentes.
- Las correcciones de la Etapa C se implementaron y validaron el mismo día (ver `docs/PROJECT_PROGRESS.md` y `docs/TESTING.md`).
