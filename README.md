# Coope Docs

Base técnica de **Coope Docs**, una plataforma web de documentos colaborativos con plantillas por propósito, edición en tiempo real y trabajo sin conexión.

> **Estado actual:** Etapas 0–7 implementadas localmente. Las migraciones y las 83 pruebas PostgreSQL de Etapa 7 pasaron en la rama Neon schema-only `etapa-7-test`; se verificaron flujos E2E autenticados dirigidos y un correo SMTP de prueba llegó al inbox. Queda investigar por qué los tildes del correo aparecieron como `?`, completar la matriz amplia de pruebas y desplegar. El detalle está en [`docs/PROJECT_PROGRESS.md`](docs/PROJECT_PROGRESS.md).

## Estructura

```text
CoopeDocs/
├── backend/         Django 5.2 LTS + DRF; cuentas, workspaces, documentos y API
├── collaboration/   Hocuspocus 4 + crossws; JWT, persistencia Yjs, notificaciones y restore
├── frontend/        React 19 + TypeScript + Vite + Tailwind CSS 4; dashboard y editor
├── docs/            ARCHITECTURE, COLLABORATION, DECISIONS, PROJECT_PROGRESS, TESTING, CHANGELOG
├── .env.example     Variables documentadas (sin secretos reales)
├── .gitignore
└── README.md
```

No existen todavía `shared/`, `infra/`, `scripts/` ni `docker-compose.yml`; Docker está postergado por decisión del usuario.

## Funcionalidades implementadas localmente

- Cuentas, workspaces, membresías, roles, colecciones y documentos.
- Editor local/offline y colaboración en nube con persistencia Yjs.
- Invitaciones de workspace, comentarios e hilos, historial de snapshots, comparación y restauración con `content_epoch`.
- Interfaz de login, dashboard, respuesta a invitaciones, herramientas de documento y resolución de conflictos offline.
- La entrega real de invitaciones requiere configurar un proveedor SMTP; en desarrollo Django puede usar la consola.

## Requisitos

- **Node.js 24 LTS** y npm (`v24.22.3` / npm `11.19.1` verificados con `OpenJS.NodeJS.24`; no usar el paquete genérico `OpenJS.NodeJS.LTS`, que instaló Node 26).
- **Python 3.12** (`3.12.3` verificado).
- Un proyecto **Neon PostgreSQL** en Ohio (`us-east-2`, decisión D-3). Etapa 7 se validó en `etapa-7-test`, rama schema-only que no copia filas de producción (función Beta).
- No se requiere Docker para la Etapa 1.

## Configuración del entorno local

1. Crear el archivo local a partir del ejemplo si todavía no existe (está ignorado por Git):

   ```powershell
   Copy-Item .env.example .env
   ```

   Si `.env` ya existe, editarlo directamente sin volver a copiarlo.

2. Completar en `.env` como mínimo los valores de la Etapa 1:
   - `DJANGO_SECRET_KEY`: cadena larga y aleatoria para desarrollo.
   - `DATABASE_URL`: conexión **pooler** de la rama `dev` (host con `-pooler`), rol dueño de la rama (`neondb_owner` por defecto), con `sslmode=require`.
   - `DATABASE_URL_DIRECT`: conexión **directa** de la misma rama (sin `-pooler`); se usa en migraciones.
   - `COLLAB_HOST`, `COLLAB_PORT`, `COLLAB_MAX_PAYLOAD_BYTES`: opcionales; valores por defecto `127.0.0.1`, `1234`, `1048576`.

   Las demás variables de `.env.example` están previstas para etapas posteriores (JWT, C1–C4, S3, correo). No guardar secretos reales en Git ni compartirlos en el chat.

El backend carga `.env` de la raíz con `python-dotenv`; el servidor de colaboración lo carga con `loadEnvFile` si existe. El frontend no necesita variables para la Etapa 1: usa el proxy de Vite `/api` → `http://127.0.0.1:8000`.

`backend/config/settings.py` selecciona automáticamente `DATABASE_URL_DIRECT` para los comandos `migrate`, `makemigrations`, `showmigrations`, `sqlmigrate` y `dbshell`; el resto de comandos y la ejecución normal usan `DATABASE_URL` (pooler).

## Puesta en marcha

> Sin credenciales de Neon configuradas, Django no puede iniciarse con `runserver`: al arrancar comprueba las migraciones y necesita una base alcanzable. Las pruebas unitarias y el health liveness sí funcionan sin base.

### Backend (Django)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

