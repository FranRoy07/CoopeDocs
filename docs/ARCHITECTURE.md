# Coope Docs — Arquitectura y análisis de partida

| Campo | Valor |
|---|---|
| Fecha | 2026-12-26 |
| Estado | Etapas 0–7 implementadas localmente; Etapa 7 validada con pruebas PostgreSQL en rama schema-only, E2E dirigidos locales y entrega de correo SMTP; matriz amplia y despliegue pendientes |
| Prompt | 23.1 (análisis), 23.2 (diseño colaborativo) y 23.3 (base de Etapa 0/1) |
| ERS de referencia | Versión 2.1 (23/12/2026) |
| Documentos relacionados | [COLLABORATION.md](COLLABORATION.md), [DECISIONS.md](DECISIONS.md), [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md), [CHANGELOG.md](CHANGELOG.md) |

Este documento resume el MVP, la arquitectura propuesta, las tecnologías y versiones a verificar, la estructura de carpetas, los riesgos, el plan de etapas y los puntos pendientes. El diseño detallado de colaboración (conexión, token, autorización, sincronización, persistencia, proyección, revocación, restauración y pruebas concurrentes) está en [COLLABORATION.md](COLLABORATION.md).

> **Nota de estado (2026-12-26):** Etapas 0–7 están implementadas localmente. Etapa 7 tiene migraciones y 83 pruebas PostgreSQL verificadas en la rama Neon schema-only `etapa-7-test`, E2E autenticados dirigidos locales y un correo SMTP recibido en el inbox. Algunos tildes del correo aparecieron como `?`; la causa está pendiente de investigar. No se ejecutó la matriz completa de concurrencia/seguridad ni se desplegó. La Etapa 1 se cerró con Neon el 2026-12-24. El avance operativo está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) y [TESTING.md](TESTING.md); no se inicializó Git ni se creó `docker-compose.yml`.

---

## 1. Estado del repositorio al iniciar el análisis

El repositorio contenía únicamente:

```text
CoopeDocs/
├── ERS-CoopeDocs.md        # ERS v2.1 (1128 líneas); ignorada por .gitignore
├── .gitignore              # ignora ERS-CoopeDocs.md y abrir_opencode.bat
└── abrir_opencode.bat      # lanzador local; no se modificó
```

No existían `docs/`, `package.json`, manifiestos de Python, carpetas de código, pruebas, configuración de despliegue ni repositorio Git. Al finalizar las sesiones 23.1/23.2 solo se agregó documentación en `docs/`. Tras 23.3 ya existen `frontend/`, `backend/`, `collaboration/`, `.env.example`, `README.md` y `docs/TESTING.md`; el estado actual está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

### 1.1 Entorno local observado (actualizado tras 23.3)

| Elemento | Resultado | Implicación |
|---|---|---|
| Sistema / shell | Windows, PowerShell 5.1 | Comandos de documentación con PowerShell; no hay `rg` |
| Node.js | 24.22.3 LTS (instalado con `OpenJS.NodeJS.24`; antes 22.14.0) | Alineado con la ERS; Hocuspocus 4 exige `node >= 22` |
| npm | 11.19.1 | Disponible; pnpm no está instalado y no es requisito de la ERS |
| Python | 3.12.3 | Base de Django 5.2 LTS; entorno virtual en `backend/.venv` |
| Git | 2.52.0 | Disponible; el repositorio no está inicializado por decisión del usuario |
| Docker | No instalado; postergado por decisión del usuario | Sin PostgreSQL local por contenedor ni `docker-compose.yml` en Etapa 1 |
| psql / pg_dump / pg_restore | No instalados | No se pueden probar migraciones, administración ni volcados locales con herramientas CLI |
| PostgreSQL local | `postgres.exe` escuchando en `127.0.0.1:5432` sin SSL y sin credenciales conocidas | No configurado para la app (exige SSL); la estrategia es Neon |
| Variables de entorno | `.env.example` y `.env` local (copia con placeholders); sin credenciales Neon/S3 | `.env` está ignorado por Git; la verificación Neon está pendiente |
| Conectividad | Registros npm/PyPI y documentación oficial accesibles | Permitió verificar versiones y comportamiento de bibliotecas (ver [COLLABORATION.md](COLLABORATION.md), sección 16) |

---

## 2. Resumen del MVP

Coope Docs es una aplicación web de documentos colaborativos que adapta la experiencia al propósito del contenido. La capacidad central es la colaboración en tiempo real, segura y persistente; el diferencial son las plantillas, temas, layouts y componentes especializados. El principio rector es que el contenido confirmado como "Guardado" esté realmente en Neon.

### 2.1 Incluido en el MVP [MVP]

| Área | Alcance del MVP | Requisitos |
|---|---|---|
| Invitado | Crear, editar, listar y borrar documentos de texto enriquecido sin cuenta y sin conexión. Solo en ese navegador; vista previa de plantillas; sin compartir, colaboración, imágenes ni diseño. | RF-029 |
| Importación de invitado | Al registrarse o iniciar sesión, elegir documentos locales para importar. Idempotente; la copia local no se borra hasta confirmación del servidor; lo no importado permanece en el espacio de invitado. | RF-030 |
| Cuentas | Registro con correo y contraseña, inicio y cierre de sesión, rutas privadas y sesión invalidable. Perfil y verificación de correo pasan a V1. | RF-001, RF-002 |
| Workspaces y miembros | Crear varios workspaces aislados; agregar por correo a usuarios ya registrados, asignar rol, listar y revocar miembros. Invitaciones por correo en V1. | RF-004, RF-005 |
| Permisos y compartición | Roles Owner, Editor, Commenter y Viewer. El rol de workspace es la base; un permiso directo sobre un documento puede ampliar el acceso (S-3). Sin permiso no se entra a la sala WebSocket; revocar impide nuevas conexiones y corta o degrada las activas. | RF-011 |
| Documentos | Crear dentro de una colección con UUID (generable por el cliente), metadatos y contenido colaborativo. Estructura inicial creada una sola vez. Listar accesibles y recientes; búsqueda por título, orden, filtros por colección/categoría/autor y paginación. | RF-006, RF-007 |
| Editor | Tiptap 3 con párrafos, encabezados 1–3, negrita, cursiva, subrayado, tachado, listas, citas, enlaces, código, separadores, saltos de línea, deshacer/rehacer y atajos. | RF-008 |
| Colaboración | Edición simultánea con Yjs, sin reemplazar el documento completo al escribir, tolerante a actualizaciones duplicadas o desordenadas; presencia, cursores, selección y campo activo; guardado automático con confirmación de Neon; reconexión y PWA offline. | RF-009, RF-010, RF-014, RF-015 |
| Offline | Editar documentos ya abiertos y crear Documentos libres sin conexión; persistencia local con `y-indexeddb`; service worker para la aplicación; sincronización al recuperar la conexión. Crear recetas o fichas offline, marcar colecciones offline y cola de imágenes pasan a V1. | RF-015 |
| Plantillas y diseño | Plantillas Documento libre y Cocina (Receta) (S-1); colección "General" por defecto; temas y layouts compatibles con cambio inmediato sin tocar el contenido; configuración por colección (S-2). | RF-021, RF-022, RF-023 |
| Contenido estructurado | Receta con título, descripción enriquecida, portada, porciones, tiempos, categorías, ingredientes y pasos. Listas reordenables con UUID e índice fraccional; validación sin romper la sincronización. | RF-024 |
| Vistas especializadas | Galería de recetas, filtro por categoría, vista de lectura y ajuste local de porciones sin modificar la receta. | RF-025 |
| Imágenes | Una portada por receta; JPEG, PNG o WebP hasta 5 MB (S-4); tipo real y tamaño validados; sin SVG; subida con URL prefirmada a S3 compatible; lectura con permiso; texto alternativo editable. | RF-028 |

La definición operativa del MVP está en la ERS sección 2.1 y en las etapas 0–6 de la sección 19. La ERS prioriza la colaboración real, segura y persistente por encima de la interfaz.

### 2.2 Después del MVP

