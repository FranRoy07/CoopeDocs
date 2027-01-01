# Coope Docs — Estado del proyecto

## Última actualización

- **Fecha:** 2026-12-29
- **Estado general:** Plan maestro UX/UI Fases 1, 2 y 3 (Confianza, Plantillas 2.0/editor y Crecimiento/llegada) ejecutadas localmente y validadas. Las secciones siguientes conservan el histórico de fases previas.
- **Validación vigente:** backend 151 tests + ruff/format OK; frontend typecheck/lint/10 tests/build OK; collaboration 6 tests + build OK; Playwright E2E 18/18 (incluye axe y ensayo multiusuario). Auditoría: docs/AUDIT_2026-12-29.md.
- **Despliegue:** **Fase B completada en Render free** — demo en https://coopedocs.onrender.com (API https://coopedocs-api.onrender.com, colaboración wss://coopedocs-collaboration.onrender.com). Smoke productivo completo OK; detalle en `docs/DEPLOY_RENDER.md`. Auditoría: `docs/AUDIT_2026-12-29.md`.

## Reorganización de fases (acordada)

- **Fase 1** — Asegurar lo que ya existe. *(cerrada)*
- **Fase 2** — Seguridad y colaboración. *(cerrada localmente; CI remoto verde en commit `09289db`)*
- **Fase 3 (actual)** — Navegación y diseño + selector de tema/interfaz personalizable. *(ejecutada localmente)*
- **Fase 4 (siguiente, a definir por el usuario)** — Funciones diferenciales (ex Fase 5).
- **Fase 5 (última)** — Publicar la demo (ex Fase 3).

## Resumen ejecutivo

El producto ya cubre workspaces, colecciones, documentos, colaboración local/cloud (Yjs/Hocuspocus), importación invitado, búsqueda avanzada, exportación (MD/HTML/TXT/JSON/PDF/DOCX simple), papelera/actividad, admin base, accesibilidad/responsividad base y hardening de seguridad de Fase 2.

En Fase 3 se agregó el diferenciador visual/producto: temas personalizables y un inicio orientado a “¿Para qué es?” con plantillas variadas.

## Fase 3 — ejecutada localmente

### Entregado

- **Selector de tema/diseño personalizable (diferenciador):** 12 temas predefinidos (Grafito, Claro, Papel, Océano, Bosque, Atardecer, Lavanda, Alto contraste, Café, Medianoche, Menta, Rosa suave), con ajustes de tamaño de letra, densidad y color de acento. Persistencia en `localStorage` y aplicación temprana al cargar (`frontend/src/lib/themes.ts`, `frontend/src/features/theme/ThemePicker.tsx`, `frontend/src/styles/index.css`, `frontend/src/main.tsx`).
- **Gran variedad de plantillas:** catálogo ampliado a 13 plantillas (en blanco, receta, wiki/ficha, notas de reunión, apuntes de estudio, brief de proyecto, carta/documento, tarjeta de cumpleaños, guía de juego, plan de viaje, diario de lectura, rutina/bienestar, catálogo de productos), con metadata (`description/icon/category`) para UI (`backend/apps/documents/templates.py`, `frontend/src/lib/templateCatalog.ts`).
- **Inicio “¿Para qué es?”:** landing con tarjetas de plantillas y acción “Empezar en blanco” siempre visible (`frontend/src/App.tsx`).
- **Modo invitado orientado a plantillas:** selección de plantilla al crear documento local (`frontend/src/features/guest/GuestEditor.tsx`).
- **Ejemplos precargados al crear cuenta:** registro crea espacio inicial con colecciones/documentos de ejemplo (Receta y Wiki) borrables (`backend/apps/accounts/views.py`).
- **Navegación/UX:** breadcrumb en editor (`Espacio › Colección › Documento`), buscador rápido Ctrl+K en dashboard, estados vacíos más claros, panel de documento con pestañas básicas Comentarios/Historial/Exportar (`CloudEditor.tsx`, `WorkspaceDashboard.tsx`, `DocumentTools.tsx`).
- **Indicador de estado:** editor mantiene indicador único visible (Guardado en la nube / Guardado en este dispositivo / Restauración pendiente / Error al guardar-conectar / Cargando).

### Pulido adicional (misma Fase 3)

- Panel de documento más completo: pestañas **Comentarios / Historial / Archivo** con contadores.
- **Archivo**: descarga por formato (MD/HTML/TXT/JSON/PDF/DOCX), vista imprimible/Guardar como PDF, copiar enlace.
- Botón “Empezar en blanco” en modo invitado; correcciones de mojibake visibles en editor/dashboard.
- Estilos base de impresión.

### Validación Fase 3

| Verificación | Resultado |
|---|---|
| Backend suite (SQLite E2E) | `pytest --ds=config.settings_e2e -q --tb=no` → **117 passed** |
| Ruff backend | `ruff check .` → OK |
| Frontend typecheck | `npm run typecheck` → OK |
| Frontend lint | `npm run lint` → OK |
| Frontend tests (Vitest) | `npm run test` → **2 archivos / 9 tests passed** |
| Frontend build | `npm run build` → OK (warning de chunk grande preexistente) |
| Playwright E2E | **8/9 passed**. Falla: `fase2.spec.ts` colaboración real (sync inicial no llegó al 2º editor en esta corrida; pendiente de investigación, sin cambios en lógica Yjs/servidor de colaboración) |

