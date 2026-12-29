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
- **Importación de archivos:** `POST /api/v1/documents/parse-file/` parsea MD/TXT/HTML/DOCX (con sanitización HTML) y el frontend convierte HTML a estado Yjs (`@tiptap/y-tiptap`) e importa por el flujo existente.
- **Export invitado:** el editor local descarga `.md`, `.html` y `.json` desde IndexedDB/Yjs.
- **PWA/SEO:** manifest con iconos/shortcuts, `scripts/generate-seo.mjs` genera páginas estáticas de plantillas, sitemap/robots y metadatos OG; build ejecuta la generación (usar `SITE_URL` real en Fase B).
- **Validación Fase 3:** backend **139 tests**, frontend **10 tests**, Playwright E2E **13/13**.