| Versión | Incluye |
|---|---|
| [V1] | Perfil y verificación de correo; invitaciones por correo; comentarios e hilos con anclajes; historial de versiones, snapshots, comparación y restauración; creación offline de recetas y fichas, colecciones marcadas offline y cola de imágenes; diseñador visual de componentes; wiki de videojuegos con fichas y relaciones; papelera, actividad reciente, búsqueda de contenido; más temas y modo oscuro. |
| [FUTURO] | Exportación HTML/Markdown/PDF/DOCX; notificaciones y menciones; enlaces públicos revocables; plantillas creadas por usuarios y galería pública; grupos; offline de todo el workspace; arrastrar y soltar libre. |
| Fuera de alcance | Compatibilidad completa con Word, hojas de cálculo, presentaciones, videollamadas, chat grupal, apps móviles nativas, firma digital legal, OCR, conversión perfecta DOCX/PDF, almacenamiento distribuido propio, CRDT propio, ejecución de HTML/CSS/JS de usuarios en plantillas. |

---

## 3. Arquitectura propuesta

### 3.1 Vista lógica

```mermaid
flowchart LR
    subgraph NAV["Navegador (no confiable)"]
        UI["React 19 + TypeScript + Tiptap 3"]
        YD["Y.Doc + Yjs"]
        IDB["IndexedDB (y-indexeddb)"]
        PR["Hocuspocus Provider 4"]
        UI <--> YD
        YD <--> IDB
        YD <--> PR
    end

    subgraph SERV["Servicios (confiables)"]
        API["Django 5.2 LTS + DRF<br/>sesiones, permisos, metadatos,<br/>diseño, tokens"]
        COL["Hocuspocus 4 (Node.js)<br/>sync, awareness, auth de sala,<br/>persistencia, proyección"]
    end

    DB[("Neon PostgreSQL")]
    S3[("Almacenamiento S3")]

    UI <-->|"HTTPS /api/v1 (cookie + CSRF)"| API
    PR <-->|"WSS (JWT en el handshake)"| COL
    API <-->|"HTTPS interno + secreto (C1-C4)"| COL
    API -->|"pooler (PgBouncer)"| DB
    COL -->|"pooler, rol restringido"| DB
    API -->|"URLs prefirmadas"| S3
```

El detalle de conexión, frontera de confianza y diagramas de secuencia está en [COLLABORATION.md](COLLABORATION.md), secciones 2, 3 y 12.

### 3.2 Componentes y responsabilidades

| Componente | Responsabilidad | Límites |
|---|---|---|
| Frontend React + TypeScript (PWA) | Editar con Tiptap 3 sobre un Y.Doc local; persistir en IndexedDB; mostrar presencia, cursores y estados de conexión/guardado; solicitar tokens a Django; abrir el provider WSS; cachear solo el shell de la aplicación. | No es autoridad de permisos; no guarda tokens en `localStorage` ni en IndexedDB; las listas offline viven en un índice local propio. |
| Django REST API (Django 5.2 LTS + DRF) | Autoridad sobre cuentas, sesiones, workspaces, membresías, roles, permisos, colecciones, configuración visual, metadatos, tokens de colaboración, imágenes (URLs prefirmadas), comentarios/versiones [V1], actividad, búsqueda y auditoría. Dueño del esquema completo y de todas las migraciones. | No escribe contenido estructurado por REST; el contenido vive en el Y.Doc. No usa Django Channels para colaboración. |
| Hocuspocus 4 (Node.js + TypeScript) | Aceptar conexiones autenticadas; autorizar cada sala con JWT + consulta a Django; sincronizar Yjs y gestionar awareness; cargar/inicializar y persistir el estado binario; generar la proyección; ejecutar restauraciones y desconexiones pedidas por Django. | No duplica reglas de negocio; solo tiene clave pública de firma, secreto de servicio interno y rol restringido de base de datos. Una sola instancia (RNF-005). |
| Neon PostgreSQL | Almacenar metadatos, estado binario de documentos, proyección y snapshots [V1]; ramas separadas por entorno. | Solo accesible desde los servidores; el navegador nunca se conecta. Límites del plan Free condicionan el diseño (sin sondeos, transacciones cortas). |
| Almacenamiento S3 compatible | Guardar imágenes (portadas) fuera de PostgreSQL. | La ERS prefiere Neon Object Storage (compatible con S3) detrás de una interfaz propia para poder cambiar de proveedor; elección definitiva D-4. |
| Service worker (`vite-plugin-pwa`) | Cachear la aplicación (shell y assets estáticos) para abrir sin conexión. | No cachea respuestas privadas de la API. |

### 3.3 Fuentes de verdad

| Dato | Fuente de verdad | Notas |
|---|---|---|
| Título, cuerpo, campos, ingredientes, pasos, categorías, atributos y relaciones | Y.Doc del documento (persistido en `DocumentState.yjs_state`) | El contenido estructurado y el texto comparten el mismo Y.Doc. `Document.title` es proyección, no se edita por REST. |
| Permisos, colección, estado del documento, workspace, membresías | Neon vía Django | Django resuelve el rol efectivo; Hocuspocus lo consulta en `onAuthenticate` y en cada revalidación. |
| Plantilla, tema, layout, componentes de la colección | Neon vía Django; definiciones versionadas en el repositorio | En MVP y V1 las plantillas/temas/layouts no son tablas: son manifiestos versionados en el repositorio; la colección los referencia por clave y versión. |
| Comentarios [V1] | Neon vía Django | Un Commenter opera sin escritura en el Y.Doc. |
| Presencia, cursor, selección, campo activo | Awareness de Yjs | Efímero; no se persiste en Neon ni en la proyección. La identidad la fija el servidor. |
| Galería, filtros, búsqueda, título para listados, texto plano | `DocumentProjection` (derivada) | Reconstruible desde el estado Yjs; un solo sentido Y.Doc → proyección; nunca se escribe de vuelta. |
| Copia local de edición y cambios offline | IndexedDB del navegador | Base local por usuario (y una para invitado). Es la única copia de cambios aún no sincronizados; no sustituye la fuente de verdad del servidor. |
| Imágenes | S3 compatible; metadatos (`Asset`) en Neon | Nunca se guardan binarios de imagen en PostgreSQL. |

### 3.4 Reglas estructurales

1. Una sala por documento lógico; el nombre de la sala es el UUID del documento y no es un secreto. La autorización depende de la identidad y del permiso vigente.
2. Una sola instancia de Hocuspocus y sin Redis en el MVP; sin microservicios adicionales (RNF-005, ERS 8.6).
3. Todas las migraciones y el DDL son de Django. Hocuspocus escribe únicamente mediante un rol restringido.
4. El contenido estructurado no se edita por REST; la proyección es de un solo sentido y se actualiza en la misma transacción que el estado Yjs.
5. "Sincronizado" (el servidor recibió el cambio) no es "Guardado" (confirmado en Neon). El estado "Guardado en la nube" requiere una marca de persistencia que cubra el vector de estado local.
6. Los tokens de colaboración son de corta vida y se solicitan en cada apertura y reconexión; nunca se guardan en `localStorage`.
7. Los secretos viven solo en variables de entorno; nunca en el repositorio ni en el navegador.
8. Los detalles de cada regla están en [COLLABORATION.md](COLLABORATION.md); las decisiones en [DECISIONS.md](DECISIONS.md).

---

## 4. Tecnologías, dependencias y versiones a verificar

### 4.1 Stack fijado por la ERS

| Capa | Tecnologías exigidas por la ERS 8.3 |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod |
| Editor y colaboración | Tiptap 3, Yjs, extensiones Collaboration y CollaborationCaret, Hocuspocus Provider 4 |
| Offline | `y-indexeddb`; service worker con `vite-plugin-pwa` (Workbox) |
| API | Python, Django 5.2 LTS, Django REST Framework, drf-spectacular, psycopg 3 |
| Servidor colaborativo | Node.js 24 LTS (Hocuspocus 4 exige 22 o superior), TypeScript, Hocuspocus Server 4 |
| Datos | Neon PostgreSQL; almacenamiento S3 compatible |
| Calidad | pytest, pytest-django, Ruff, Vitest, React Testing Library, Playwright |

La ERS indica fijar las versiones exactas en la Etapa 0 y verificar compatibilidad. Django 6.2 LTS está previsto para abril de 2027; evaluar la actualización entonces.

### 4.2 Versiones fijadas (verificadas el 2026-12-24)