### Alcance parcial / pendiente (Fase 3)

- QA manual fina de móvil (teclado abierto sobre barra de formato) y prueba con 2-3 usuarios no realizadas.
- El panel de editor tiene pestañas básicas; no es una barra lateral colapsable completa.
- Mapa de relaciones, modo lectura guiada/paso a paso, recuperación de contraseña y menú funcional se avanzaron en **Fase 4** (base).

## Estado por áreas (realista)

| Área | Estado | Nota |
|---|---|---|
| Auth / Workspaces / Permisos | Implementado | Registro crea ejemplos iniciales borrables |
| Plantillas / Catálogo | Implementado | 13 plantillas variadas + metadata |
| Temas / Personalización UI | Implementado (base fuerte) | 12 temas + acento/tamaño/densidad, persistencia local |
| Landing / onboarding | Implementado (base) | “¿Para qué es?” + plantillas + en blanco |
| Documentos / Editor / Colaboración | Implementado | Local + cloud, breadcrumb e indicador de estado |
| Búsqueda / Papelera / Actividad | Implementado | Búsqueda con Ctrl+K |
| Exportación | Implementada | MD/HTML/TXT/JSON/PDF/DOCX (simple) |
| Admin / Seguridad Fase 2 | Implementado | CI remoto Fase 2 verde |
| Deploy/demo | Pendiente | Fase 5 (última) |

## Fase A — avance UX/pre-deploy (2026-12-28)

- Logo clickeable a inicio; landing sin “estado del sistema”; plantilla sin sesión abre directo al editor.
- Invitado: permite editar/insertar imagen, bloquea descarga/exportación.
- Registro/login: reglas de contraseña + mostrar/ocultar; email de bienvenida en registro.
- Onboarding simplificado (Mi espacio editable, General por defecto, importación opcional).
- Inicio autenticado con avatar DiceBear + plantillas; gestión movida a “Mi perfil”.
- “Diseñar colección” renombrado a “Configurar colección (avanzado)”.
- Navegación básica por historial (login/registro/inicio).
- Pendiente: perfil completo (cambio nombre 2 semanas, cambio email/pass por correo, avatar editable), ruteo completo, documentos sin colección (migración), QA/E2E.

## Fase A — avance técnico (pre-deploy)

- Verde más vívido aplicado (CSS + temas Grafito/Claro/Bosque).
- Plantillas con estructura inicial por tipo (guest + cloud, solo docs vacíos; “En blanco” vacío).
- Editar: Reemplazar simple + Pegar sin formato + Modo enfoque.
- Compartir: lista de colaboradores/roles del espacio en documento.
- Fix duplicado de documento + tests (`test_phase4.py`).
- Validación: ruff OK, pytest 122 passed, frontend typecheck/lint/test OK.
- Pendiente: QA manual usuario, E2E colaboración real flaky (causa probable: test abre doc equivocado tras seed de ejemplos), validaciones con storage/email real, QA móvil/accesibilidad.

## Fase 4 — avance implementado (base)

1. Archivo: exportar/imprimir-PDF/duplicar/propiedades/abrir espacio.
2. Editar: deshacer/rehacer/seleccionar todo/limpiar formato/buscar.
3. Ver: tamaño de texto + impresión vista actual.
4. Insertar: imagen por URL + subida de imagen (requiere storage S3 configurado), separador, listas, cita.
5. Compartir/Colaborar: enlace, rol, acceso a invitaciones/miembros en espacio.
6. Mapa de relaciones: endpoint real con permisos + vista gráfica simple + lista accesible.
7. Ayuda: atajos/guía rápida.
8. Ajustes: contraste + uso del selector de Tema.
9. Actividad reciente: dashboard y pestaña en documento.
10. Recuperar contraseña: solicitud + token + confirmación + UI.

Nombre aplicado: “Modo lectura guiada / paso a paso”.

### Validación Fase 4 (base)
- Backend: `ruff check .` OK; `pytest --ds=config.settings_e2e -q --tb=no` → **117 passed**.
- Frontend: `npm run typecheck` OK, `npm run lint` OK, `npm run test` → **2 archivos / 9 tests passed**, `npm run build` OK.

## Fase A - continuación pre-Fase-5 (2026-12-28, local)

- **Plan 11 puntos (punto 3 confirmado):** ejecutado en código local. Incluye 3 plantillas nuevas (16 total), seeding de estructura para plantillas guest/cuenta, navegación por historial/rutas, landing rediseñada sin estado API, impresión solo del documento (sin bloque PDF redundante), panel de herramientas arriba/abajo, edición rápida (negrita/cursiva) y ajuste de imagen en invitado, perfil con avatar local/iniciales, colecciones renombrar/crear + diseñador sin Tema/Layout, mensajes de contraseña por campo, y búsqueda con estado vacío "No hay documentos disponibles."
- **Validación:** backend `ruff` OK + `pytest --ds=config.settings_e2e -q --tb=short` = **125 passed**. Frontend `typecheck` OK + `lint` OK + `vitest --run` = **2 files / 8 tests passed**. Smoke Playwright manual local con evidencia de los flujos clave (landing/guest/login/registro/doc/panel/print/back-forward/perfil/colecciones/búsqueda).
- **Servidores locales para QA:** backend `http://127.0.0.1:8000`, frontend `http://127.0.0.1:5173`, colaboración `ws://127.0.0.1:1234`.