- `manage.py migrate` usa la conexión directa (`DATABASE_URL_DIRECT`) y crea el esquema de Django.
- Endpoints:
  - `GET http://127.0.0.1:8000/api/v1/health/` → `200 {"status":"ok","service":"api"}` (no toca la base).
  - `GET http://127.0.0.1:8000/api/v1/health/ready/` → `200` si `SELECT 1` funciona; `503` si la base no está disponible.

### Colaboración (Hocuspocus)

```powershell
cd collaboration
npm install
npm run dev
```

- HTTP health: `GET http://127.0.0.1:1234/health/` → `200 {"status":"ok","service":"collaboration"}`.
- WebSocket: `ws://127.0.0.1:1234`.
- Compilado de producción: `npm run build` y luego `npm start`.
- Requiere configurar las variables JWT y el secreto interno descritos en `.env.example`; el servicio valida tokens, persiste Yjs y coordina restauraciones con Django.

### Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

- Abrir `http://127.0.0.1:5173`. La aplicación ofrece el modo invitado y, con backend configurado, login, workspaces, invitaciones, documentos colaborativos y sus comentarios/historial.

### Verificación rápida con `curl.exe`

```powershell
curl.exe -s -i http://127.0.0.1:8000/api/v1/health/
curl.exe -s -i http://127.0.0.1:8000/api/v1/health/ready/
curl.exe -s -i http://127.0.0.1:1234/health/
curl.exe -s -i http://127.0.0.1:5173/api/v1/health/
```

## Pruebas, lint y compilación

| Módulo | Comando | Qué verifica |
|---|---|---|
| Backend | `.\.venv\Scripts\ruff.exe check .` | Lint Python |
| Backend | `.\.venv\Scripts\ruff.exe format --check .` | Formato Python |
| Backend | `.\.venv\Scripts\python.exe -m pytest --ds=config.settings_e2e` | Suite backend con SQLite descartable (83 pruebas en la verificación local) |
| Backend | `.\.venv\Scripts\python.exe manage.py check --settings=config.settings_e2e` | Chequeo Django con configuración local de pruebas |
| Colaboración | `npm run typecheck` | TypeScript estricto |
| Colaboración | `npm run lint` | ESLint |
| Colaboración | `npm test` | Health, 404, sincronización Yjs y restauración C4 (4 pruebas) |
| Colaboración | `npm run build` | Compilación a `dist/` |
| Frontend | `npm run typecheck` | TypeScript estricto |
| Frontend | `npm run lint` | ESLint |
| Frontend | `npm test` | Pruebas RTL/Vitest del punto de entrada (4 pruebas) |
| Frontend | `npm run build` | TypeScript + build de producción Vite |

Resultados detallados y limitaciones en [`docs/TESTING.md`](docs/TESTING.md).

## Validaciones externas realizadas y pendientes

- La prueba Neon de Etapa 7 pasó en la rama schema-only `etapa-7-test`; no se copiaron datos ni se aplicaron cambios en producción. No cubre comportamiento con datos preexistentes.
- La prueba SMTP de Etapa 7 llegó al inbox; algunos caracteres acentuados se mostraron como `?`. La causa de codificación está pendiente de investigar; no reenviar correos sin autorización.
- Los E2E autenticados dirigidos de invitaciones, comentarios e historial/restauración pasaron localmente; quedan los escenarios amplios de concurrencia, seguridad y cambios offline.
- Desplegar a Render/Cloudflare solo con credenciales/dominios aprobados por el usuario. No se ha desplegado esta etapa.

## Documentación

- [`ERS-CoopeDocs.md`](ERS-CoopeDocs.md): especificación de requisitos v2.1 (ignorada por Git); es la fuente de requisitos, y el estado actual de las etapas está en `docs/PROJECT_PROGRESS.md`.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): arquitectura, stack, estructura, riesgos y plan.
- [`docs/COLLABORATION.md`](docs/COLLABORATION.md): diseño completo de colaboración (mayormente Etapa 4).
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decisiones y ADR (ADR-014: entorno y versiones de Etapa 0/1).
- [`docs/PROJECT_PROGRESS.md`](docs/PROJECT_PROGRESS.md): estado operativo según ERS §0.2.
- [`docs/TESTING.md`](docs/TESTING.md): estrategia, comandos y resultados de pruebas.
- [`docs/CHANGELOG.md`](docs/CHANGELOG.md): registro de cambios reales.

El repositorio no está inicializado con Git por decisión del usuario.