Las versiones de la base de Etapa 1 se instalaron con npm/pip y se verificaron con typecheck, lint, pruebas y build (resultados en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) y [TESTING.md](TESTING.md)). «Instalada» indica que ya está en el proyecto; «planificada» queda fijada para su etapa y no se instala todavía.

| Componente | Versión fijada | Estado / observaciones |
|---|---|---|
| Node.js | 24.22.3 LTS | Instalada con `OpenJS.NodeJS.24` (winget); reemplaza a Node 22.14.0; npm 11.19.1 |
| Python | 3.12.3 | Instalada; entorno virtual y `pip` |
| `Django` | 5.2.20 | Instalada; última 5.2 LTS consultada (existe 6.1.4, pero la ERS fija 5.2 LTS) |
| `djangorestframework` | 3.18.3 | Instalada |
| `psycopg[binary]` | 3.3.11 | Instalada |
| `django-cors-headers` | 4.9.0 | Instalada para CORS configurable por entorno |
| `python-dotenv` | 1.2.4 | Instalada para cargar `.env` local |
| `dj-database-url` | 3.2.0 | Instalada para configurar `DATABASE_URL` |
| `drf-spectacular` | 0.30.0 | Planificada para Etapa 2 (endpoints de API) |
| `pytest` / `pytest-django` / `ruff` | 9.2.0 / 4.14.0 / 0.17.8 | Instaladas como dependencias de desarrollo |
| `react` / `react-dom` | 19.3.1 | Instalada |
| `vite` / `@vitejs/plugin-react` | 8.4.5 / 6.4.0 | Instalada; `plugin-react` declara peer `vite ^8.0.0` |
| `typescript` | 6.0.3 | Instalada; se descartó la candidata 7.1.2 porque `typescript-eslint@8.77.0` declara peer `>=4.8.4 <6.1.0` |
| `tailwindcss` / `@tailwindcss/vite` | 4.3.5 | Instalada; el plugin declara peer `vite ^5.2 || ^6 || ^7 || ^8` |
| `eslint` / `@eslint/js` | 10.17.0 / 10.0.1 | Instaladas; `typescript-eslint`, plugins de React y `globals` 17.15.1 |
| `typescript-eslint` / `eslint-plugin-react-hooks` / `eslint-plugin-react-refresh` | 8.77.0 / 7.1.1 / 0.5.8 | Instaladas; peers de ESLint `^10` |
| `vitest` | 5.1.2 | Instalada; engine Node `^22.12 || ^24 || >=26` |
| `@testing-library/react` / `dom` / `jest-dom` / `jsdom` | 16.3.3 / 10.4.2 / 8.0.0 / 31.3.0 | Instaladas; peers compatibles entre sí y con Vitest 5 |
| `@types/react` / `@types/react-dom` / `@types/node` | 19.3.4 / 19.3.0 / 24.19.5 | Instaladas; `@types/node` 24 alineada a Node 24 LTS |
| `@hocuspocus/server` / `@hocuspocus/provider` | 4.11.0 | Instaladas; peers `yjs ^13.6.8`, `y-protocols ^1.0.6`; engine Node `>=22` |
| `crossws` | 0.4.17 | Instalada; Hocuspocus declara dependencia `^0.4.16` |
| `yjs` / `y-protocols` | 13.6.33 / 1.0.7 | Instaladas; satisfacen peers de Hocuspocus |
| `tsx` | 4.23.16 | Instalada como herramienta de desarrollo del servidor colaborativo |
| `react-router-dom` | 7.18.8 | Planificada para Etapa 2/3 |
| `@tanstack/react-query` / `react-hook-form` / `zod` | 5.108.9 / 7.94.0 / 4.6.7 | Planificadas para Etapas 2–3 |
| `@tiptap/core`, `react`, `starter-kit`, `extension-collaboration`, `extension-collaboration-caret` | 3.35.3 | Planificadas para Etapa 3; misma versión en todas las extensiones |
| `@tiptap/y-tiptap` | 3.3.3 | Planificada; satisface peer `^3.0.7` de Collaboration |
| `y-indexeddb` / `vite-plugin-pwa` | 9.0.12 / 2.0.0 | Planificadas para Etapa 3 |

**Pendiente de fijar al incorporarse:** versión exacta de Playwright (Etapa 6), Workbox transitivo de `vite-plugin-pwa` (Etapa 3), bibliotecas JWT EdDSA/RS256 para Django y Node (Etapa 2/4) y herramientas auxiliares no usadas aún. No se instalan dependencias de etapas futuras en la base. La lista de fuentes oficiales y versiones consultadas está en [COLLABORATION.md](COLLABORATION.md), sección 16; la decisión de versiones está en [DECISIONS.md](DECISIONS.md), ADR-014.

### 4.3 Dependencias previstas y justificación

| Grupo | Dependencias | Para qué |
|---|---|---|
| Núcleo frontend | `react`, `react-dom`, `typescript`, `vite`, `tailwindcss`, `react-router-dom`, `@tanstack/react-query`, `react-hook-form`, `zod` | Interfaz, rutas, datos del servidor, formularios y validación. |
| Editor y colaboración | `@tiptap/*` (core, react, starter-kit, collaboration, collaboration-caret), `yjs`, `@hocuspocus/provider`, `y-protocols` (según peer), `y-indexeddb` | Edición enriquecida, CRDT, sincronización, presencia y persistencia local. |
| PWA | `vite-plugin-pwa` (Workbox) | Shell offline y service worker. |
| Backend | `Django`, `djangorestframework`, `psycopg`, `drf-spectacular` | API, ORM, OpenAPI y conexión a Neon. |
| Colaboración | `@hocuspocus/server`, `yjs`, `y-protocols`, TypeScript/Node; `zod` (o equivalente) para validar la proyección | Servidor colaborativo y proyección. |
| Calidad | `pytest`, `pytest-django`, `ruff`, `vitest`, `@testing-library/react`, `playwright` | Pruebas y lint. |
| JWT | Biblioteca de firma/verificación asimétrica a decidir en Etapa 2/4 | Emitir en Django y verificar en Hocuspocus sin compartir clave privada. No se propone una dependencia concreta hasta verificar compatibilidad con EdDSA/RS256. |

La ERS exige justificar cada dependencia nueva (0.1.6); esta tabla es una previsión de planificación. La base instalada en Etapa 1 solo incorpora las dependencias de su alcance; no se instalaron las planificadas para etapas futuras.

### 4.4 Compatibilidad verificada y pendientes

- **Node.js 24 LTS:** instalado Node 24.22.3 (antes 22.14.0). Vite 8.4.5 y `@vitejs/plugin-react` 6.4.0 piden `^20.19 || >=22.12`; Vitest 5.1.2 pide `^22.12 || ^24 || >=26`; Hocuspocus 4.11.0 pide `>=22`. Todo compatible con Node 24.22.3.
- **TypeScript:** se fija 6.0.3 y no 7.1.2 porque `typescript-eslint@8.77.0` declara peer `>=4.8.4 <6.1.0`; se validó con typecheck y lint en Etapa 1.
- **Hocuspocus:** 4.11.0 con `yjs` 13.6.33, `y-protocols` 1.0.7 y `crossws` 0.4.17 satisface todos los peers declarados.
- **Tailwind 4:** `@tailwindcss/vite` 4.3.5 acepta Vite 8; el CSS usa el plugin oficial, sin PostCSS manual.
- **Tiptap/Yjs [Etapa 3+]:** la matriz planificada (Tiptap 3.35.3, `@tiptap/y-tiptap` 3.3.3, Yjs 13.6.33, provider 4.11.0) satisface los peers consultados; la compatibilidad de `enableContentCheck` y CollaborationCaret se valida en Etapa 4.
- **Neon [pendiente]:** versión mayor de PostgreSQL y extensiones se confirman cuando existan credenciales; `psycopg 3.3.11` soporta PostgreSQL moderno.
- **JWT [Etapa 2/4]:** bibliotecas de firma/verificación EdDSA/RS256 a elegir y fijar; requisitos: validar `kid`, `aud`, `exp` y rechazar `alg: none`.
- **Lockfiles:** existen `frontend/package-lock.json` y `collaboration/package-lock.json`; los requisitos Python usan versiones con `==` en `backend/requirements.txt` y `requirements-dev.txt`. Cualquier cambio de versión se registra en DECISIONS/CHANGELOG.

---