## Auditoría UX/UI (2026-12-28)

- Auditoría completa de funcionamiento, diseño, textos y uso (usuario nuevo y recurrente) en `docs/UX_UI_AUDIT_PLAN.md`, con plan priorizado P0/P1/P2.
- Ajuste aplicado: en modo invitado el panel de herramientas quedó arriba del título; en cuenta el orden es Panel -> Título -> Documento -> Comentarios/Historial, con pestaña inicial Editar y sin pestañas duplicadas de comentarios/historial en el panel superior.
- Fase B (deploy/demo) sigue pendiente y no se inició.

## Plan UX/UI P0/P1/P2 ejecutado (2026-12-28)

- **P0:** AppShell compartido (landing, invitado, cuenta, auth), CTA invitado->cuenta con importacion, registro con entrada automatica al espacio, unificacion de textos (neutral: Elige/Puedes/Tienes) y terminos (Espacio/Coleccion), dashboard separado en Inicio/Documentos/Espacios/Actividad/Mi perfil, panel del documento con principales + menu "Mas".
- **P1:** catalogo de plantillas con busqueda/filtros/recientes/"Ver todas", toolbar invitado con "Mas herramientas" y objetivos tactiles, toasts + ConfirmDialog, onboarding tips descartables, `aria-current`, focus trap en selector de tema y foco visible.
- **P2:** cambio de contrasena y de correo con token desde Mi perfil (backend + UI + ruta `/confirm-email/:token/`), recorte cuadrado/preview de avatar, paleta de comandos/atajos (Ctrl+K), documentos recientes, favoritos y busquedas guardadas, banner offline global, mensajes de conflicto simplificados y E2E actualizado/ampliado.
- **Validacion:** backend ruff/format OK + pytest **127 passed**; frontend typecheck/lint/test **8 passed** + build OK; Playwright E2E **10/10 passed** (incluye colaboracion real y nuevo flujo UX).
- **Fase B (deploy/demo) sigue pendiente**, sin iniciar.

## Fase 1 - Inmediata: Confianza y consistencia (2026-12-28, local)

- **Imágenes cloud persistentes:** nuevo proxy autenticado `GET /api/v1/assets/<id>/content/`; `AssetReadUrlView` y portadas devuelven URLs estables (sin URLs S3 firmadas dentro de Yjs).
- **Portadas visibles:** `GET/POST /api/v1/documents/<id>/cover/` devuelve URL proxy; el editor la carga y muestra.
- **Importación completa:** el cliente extrae `plainText` del documento Yjs y el backend lo guarda en `DocumentProjection`; búsqueda/exportación ven el cuerpo importado.
- **Configuración y correo:** helpers S3 canónicos con alias legacy, `.env.example` y `render.yaml` actualizados; cambio de correo/recuperación devuelven 503 si falla SMTP; comando `purge_expired` para papelera/actividad vencida.
- **UX/estabilidad:** ErrorBoundary global, sin `alert/prompt/confirm` nativos; buscador/reemplazo inline seguro en edición; toasts en DocumentTools; ConfirmDialog con focus trap; AdminPanel/InvitationResponse/CollectionDesigner con AppShell; roles/estados/verbos traducidos.
- **Repo/CI/docs:** `frontend/test-results` ignorado y destrackeado; CI ejecuta pytest backend; README/ARCHITECTURE/TESTING/SECURITY actualizados.
- **Validación:** backend ruff/format OK + **132 tests**; frontend typecheck/lint/**8 tests**/build OK; Playwright E2E **10/10** OK.
- **Fase B sigue pendiente** (no iniciada).

## Fase 2 - Siguiente: Plantillas 2.0 y editor (2026-12-28, local)

- **Fuente única de plantillas:** nuevo `backend/apps/documents/templates_catalog.json` con metadata, campos tipados y seeds; backend y frontend lo consumen (se eliminó la duplicación de catálogo/seeds).
- **26 plantillas:** las 16 existentes profundizadas con campos tipados + 10 nuevas (Lista de tareas, Acta de asamblea, Plan de clases, Menú semanal, Inventario, CV, Guion de video/podcast, Plan de contenidos, Ficha de cliente, Checklist de mudanza/trámites).
- **Motor de campos tipados:** `TemplateFields.tsx` soporta texto, textarea, número, fecha, booleano, select, tags, checklist y tablas en Yjs; renderizado en invitado y cuenta.
- **Galería:** búsqueda/filtros, preview de plantilla, favoritas, recientes, "Ver todas" y **Mis plantillas** (guardar documento como plantilla local, eliminar).
- **Editor:** `EditorToolbar` (títulos, enlaces, listas, citas, código, separador, negrita/cursiva/tachado, deshacer/rehacer) en cuenta e invitado; guardado automático de título con estado; compresión de imágenes/portadas en cliente; exportación CSV agregada.
- **Exportación estructurada:** MD/HTML/TXT/JSON/PDF/DOCX/CSV con campos, tablas, ingredientes, pasos, atributos y relaciones; proyección ampliada para campos genéricos y búsqueda por sus valores.
- **Validación:** backend ruff/format OK + **136 tests**; frontend typecheck/lint/**10 tests**/build OK; Playwright E2E **11/11** OK.
- **Fase B sigue pendiente** (no iniciada).

