# Coope Docs

Base técnica de **Coope Docs**, una plataforma web de documentos colaborativos con plantillas por propósito, edición en tiempo real y trabajo sin conexión.

> **Estado actual (2026-12-24):** Etapa 0 completada. Etapa 1 (Arquitectura y base) en curso y **bloqueada por las credenciales de Neon**. La base de backend, colaboración y frontend está implementada y verificada localmente; falta crear las ramas/rol de Neon, ejecutar migraciones y obtener `200` en readiness. No avanzar a la Etapa 2 hasta cerrar la Etapa 1. El detalle operativo está en [`docs/PROJECT_PROGRESS.md`](docs/PROJECT_PROGRESS.md).

## Estructura

```text
CoopeDocs/
├── backend/         Django 5.2 LTS + DRF; health checks y configuración Neon
├── collaboration/   Hocuspocus 4 + crossws sobre node:http; base sin auth/persistencia
├── frontend/        React 19 + TypeScript + Vite + Tailwind CSS 4; panel de estado base
├── docs/            ARCHITECTURE, COLLABORATION, DECISIONS, PROJECT_PROGRESS, TESTING, CHANGELOG
├── .env.example     Variables documentadas (sin secretos reales)
├── .gitignore
└── README.md
```

No existen todavía `shared/`, `infra/`, `scripts/` ni `docker-compose.yml`; Docker está postergado por decisión del usuario.

## Requisitos

- **Node.js 24 LTS** y npm (`v24.22.3` / npm `11.19.1` verificados con `OpenJS.NodeJS.24`; no usar el paquete genérico `OpenJS.NodeJS.LTS`, que instaló Node 26).
- **Python 3.12** (`3.12.3` verificado).
- Un proyecto **Neon PostgreSQL** en Ohio (`us-east-2`, decisión D-3) con ramas `dev` y `test` (pendiente de credenciales).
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
- En esta etapa no hay autenticación, persistencia ni proyección; son Etapas 2/4.

### Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

- Abrir `http://127.0.0.1:5173`. La página base consulta `GET /api/v1/health/` a través del proxy `/api` de Vite y muestra “API operativa” o “API no disponible” con botón “Reintentar”.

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
| Backend | `.\.venv\Scripts\python.exe -m pytest` | Health API y selección pooler/directa (11 pruebas) |
| Backend | `.\.venv\Scripts\python.exe manage.py check` | Chequeo del proyecto Django (no requiere base) |
| Colaboración | `npm run typecheck` | TypeScript estricto |
| Colaboración | `npm run lint` | ESLint |
| Colaboración | `npm test` | Health, 404 JSON y sincronización Yjs con providers reales (3 pruebas) |
| Colaboración | `npm run build` | Compilación a `dist/` |
| Frontend | `npm run typecheck` | TypeScript estricto |
| Frontend | `npm run lint` | ESLint |
| Frontend | `npm test` | Panel de estado: éxito, reintento y payload inesperado (3 pruebas) |
| Frontend | `npm run build` | TypeScript + build de producción Vite |

Resultados detallados y limitaciones en [`docs/TESTING.md`](docs/TESTING.md).

## Cierre pendiente de la Etapa 1 (Neon)

Para cerrar la Etapa 1 y desbloquear la Etapa 2:

1. Crear/disponer de un proyecto Neon en Ohio (`us-east-2`) con ramas `dev` y `test`.
2. Copiar al `.env` local las URLs pooler y directa de `dev` (y las de `test` cuando se usen pruebas).
3. Ejecutar `manage.py migrate` y verificar que la conexión directa funciona.
4. Crear el rol restringido `coopedocs_collab` sin permisos amplios; sus `GRANT` mínimos se definirán y probarán en las Etapas 2/4 junto con el esquema.
5. Arrancar el backend con `runserver`, comprobar `GET /api/v1/health/ready/` → `200` y registrar la evidencia en `docs/TESTING.md` y `docs/PROJECT_PROGRESS.md`.
6. Recién entonces marcar la Etapa 1 como completada. No implementar la Etapa 2 sin pedido explícito.

## Documentación

- [`ERS-CoopeDocs.md`](ERS-CoopeDocs.md): especificación de requisitos v2.1 (ignorada por Git).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): arquitectura, stack, estructura, riesgos y plan.
- [`docs/COLLABORATION.md`](docs/COLLABORATION.md): diseño completo de colaboración (mayormente Etapa 4).
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decisiones y ADR (ADR-014: entorno y versiones de Etapa 0/1).
- [`docs/PROJECT_PROGRESS.md`](docs/PROJECT_PROGRESS.md): estado operativo según ERS §0.2.
- [`docs/TESTING.md`](docs/TESTING.md): estrategia, comandos y resultados de pruebas.
- [`docs/CHANGELOG.md`](docs/CHANGELOG.md): registro de cambios reales.

El repositorio no está inicializado con Git por decisión del usuario.