## 5. Colaboración, persistencia y seguridad (resumen del diseño 23.2)

El detalle completo, con fuentes oficiales, diagramas de secuencia, contrato interno, matriz de fallos y escenarios de prueba, está en [COLLABORATION.md](COLLABORATION.md). Aquí solo se resume lo necesario para leer la arquitectura.

### 5.1 Conexión y token

- El cliente obtiene un JWT con `POST /api/v1/documents/{id}/collab-token/` (cookie de sesión + CSRF), declarando su `contentSchemaVersion`.
- El JWT propuesto usa `EdDSA` (alternativa `RS256`), cabecera con `kid`, `aud = coope-docs-collab`, `sub` (usuario), `documentId`, rol efectivo, `readOnly`, `epoch`, `schemaVersion`, `iat`, `exp` y `jti`. TTL propuesto: 120 s (rango ERS 60–300 s).
- El provider envía el token en el handshake WebSocket; nunca va en la URL ni se guarda en `localStorage`. En cada reconexión pide un token nuevo.
- Hocuspocus verifica la firma localmente con la clave pública, exige `documentId === sala` y confirma el acceso vigente con Django mediante el contrato interno C1. Si C1 no responde tras reintentos, falla cerrado.
- El servidor fija `connection.readOnly = true` para Viewer y Commenter, y también cuando el esquema del cliente no coincide con el del documento.

### 5.2 Autorización y revocación

- Django es la única autoridad sobre roles y permisos; resuelve el rol efectivo (workspace + permiso directo) y lo devuelve en C1.
- Cambios de permiso, miembro, documento o sesión se notifican a Hocuspocus después del commit mediante C2/C3 (best-effort con reintentos).
- Como respaldo, Hocuspocus revalida permisos cada 30 s (propuesto) **solo mientras haya conexiones activas**; sin conexiones no hay temporizador ni consultas (RNF-010).
- Códigos de cierre previstos: `4401 Unauthorized` (token/sesión), `4403 Forbidden` (permiso revocado; el cliente no reintenta en bucle), `4205 ResetConnection` (recargar tras restauración), `4408 ConnectionTimeout` y `1009 MessageTooBig`.
- Con acceso revocado y cambios offline, la copia local queda en solo lectura sin subir hasta que la persona la descarte (D-8).

### 5.3 Sincronización y presencia

- El protocolo es el de Yjs/Hocuspocus; no se implementa un protocolo propio. Las actualizaciones de Yjs son conmutativas, asociativas e idempotentes, lo que cubre duplicados y desorden.
- Forma del Y.Doc (ERS 9.2, sin cambios): `meta` (templateId, contentSchemaVersion), `title` (Y.Text), `body` (Y.XmlFragment), `fields` (Y.Map), `categories` (Y.Map), `ingredients` (Y.Map por UUID), `steps` (Y.Map por UUID con `body` Y.XmlFragment y `order`).
- El editor principal usa `Collaboration(document, field: 'body')`; cada paso usa un fragmento propio con `Collaboration(fragment)`; el título y los campos estructurados se enlazan directamente a tipos Yjs con `transact` y origen local.
- Se desactiva el historial propio de Tiptap (`StarterKit.configure({ undoRedo: false })`) y se usa el de Collaboration / `Y.UndoManager` limitado a cambios propios.
- Awareness es efímero y no se persiste. `beforeHandleAwareness` reemplaza la identidad del usuario por la verificada por el servidor y sanea cursor, selección y campo activo. Viewer/Commenter también publican presencia aunque tengan `readOnly`.
- Desajuste de esquema: el cliente monta Tiptap con `enableContentCheck: true` y maneja `contentError` pasando a solo lectura sin enviar cambios; Django emite el token con `readOnly: true` si `contentSchemaVersion` no coincide.

### 5.4 Persistencia, proyección y "Guardado"

- `onLoadDocument` devuelve el `yjs_state` almacenado (o inicializa una sola vez si el documento nace en línea, según `Document.origin`). Si no hay estado y el documento es `origin = client`, devuelve un documento vacío.
- `onStoreDocument` se ejecuta con debounce (2000 ms; máximo 10000 ms) y, si falla, Hocuspocus mantiene el documento en memoria y reintenta.
- Una única transacción SQL actualiza `DocumentState` (estado binario, `revision`, `updated_at`), `DocumentProjection` (JSONB, texto plano, categorías, `source_revision`) y `Document.title`/`Document.updated_at`. Un mutex por documento evita guardados simultáneos en el proceso.
- La proyección se valida y sanea; los datos inválidos se ignoran o acotan sin impedir el guardado del estado Yjs. Se puede reconstruir desde `yjs_state`.
- Tras el COMMIT, Hocuspocus envía a las conexiones el mensaje stateless `persisted { revision, epoch, stateVector }`. El cliente compara el vector persistido con `Y.encodeStateVector(ydoc)` y solo muestra "Guardado en la nube" cuando cubre todos sus cambios locales. "Sincronizado" no equivale a "Guardado".
- Si falla la persistencia se emite `persist-error` (con límite de frecuencia); el cliente muestra "error de persistencia", conserva los cambios en IndexedDB y nunca muestra "Guardado".

### 5.5 Contrato interno Django–Hocuspocus

Todas las llamadas internas usan HTTPS, `Authorization: Bearer <INTERNAL_SERVICE_SECRET>` (secreto distinto de las claves JWT y de `DJANGO_SECRET_KEY`), `X-Request-Id`, prefijo `/internal/v1/` y errores `{ "error": { "code", "message" } }`. Los endpoints internos de Hocuspocus no se publican a través del proxy del frontend.

| ID | Dirección | Ruta propuesta | Uso |
|---|---|---|---|
| C1 | Hocuspocus → Django | `POST /internal/v1/collab/access/resolve` | Resolver acceso vigente y `readOnly` en `onAuthenticate` y en la revalidación periódica. |
| C2 | Django → Hocuspocus | `POST /internal/v1/documents/{documentId}/access-changed` | Permisos, rol, miembro o estado del documento cambiaron. |
| C3 | Django → Hocuspocus | `POST /internal/v1/users/{userId}/access-changed` | Cierre de sesión o desactivación de cuenta; cierra conexiones del usuario con 4401. |
| C4 [V1] | Django → Hocuspocus | `POST /internal/v1/documents/{documentId}/restore` | Restaurar un snapshot reemplazando el contenido y aumentando `content_epoch`. |

Las mutaciones llevan `eventId` para idempotencia. Reintentos propuestos: 3 intentos con retroceso 200/500/1000 ms y jitter ante error de red, timeout o 5xx (sin reintento ante 4xx salvo 429). Este contrato es una propuesta de diseño; se implementa y prueba en las etapas 4 y 7.

### 5.6 Restauración y `content_epoch` [V1]

- Aplicar un update antiguo de Yjs sobre el estado actual no revierte nada; restaurar es **reemplazar** el contenido.
- Flujo: autorización Owner en Django → C4 → lock por documento y `readOnly` temporal → snapshot pre-restauración → reemplazo del contenido mediante `openDirectConnection(...).transact(...)` desde un Y.Doc temporal → persistir con `content_epoch + 1` → difundir `restored` y cerrar con `ResetConnection` (4205).
- Un cliente con `content_epoch` anterior no fusiona automáticamente sus cambios locales al reconectar: puede guardarlos como copia en un documento nuevo o descartarlos y recargar del servidor.

### 5.7 Modelo de datos y roles de base de datos

Entidades de la ERS 11.1: `User`, `Workspace`, `WorkspaceMembership`, `Collection`, `Document`, `DocumentPermission`, `DocumentState`, `DocumentProjection`, `Asset`; [V1] `WorkspaceInvitation`, `DocumentSnapshot`, `CommentThread`, `Comment`, `CommentAnchor`, `ContentRelation`, `ActivityEvent`; [FUTURO] `Notification`, `ShareLink`, `Folder`, `CustomTemplate`. Las plantillas, temas y layouts del MVP/V1 son archivos versionados en el repositorio. El esquema físico y los nombres de tablas/columnas se fijan en la Etapa 2.

