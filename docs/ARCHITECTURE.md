# Coope Docs — Arquitectura (estado actual)

> Actualizado: 2026-12-28 (Fase 1). Este documento resume la arquitectura **actual implementada**. La especificación funcional completa está en `ERS-CoopeDocs.md`.

## 1. Visión general

CoopeDocs es una app web colaborativa con:
- **Frontend** React + TypeScript + Vite + Tailwind.
- **Backend API** Django + DRF (autoridad de negocio, permisos, persistencia metadata).
- **Servicio de colaboración** Node.js + Hocuspocus + Yjs (tiempo real).
- **Persistencia**: PostgreSQL/Neon en entornos reales; SQLite (`settings_e2e`) para pruebas locales/E2E.

## 2. Módulos principales

### Backend (`backend/apps/`)
- `accounts`: registro/login/logout/sesión/CSRF, usuario.
- `workspaces`: workspaces, membresías, roles, invitaciones.
- `documents`: colecciones, documentos, plantillas, proyección, importación, búsqueda, exportación, snapshots/restore, comentarios, storage.
- `activity`: eventos de actividad (incluye `success` booleano).
- `adminpanel`: endpoints staff para usuarios, logs, config, health.

### Frontend (`frontend/src/`)
- `features/auth`: login/registro/importación de documentos locales.
- `features/workspaces`: dashboard, invitaciones, búsqueda, papelera, actividad.
- `features/guest`: modo invitado/local (IndexedDB + Yjs).
- `features/collaboration`: editor cloud + herramientas (comentarios/snapshots/export).
- `features/admin`: panel de administración.
- `lib/`: API client, guest docs/import.

### Colaboración (`collaboration/`)
- Servidor Hocuspocus para sincronización Yjs.
- Integración con backend para auth/persistencia/restore (según configuración).

## 3. Flujos clave (actuales)

### 3.1 Invitado -> cuenta
1. Invitado crea documentos locales (IndexedDB/Yjs).
2. Al registrarse/iniciar sesión, puede importar documentos seleccionados.
3. Backend crea documento y guarda estado Yjs (`DocumentState`).

### 3.2 Edición colaborativa
1. Cliente autenticado solicita token de colaboración.
2. Se conecta al servicio Hocuspocus con documento/permiso válido.
3. Cambios Yjs se sincronizan en tiempo real.
4. Estado/proyección se persiste en backend (según flujo implementado).

### 3.3 Búsqueda avanzada
- Endpoint de búsqueda con filtros (`q`, colección, autor, fecha, categoría), orden y paginación.
- Frontend muestra resultados con highlight y "Cargar más".

### 3.4 Exportación
- Endpoint de exportación por documento (`md`, `html`, `txt`, `json`).
- PDF/DOCX pendiente.

### 3.5 Admin
- Endpoints `/api/v1/admin/*` (solo staff):
  - usuarios (listar/buscar/patch)
  - logs (filtros + CSV)
  - config
  - health

## 4. Seguridad y permisos (resumen)

- Django sessions + CSRF.
- Control de permisos por workspace/rol y permisos directos sobre documentos.
- Endpoints admin protegidos por `is_staff`.
- Actividad visible con reglas para evitar exposición de eventos administrativos sensibles a no-admin.

## 5. Estado de validación

- Validado localmente en esta sesión: backend suite e2e (SQLite), frontend lint/tsc/test/build, collaboration tests, Playwright 2/2.
- Pendiente: validación PostgreSQL/Neon real de cambios recientes y ampliación E2E.


## 7. Plantillas y campos tipados (Fase 2)

- `backend/apps/documents/templates_catalog.json` es la fuente �nica de metadata visible, campos tipados y seeds; backend (`templates.py`) y frontend (`templateCatalog.ts`, `templateSeed.ts`) consumen el mismo archivo.
- 26 plantillas; campos soportados: `text`, `textarea`, `number`, `date`, `boolean`, `select`, `tags`, `checklist` y `table` (persistidos en `Y.Map('fields')` y renderizados por `TemplateFields.tsx`).
- Exportaci�n estructurada (`export.py`): MD/HTML/TXT/JSON/PDF/DOCX/CSV con campos, tablas, ingredientes, pasos, atributos y relaciones.
- Editor: barra `EditorToolbar` con t�tulos, enlaces, listas, citas, c�digo y separador; guardado autom�stico de t�tulo con estado; compresi�n de im�genes/portadas en cliente.
- Plantillas de usuario: guardado local en el navegador desde Archivo ? Guardar como plantilla, con preview, favoritas y recientes.
- Validaci�n Fase 2: backend **136 tests**, frontend **10 tests**, Playwright E2E **11/11**.


## 8. Llegada y crecimiento (Fase 3)