## Fase 3 - Crecimiento: llegada (2026-12-28, local)

- **Enlaces públicos de documentos:** modelo `DocumentShareLink`, creación/revocación autenticada, endpoint público sanitizado y página `/s/:token/` con impresión; UI en panel Compartir.
- **Invitaciones por enlace:** modelo `WorkspaceInviteLink`, crear/revocar/aceptar con rol y vencimiento; UI en Espacios, ruta `/invite/:token/` y gestión de miembros (cambio de rol/quitar).
- **Importación de archivos:** endpoint `parse-file` para MD/TXT/HTML/DOCX (sanitización HTML, parser DOCX) + conversión HTML→Yjs en frontend + importación a documento editable desde Documentos.
- **Export invitado:** `.md`, `.html` y `.json` desde editor local.
- **PWA:** iconos 192/512/maskable + apple-touch, manifest con shortcuts/categorías, theme-color y metadatos OG/Twitter.
- **SEO:** script `generate-seo.mjs` en build; páginas estáticas `/plantillas/` y 26 páginas por plantilla, `robots.txt`, `sitemap.xml`, JSON-LD y CTA `/?plantilla=<key>`; `SITE_URL` configurable para dominio real.
- **Validación:** backend ruff/format + **139 tests**; frontend typecheck/lint/**10 tests**/build OK; Playwright E2E **13/13**.
- **Pendientes parciales de Fase 3 (para retomar luego):** compartir colecciones, contraseña/expiración configurable y comentarios en enlaces públicos, i18n ES/EN/PT, exportar/eliminar cuenta desde perfil, eliminar colección vacía/mover documentos, notificaciones in-app y comentarios anclados/menciones, presencia real con avatares, analítica de embudo, share_target/file handlers PWA, auditoría axe automatizada.
- **Fase B sigue pendiente** (no iniciada).

## Fase 3 - Pendientes resueltos y auditoría (2026-12-29, local)

- **Enlaces públicos:** vencimiento configurable (7/30/90/sin vencimiento), contraseña opcional (hash PBKDF2 + throttle), comentarios públicos moderables por interruptor, notificación al creador; enlaces públicos de colección (`/c/:token/`).
- **Perfil y gestión:** exportar todos mis datos (JSON), eliminar cuenta con anonimización y bloqueo si hay espacios compartidos como propietario, eliminar colección vacía, mover documentos entre colecciones.
- **Colaboración:** notificaciones in-app (campana + polling), comentarios anclados a selección con cita, menciones `@correo` (solo miembros del workspace), presencia con avatares/nombres reales desde el servidor.
- **Crecimiento:** analítica de embudo anónima (`POST /api/v1/analytics/events/`, resumen en admin), PWA `share_target` (texto/URL) y `file_handlers` (`/open-file`), i18n base ES/EN/PT conservado pero **selector de idioma retirado temporalmente** (interfaz siempre en español hasta completar la traducción; quedan textos secundarios del dashboard/editor en español).
- **Accesibilidad:** pruebas axe automatizadas en landing, login, editor invitado, dashboard, documentos y perfil; corregidos contrastes de temas/botones/avatares, nombre accesible del editor y etiquetas.
- **Auditoría y hardening:** `docs/AUDIT_2026-12-29.md` (base de datos SQLite y logs de test sacados del repo, borrado de workspace con documentos, portada vs imágenes inline, CSV formula injection, PyJWT actualizado, endpoints internos de colaboración con límite de tamaño y auth previa, usuario desactivado sin acceso colaborativo, cabeceras de seguridad configurables).
- **Validación:** backend ruff/format + **151 tests**; frontend typecheck/lint/**10 tests**/build; collaboration typecheck/lint/**6 tests**/build; Playwright E2E **18/18** (incluye ensayo multiusuario).
- **Fase B sigue pendiente** (no iniciada); ver recomendaciones en `docs/AUDIT_2026-12-29.md`.

## Ensayo multiusuario (2026-12-29, local)

- **Escenario 3 usuarios + offline** ejecutado con Playwright y servidores reales (Django + Hocuspocus + Vite): 3 contextos de navegador, invitación por enlace con roles editor/comentador, presencia (2 y 3 conectados), edición simultánea en tiempo real, comentario anclado con cita, comentario con mención `@correo` + notificación, cambio de rol en vivo (comentador→editor→lector), retiro de miembro y pérdida de acceso, persistencia en backend (export MD) y recarga; segundo test de edición offline y reconexión.
- **Bugs reales encontrados y corregidos:**
  1. El servidor de colaboración difundía `role-changed` a **todos** los clientes: al degradar a un usuario, los demás también pasaban a solo lectura en la UI. Ahora el aviso es dirigido solo a las conexiones del usuario afectado (y el cliente valida `userId`).
  2. Un usuario en solo lectura insertaba el título localmente en su Y.Doc antes de recibir el rechazo del servidor, desalineando los relojes de Yjs; al ascenderlo a editor sus cambios quedaban pendientes y no sincronizaban. Ahora los usuarios en solo lectura no mutan el Y.Doc local (título y seeds bloqueados) y el cambio de rol sincroniza correctamente.
  3. La campana de notificaciones no estaba disponible dentro del editor colaborativo; se agregó al encabezado de `CloudEditor`.
  4. El miembro removido seguía viendo el editor local hasta recargar; ahora el servidor envía `access-revoked`, `CloudEditor` muestra la pantalla “Ya no tienes acceso a este documento” al instante y bloquea la edición.