| Rol | Uso | Permisos |
|---|---|---|
| Rol de Django | API en ejecución (pooler) y migraciones/`pg_dump` (conexión directa) | Dueño del esquema; DML completo; DDL solo en migraciones. |
| Rol de Hocuspocus (`COLLAB_DATABASE_URL`, pooler) | Servidor colaborativo | `SELECT` mínimo sobre metadatos necesarios; `INSERT`/`UPDATE` en `DocumentState` y `DocumentProjection`; `UPDATE` a nivel de columna de `Document.title` y `Document.updated_at`; en V1 `SELECT`/`INSERT` en `DocumentSnapshot`. Sin `DELETE`, sin DDL, sin acceso a usuarios, contraseñas, sesiones, comentarios ni actividad. |

El permiso de actualizar `Document.title` y `Document.updated_at` es un matiz de implementación necesario para mantener la proyección en la misma transacción que el estado Yjs (ERS 8.5); los `GRANT` concretos se definirán y probarán con migraciones propias.

---

## 6. Estructura real y carpetas previstas

La ERS 20 sugiere esta estructura. Tras la Etapa 1 ya existen `frontend/`, `backend/`, `collaboration/` y `docs/` con módulos reales; las carpetas de etapas futuras se crean al necesitarse, sin módulos vacíos.

```text
coope-docs/
├── frontend/src/
│   ├── App.tsx  main.tsx  App.test.tsx  styles/
│   └── (previstas) app/ components/ hooks/ lib/ services/ types/ features/ templates/
├── backend/
│   ├── config/  tests/  manage.py  requirements*.txt  pyproject.toml
│   └── (previstas) apps/  # accounts, workspaces, collections, documents, ...
├── collaboration/
│   ├── src/        # app.ts, server.ts
│   └── tests/
├── docs/
├── .env.example  .gitignore  README.md
```

| Carpeta / archivo | Propósito previsto | Estado actual (23.3) |
|---|---|---|
| `frontend/src/app`, `components`, `hooks`, `lib`, `services`, `types`, `styles` | Base de la SPA React, utilidades y estilos. | Solo `styles/` creado con la base; el resto se crea al necesitarse (Etapas 2–3). |
| `frontend/src/features/*` | Módulos por dominio; `editor`, `collaboration` y `templates` son críticos para el MVP. | Previstas para Etapas 2–5. |
| `backend/config`, `backend/apps/*` | Configuración Django, apps por dominio, migraciones y API DRF. | `config/`, `manage.py`, `tests/` creados; `apps/` se crea en Etapa 2. |
| `collaboration/src/*` | Servidor Hocuspocus: auth, persistencia, proyección, observabilidad. | Esqueleto base en `src/app.ts` y `src/server.ts`; auth/persistencia/proyección en Etapa 4. |
| `shared/templates/` | Manifiestos JSON Schema de plantillas, temas, layouts y componentes. | No existe; Etapa 5. |
| `docs/` | Documentación operativa y de diseño. | Existe con ARCHITECTURE, COLLABORATION, DECISIONS, PROJECT_PROGRESS, TESTING y CHANGELOG. |
| `docs/TESTING.md` | Estrategia, comandos y resultados de pruebas (ERS 0.2). | Creado en Etapa 1; cubre la base y los pendientes de Neon. |
| `infra/`, `scripts/` | Despliegue, automatización y operación. | No existen; Etapas 6 y 10. |
| `docker-compose.yml` | Servicios locales opcionales. | **No creado:** Docker está postergado por decisión del usuario; no se requiere en Etapa 1. |
| `.env.example` | Variables ficticias y documentación de configuración; nunca valores reales. | Creado en la raíz; `.env` real no se versiona. |
| `README.md` | Pasos desde cero, ejecución, pruebas y despliegue. | Creado en Etapa 1; se ampliará en etapas posteriores. |

---

## 7. Entorno, despliegue y límites operativos

### 7.1 Alojamiento elegido en la ERS (D-6, ya decidido)

| Para qué | Servicio |
|---|---|
| Frontend (PWA) | Cloudflare Pages |
| API Django y Hocuspocus | Render, plan Free (dos servicios) |
| Base de datos e imágenes | Neon Free en Ohio (`us-east-2`, D-3 confirmada); cuota de Object Storage pendiente de D-4 |
| Aviso de caídas | UptimeRobot Free |
| Errores de la aplicación | Sentry, plan gratuito |
| Código y CI | GitHub y GitHub Actions |

Condiciones a tener en cuenta (vigentes al 23/12/2026, a reverificar):

- Render Free apaga un servicio tras 15 minutos sin tráfico y tarda cerca de un minuto en despertar. La interfaz debe mostrar "despertando", reintentar y dejar seguir editando lo disponible offline.
- Hay 750 horas gratis al mes compartidas entre los dos servicios. **No** usar monitores ni tareas que los mantengan despiertos; UptimeRobot revisa solo el frontend y la API/Hocuspocus se comprueban a mano. Antes de una demo, abrir la aplicación unos minutos antes.
- Cloudflare Pages y Render usan dominios gratuitos distintos; para que la cookie de sesión funcione, la API se expone bajo el dominio del frontend mediante proxy (Cloudflare Pages Functions). El WebSocket va directo con JWT.
- Las llamadas entre Django y Hocuspocus deben tolerar que el otro servicio esté dormido (tiempos de espera y reintentos) y siempre autenticarse.
- Región confirmada para Render y Neon (D-3, ADR-014): **Ohio (`us-east-2`)**; Neon Object Storage también está disponible allí para D-4.
- Verificar que Render Free admita WebSockets y procesos persistentes en la práctica; si no, replantear el despliegue. Para uso real, pasar antes API y Hocuspocus a un plan pago.

### 7.2 Neon: conexiones, roles y límites

| Uso | Conexión |
|---|---|
| Django en ejecución | Pooler (host con `-pooler`, PgBouncer en modo transacción) |
| Hocuspocus en ejecución | Pooler, rol restringido |
| Migraciones, `pg_dump`, `pg_restore` | Conexión directa (`DATABASE_URL_DIRECT`) |

Reglas verificadas y aplicadas al diseño:

- PgBouncer en modo transacción no admite `SET`/`RESET` de sesión (salvo `SET LOCAL` dentro de transacción), `LISTEN`/`NOTIFY`, cursores `WITH HOLD`, `PREPARE`/`DEALLOCATE` SQL, tablas temporales con `PRESERVE`/`DELETE ROWS` ni advisory locks de sesión. La invalidación de permisos se hace por HTTP interno, no por `LISTEN/NOTIFY`.
- En Django: `DISABLE_SERVER_SIDE_CURSORS = True` y `sslmode=require` (Neon sugiere además `channel_binding=require`).
- Una rama de Neon por entorno (desarrollo, pruebas, producción); nunca datos reales en pruebas. Los objetos de PostgreSQL (tablas, roles) viven por rama.
- El plan Free consultado (23/12/2026) ofrece: 100 CU-horas por proyecto y mes, autoscaling de 0,25 a 2 CU, 1 GB de almacenamiento PostgreSQL por proyecto (20 GB por cuenta), 5 GB de transferencia pública por proyecto y mes compartida entre Postgres, Object Storage y Functions, 10 ramas por proyecto, scale-to-zero fijo a los 5 minutos sin actividad, historial de restauración de 6 horas (hasta 1 GB de cambios) y 1 snapshot manual. Al agotar CU-horas o transferencia el proyecto se suspende hasta el siguiente ciclo o hasta pagar; al llenar el 1 GB fallan las escrituras que necesiten más espacio.
- Tras inactividad, la reactivación tarda unos pocos cientos de milisegundos, pero con la latencia de red y arranques de servicios puede ser mayor. Se necesitan tiempos de espera, reintentos con retroceso exponencial y avisos de "base de datos despertando".
- `GET /api/v1/health/` no consulta la base; `GET /api/v1/health/ready/` sí, para uso manual o de despliegue. No hay tareas periódicas contra Neon salvo la revalidación de permisos, que solo existe mientras haya conexiones activas.
- Neon Object Storage es compatible con S3, con 5 GB gratis por proyecto, en `aws-us-east-2` (Ohio), `us-east-1`, `eu-central-1` y `ap-southeast-1`; sin CDN y con límite de tasa que devuelve `503 SlowDown` (reintentar con retroceso). Elección definitiva D-4, ligada a D-3.

### 7.3 Variables de entorno (ERS 18.2)