- **Enlaces públicos:** `DocumentShareLink` (hash del token, vencimiento, revocación) + endpoints autenticados `/api/v1/documents/<id>/share-links/` y público `GET /api/v1/public/share/<token>/`; página `/s/:token/`.
- **Invitaciones por enlace:** `WorkspaceInviteLink` (rol, vencimiento, revocación, contador de aceptaciones) + endpoints `/api/v1/workspaces/<id>/invite-links/` y `/api/v1/workspaces/invite-link/<token>/`; página `/invite/:token/`.
- **Importación de archivos:** `POST /api/v1/documents/parse-file/` parsea MD/TXT/HTML/DOCX (con sanitización HTML); el frontend además parsea localmente MD/TXT/HTML/DOCX (mammoth) y PDF con texto (pdfjs-dist, hasta 10 MB y 100 páginas) y convierte HTML a estado Yjs (`@tiptap/y-tiptap`) para importar por el flujo existente. `.doc` legado no está soportado (error claro).
- **Export invitado:** el editor local descarga `.md`, `.html` y `.json` desde IndexedDB/Yjs.
- **PWA/SEO:** manifest con iconos/shortcuts, `scripts/generate-seo.mjs` genera páginas estáticas de plantillas, sitemap/robots y metadatos OG; build ejecuta la generación (usar `SITE_URL` real en Fase B).
- **Validación Fase 3:** backend **139 tests**, frontend **10 tests**, Playwright E2E **13/13**.


## 9. Pendientes Fase 3, auditoría y crecimiento (2026-12-29)

- **Enlaces públicos ampliados:** `DocumentShareLink` (`password_hash`, `allow_comments`), `PublicShareComment`, `CollectionShareLink`; endpoints públicos con throttle `public` (`/api/v1/public/share/<token>/`, `.../comments/`, `/api/v1/public/collection/<token>/`).
- **Notificaciones:** app `activity` (`Notification`, hooks en comentarios/menciones/invitaciones/miembros/permisos), endpoints `/api/v1/notifications/`.
- **Analítica:** `AnalyticsEvent` + `POST /api/v1/analytics/events/` (AllowAny, throttle público) y `GET /api/v1/admin/analytics/` (staff).
- **Cuentas:** `GET /api/v1/auth/export/` y `POST /api/v1/auth/account/delete/`; borrado de workspaces pasa por `workspaces.services.delete_workspace` (borra documentos antes por FK PROTECT de colecciones).
- **Comentarios anclados:** `CommentThread.anchor` acepta `{from,to,quote}` validado; menciones `@correo` resueltas solo contra miembros activos del workspace.
- **Presencia:** `CollabAccessResolveView` devuelve `name`/`avatarUrl` (solo usuarios activos) y el servidor de colaboración los inyecta al sanitizar awareness.
- **Colaboración endurecida:** auth interna antes de leer body, máximo 1 MB en endpoints internos (413), comparación `timingSafeEqual` en todas las rutas internas.
- **Seguridad configurable:** `DJANGO_SECURE_SSL_REDIRECT`, `DJANGO_HSTS_SECONDS`, `DJANGO_HSTS_INCLUDE_SUBDOMAINS`, `DJANGO_HSTS_PRELOAD`, `SECURE_PROXY_SSL_HEADER`.
- **PWA:** manifest con `share_target` POST (`/share-target` → `frontend/src/sw.ts` → IndexedDB → `/open-file?shared=1`, archivos en Android con accept `application/pdf`, `application/msword` y `application/octet-stream` además de texto/MD/HTML/DOCX, y texto/URL con `share_title/share_text/share_url`) y `file_handlers` (`/open-file`, cola `launchQueue`, **desktop-only** porque Android ignora `file_handlers` en PWAs; incluye `.pdf`). Parseo local TXT/MD/HTML/DOCX (mammoth)/PDF con texto (pdfjs-dist) para invitados y cuentas, con fallback al backend solo para DOCX. `.doc` legado muestra error claro pidiendo convertir a `.docx`.
- **i18n:** `frontend/src/lib/i18n.ts` (`useI18n`, `t`), diccionarios ES/EN/PT conservados para el futuro. El selector de idioma (`LanguagePicker`) fue retirado y la interfaz se fuerza a español hasta completar la traducción de todas las superficies.
- **Validación:** backend **151**, frontend **10**, collaboration **6**, Playwright **18/18**.
- **Roles en vivo:** `access-changed` envía `role-changed` con `userId` solo a las conexiones del usuario afectado; los usuarios en solo lectura no mutan el Y.Doc local (título/seeds) y la revalidación periódica notifica cambios de `readOnly`.

## Actualización 2026-12-29: editor, CSP y dominio

- **Editor (cloud e invitado):** `CloudEditor` y `GuestEditor` comparten `EditorToolbar` (selector de estilo y tamaño con `ToolbarMenu`, extensión `FontSize` en `frontend/src/lib/fontSize.ts`), `DocPaper` (hoja A4 visual con separadores y badge de página) y estilos de tipografía en `styles/index.css`. `CloudEditor` usa `DocumentDrawer` (rail de iconos + drawer lateral en escritorio, bottom sheet en móvil) y `DocumentTools` con pestaña controlada; `GuestEditor` reemplaza banners por acciones en la barra superior y menú Exportar.
- **Colaboración:** `FontSize` es un mark de Tiptap que serializa `style="font-size: ..."` dentro del árbol Yjs; sigue funcionando offline (IndexedDB) y con `CollaborationCaret`.
- **Frontend producción:** https://coopedocs.onrender.com, sitio estático con proxy `/api/*` al API, CSP enforce definida en `render.yaml` y CORS de S3 restringido a ese origen.
- **Base de datos:** Neon PostgreSQL con scale-to-zero de 5 min (Free) sin keep-alive; datos persistentes.