- **Resultado:** 2/2 tests nuevos en verde (incluidos en la suite E2E: **18/18**). Detalle en `docs/REHEARSAL_MULTIUSER_2026-12-29.md`.

## Fase B - Deploy demo en Render (2026-12-29)

- **Servicios Render (Blueprint free):** `coopedocs-api` (srv-dcpk1ukipgvc73b2cdtg, Python), `coopedocs-collaboration` (srv-dcpk1ukipgvc73b2cdo0, Node) y `coopedocs` (srv-dcq0rcsipgvc73cjip4g, sitio estático con rewrite `/api/*` → API; el antiguo `coopedocs-frontend` quedó retirado). URLs: https://coopedocs.onrender.com, https://coopedocs-api.onrender.com, wss://coopedocs-collaboration.onrender.com.
- **Configuración aplicada vía API de Render (sin exponer secretos):** `DATABASE_URL`/`DATABASE_URL_DIRECT` (Neon main; se usó `DATABASE_URL_UNPOOLED` porque el `DATABASE_URL_DIRECT` local apuntaba a un endpoint viejo y se corrigió también en `.env`), `COLLAB_JWT_PRIVATE_KEY`/`PUBLIC_KEY` (par Ed25519 nuevo de producción), `INTERNAL_SERVICE_SECRET` (nuevo compartido), Brevo SMTP (`smtp-relay.brevo.com:2525`), bucket Neon Object Storage `coopedocs-covers` y credenciales S3, `DJANGO_SECRET_KEY` generado por Render.
- **Fixes surgidos del deploy:**
  1. Colaboración fallaba build en Render porque `NODE_ENV=production` hacía que `npm ci` omitiera devDependencies (typescript/@types/node) → `npm ci --include=dev`.
  2. Render free bloquea salida SMTP 25/465/587 → Brevo en puerto `2525` (STARTTLS).
  3. Subida de portada/imagen a S3 daba 403 `SignatureDoesNotMatch` porque la URL prefirmada incluye `cache-control` en `X-Amz-SignedHeaders` → frontend ahora envía `Cache-Control: public, max-age=31536000, immutable` en los PUT (portada e imágenes inline).
- **S3 CORS:** bucket existente con CORS wildcard; restringido a `https://coopedocs.onrender.com` (+ localhost) con métodos PUT/GET/HEAD.
- **Smoke productivo (`frontend/scripts/smoke-prod.mjs`):** salud API/DB (`/api/v1/health/ready/`), proxy `/api` del frontend, robots/sitemap/manifest/plantillas, registro y dashboard, crear documento en UI, enlace de invitación, 2 usuarias editando en tiempo real por WSS con presencia, comentario con mención + notificación, enlace público con contraseña + comentario anónimo, invitación por correo real vía Brevo, subida de portada a Neon Object Storage y lectura por API. Limpieza de cuentas/workspaces de prueba OK.
- **Pendiente / próximos pasos:** dominio propio, Redis/Upstash para throttles compartidos, CSP del frontend estático, promover un usuario a staff para `/app/admin`, y tener en cuenta que API/colaboración free se duermen tras 15 min sin tráfico (~1 min de despertar).

## Pendientes principales