Existe `.env.example` en la raíz con las variables de Etapa 1 y las previstas; el `.env` local es una copia exacta de ese ejemplo (solo placeholders, ignorado por Git) y **no contiene credenciales reales**. La base de Etapa 1 consume `DJANGO_*`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `DATABASE_URL`, `DATABASE_URL_DIRECT` (selección automática en comandos de migración), `COLLAB_HOST`, `COLLAB_PORT` y `COLLAB_MAX_PAYLOAD_BYTES`. Las demás quedan documentadas para etapas posteriores:

```env
# Django
DJANGO_SECRET_KEY=
DJANGO_DEBUG=
DJANGO_ALLOWED_HOSTS=
FRONTEND_URL=
CORS_ALLOWED_ORIGINS=

# Neon
DATABASE_URL=            # pool, rol de Django (Etapa 1)
DATABASE_URL_DIRECT=     # directa, migraciones y dumps (Etapa 1)
COLLAB_DATABASE_URL=     # pool, rol restringido (Etapa 4)

# Colaboración
COLLAB_HOST=             # Etapa 1, por defecto 127.0.0.1
COLLAB_PORT=             # Etapa 1, por defecto 1234
COLLAB_MAX_PAYLOAD_BYTES= # Etapa 1, por defecto 1048576
COLLAB_PUBLIC_URL=
COLLAB_INTERNAL_URL=
DJANGO_INTERNAL_API_URL=
COLLAB_JWT_PRIVATE_KEY=  # solo Django
COLLAB_JWT_PUBLIC_KEY=   # solo Hocuspocus
INTERNAL_SERVICE_SECRET=

# Almacenamiento S3 compatible
S3_ENDPOINT_URL=
S3_REGION=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=

# Opcional
REDIS_URL=
EMAIL_HOST=
EMAIL_PORT=
EMAIL_HOST_USER=
EMAIL_HOST_PASSWORD=
```

Las variables `COLLAB_TOKEN_TTL_SECONDS` (60–300, por defecto 120) y `ACCESS_REVALIDATION_INTERVAL_MS` (por defecto 30000) siguen siendo ajustes propuestos del diseño 23.2, a incorporar en Etapas 2/4. Cada servicio recibe solo sus variables; `.env` nunca se commitea. `REDIS_URL` queda vacío en el MVP porque no se usa Redis. El detalle y los valores ficticios están en `.env.example`.

`DATABASE_URL_DIRECT` se usa automáticamente en `migrate`, `makemigrations`, `showmigrations`, `sqlmigrate` y `dbshell`; el resto de comandos y la ejecución normal usan `DATABASE_URL` (pooler). Sin base alcanzable, `runserver` falla al comprobar migraciones antes de abrir el puerto.

### 7.4 Observabilidad, respaldo y recuperación (previstos)

- Logs estructurados con id de request, id de documento y `jti`; nunca contenido, tokens, secretos ni cuerpos completos.
- Métricas: conexiones, latencia de sincronización, errores de persistencia, reconexiones, duración de operaciones y tamaño de la base; alertas ante fallos críticos (Sentry y el servicio de monitoreo elegido).
- Respaldos: restauración por punto en el tiempo de Neon (ventana según plan) **y** `pg_dump` periódico por conexión directa, guardado fuera de Neon; respaldar también las imágenes, que no están en el dump. Documentar y probar la restauración de base y snapshots, corrupción, retención de logs y caída del servidor colaborativo.
- Apagado ordenado de Hocuspocus con `SIGTERM`/`SIGINT`: la implementación base llama `await hocuspocus.destroy()` y cierra el adaptador HTTP/WebSocket con `adapter.close(1001, 'server shutting down')`; `server.destroy()` es la API de alto nivel equivalente de Hocuspocus 4.11. Vuelca guardados pendientes y descarga documentos cuando exista persistencia (Etapa 4). Una caída abrupta puede perder la ventana de debounce no persistida (hasta 10 s por defecto; los clientes conectados reenvían al reconectar).

---

## 8. Seguridad

### 8.1 Diseño de controles

| Control | Diseño | Estado |
|---|---|---|
| Sesión web | Cookie `HttpOnly`, `Secure`, `SameSite` y protección CSRF; frontend y API bajo el mismo dominio principal mediante proxy. | Definido por ERS 10.1; sin implementar |
| Autorización REST | Autorización por objeto en cada vista de Django; nunca confiar en IDs o roles del cliente; aislamiento por workspace; respuestas que no filtran existencia (403/404 sin distinguir). | Definido por ERS; sin implementar |
| Token WebSocket | JWT asimétrico de 60–300 s con `kid`, `aud`, `sub`, `documentId`, rol, `epoch`, `schemaVersion`, `exp`, `jti`; solo clave pública en Hocuspocus; `alg` en lista blanca; token fuera de URL y de `localStorage`. | Propuesto en 23.2 (ADR-101/102); sin implementar |
| Autorización de sala | `onAuthenticate` valida el JWT y consulta C1; `connection.readOnly` para Viewer, Commenter y desajuste de esquema; rol vigente siempre desde C1. | Propuesto en 23.2; sin implementar |
| Revocación | Push C2/C3 tras commit + revalidación periódica de 30 s solo con conexiones activas; fallo de revalidación tras gracia cierra con 4401; sin lista de revocación por `jti` en el MVP. | Propuesto en 23.2; sin implementar |
| Contrato interno | Secreto de servicio independiente, comparación en tiempo constante, HTTPS, `X-Request-Id`; endpoints `/internal/` no publicados por el proxy del frontend. | Propuesto en 23.2; sin implementar |
| Aislamiento en base | Dos roles: Django dueño del esquema; Hocuspocus con permisos mínimos (sin usuarios, contraseñas, sesiones, comentarios ni actividad). | Definido por ERS 8.5 + matiz de columnas en 23.2; sin implementar |
| Contenido Yjs | Validación y límites en la proyección (tipos, tamaños, número de elementos); Tiptap con esquema cerrado; `enableContentCheck` y `onContentError`; límite de tamaño de mensaje WebSocket. | Propuesto en 23.2; sin implementar |
| Presencia | Identidad reescrita por el servidor en `beforeHandleAwareness`; sin correo, rol, token ni datos de otros documentos; no se persiste. | Propuesto en 23.2; sin implementar |
| Imágenes | Tipo real y tamaño validados; sin SVG; URL prefirmada de corta duración generada por Django; lectura solo con permiso; binarios fuera de PostgreSQL. | Definido por ERS; sin implementar |
| Secretos y logs | Secretos solo por entorno; logs estructurados sin contenido, tokens, secretos ni cuerpos; nunca commitear `.env`. | Parcial en Etapa 1: `.env.example`, carga de `.env` y `.gitignore`; sin logging estructurado ni auditoría de secretos |
| Entradas y plantillas | Validar configuraciones contra el registro; rechazar componentes y claves desconocidos; enlaces solo `http`, `https`, `mailto`; sin HTML sin sanitizar; temas como tokens, no CSS libre. | Definido por ERS; sin implementar |
| Límites y rate limiting | Rate limiting previsto (RNF-003), límites de tamaño de mensaje y de documento, paginación y filtros obligatorios. Valores numéricos a fijar con pruebas. | Pendiente de diseño detallado |

### 8.2 Pruebas obligatorias de seguridad (ERS 10.4)

Ninguna se ejecutó todavía. Deberán cubrirse en las etapas 2, 4 y 7 y auditarse en el prompt 23.4: A no abre un documento privado de B; Viewer y Commenter no modifican contenido ni por WebSocket (incluidos campos estructurados); Editor no administra lo que su rol no permite; un miembro eliminado pierde acceso incluso con la sesión abierta; conexiones sin token, vencidas o de otro documento se rechazan; enumerar IDs no filtra información; un usuario no lee actualizaciones, imágenes ni proyecciones de otro workspace; configuraciones con componentes desconocidos se rechazan; enlaces o invitaciones revocados dejan de funcionar; cambios offline de un usuario revocado no llegan al servidor; tras cerrar sesión no quedan documentos de esa cuenta accesibles desde la app; otra cuenta en el mismo navegador no ve ni sincroniza documentos ajenos. La lista relacionada con colaboración está en [COLLABORATION.md](COLLABORATION.md), sección 14.3.

---

## 9. Riesgos

