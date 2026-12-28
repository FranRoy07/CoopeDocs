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
