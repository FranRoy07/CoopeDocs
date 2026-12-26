# Coope Docs ? Arquitectura (estado actual)

> Actualizado: 2026-12-26. Este documento resume la arquitectura **actual implementada**. La especificaci?n funcional completa est? en `ERS-CoopeDocs.md`.

## 1. Visi?n general

CoopeDocs es una app web colaborativa con:
- **Frontend** React + TypeScript + Vite + Tailwind.
- **Backend API** Django + DRF (autoridad de negocio, permisos, persistencia metadata).
- **Servicio de colaboraci?n** Node.js + Hocuspocus + Yjs (tiempo real).
- **Persistencia**: PostgreSQL/Neon en entornos reales; SQLite (`settings_e2e`) para pruebas locales/E2E.

## 2. M?dulos principales

### Backend (`backend/apps/`)
- `accounts`: registro/login/logout/sesi?n/CSRF, usuario.
- `workspaces`: workspaces, membres?as, roles, invitaciones.
- `documents`: colecciones, documentos, plantillas, proyecci?n, importaci?n, b?squeda, exportaci?n, snapshots/restore, comentarios, storage.
- `activity`: eventos de actividad (incluye `success` booleano).
- `adminpanel`: endpoints staff para usuarios, logs, config, health.

### Frontend (`frontend/src/`)
- `features/auth`: login/registro/importaci?n de documentos locales.
- `features/workspaces`: dashboard, invitaciones, b?squeda, papelera, actividad.
- `features/guest`: modo invitado/local (IndexedDB + Yjs).
- `features/collaboration`: editor cloud + herramientas (comentarios/snapshots/export).
- `features/admin`: panel de administraci?n.
- `lib/`: API client, guest docs/import.

### Colaboraci?n (`collaboration/`)
- Servidor Hocuspocus para sincronizaci?n Yjs.
- Integraci?n con backend para auth/persistencia/restore (seg?n configuraci?n).

## 3. Flujos clave (actuales)

### 3.1 Invitado -> cuenta
1. Invitado crea documentos locales (IndexedDB/Yjs).
2. Al registrarse/iniciar sesi?n, puede importar documentos seleccionados.
3. Backend crea documento y guarda estado Yjs (`DocumentState`).

### 3.2 Edici?n colaborativa
1. Cliente autenticado solicita token de colaboraci?n.
2. Se conecta al servicio Hocuspocus con documento/permiso v?lido.
3. Cambios Yjs se sincronizan en tiempo real.
4. Estado/proyecci?n se persiste en backend (seg?n flujo implementado).

### 3.3 B?squeda avanzada
- Endpoint de b?squeda con filtros (`q`, colecci?n, autor, fecha, categor?a), orden y paginaci?n.
- Frontend muestra resultados con highlight y "Cargar m?s".

### 3.4 Exportaci?n
- Endpoint de exportaci?n por documento (`md`, `html`, `txt`, `json`).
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
- Actividad visible con reglas para evitar exposici?n de eventos administrativos sensibles a no-admin.

## 5. Estado de validaci?n

- Validado localmente en esta sesi?n: backend suite e2e (SQLite), frontend lint/tsc/test/build, collaboration tests, Playwright 2/2.
- Pendiente: validaci?n PostgreSQL/Neon real de cambios recientes y ampliaci?n E2E.