| Riesgo | Impacto | Mitigación diseñada | Dónde se verifica |
|---|---|---|---|
| Persistencia incompleta o "Guardado" falso | El usuario cree guardado un contenido que solo está en memoria o en su dispositivo; pérdida ante caída. | COMMIT atómico de estado + proyección; marca `persisted` con vector de estado tras COMMIT; reintentos y `persist-error`; "Guardado en la nube" solo si el vector cubre los cambios locales; prueba con Neon caída. | [COLLABORATION.md](COLLABORATION.md) §§8.4, 8.7, 13; escenario 19; Etapa 4 |
| Autorización WebSocket insuficiente o permisos obsoletos | Un usuario sin permiso o degradado sigue leyendo o escribiendo en la sala. | JWT corto asimétrico + C1 en `onAuthenticate`; `connection.readOnly`; revocación C2/C3 y revalidación de 30 s solo con conexiones activas; fallo cerrado; rol restringido de BD. | [COLLABORATION.md](COLLABORATION.md) §§4–5, 9, 11; escenarios 10–12, 20; Etapas 4 y 23.4 |
| Contenido estructurado malicioso o incompatible | Actualizaciones Yjs arbitrarias rompen la proyección o el render; un cliente con esquema viejo puede borrar nodos desconocidos. | Proyección validada y saneada en servidor; límites de tamaño y cantidad; `enableContentCheck` + `onContentError`; `readOnly` por desajuste de esquema; esquema Tiptap cerrado; la proyección nunca bloquea el guardado del estado. | [COLLABORATION.md](COLLABORATION.md) §§5.3, 6.5, 8.3, 8.4; Etapas 4–5 |
| Límites de Neon (suspensión, 1 GB, CU-horas, transferencia) | Cold starts que agotan tiempos de espera; escrituras fallidas al llenar el almacenamiento; suspensión por cuota. | Sin sondeos ni tareas periódicas innecesarias; `health/` no consulta la base; revalidación solo con conexiones activas; transacciones cortas; reintentos y "despertando"; monitoreo de tamaño; retención de snapshots D-5; ramas por entorno. | [COLLABORATION.md](COLLABORATION.md) §8.9; escenario 19; Etapas 1, 6 y 10 |
| Alcance excesivo y motor de plantillas demasiado genérico | Retraso del MVP o abstracción prematura que complica todo. | Una sola plantilla especializada (Receta) además de Documento libre (S-1); construir Receta concreta primero y generalizar al agregar la wiki; diseñador en V1. | ERS 2.1, 21; Etapas 5 y 8 |
| Dos fuentes de verdad (Y.Doc y proyección) | Galería, filtros o título muestran datos distintos del contenido real. | Proyección de un solo sentido en la misma transacción; `source_revision = revision`; prueba de reproyección desde `yjs_state`; `Document.title` no se edita por REST. | [COLLABORATION.md](COLLABORATION.md) §§8.2–8.4; escenario 17; Etapa 4/5 |
| Deriva del contrato entre Django y Hocuspocus | Permisos, persistencia o restauración inconsistentes entre servicios; fallos ante servicios dormidos. | Contrato C1–C4 documentado, versionado `/internal/v1/`, secreto propio, `eventId` idempotente, tiempos de espera y reintentos; fallo cerrado; pruebas L2/L3. | [COLLABORATION.md](COLLABORATION.md) §§11–13; Etapa 4 |
| Pérdida de datos locales o fuga en equipos compartidos | Cambios offline perdidos o documentos visibles para otra cuenta del mismo navegador. | IndexedDB por usuario y por invitado; service worker sin respuestas privadas; aviso antes de cerrar sesión y borrado de datos locales al confirmar; solicitud de almacenamiento persistente; aviso de pérdida para invitados; D-8. | ERS 9.7; [COLLABORATION.md](COLLABORATION.md) §8.6; escenarios 21–24 |
| Restauración y cambios offline reavivan contenido quitado | Un cliente con epoch viejo fusiona sus cambios y resucita contenido restaurado. | `content_epoch` incrementado al restaurar; cliente con epoch anterior no fusiona; ofrece guardar copia o descartar; `ResetConnection` tras restaurar. | [COLLABORATION.md](COLLABORATION.md) §§10, 14; escenario 25; Etapa 7 [V1] |
| Caída abrupta de Hocuspocus en la ventana de debounce | Se pierden hasta 10 s (por defecto 2 s) de cambios no persistidos si no queda ningún cliente que los reenvíe. | Limitación documentada; apagado ordenado con `hocuspocus.destroy()` + cierre del adaptador (`server.destroy()` equivalente); clientes reconectados reenvían lo que falta; estado local en IndexedDB; pruebas de reinicio ordenado y abrupto. | [COLLABORATION.md](COLLABORATION.md) §13; escenario 7; Etapa 4 |
| Hosting gratuito con servicios dormidos o sin procesos persistentes | La demo o el uso real fallan por arranques de ~1 minuto o falta de WebSockets. | Reintentos con retroceso y aviso "despertando"; edición offline disponible; verificar WebSockets y procesos persistentes en Render; abrir la app antes de una demo; pasar a plan pago para uso real. | ERS 18.4; Etapas 1 y 6 |
| Cambios de versión o incompatibilidades de dependencias | APIs distintas a las documentadas o fallos de compilación. | Versiones consultadas y documentadas, fijadas exactas y verificadas en Etapa 0/1; validadas con pruebas reales; no asumir APIs no verificadas. | [COLLABORATION.md](COLLABORATION.md) §15.3; Etapas 0, 1 y 4 |
| Gestión incorrecta de claves y secretos | Suplantación de salas o acceso a endpoints internos. | Clave privada JWT solo en Django; clave pública y secreto interno en Hocuspocus; `kid` para rotación; secretos independientes, fuera del repositorio, comparación en tiempo constante, logs sin secretos. | ERS 10.1; [COLLABORATION.md](COLLABORATION.md) §§4.2, 11.1; Etapas 2, 4 y 23.4 |

---

## 10. Plan de etapas pequeñas

La ERS 19 define diez etapas. El trabajo debe ser incremental, verificable y con pruebas reales registradas; al cerrar cada etapa el proyecto debe quedar ejecutable y actualizado en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md), [DECISIONS.md](DECISIONS.md) y [CHANGELOG.md](CHANGELOG.md).

| Etapa | Objetivo | Criterio de aceptación | Estado actual |
|---|---|---|---|
| **0. Preparación** [MVP] | Inspeccionar, documentar, fijar versiones, cerrar D-1 a D-4 en lo que bloquee, diseñar contrato de identidad y persistencia. | Arquitectura y riesgos documentados; no hay código sin plan. | **Completada (23.3):** D-3 Ohio confirmada, Node 24.22.3 instalado, versiones fijadas e instaladas, estrategia Neon `dev`/`test`, Docker postergado. |
| **1. Base** [MVP] | Esqueletos de React, Django y Hocuspocus; Neon (ramas, roles); health checks, lint, pruebas; README. | Todo arranca; la conexión a Neon funciona; README. | **Completada:** base implementada y verificada; migraciones aplicadas, `runserver` operativo y readiness `200` el 2026-12-24. |
| **2. Cuentas y espacios** [MVP] | Registro, login, workspaces, miembros, roles, permisos. | Dos usuarios comparten un workspace; pruebas de aislamiento. | **Completada:** implementación y suite completa sobre Neon de pruebas; 59 pruebas backend en verde. |
| **3. Editor local** [MVP] | Tiptap sobre Y.Doc, persistencia en IndexedDB, modo invitado, PWA, metadatos y CRUD de documentos en la API. | Sin cuenta y sin red: crear, editar, cerrar y reabrir sin perder contenido. | **Completada:** editor local, modo invitado, PWA, CRUD e importación implementados y probados. |
| **4. Nube, colaboración y offline** [MVP] | Importación de invitado, documentos creados offline, provider, token, autorización de sala, readOnly, persistencia, confirmación de guardado, awareness, reconexión, revocación. | Dos clientes convergen, también tras editar offline; recuperación tras reinicio; intrusos rechazados. | **Implementada:** JWT/C1, persistencia/proyección, awareness y C2/C3; falta E2E autenticado real. |
| **5. Plantillas** [MVP] | Registro de componentes, colecciones, plantilla Receta, contenido estructurado, proyección, imágenes, galería, filtro, temas y layouts. | Dos personas editan una receta a la vez; cambiar tema no altera datos. | **Implementada:** catálogo, diseño, proyección, campos Yjs y portadas privadas; falta E2E visual. |
| **6. Cierre del MVP** | E2E, revisión de permisos, despliegue de demo. | Flujo 16.4 aprobado en el entorno desplegado. | **Implementada localmente:** Playwright 2/2, CI y plantillas Render/Cloudflare; falta publicación externa. |
| **7. Comentarios e historial** [V1] | Invitaciones, comentarios, hilos, snapshots, restauración. | Permisos aplicados; restaurar conserva el historial. | **Implementada y validada localmente; 83 pruebas PostgreSQL en rama schema-only, E2E dirigidos y correo SMTP recibido. Investigación de tildes y matriz amplia pendientes.** |
| **8. Diseñador y wiki** [V1] | Diseñador visual, plantilla wiki, fichas, relaciones. | Se compone una colección sin código; relaciones sin filtraciones. | **Implementada localmente:** catálogo/registro, diseñador con vista previa/teclado/restauración y Owner+`config_revision`; wiki con atributos tipados, relaciones e inversas autorizadas en API/proyecciones. Pruebas enfocadas en verde; falta Playwright/validación PostgreSQL; arrastrar y soltar libre `[FUTURO]`. |
| **9. Organización** [V1] | Papelera, actividad, búsqueda de contenido, accesibilidad, responsive, modo oscuro. | Estados de carga, error y vacío completos. | Pendiente |
| **10. Calidad y portfolio** | Pruebas de carga moderadas, backup/restore, dependencias, datos demo, capturas, video, diagramas. | Entorno reproducible; vulnerabilidades documentadas; repositorio listo. | Pendiente |