1. **Dominio propio** más adelante (por ahora se mantiene https://coopedocs.onrender.com gratuito).
2. **Redis/Upstash** cuando se escale a plan pago con varios workers (throttles/caché compartidos).
3. **Exportaciones con tamaños de fuente** personalizados (HTML/PDF/DOCX): implementado 2027-01-01 vía `bodyHtml` en la proyección y parser en `export.py`; queda cuerpo rico más completo e imágenes embebidas.
4. **Staff para `/app/admin`** y QA manual periódica con usuarios reales.
5. **Commit/push** sin `.env`, DBs, `test-results` ni `mejoras-coope-docs.md`.

## Nota

- Fase 4 avanzada en base funcional (sin deploy). Fase 5 sigue pendiente (deploy/demo/smoke real).
- No subir `.env`, DBs, `frontend/test-results`, ni `mejoras-coope-docs.md`.

## Entregas UX 1-3: móvil, editor estilo Google Docs, URL y CSP (2026-12-29)

### Entrega 1 - Fixes y móvil/tablet
- **ThemePicker responsive:** portal a `document.body`; en móvil es un bottom sheet con scroll interno, backdrop y cierre con Escape/tap afuera; en escritorio es un popover anclado al botón con `max-height` y scroll. Se ven los 16 temas sin recortes por `overflow-hidden`.
- **Auditoría responsive:** pruebas a 360×800 y 768×1024 en landing, login, registro, modo invitado, editor invitado, dashboard (Inicio, Documentos, Colecciones, Espacios, Actividad, Perfil), editor en la nube y páginas públicas de documento/colección; sin scroll horizontal global.
- **WikiFields:** columnas y campos con `min-w-0`/`minmax(0,1fr)`, grid de dos columnas solo en pantallas muy anchas (`xl`) y secciones apiladas en tablet/móvil; corregida la superposición entre “Atributos tipados” y “Relaciones entre fichas”.
- **Neon:** documentado que Free escala el compute a cero a los 5 min y despierta solo (no borra datos); sin keep-alive para no consumir las 100 CU-hours/mes.

### Entrega 2 - Rediseño del editor + tipografía + hojas
- **Estilo Google Docs (cloud e invitado):** barra superior compacta con título editable, estado de guardado, presencia, notificaciones y Compartir; toolbar única con scroll horizontal en móvil; panel lateral derecho con rail de iconos (Comentarios, Historial, Archivo, Compartir, Editar, Insertar, Ver, Relaciones, Actividad, Ajustes, Ayuda) que se abre como drawer en escritorio y como bottom sheet con pestañas en móvil; documento centrado sobre hoja A4 visual.
- **Tipografía real:** tamaños diferenciados para Párrafo (16px), Título 1 (30px), Título 2 (24px) y Título 3 (19px), consistentes en temas y print.
- **Tamaño de letra:** extensión Tiptap `FontSize` (mark con `style="font-size"` sincronizado por Yjs) + selector de tamaños y botones A−/A+ en la toolbar; funciona en editor en la nube e invitado.
- **Toolbar consistente:** “Párrafo / Título 1/2/3” y “Tamaño de letra” usan el mismo componente/botón y estilos que “Negrita” (dropdown accesible con listbox y teclado).
- **Hojas:** `DocPaper` mide la altura del contenido y dibuja separadores entre páginas cada ~1123px con etiqueta “Página N” y badge de página actual; `@media print` ajustado para saltos y bloques.
- **Invitado limpio:** aviso de nube/onboarding reemplazado por acciones en la barra superior y menú “Exportar” (`.md`, `.html`, `.json`); campos de plantilla debajo del documento en tarjetas.
- **Pendiente documentado:** las exportaciones HTML/PDF/DOCX todavía no conservan los tamaños de fuente personalizados.

### Entrega 3 - URL, CSP, sync y cierre productivo
- **URL final:** https://coopedocs.onrender.com (servicio estático `coopedocs`, creado por el Blueprint; Render no cambia el subdominio al renombrar un servicio existente, por eso se recreó y se retiró el servicio legacy `coopedocs-frontend`, que devuelve 404).
- **Variables actualizadas:** API (`DJANGO_ALLOWED_HOSTS`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`), frontend (`SITE_URL`), CORS de S3/Neon Object Storage y rewrite `/api/*`; `render.yaml` con `sync: false` para secretos (Render preserva los valores existentes en syncs).
- **CSP:** primero `Content-Security-Policy-Report-Only` validada con 0 violaciones en el smoke productivo completo; luego `Content-Security-Policy` en modo enforce (`default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src`/`connect-src` con `*.neon.tech`, `wss://coopedocs-collaboration.onrender.com`, `frame-ancestors 'none'`, etc.). Se eliminó la cabecera Report-Only residual del servicio.
- **Validación:** frontend typecheck/lint/10 tests/build OK; Playwright E2E **23/23** (incluye 5 nuevas pruebas responsive/editor); smoke productivo completo OK sobre el dominio nuevo con CSP enforce; limpieza de cuentas/workspaces de prueba OK.
- **Pendiente:** Redis/Upstash cuando se escale a pago, exportar tamaños de fuente, dominio propio, staff para `/app/admin`.

## Ajustes de editor, historial, invitado y PWA offline (2026-12-29)

- **Hoja y paginación:** todas las plantillas usan hoja Carta (816×1056 px). Los saltos de página se implementan con widgets no editables (`Pagination` + `DocPaper`): bloque entre párrafos y widgets inline al inicio de la línea cuando un párrafo largo cruza una hoja; el caret no puede entrar en el hueco y el badge muestra “Página X de Y”. Toolbar y hoja tienen separación de 24–26 px y el drawer respeta 72 px de aire lateral.
- **Título estilo Google Docs:** input limpio en la barra superior para nube e invitado; el título dentro de la hoja queda solo para impresión/PDF.
- **Guardado invitado:** corregido el flujo de “recientes” (antes eran plantillas y creaba un documento nuevo). El inicio muestra “Documentos recientes” reales con apertura por ID; plantillas recientes renombradas; `updatedAt` se actualiza al editar; se agregó `key` por documento y se reforzó la persistencia IndexedDB. Probado saliendo inmediatamente después de escribir y reabriendo.
- **Historial de versiones:** botón “Historial” en la barra superior. En nube: timeline por día con autor, motivo, vista previa, comparar/restaurar; snapshots automáticos por revisión (50) o tiempo (5 min) y manuales. En invitado: historial local IndexedDB (inicial/automática/manual/pre-restauración) con vista previa y restauración.
- **Estilo:** barras, toolbar, rail/drawer y navegación del dashboard modernizados (superficies con blur, pills activas, iconos, sombras suaves) manteniendo temas y accesibilidad.
- **PWA offline:** caché de último usuario autenticado y metadatos de documentos; los documentos en la nube abiertos sin conexión cargan desde IndexedDB, permiten editar y se reconectan al volver online; el invitado funciona offline tras recarga completa. Manejo seguro: sin caché de acceso el documento en nube queda en solo lectura offline.
- **Cabecera unificada del editor:** barra superior (título/acciones/estado) y toolbar comparten una única cabecera sticky en nube e invitado (toolbar por portal), sin solapamiento al hacer scroll; la altura se mide con `ResizeObserver` para reubicar drawer/rail; estado de guardado alineado con el título en la barra derecha.
- **Validación:** backend 151 tests + ruff; frontend 10 tests + typecheck/lint/build; collaboration 7 tests + build; Playwright **28/28** (nuevas `history.spec.ts`, `pwa.spec.ts` y prueba de cabecera unificada en `responsive.spec.ts`). `npm run test:e2e` compila antes de Playwright.
- **Pendiente:** exportar tamaños de fuente personalizados, Redis/Upstash para plan pago, dominio propio, staff `/app/admin`.

## Fix paginación de párrafos largos y contraste de temas claros (2026-12-29)

- **Paginación:** `DocPaper` mide líneas por bloque cuando cruza una página y coloca widgets inline no editables al inicio de la línea que pasa a la siguiente hoja; un párrafo único muy largo o pegado repetidamente ahora avanza a Página 2, 3, etc., sin tocar el documento Yjs. Se corrigió la normalización de coordenadas de línea (relativas a la hoja) y se optimizó la medición diferida.
- **Temas claros:** `#b7cbbd` pasa a mezcla acento+texto; `#d7e5da` se mantiene en `--app-accent-soft` porque se usa sobre fondos `accent-strong` (botón “Instalar app”, pestañas activas, avisos), conservando el diseño original legible. Se oscurecieron levemente acento, muted y danger en los 7 temas claros; overrides de `text-rose-*`/`text-amber-*` y banners para fondos claros; `data-color-scheme` en `applyThemePrefs`; axe verificado en inicio/workspace/editor invitado con temas menta y rosa (incluido botón “Instalar app” simulado).
- **Presencia:** refresco de colaboradores con eventos `update`/`change` + polling 1s; timeout de prueba multiusuario ampliado.
- **Tests:** Playwright **31/31** (2 pruebas nuevas de paginación, 1 de temas claros). Backend 151, frontend 10, collaboration 7.

## Etapa C — Auditoría responsive + hardening de seguridad (2026-12-30)

- **Diagnóstico:** informe completo en [AUDIT_RESPONSIVE_SECURITY_2026-12-30.md](AUDIT_RESPONSIVE_SECURITY_2026-12-30.md); 222 mediciones de layout en 15+ resoluciones (móvil 320–430, tablets 600–1024, landscape y PC 1280–1920).
- **Overlays críticos:** notificaciones ahora se renderizan en portal como bottom sheet en móvil y popover acotado en tablet/escritorio (backdrop, Escape, clic afuera, foco, `dvh`, scroll interno y `max-height` calculado para caber en landscape); vista previa de plantillas, confirmaciones y paleta de comandos usan portal, `max-height` con scroll interno y cierre con Escape; se corrigió la animación `ui-section-in` que dejaba `transform` activo y rompía `position: fixed`.
- **Layout y táctil:** `AppShell` dejó de recortar overlays con `overflow-hidden`; se corrigieron desbordes reales en Espacios (grid/input flex) y Mi perfil (email/nombre largos) a 320px; cabecera móvil del editor en dos filas compactas (320×568: 184px vs 326px) y objetivos táctiles mínimos de 44px para controles principales; `viewport` con `interactive-widget=resizes-content`.
- **Defensa XSS y privacidad local:** resultados de búsqueda pasan por `sanitizeHighlightHtml` (solo `<mark>` sin atributos, resto como texto escapado); al cerrar sesión o recibir 401 se limpian metadatos e IndexedDB de documentos en la nube, preservando documentos invitado.
- **Seguridad backend:** throttles por usuario y por email normalizado (`write`, `create`, `upload`, `auth_email`, `analytics`), cuotas en workspaces/documentos/colecciones/comentarios/notificaciones/invitaciones/enlaces/uploads; fail-fast de `DJANGO_SECRET_KEY` y `SECURE_SSL_REDIRECT` activo por defecto en producción y en `render.yaml`; OpenAPI/Swagger restringidos por `DJANGO_ENABLE_API_DOCS`; login de `/admin/` limitado a 5 intentos/min por IP; URL prefirmada S3 firma `Content-Length` y `AssetConfirmView` elimina objetos/registros inválidos; límite explícito de estado Yjs (`COLLAB_MAX_YJS_STATE_BYTES`, 8 MB por defecto) y validación de ZIP DOCX (entradas y tamaño descomprimido) contra zip bombs; purga de `AnalyticsEvent` con retención configurable (`ANALYTICS_RETENTION_DAYS`).
- **Dependencias:** `vite-plugin-pwa` movido a `devDependencies`; `npm audit --omit=dev` frontend queda en **0 vulnerabilidades** de producción (las 4 moderadas eran cadena de build/PWA); collaboration 0 y `pip check` limpio.
- **Validación Etapa D:** backend **161 tests** + ruff/format; frontend **17 tests** + typecheck/lint/build; collaboration **7 tests** + typecheck/lint/build; Playwright **37/37** (nuevas pruebas de overlays 320/360/800/1280, bottom sheet/backdrop/Escape, preview de plantilla acotada, táctil 44px y rutas 320). `npm run test:e2e` compila antes.
- **Limitaciones y pendientes:** sin verificación en iPhone/Android físicos ni teclado virtual real (solo emulación Playwright); sin auditoría externa/pentest; pendientes recomendados: lifecycle/regla de objetos `pending` en S3, rol PostgreSQL de mínimo privilegio separado de migraciones, prueba de restauración/PITR en Neon, Redis/Upstash cuando se pase a plan pago (los throttles usan caché local de 1 worker), exportar tamaños de fuente personalizados, dominio propio y staff `/app/admin`.

## Fix de oscilación de paginación móvil + verificación de Google Search Console (2026-12-30)

- **Síntoma reportado:** al abrir `GUIA_PORTAFOLIO_COOPEDOCS.md` importado en Coope Docs (390 px, móvil), las páginas «balanceaban/titilaban» de forma periódica.
- **Causa raíz:** en `DocPaper`, los widgets de salto de página se renderizan con `spacer` redondeado a píxel entero, pero la medición restaba el `extra` ideal sin redondear. En pantallas angostas hay muchas más páginas y saltos inline; el error de redondeo acumulado producía una medición ligeramente distinta en cada pasada, se despachaba una nueva transacción de paginación, cambiaba la altura del papel y el `ResizeObserver` volvía a disparar la medición: oscilación entre dos layouts (paperHeight ~30565↔30628 px).
- **Solución:** la medición usa ahora la altura real renderizada de cada gap (`Math.round(spacer) + DOC_PAGE_GAP + padTop`) tanto para gaps existentes (bloques e inline) como para acumular el `shift` de los nuevos; además se suprime temporalmente el `ResizeObserver` (120 ms) tras despachar una transacción de paginación para cortar cualquier realimentación. En escritorio el error no cruzaba el umbral de tolerancia, por eso no se veía; en móvil sí.
- **Prueba de regresión:** nuevo test E2E en `pagination.spec.ts` que importa un Markdown largo en 390×844 y verifica que altura del papel, posiciones de gaps y badge permanecen idénticos tras 1,5 s. Playwright **37/37**; typecheck/lint/build OK.
- **Google Search Console:** se agregó `frontend/public/googlea00b8345bc0aca00.html` con el token de verificación para que Render lo publique en `https://coopedocs.onrender.com/googlea00b8345bc0aca00.html`.

## Apertura directa de archivos desde el escritorio (File Handling API) - 2026-12-30

- **Objetivo:** que al elegir Coope Docs como app para abrir un `.md`/`.txt`/`.html`/`.docx` desde el sistema operativo, el archivo se importe directo sin volver a elegirlo en la aplicación; se mantiene intacta la importación manual existente.
- **Causas corregidas:**
  1. `main.tsx` guardaba los archivos en `window.__coopedocsPendingFiles` y navegaba con `window.location.assign('/open-file')`; la recarga completa perdía los `File` en memoria.
  2. `OpenFilePage` leía los pendientes una sola vez al montar; si `launchQueue` llegaba después, el archivo se ignoraba.
  3. En desarrollo/StrictMode y con re-renders de `App`, el efecto consumía los pendientes antes de que el `setTimeout` los procesara y los perdía.
  4. La File Handling API entrega `FileSystemFileHandle` (con `.getFile()`), no siempre un `File` directo.
- **Solución:** nuevo módulo `frontend/src/lib/launchFiles.ts` (cola en memoria, resolución de `File` o handle, suscripción y consumo); `main.tsx` normaliza los archivos y navega por SPA con `navigateTo('/open-file')` + `popstate` (sin recargar); `OpenFilePage` espera a que se resuelva la sesión (`authPending`), se suscribe a nuevas aperturas y procesa pendientes; `launch_handler: { client_mode: 'focus-existing' }` en el manifest PWA para reutilizar la ventana instalada. El flujo autenticado sigue importando a la nube y el invitado crea un documento local, igual que la importación manual.
- **Compatibilidad:** la apertura directa desde el SO requiere PWA instalada en Chromium/Edge/Brave de escritorio (File Handling API; Chrome/Edge 102+). En una pestaña normal el navegador no puede recibir archivos lanzados por el sistema por seguridad; por eso se conserva el botón/importación manual.
- **Icono de archivos asociados en Windows:** el icono de un tipo de archivo lo controla el registro de Windows, no el manifest web (Chromium no implementa `file_handlers.icons`; el manifest lo declara igual para el futuro). El script `scripts/fix-windows-file-icons.ps1` busca los ProgIds de PWA cuyo `ApplicationName` contiene "Coope Docs", copia su `ApplicationIcon` (`.ico` generado por el navegador) a `DefaultIcon` y notifica a la Shell (`SHChangeNotify`). Acepta `-DryRun` y es re-ejecutable si el navegador reinstala la PWA. El ajuste es local del equipo (HKCU) y reversible.
- **Validación:** `npm run typecheck/lint/build` OK; frontend **17 tests** (4 nuevos en `launchFiles.test.ts`, incluyendo `File` y `FileSystemFileHandle`); Playwright **37/37** con 3 pruebas nuevas en `open-file.spec.ts` (app ya abierta + segunda apertura, frío en `/open-file` con handle, sesión activa a la nube).