Dependencias clave entre etapas y decisiones:

- La Etapa 1 ya resolvió D-3 y quedó cerrada con Neon real: migraciones aplicadas, arranque real y readiness `200`. El siguiente trabajo debe cerrar la Etapa 2.
- La Etapa 2 debe confirmar S-3 (los permisos directos solo amplían) antes de fijar el rol efectivo.
- La Etapa 4 implementa el contrato y el diseño de [COLLABORATION.md](COLLABORATION.md); no se debe saltar a plantillas sin colaboración probada (ERS 25).
- La Etapa 5 depende de D-1, D-2, D-4 y de confirmar S-4 y S-6. La Etapa 7 aplicó D-5: 30 snapshots automáticos + 10 manuales por documento, sin caducidad por edad.
- No se avanza de etapa sin pedido explícito del usuario (regla de trabajo de esta sesión).

---

## 11. Preguntas y puntos pendientes

Ningún punto pendiente se resolvió por cuenta propia. Los supuestos se usaron solo para planificar y deben confirmarse.

### 11.1 Decisiones pendientes (ERS 24.2)

| ID | Pregunta | Recomendación de la ERS | Resolver antes de | Estado |
|---|---|---|---|---|
| D-1 | ¿Se podrá cambiar la plantilla de una colección con contenido? | No; crear otra colección. | Etapa 5 | **Confirmada (2026-12-24)** |
| D-2 | ¿Los Editores pueden cambiar el diseño de la colección? | Solo Owner en el MVP. | Etapa 5 | **Confirmada (2026-12-24)** |
| D-3 | ¿Región de Neon y servicios? | La que ofrezca todo lo necesario con menor latencia (Ohio sugerida en 18.4). | Etapa 1 | **Confirmada por el usuario (2026-12-24): Ohio (`us-east-2`); ver ADR-014** |
| D-4 | ¿Neon Object Storage u otro proveedor S3? | Neon si cubre región y cuota. | Etapa 5 | **Confirmada (2026-12-24)** |
| D-5 | ¿Cuántos snapshots y por cuánto tiempo? | 30 automáticos + 10 manuales por documento; sin vencimiento por antigüedad. | Etapa 7 | **Confirmada por el usuario** |
| D-7 | ¿Las colecciones tendrán vista pública? | No en MVP ni V1. | Antes de V1 | Pendiente |

**Ya decidido:** D-3 (Ohio, `us-east-2`, ADR-014), D-6 (alojamiento en planes gratuitos, ERS 18.4) y D-8 (acceso revocado con cambios pendientes: la copia local queda en solo lectura, sin sincronizar, hasta que la persona la descarte).

### 11.2 Supuestos a confirmar (ERS 24.1)

| ID | Supuesto vigente para la planificación | Efecto si cambia | Confirmar antes de | Estado |
|---|---|---|---|---|
| S-1 | El MVP tiene Documento libre y Receta; la wiki es V1. | Cambia el alcance de las etapas 5 y 8 y el esfuerzo del MVP. | Etapa 5 (idealmente al confirmar alcance) | Confirmado |
| S-2 | Plantilla, tema y layout se configuran por colección. | Afecta el modelo de colecciones y el diseñador. | Etapa 5 | Confirmado |
| S-3 | Los permisos directos solo amplían acceso. | Cambia la resolución del rol efectivo en Django y C1. | Etapa 2 | Confirmado |
| S-4 | Portada de hasta 5 MB; JPEG, PNG o WebP. | Ajusta validaciones de carga, URL prefirmada y cuotas. | Etapa 5 | Confirmado |
| S-5 | La propuesta de plantillas se recibió de forma parcial (desde los ejemplos de receta y wiki hasta el resultado esperado); cotejar las secciones anteriores con este documento. | Nota de trazabilidad; no bloquea por sí sola. | Revisar con Etapa 5 | Nota abierta |
| S-6 | El invitado usa solo Documento libre y ve las plantillas como vista previa. | Afecta las etapas 3 y 5 (modo invitado y plantillas). | Etapas 3 y 5 | Confirmado |

### 11.3 Preguntas concretas para la próxima sesión

1. **Rama de pruebas y rol restringido:** verificar la rama Neon `test` con las pruebas completas y crear `coopedocs_collab` con los permisos mínimos definidos por el esquema de las Etapas 2/4.
2. **Supuestos:** ¿se confirman S-1, S-2, S-3, S-4 y S-6? (S-5 es una nota de trazabilidad). S-3 se necesita antes de la Etapa 2.
3. **D-7:** permanece pendiente antes de implementar vistas públicas de colecciones; no bloquea las etapas actuales.
4. **Herramientas opcionales:** ¿se instalarán `psql`/`pg_dump`/`pg_restore` para administración y respaldo? Docker quedó postergado por el usuario.
5. **Etapa 7:** validación PostgreSQL en `etapa-7-test`, E2E autenticados dirigidos y entrega SMTP completados. Investigar los tildes que aparecieron como `?`; no reenviar correo sin autorización. La matriz amplia de concurrencia/offline sigue pendiente.

---

## 12. Limitaciones actuales

- La base de Etapa 1 está implementada y quedó verificada con Neon real: migraciones, `runserver` y readiness `200`. Quedan la rama de pruebas, el rol restringido, las mediciones de cuota y el despliegue.
- Las versiones de la base están fijadas, instaladas, con lockfiles y comprobadas con typecheck, lint, pruebas y build; la compatibilidad en ejecución con Neon y con las dependencias planificadas de etapas futuras sigue pendiente.
- `runserver` exige una base alcanzable por `check_migrations()`; la verificación HTTP local usó un arnés WSGI temporal que no sustituye el arranque real. Hay un servicio PostgreSQL local en 5432 sin SSL y sin credenciales conocidas que no se usó.
- Los nombres de endpoints internos, claims, campos stateless, tablas, columnas y parámetros de 23.2 son propuestas modificables; no constituyen un contrato aprobado para producción.
- Invitaciones, comentarios, snapshots y restauración se implementaron localmente en la Etapa 7; la rama Neon schema-only, E2E dirigidos y recepción SMTP están verificados. Quedan la matriz completa y la investigación de codificación del correo.
- `docs/TESTING.md` ya existe y registra la base y los resultados locales; la matriz de 26 escenarios concurrentes está diseñada, no ejecutada, en [COLLABORATION.md](COLLABORATION.md), sección 14. Las pruebas obligatorias de seguridad de la ERS §10.4 siguen pendientes.
- No hay `docker-compose.yml` (Docker postergado) ni Git inicializado por decisión del usuario; el `.env` local está ignorado y sus secretos no se documentan.
