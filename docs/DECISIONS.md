# Coope Docs — Registro de decisiones (ADR)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-26 |
| Estado | Registro documental. Etapas 0–7 implementadas localmente; validaciones dirigidas de Etapa 7 completadas. Matriz amplia, investigación de codificación del correo y despliegue pendientes |
| Base | ERS v2.1 (23/12/2026) y diseño de [COLLABORATION.md](COLLABORATION.md) |
| Formato | ADR simple: contexto, decisión, consecuencias/verificación |

## Convenciones de estado

- **Aceptada (ERS):** decisión ya tomada en la ERS v2.1 o confirmada por el usuario. Obliga al diseño y a la implementación; el avance real está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) (algunas ya tienen base en Etapa 1).
- **Propuesta (diseño 23.2):** decisión de diseño registrada en [COLLABORATION.md](COLLABORATION.md). Debe implementarse y validarse en la etapa indicada; sus nombres de endpoints, claims, tablas y parámetros son modificables.
- **Pendiente (D-n / S-n):** pregunta o supuesto que requiere confirmación del usuario. No se resuelve por cuenta propia (ERS 0.1.13).

---

## A. Decisiones aceptadas (ERS y usuario)

### ADR-001 — Stack principal y límites tecnológicos

- **Estado:** Aceptada (ERS 8.1, 8.3).
- **Contexto:** Aplicación Full Stack con edición colaborativa en tiempo real, PWA offline y PostgreSQL administrado en Neon; el objetivo es demostrar un stack maduro sin reinventar el protocolo CRDT.
- **Decisión:** Frontend React + TypeScript + Vite + Tailwind CSS + React Router + TanStack Query + React Hook Form + Zod, con Tiptap 3, Yjs, Collaboration/CollaborationCaret y Hocuspocus Provider 4. API con Python, Django 5.2 LTS, Django REST Framework, drf-spectacular y psycopg 3. Servidor colaborativo Node.js 24 LTS + TypeScript + Hocuspocus Server 4. Datos en Neon PostgreSQL y almacenamiento S3 compatible. Calidad con pytest, pytest-django, Ruff, Vitest, React Testing Library y Playwright. Se fija el stack; las versiones exactas se fijan en la Etapa 0/1.
- **Consecuencias:** No se cambia de tecnología ni de arquitectura sin motivo explicado y ADR nuevo (ERS 0.1.7). Las versiones candidatas consultadas el 2026-12-24 están en [ARCHITECTURE.md](ARCHITECTURE.md), sección 4.

### ADR-002 — Una instancia de Hocuspocus, sin Redis ni Django Channels

- **Estado:** Aceptada (ERS 8.1, 8.6, RNF-005).
- **Contexto:** Pocos usuarios concurrentes; se busca sencillez operativa y no implementar el protocolo colaborativo sobre Channels.
- **Decisión:** Una sola instancia de Hocuspocus es la única que sincroniza y persiste documentos. No se usa Redis ni pub/sub entre instancias. La invalidación de permisos se hace por HTTP interno, no por `LISTEN/NOTIFY` de PostgreSQL. No se usa Django Channels.
- **Consecuencias:** No hay estado compartido entre procesos; el despliegue y los respaldos se simplifican. Si en el futuro se necesita más de una instancia, hará falta una decisión y arquitectura nuevas (pub/sub, almacenamiento compartido de salas).

### ADR-003 — Django es la autoridad y dueño del esquema; Hocuspocus no duplica reglas

- **Estado:** Aceptada (ERS 8.4, 8.5, 0.2).
- **Contexto:** Hay dos procesos de servidor (API y colaboración) sobre la misma base; las reglas de negocio y los permisos deben tener una sola autoridad.
- **Decisión:** Django es autoridad sobre cuentas, sesiones, workspaces, membresías, roles, permisos, colecciones, diseño visual, metadatos, comentarios [V1], versiones [V1], papelera, actividad, búsqueda y auditoría. Es dueño del esquema completo y de todas las migraciones. Hocuspocus valida tokens, consulta permisos a Django y ejecuta sincronización, persistencia, proyección y restauración pedida; no redefine reglas de negocio.
- **Consecuencias:** Cualquier regla de acceso se implementa en Django y se consume desde Hocuspocus por el contrato interno. Los cambios de esquema solo entran por migraciones de Django.

### ADR-004 — El contenido vive en el Y.Doc; proyección de un solo sentido

- **Estado:** Aceptada (ERS 9.1–9.3, 11.1).
- **Contexto:** El texto y los campos estructurados deben compartir colaboración, reconexión, persistencia y versiones; un segundo mecanismo de sincronización duplicaría fuentes de verdad.
- **Decisión:** El Y.Doc del documento es la fuente de verdad del título, cuerpo, campos, ingredientes, pasos, categorías, atributos y relaciones. El contenido estructurado no se edita por REST. Se conserva la forma de Y.Doc de la ERS 9.2: `meta` (templateId, contentSchemaVersion), `title` (Y.Text), `body` (Y.XmlFragment), `fields`, `categories`, `ingredients` y `steps` (mapas por UUID con `order` de índice fraccional y desempate por id). `Document.title` es parte de la proyección y no se edita por REST. La proyección se actualiza en la misma transacción que el estado binario, es validada y saneada, y nunca se escribe de vuelta al Y.Doc.
- **Consecuencias:** Galería, filtros, búsqueda y listados dependen de la proyección; debe probarse que se puede reconstruir desde `yjs_state`. Los datos inválidos de la proyección se ignoran o acotan sin impedir el guardado del Y.Doc.

### ADR-005 — Persistencia atómica, debounce y definición de "Guardado"

- **Estado:** Aceptada (ERS 9.4, 9.5, RF-014).
- **Contexto:** "Sincronizado" solo significa que el servidor recibió el cambio; el usuario necesita saber si está confirmado en Neon. Guardar por pulsación es inviable y lento.
- **Decisión:** El estado binario completo (`Y.encodeStateAsUpdate`) se persiste por documento en `document_state` con escritura atómica y número de revisión. `onStoreDocument` se ejecuta con debounce (por defecto 2 s, máximo 10 s). En la misma transacción se escribe la proyección (título, JSONB, texto plano y categorías). Tras una escritura exitosa, el servidor envía una marca stateless de lo persistido; el cliente solo muestra "Guardado en la nube" cuando esa marca cubre sus cambios. Un fallo de escritura se registra, se avisa al cliente y no se descarta el documento en memoria.
- **Consecuencias:** Una caída abrupta puede perder la ventana de debounce no persistida (máximo 10 s por defecto); los clientes conectados lo reenvían al reconectar. Los updates incrementales con compactación quedan para evaluación en V1 solo si las mediciones lo justifican.

### ADR-006 — Identidad de colaboración: sesión con cookie + JWT asimétrico corto

- **Estado:** Aceptada (ERS 10.1, RF-002, RF-011).
- **Contexto:** El frontend y la API comparten sesión por cookie; Hocuspocus no puede emitir tokens ni acceder a la cookie de sesión del navegador.
- **Decisión:** El usuario inicia sesión en Django con cookie `HttpOnly`, `Secure`, `SameSite` y CSRF; frontend y API comparten dominio principal o proxy. Para abrir un documento, el cliente pide a Django un JWT de 60 a 300 segundos, firmado con clave asimétrica (EdDSA o RS256), con `sub`, `aud`, `documentId`, `exp`, `jti` y rol. Hocuspocus solo tiene la clave pública, valida firma, vencimiento, audiencia y que `documentId` coincida con la sala; marca `readOnly` a Viewer y Commenter; el provider obtiene un token nuevo en cada reconexión. Las claves llevan `kid` para rotación. Las llamadas internas entre servicios usan un secreto propio y distinto, no expuesto al navegador.
- **Consecuencias:** Los tokens nunca se guardan en `localStorage` ni en IndexedDB; viven solo en memoria. La clave privada queda solo en Django. Los claims y parámetros concretos se proponen en ADR-101.

### ADR-007 — Dos roles de base de datos y conexiones pooler/directa

- **Estado:** Aceptada (ERS 8.5).
- **Contexto:** Neon ofrece PgBouncer en modo transacción y el servidor colaborativo no debe poder leer datos ajenos a su función.
- **Decisión:** Dos roles: el de Django (dueño del esquema, DML completo; DDL solo en migraciones) y uno restringido para Hocuspocus (lectura mínima y escritura solo en estado, proyección y snapshots; sin DDL, sin `DELETE` general ni acceso a usuarios, contraseñas, sesiones, comentarios o actividad). Django en ejecución y Hocuspocus usan el pooler (`-pooler`); migraciones, `pg_dump` y `pg_restore` usan conexión directa. En Django: `DISABLE_SERVER_SIDE_CURSORS = True` y `sslmode=require`. Sin `SET` de sesión, `LISTEN/NOTIFY` ni cursores `WITH HOLD` sobre el pooler. Ramas de Neon separadas para desarrollo, pruebas y producción.
- **Consecuencias:** Los permisos concretos se definen y prueban con migraciones propias. El diseño 23.2 añade un matiz: el rol restringido necesita `UPDATE` a nivel de columna de `Document.title` y `Document.updated_at` para mantener la proyección en la misma transacción (ADR-105).

### ADR-008 — Plantillas, temas y layouts versionados en el repositorio

- **Estado:** Aceptada (ERS 5.5, 11.1).
- **Contexto:** Las plantillas y el diseño son parte del producto, pero no deben convertirse en un motor genérico ni en datos creados por usuarios en MVP/V1.
- **Decisión:** Plantillas, temas, layouts y componentes de MVP/V1 se definen en archivos versionados del repositorio (manifiestos JSON Schema en `shared/templates/`), no en tablas. Las colecciones los referencian por clave y versión. La configuración visual de la colección se guarda en Neon vía API, validada en backend contra el registro de componentes; se rechaza lo desconocido y se usa `config_revision` para detectar conflictos (`409`). Los temas son tokens validados, nunca CSS libre. Desactivar un componente oculta sus datos, no los elimina. `templateVersion` queda fijado; una versión nueva exige migración explícita, probada e idempotente.
- **Consecuencias:** Agregar una plantilla no cambia el protocolo colaborativo ni las tablas centrales (RNF-009). Las plantillas creadas por usuarios quedan para [FUTURO] y entonces quizá requieran tablas.

### ADR-009 — Primero local: IndexedDB, PWA y trabajo sin conexión

- **Estado:** Aceptada (ERS 9.7, RF-015, RF-029, RF-030, RNF-011).
- **Contexto:** Se debe poder escribir sin red, con cuenta o como invitado, sin perder lo escrito al recargar.
- **Decisión:** Cada documento abierto se guarda en IndexedDB con `y-indexeddb`, en bases separadas por usuario y una para invitado. El `Y.Doc` se enlaza a IndexedDB y se espera su carga antes de montar el editor/conectar el provider. El service worker (`vite-plugin-pwa`/Workbox) cachea solo el shell de la app, nunca respuestas privadas de la API; el índice de documentos disponibles offline es local. Se solicita `navigator.storage.persist()` sabiendo que puede negarse. Los documentos creados offline usan UUID del cliente y se registran al reconectar con `POST /api/v1/documents/` idempotente antes de sincronizar el Y.Doc. Al cerrar sesión se avisa si hay cambios sin sincronizar y, al confirmar, se borran los datos locales de esa cuenta. Con sesión vencida se sigue editando y se pide ingresar solo para sincronizar, únicamente con la misma cuenta.
- **Consecuencias:** El invitado solo tiene Documento libre y vista previa de plantillas (S-6); sus documentos viven solo en el navegador. Los cambios offline son la única copia hasta sincronizar; el tratamiento de acceso revocado está en ADR-012.

### ADR-010 — Restauración como reemplazo y `content_epoch`

- **Estado:** Aceptada (ERS 9.7, 14) — funcionalidad [V1].
- **Contexto:** En Yjs, aplicar un estado antiguo sobre el documento actual no revierte nada, porque los cambios posteriores ya están integrados.
- **Decisión:** Restaurar significa: guardar un snapshot del estado actual, leer la versión elegida en un Y.Doc temporal, reemplazar el contenido del documento vivo en una transacción del servidor (`openDirectConnection`), aumentar el `content_epoch`, sincronizar y avisar a los conectados, y registrar el evento. Las versiones posteriores se conservan. Un cliente con epoch anterior no fusiona automáticamente sus cambios locales: puede guardarlos como copia o descartarlos. La restauración recupera contenido, no la configuración visual de la colección.
- **Consecuencias:** `content_epoch` forma parte del estado del documento y del JWT propuesto. El procedimiento concreto se detalla en ADR-110 y se valida en la Etapa 7.

### ADR-011 — Alojamiento en planes gratuitos (D-6)

- **Estado:** Aceptada (ERS 18.4; D-6 decidido).
- **Contexto:** Proyecto de portfolio con presupuesto cero para la demo; los planes gratuitos tienen límites y suspensiones.
- **Decisión:** Frontend en Cloudflare Pages; API Django y Hocuspocus en Render Free (dos servicios); base de datos e imágenes en Neon Free (verificar región y cuota de Object Storage); UptimeRobot Free para aviso de caídas del frontend; Sentry gratuito para errores; GitHub y GitHub Actions para código y CI. La API se expone bajo el dominio del frontend con proxy (Cloudflare Pages Functions) para que la cookie de sesión funcione; el WebSocket va directo con JWT. No se usan monitores ni tareas que mantengan despiertos los servicios.
- **Consecuencias:** Render Free duerme tras 15 minutos sin tráfico y tarda cerca de un minuto en despertar; hay 750 horas/mes compartidas; las llamadas internas deben tolerar servicios dormidos con reintentos. Antes de una demo se abre la app unos minutos antes. Para uso real, pasar API y Hocuspocus a plan pago. Confirmar que Render Free admita WebSockets y procesos persistentes en la Etapa 0/6.

### ADR-012 — Acceso revocado con cambios offline: copia local en solo lectura (D-8)

- **Estado:** Aceptada (ERS 9.7; D-8 decidido).
- **Contexto:** Un usuario puede haber editado sin conexión y, al volver, ya no tener permiso o tener un rol reducido. Subir esos cambios violaría la autorización.
- **Decisión:** Los cambios offline de un usuario revocado no se suben. Al reconectar, la petición de token devuelve `403`/`404` y no se abre una conexión de escritura. El cliente avisa y deja la copia local en **solo lectura** hasta que la persona la descarte explícitamente. Si el rol se redujo a Viewer o Commenter, tampoco se abre conexión de escritura y la copia local queda igualmente en solo lectura; la persona puede ver o descartar los cambios locales para volver a la versión del servidor.
- **Consecuencias:** Se necesita un flujo de interfaz para "descartar cambios locales y recargar del servidor", a definir en la Etapa 4. El cliente no debe reintentar automáticamente en bucle tras un `4403`.

### ADR-013 — Comentarios e historial propios; comentarista sin escritura en el Y.Doc

- **Estado:** Aceptada (ERS 8.3, 15, 9.1).
- **Contexto:** Las funciones de comentarios e historial de Tiptap dependen de su plataforma paga; además, comentar no debería exigir editar el contenido.
- **Decisión:** Comentarios e historial de versiones se implementan propios. Los comentarios [V1] se guardan en Neon vía API REST, no en el Y.Doc; un mensaje stateless avisa que hay cambios. Por eso Commenter puede comentar con `connection.readOnly = true` sobre el Y.Doc. Los snapshots [V1] se almacenan como estado binario completo con contexto de diseño, autor, motivo y etiqueta. Los anclajes de texto usan posiciones relativas de Yjs (no offsets absolutos) y sobre contenido estructurado usan id de ingrediente, paso o campo; si el ancla desaparece, el hilo queda "sin ancla" y se conserva.
- **Consecuencias:** La autorización de comentarios es por API y por objeto, no por escritura en la sala. La política de retención D-5 quedó confirmada por el usuario y está implementada.

### ADR-014 — Entorno local, D-3 y baseline de versiones de Etapa 0/1

- **Estado:** Aceptada (confirmación del usuario, 2026-12-24; versiones instaladas y compiladas; Neon verificado para las etapas anteriores).
- **Contexto:** La Etapa 0 exige fijar versiones exactas, confirmar D-3 y definir el entorno; el usuario autorizó instalar Node 24 LTS y dependencias con `npm`/`pip`, confirmó Ohio y decidió postergar Docker y credenciales de Neon.
- **Decisión:**
  - **D-3:** Render y Neon en Ohio (`us-east-2`). Neon Object Storage de Ohio queda disponible para D-4 (a decidir antes de Etapa 5).
  - **Entorno local:** Node.js 24.22.3 LTS (paquete `OpenJS.NodeJS.24` vía `winget`, reemplaza al Node 22.14.0 previo), npm 11.19.1, Python 3.12.3 y git 2.52.0. Docker queda fuera del alcance y pendiente; no se crea `docker-compose.yml` por ahora.
  - **PostgreSQL:** estrategia local/CI basada en ramas Neon `dev` y `test` (sin PostgreSQL local por ahora). Las credenciales todavía no existen; la verificación real de Neon es la puerta pendiente de la Etapa 1. El rol de Django usa el rol dueño de la rama (por defecto `neondb_owner`); el rol restringido de Hocuspocus se llamará `coopedocs_collab` y se creará con SQL cuando haya credenciales.
  - **Backend fijado:** Django 5.2.20, djangorestframework 3.18.3, psycopg[binary] 3.3.11, django-cors-headers 4.9.0, python-dotenv 1.2.4, dj-database-url 3.2.0; calidad: pytest 9.2.0, pytest-django 4.14.0, Ruff 0.17.8. drf-spectacular 0.30.0 queda fijado para cuando se publiquen endpoints de API (Etapa 2).
  - **Frontend base fijado:** react/react-dom 19.3.1, vite 8.4.5, @vitejs/plugin-react 6.4.0, TypeScript 6.0.3, tailwindcss y @tailwindcss/vite 4.3.5; calidad: ESLint 10.17.0, @eslint/js 10.0.1, typescript-eslint 8.77.0, eslint-plugin-react-hooks 7.1.1, eslint-plugin-react-refresh 0.5.8, globals 17.15.1, Vitest 5.1.2, @testing-library/react 16.3.3, @testing-library/dom 10.4.2, @testing-library/jest-dom 8.0.0, jsdom 31.3.0; tipos: @types/react 19.3.4, @types/react-dom 19.3.0, @types/node 24.19.5.
  - **Colaboración fijado:** @hocuspocus/server y @hocuspocus/provider 4.11.0, crossws 0.4.17, yjs 13.6.33, y-protocols 1.0.7, tsx 4.23.16, TypeScript 6.0.3, @types/node 24.19.5, Vitest 5.1.2 y ESLint 10.17.0 con las mismas herramientas de lint que frontend.
  - **TypeScript:** se fija 6.0.3 en lugar de la candidata 7.1.2 porque `typescript-eslint@8.77.0` declara peer `>=4.8.4 <6.1.0`; la compatibilidad real se validó con typecheck, lint y build en Etapa 1.
  - **Stack planificado para etapas posteriores:** Tiptap 3.35.3 (core, react, starter-kit, collaboration, collaboration-caret), @tiptap/y-tiptap 3.3.3, y-indexeddb 9.0.12, vite-plugin-pwa 2.0.0, react-router-dom 7.18.8, @tanstack/react-query 5.108.9, react-hook-form 7.94.0, zod 4.6.7, drf-spectacular 0.30.0. Playwright, Workbox (transitivo de vite-plugin-pwa), bibliotecas JWT y cualquier otra herramienta se fijarán al incorporarse en su etapa.
- **Consecuencias:** Se crearon `package-lock.json` y requisitos Python con versiones exactas en Etapa 1; cualquier cambio de versión se registrará. La ausencia de credenciales Neon impide cerrar la aceptación de Etapa 1 aunque el resto de la base esté implementado y probado.

---

## B. Propuestas de diseño colaborativo (23.2, sin implementar)

### ADR-101 — Perfil del JWT de colaboración y endpoint de emisión

- **Estado:** Implementada parcialmente (2026-12-24): emisión JWT y pruebas backend; validación Hocuspocus pendiente de prueba E2E completa.
- **Contexto:** Hocuspocus debe autenticar conexiones por sala con credenciales de corta vida emitidas por Django, sin compartir una clave simétrica ni confiar en datos del cliente.
- **Decisión:** Emitir el token en `POST /api/v1/documents/{id}/collab-token/` (cookie + CSRF), con cuerpo propuesto `{ "contentSchemaVersion": N }` y respuesta `{ documentId, wsUrl, token, expiresAt, role, readOnly, contentEpoch, contentSchemaVersion }`. JWT JWS compacto, algoritmo `EdDSA` (alternativa `RS256`), cabecera con `kid`, algoritmo en lista blanca y rechazo de `none`/simétricos. Claims: `iss = coope-docs-api`, `aud = coope-docs-collab`, `sub` (UUID de usuario), `documentId`, `role`, `readOnly`, `epoch`, `schemaVersion`, `iat`, `exp`, `jti`. TTL por defecto 120 s configurable entre 60 y 300 s. El token autoriza solo la sala `documentId`, no la API REST ni otra sala. Clave privada solo en Django (`COLLAB_JWT_PRIVATE_KEY`); públicas en Hocuspocus (`COLLAB_JWT_PUBLIC_KEY`) indexadas por `kid`. En el MVP no hay lista de revocación por `jti`: se registra `jti` en logs de trazabilidad, nunca el token completo. Respuestas de error: `401` sin sesión; `403`/`404` sin acceso sin distinguir existencia; `409` estado no abrible; `503` Neon/Django no disponible.
- **Consecuencias:** El cliente debe solicitar token nuevo en cada apertura y reconexión y mantenerlo solo en memoria. La emisión es un punto de autorización crítico. La lógica de permisos vive en Django.
- **Verificación:** Elegir biblioteca JWT con soporte EdDSA/RS256 en Django y Hocuspocus; probar emisión, expiración, `kid` desconocido, `aud`/`documentId` incorrectos y algoritmo no permitido (L3/L2, Etapa 4).

### ADR-102 — Validación en `onAuthenticate` y capas de autorización en caliente

- **Estado:** Implementada parcialmente (2026-12-24): hook y C1 implementados; falta prueba con dos navegadores reales.
- **Contexto:** La emisión de un token no garantiza que el permiso siga vigente; la conexión WebSocket puede vivir más que el token y los clientes pueden mentir.
- **Decisión:** Capas: Django decide permisos por objeto; la emisión firma el acceso a una sala; Hocuspocus valida en `onAuthenticate` la firma, `kid`, algoritmo, `aud`, `exp`, `iat`/`nbf` con tolerancia propuesta de 5 s y `documentId === documentName`; luego consulta C1 (resolución de acceso vigente). Si C1 deniega, el documento no está activo o el usuario no existe, rechaza; si C1 no responde tras reintentos, falla cerrado. Aplica la decisión autoritativa: `readOnly` según rol y esquema, fijando `connection.readOnly`. El `role` del JWT es informativo; el vigente es siempre el de C1. Los fallos de autenticación lanzan cierre `4401 Unauthorized` (token/sesión) o `4403 Forbidden` (permiso), sin distinguir si el documento existe. Nunca se registra el token ni la cabecera de autorización. El hook `onTokenSync`/renovación de token en sesión activa queda como alternativa a evaluar, no es parte del contrato mínimo.
- **Consecuencias:** Toda conexión nueva pasa por C1; el coste de una consulta a Django por conexión se acepta por seguridad. El cliente debe distinguir 4401/4403 de cierres de red para no reconectar en bucle.
- **Verificación:** Pruebas L2/L3 de conexión sin permiso, token vencido, de otro documento, manipulado o con C1 caído; Viewer/Commenter no escriben ni con tramas construidas a mano; conexión con rol degradado durante la sesión (Etapa 4).

### ADR-103 — Contrato interno Django–Hocuspocus C1–C4

- **Estado:** Implementada parcialmente (2026-12-24): C1, C2 y C3 implementados; C4 permanece V1.
- **Contexto:** Ambos servicios deben comunicar decisiones de acceso, revocación y restauración sin acoplar sus tablas ni exponer endpoints al navegador; los servicios gratuitos pueden estar dormidos.
- **Decisión:** Endpoints versionados bajo `/internal/v1/`, con HTTPS, `Authorization: Bearer <INTERNAL_SERVICE_SECRET>` (secreto independiente de las claves JWT y de `DJANGO_SECRET_KEY`, comparado en tiempo constante), `X-Request-Id` y errores `{ "error": { "code", "message" } }`. Endpoints: **C1** `POST /internal/v1/collab/access/resolve` (Hocuspocus → Django; `documentId` + `userIds` → estado del documento, `contentEpoch`, `schemaVersion` y por usuario `allowed`, `role`, `readOnly`); **C2** `POST /internal/v1/documents/{documentId}/access-changed` (Django → Hocuspocus; `eventId`, `reason`, `userIds` opcional; si falta `userIds`, todos los conectados); **C3** `POST /internal/v1/users/{userId}/access-changed` (Django → Hocuspocus; `eventId`, `reason`; cierra conexiones del usuario con `4401`); **C4 [V1]** `POST /internal/v1/documents/{documentId}/restore` (Django → Hocuspocus; `eventId`, `snapshotId`, `expectedEpoch`, `actorUserId`). Las mutaciones llevan `eventId` para idempotencia (caché en memoria de corta duración). Si el documento no está cargado o no tiene conexiones, C2/C3 responden `{ ok: true, closed: 0, ... }`. Los endpoints `/internal/` no se publican por el proxy del frontend. Reintentos propuestos: tiempo de conexión 2 s, total 5 s, hasta 3 intentos con retroceso 200/500/1000 ms y jitter ante red, timeout o 5xx; sin reintento ante 4xx salvo 429.
- **Consecuencias:** C2/C3 son best-effort con reintentos; si fallan, la revalidación periódica y `onAuthenticate` cierran la ventana. C1 es el punto de verdad para permisos. La verificación de red privada en Render Free se hará en la Etapa 6; el secreto es obligatorio aunque no haya red privada.
- **Verificación:** Pruebas L3 de autenticación interna, validación de cuerpo, idempotencia por `eventId` y errores; pruebas L2 de C2/C3 con conexiones activas y de C4 en Etapa 7.

### ADR-104 — Revocación por push y revalidación periódica

- **Estado:** Implementada parcialmente (2026-12-24): push C2/C3 y revalidación implementados; falta validación de carga activa.
- **Contexto:** Un token corto limita la ventana, pero no corta una sesión ya abierta cuando el permiso cambia; tampoco se pueden hacer sondeos constantes a Neon (RNF-010).
- **Decisión:** Django notifica a Hocuspocus después del commit (`transaction.on_commit`) mediante C2 (cambio/retiro de permiso directo, rol o baja de miembro, eliminación de documento/workspace) y C3 (logout, desactivación de cuenta). Hocuspocus aplica: sin acceso → cierre `4403 Forbidden`; rol reducido a lectura → `connection.readOnly = true` y stateless `role-changed`; rol ampliado → `readOnly = false` y notificación; cambio de epoch → tratar como restauración/`ResetConnection`. Como respaldo, revalida permisos cada 30 s propuestos (`ACCESS_REVALIDATION_INTERVAL_MS`) **solo para documentos con al menos una conexión WebSocket activa**; sin conexiones no hay temporizador ni consultas. Ante fallo de revalidación reintenta con retroceso; si no hay ninguna revalidación exitosa desde `tokenExpiresAt + gracia` (gracia propuesta 30 s), cierra con `4401 Unauthorized` para forzar reconexión y token nuevo. El cliente no reintenta automáticamente en bucle tras `4403`; deja la copia local en solo lectura (ADR-012).
- **Consecuencias:** La ventana de revocación normal es de hasta 30 s si falla el push; los tokens de 60–300 s y la revalidación acotan sesiones no autorizadas. El TTL, el intervalo y la gracia son parámetros a medir en Etapa 4.
- **Verificación:** Escenarios 11, 20 y 24; simular caída de C1/C2, comprobar cierre por gracia y ausencia de conexiones/consultas cuando no hay usuarios activos (Etapa 4).

### ADR-105 — Transacción de guardado, carga e inicialización

- **Estado:** Implementada parcialmente (2026-12-24): tablas, carga, guardado y proyección implementados; el rol restringido y el test de carga quedan pendientes.
- **Contexto:** El estado Yjs y su proyección deben quedar confirmados juntos; dos guardados simultáneos o una sala que arranca con estado obsoleto pueden corromper datos.
- **Decisión:** `onLoadDocument` lee `DocumentState`: si existe, devuelve el `Uint8Array` almacenado (nunca reconstruye el Y.Doc desde JSON/HTML); si no existe, aplica la regla de inicialización única (ADR-106). Si el epoch de la base no coincide con el de la autorización, recarga o rechaza para reintentar con token nuevo. `onStoreDocument` usa un mutex por documento en el proceso (única instancia de Hocuspocus) y una transacción SQL corta: `SELECT ... FOR UPDATE` del estado con comprobación de `content_epoch`; `UPDATE document_state` con `yjs_state = Y.encodeStateAsUpdate(doc)`, `revision + 1`, `updated_at`; `UPSERT document_projection` con `source_revision = revision`; `UPDATE documents SET title = ..., updated_at = now()`. Si el epoch no coincide, aborta. Ante fallo de base, registra error estructurado sin contenido, no actualiza la marca de persistencia, envía `persist-error` (con límite de frecuencia) y relanza para que Hocuspocus conserve el documento en memoria y reintente. El rol restringido de Hocuspocus recibe `UPDATE` a nivel de columna de `Document.title` y `Document.updated_at` (matiz sobre ERS 8.5), lo que se definirá con `GRANT` en migraciones propias.
- **Consecuencias:** Estado y proyección se confirman o fallan juntos; la proyección se puede reconstruir desde `yjs_state`. Una transacción corta reduce el tiempo de retención de conexiones del pooler. Los reintentos exactos de `onStoreDocument` de Hocuspocus se validarán en Etapa 4.
- **Verificación:** Escenario 17 (reproyección), escenario 19 (Neon caída no muestra "Guardado"), reinicio ordenado/abrupto (escenario 7), inicialización simultánea (escenario 16), permisos del rol restringido (Etapa 1/2).

### ADR-106 — Inicialización única de la estructura según `Document.origin`

- **Estado:** Implementada parcialmente (2026-12-24): documentos `server`/`client` diferenciados y el servidor no crea estructura para documentos offline.
- **Contexto:** Si dos participantes crean la estructura inicial a la vez, aparecen títulos, campos o listas duplicadas; los documentos offline no existen en el servidor cuando se crea su Y.Doc.
- **Decisión:** La estructura inicial se crea una sola vez según `Document.origin`: si el documento nace en línea (`origin = server`), Hocuspocus la construye en `onLoadDocument` a partir del manifiesto de la plantilla de la colección y la persiste atómicamente con `INSERT ... ON CONFLICT (document_id) DO NOTHING`, volviendo a leer la fila ganadora antes de servir la sala. Si el documento nace offline o como invitado importado (`origin = client`), el servidor devuelve un documento vacío (o la fila vacía existente) y no crea `meta` ni campos; la estructura la crea el cliente una sola vez. Los documentos de invitado nunca llegan al servidor hasta que se importan (RF-030).
- **Consecuencias:** Dos clientes que abren una receta nueva simultáneamente no duplican estructura; una caída antes del primer guardado no pierde la inicialización ya insertada. Se necesita conocer el `origin` en el servidor y probar la carrera de inserción.
- **Verificación:** Escenario 16 y prueba de dos aperturas concurrentes; documentos `origin = client` no deben recibir estructura del servidor (Etapa 4/5).

### ADR-107 — "Guardado en la nube" con mensajes stateless y vectores de estado

- **Estado:** Implementada parcialmente (2026-12-24): mensajes `persisted`, epoch/revisión y estado de cliente implementados; comparación completa de state vectors pendiente de pruebas.
- **Contexto:** El cliente debe distinguir "el servidor recibió mi cambio" de "Neon confirmó mi cambio"; además puede seguir editando mientras llega la confirmación.
- **Decisión:** Mensajes stateless JSON del servidor al cliente, campo `v: 1`: `persisted` (`revision`, `epoch`, `stateVector` en base64 de `Y.encodeStateVector`), `persist-error` (`retryInMs`), `role-changed` (`role`, `readOnly`) y `restored` (`epoch`). Se envían con `connection.sendStateless`/`document.broadcastStateless` después del COMMIT y se reciben con `onStateless`. El cliente decodifica el vector persistido con `Y.decodeStateVector` y muestra "Guardado en la nube" solo cuando, para cada `clientID` de su vector local, el reloj persistido es mayor o igual; si sigue editando, vuelve a "Guardado en este dispositivo". Si `epoch` no coincide con el conocido, no marca guardado. `persisted` se conserva en IndexedDB para reabrir offline con la última confirmación conocida. Los mensajes stateless no autorizan nada.
- **Consecuencias:** La confirmación de guardado es verificable y no depende de un simple `synced`; un fallo de persistencia nunca puede mostrar "Guardado". Requiere definir el formato exacto y probar la comparación de vectores con updates concurrentes.
- **Verificación:** Escenarios 6, 19 y 22; pruebas unitarias de cobertura de vectores (incluido el caso de seguir editando) y de `persist-error` (Etapa 4).

### ADR-108 — Desajuste de esquema de contenido y `enableContentCheck`

- **Estado:** Implementada parcialmente (2026-12-24): mismatch de esquema emitido por Django y edición solo lectura en el cliente; `enableContentCheck` depende de validar una compatibilidad completa en navegador.
- **Contexto:** Tiptap, con `enableContentCheck: false`, elimina nodos desconocidos y sincroniza esa eliminación, incluso desde clientes de solo lectura; un cliente con una versión anterior puede destruir contenido que no entiende.
- **Decisión:** El cliente declara `contentSchemaVersion` al pedir el token. Si no coincide con `content_schema_version` del documento, Django emite `readOnly: true` (aunque el rol sea Owner/Editor) e informa la versión del documento; Hocuspocus aplica `connection.readOnly`. Todos los clientes montan Tiptap con `enableContentCheck: true` y manejan `onContentError`: pasan el editor a solo lectura, muestran un aviso y no llaman a `setContent`; solo se llama a `disableCollaboration()` si el usuario decide recargar/cerrar. Requiere `@tiptap/extension-collaboration` ≥ 3.33.0 y `@tiptap/y-tiptap` ≥ 3.2.0. La proyección del servidor valida los datos sin confiar en el esquema del cliente.
- **Consecuencias:** Un cliente incompatible puede leer y ver lo que entiende, pero no escribir hasta actualizar; el contenido desconocido se conserva. Se debe probar con un documento que contenga un nodo que el cliente no conozca.
- **Verificación:** Prueba real de `enableContentCheck`/`contentError` y del comportamiento de `disableCollaboration()` en Etapa 4/5; escenario de desajuste de esquema.

### ADR-109 — Awareness con identidad fijada por el servidor

- **Estado:** Propuesta (Etapa 4).
- **Contexto:** Los estados de awareness los envía el cliente y pueden ser falsificados; la presencia debe ser útil sin filtrar datos privados.
- **Decisión:** Awareness usa el protocolo de `y-protocols` (efímero, no se persiste). En `beforeHandleAwareness`, Hocuspocus reemplaza `state.user` por la identidad verificada del contexto (`id`, `displayName`, `avatarUrl` opcional, color asignado por el servidor) y descarta o sanea cursor, selección y `activeField` con tipos/tamaños inválidos. El cliente solo aporta posición, selección y campo activo. Viewer y Commenter tienen `readOnly` para el Y.Doc pero su awareness se acepta. Al cerrar la conexión, Hocuspocus elimina el estado; el cliente limpia estados remotos con `removeAwarenessStates` para evitar presencia fantasma. No se incluyen correo, rol, token ni IDs de otros documentos.
- **Consecuencias:** Un usuario no puede suplantar a otro en presencia; los cursores y campos activos siguen funcionando en solo lectura. El formato exacto de `CollaborationCaret` con atributos extra y la efectividad de `beforeHandleAwareness` se validan en Etapa 4.
- **Verificación:** Pruebas L2/L4 de suplantación, tipos inválidos, desconexión y limpieza de estados; escenario de presencia.

### ADR-110 — Restauración V1: reemplazo, epoch y bloqueo

- **Estado:** Implementada localmente en Etapa 7; migraciones y 83 pruebas backend verificadas en Neon schema-only, E2E UI dirigidos verificados localmente. Integración Hocuspocus/PostgreSQL, clientes offline y concurrencia siguen pendientes.
- **Contexto:** Un update antiguo de Yjs no revierte el contenido; además puede haber usuarios editando o desconectados con cambios locales.
- **Decisión:** Django autoriza (Owner), valida el snapshot y llama a C4 con `{ eventId, snapshotId, expectedEpoch, actorUserId }`. Hocuspocus adquiere el lock por documento, pone `readOnly` temporalmente a todas las conexiones, obtiene una conexión directa con `openDirectConnection(documentName, context)`, guarda un snapshot pre-restauración (`reason = pre_restore`), carga el snapshot elegido en un Y.Doc temporal y reemplaza el contenido de los tipos raíz gestionados dentro de una transacción sobre el documento vivo (no aplica el estado viejo encima). Persiste el estado reemplazado, incrementa `content_epoch` comprobando `expectedEpoch`, incrementa `revision` y recalcula la proyección. Difunde `restored { epoch }`, cierra con `ResetConnection` (4205) y responde `{ ok, newEpoch, revision, preRestoreSnapshotId }`. Es idempotente por `eventId`; dos restauraciones simultáneas: la segunda recibe `409` por `expectedEpoch`. Al volver, un cliente con epoch anterior no fusiona: ofrece guardar sus cambios como copia o descartarlos y recargar.
- **Consecuencias:** La restauración conserva el historial y no resucita contenido quitado por clientes offline. La prueba C4 local cubre reemplazo de Yjs, evento, proyección pre-restauración y cierre de cliente conectado.
- **Verificación:** Prueba C4 con provider real y flujo UI local de restore/recarga correctos; suite PostgreSQL (83 pruebas) ejecutada en Neon schema-only. Quedan pruebas integradas con Hocuspocus/PostgreSQL, cliente offline y contención de dos restauraciones.

### ADR-111 — Límites y parámetros iniciales ajustables con mediciones

- **Estado:** Propuesta (Etapas 4/5; valores a confirmar con pruebas).
- **Contexto:** Hay que fijar valores concretos para empezar sin optimizar a ciegas; la ERS exige medir latencia y fijar números cuando exista entorno de referencia (RNF-002).
- **Decisión:** Valores iniciales propuestos: `websocketOptions.maxPayload` = 1 MiB configurable (`COLLAB_MAX_PAYLOAD_BYTES`); `debounce` 2000 ms y `maxDebounce` 10000 ms; `timeout` 60000 ms; `maxPendingDocuments` 100; `maxUnauthenticatedQueueSize` 5 MiB y `maxUnauthenticatedQueueMessages` 1000 (valores por defecto verificados de Hocuspocus 4); TTL de token 120 s (rango 60–300); revalidación 30 s; gracia tras expiración 30 s; reintentos internos 3 con 200/500/1000 ms y jitter; `flushDelay` desactivado inicialmente. Límites de proyección (longitudes, cantidad de ingredientes/pasos/categorías, tamaño de JSONB) se fijan en Etapa 5 con pruebas. No hay sondeos periódicos.
- **Consecuencias:** Todos estos valores son configurables por entorno cuando se implementen; se ajustan con mediciones de sincronización, latencia y tamaño de documento en Etapa 4/5.
- **Verificación:** Pruebas de carga moderadas y mediciones de latencia; prueba de mensaje > `maxPayload` con cierre `1009`; revisión de tiempos de debounce y gracia.

### ADR-112 — Estrategia de pruebas de colaboración por niveles

- **Estado:** Propuesta (pruebas a automatizar desde Etapa 4; V1 en Etapa 7).
- **Contexto:** Que el cursor se mueva no demuestra integridad del contenido; hay que probar concurrencia, persistencia, autorización y offline con aserciones de contenido.
- **Decisión:** Niveles: **L1** Yjs puro (Vitest, dos o más Y.Doc en proceso, actualizaciones aplicadas directamente) para semántica CRDT; **L2** Hocuspocus real + providers + PostgreSQL de prueba para hooks, auth, readOnly, awareness, persistencia, marcas stateless, revocación y epoch; **L3** API Django/DRF y contrato interno con pytest/pytest-django; **L4** E2E con Playwright, sesiones/contextos separados, IndexedDB y service worker reales; **L5** operación (reinicios ordenado/abrupto, suspensión de Neon, cuotas, latencia de despertar). Los 26 escenarios de la ERS 16.2 se mapean en [COLLABORATION.md](COLLABORATION.md), sección 14, con esperas por evento o temporizadores falsos (no `sleep` largos) y aserciones de contenido/proyección. El detalle y los resultados se mantienen en `docs/TESTING.md` (ya creado en Etapa 1); la suite de colaboración L1–L5 se implementa más adelante.
- **Consecuencias:** Se necesita PostgreSQL de prueba (rama Neon descartable o contenedor local; hoy no hay Docker ni credenciales en el entorno). Las pruebas de red real son más lentas e inestables; los puntos de fallo se controlan donde sea posible. El alcance es una sola instancia de Hocuspocus.
- **Verificación:** Hay pruebas parciales de L2/L3, incluida restauración C4 local, Playwright de etapas anteriores y E2E UI dirigidos de Etapa 7; 83 pruebas backend pasaron en Neon schema-only. L1–L5 completos, matriz ERS §16.2 y seguridad ERS §10.4 siguen pendientes. Los resultados actuales están en [TESTING.md](TESTING.md).

---

## C. Decisiones pendientes de confirmación (ERS 24.2)

| ID | Pregunta | Recomendación | Resolver antes de | Estado |
|---|---|---|---|---|
| D-1 | ¿Se podrá cambiar la plantilla de una colección con contenido— | No; crear otra colección. | Etapa 5 | Confirmada |
| D-2 | ¿Los Editores pueden cambiar el diseño? | Solo Owner en MVP. | Etapa 5 | Confirmada |
| D-3 | ¿Región de Neon y servicios— | La que ofrezca todo lo necesario con menor latencia (Ohio sugerida en 18.4). | Etapa 1 | Confirmada por el usuario (2026-12-24): Ohio (`us-east-2`); ver ADR-014 |
| D-4 | ¿Neon Object Storage u otro proveedor— | Neon si cubre región y cuota. | Etapa 5 | Confirmada |
| D-5 | ¿Cuántos snapshots y por cuánto tiempo— | 30 automáticos + 10 manuales por documento, sin vencimiento por antigüedad. | Etapa 7 | **Confirmada por el usuario** |
| D-7 | ¿Las colecciones tendrán vista pública— | No en MVP ni V1. | Antes de V1 | Pendiente |

**Decisiones ya tomadas por el usuario/ERS:** D-1–D-6 salvo D-7, D-8 y D-5 (política de retención confirmada: 30 automáticos + 10 manuales por documento, sin vencimiento por edad).

---

## D. Supuestos a confirmar (ERS 24.1)

| ID | Supuesto usado en la planificación | Impacto si cambia | Confirmar antes de | Estado |
|---|---|---|---|---|
| S-1 | El MVP tiene Documento libre y Receta; la wiki es V1. | Alcance y esfuerzo de las etapas 5 y 8. | Etapa 5 (idealmente al confirmar alcance) | Confirmado |
| S-2 | Plantilla, tema y layout se configuran por colección. | Modelo de colecciones y diseñador. | Etapa 5 | Confirmado |
| S-3 | Los permisos directos solo amplían acceso. | Resolución del rol efectivo en Django y C1; permisos del workspace. | Etapa 2 | Confirmado |
| S-4 | Portada de hasta 5 MB; JPEG, PNG o WebP. | Validaciones de carga, S3 y cuotas. | Etapa 5 | Confirmado |
| S-5 | La propuesta de plantillas se recibió de forma parcial; cotejar las secciones anteriores con la ERS. | Nota de trazabilidad; no bloquea por sí sola. | Revisar con Etapa 5 | Nota abierta |
| S-6 | El invitado usa solo Documento libre y ve las plantillas como vista previa. | Modo invitado y plantillas (etapas 3 y 5). | Etapas 3 y 5 | Confirmado |

---

## E. Regla para nuevas decisiones

Toda decisión que cambie tecnologías, arquitectura, modelo de datos o seguridad se registra aquí como ADR nuevo con estado **Propuesta** hasta que el usuario la confirme o la implementación la valide. Las preguntas D-n y los supuestos S-n solo se marcan como resueltos cuando el usuario los confirme; no se resuelven por inferencia (ERS 0.1.13). Ninguna decisión de este registro implica código implementado: el estado real de avance está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## D. Decisiones de sesión 2026-12-26 (Etapas 11-17)

### D-2026-12-26-01 — Exportación PDF/DOCX queda pendiente
- **Decisión:** no implementar PDF/DOCX en esta sesión; se entrega exportación MD/HTML/TXT/JSON.
- **Motivo:** prioridad a cerrar brechas funcionales/UX/CI y evitar añadir dependencias complejas sin validación.
- **Estado:** pendiente para Etapa 19.

### D-2026-12-26-02 — Campo dedicado `ActivityEvent.success`
- **Decisión:** agregar `success` booleano en `ActivityEvent` (default `true`) en vez de inferir por `metadata`.
- **Motivo:** filtrado/admin más claro y estable.

### D-2026-12-26-03 — UI en paleta gris + verde apagado
- **Decisión:** abandonar acentos neon y usar paleta gris + verde apagado con estados de botón visibles.
- **Motivo:** preferencia de usuario y mejor legibilidad/consistencia visual.

### D-2026-12-26-04 — Acceso a activity para usuarios con permiso directo
- **Decisión:** permitir lectura de actividad a usuarios con permiso directo sobre documentos del workspace, pero sin exponer eventos admin sensibles a no owners.
- **Motivo:** corregir fallo CI y mantener principio de mínimo privilegio.

## D. Decisiones de sesión 2026-12-30 (Etapa C — seguridad y responsive)

### D-2026-12-30-01 - Throttles por usuario/email y cuotas de mutación
- **Decisión:** sumar throttles DRF reutilizables en `config/throttling.py` con scopes `write` (180/min), `create` (30/min), `upload` (20/min), `auth_email` (5/min, hash de email normalizado) y `analytics` (30/min/IP), aplicados solo a métodos mutantes y con respaldo por IP. `AuthEmailRateThrottle` complementa (no reemplaza) el límite por IP.
- **Motivo:** frenar bots/cuentas autenticadas que crean datos o suben assets en masa sin afectar lecturas normales; las tasas tienen fallback para suites con `override_settings` parciales.
- **Nota operativa:** la caché actual es `LocMem` con 1 worker en Render free; al escalar a pago migrar a Redis/Upstash para límites compartidos entre instancias.

### D-2026-12-30-02 - Fail-fast de configuración y superficie de documentación/admin
- **Decisión:** con `DJANGO_DEBUG=false`, `DJANGO_SECRET_KEY` es obligatoria, distinta del valor de desarrollo y de al menos 32 caracteres (`resolve_secret_key`). `SECURE_SSL_REDIRECT` queda activo por defecto en producción y explícito en `render.yaml` (desactivado en `settings_e2e.py` para pruebas HTTP locales). `/api/v1/schema/` y `/api/v1/docs/` requieren `ENABLE_API_DOCS` (por defecto solo con DEBUG; `True` en e2e). El login de Django admin tiene límite de 5 POST/min por IP mediante middleware.
- **Motivo:** evitar arranques productivos con secreto conocido o sin HTTPS, reducir enumeración de API y fuerza bruta al admin sin añadir dependencias.

### D-2026-12-30-03 - Endurecimiento de uploads S3, Yjs y DOCX
- **Decisión:** las URLs prefirmadas `put_object` incluyen `ContentLength` firmado (el navegador lo envía automáticamente al hacer PUT del Blob); si `AssetConfirmView` detecta tamaño inválido o MIME distinto, borra el objeto en S3 y elimina el registro pendiente. `CollabPersistView` rechaza con 413 estados Yjs mayores a `COLLAB_MAX_YJS_STATE_BYTES`; la importación DOCX rechaza archivos con más de `DOCX_MAX_ENTRIES` entradas o más de `DOCX_MAX_UNCOMPRESSED_BYTES` descomprimidos antes de parsear.
- **Motivo:** evitar objetos huérfanos o abuso de almacenamiento/CPU/RAM por parte de usuarios autenticados o servicios internos.
- **Pendiente recomendado:** regla de lifecycle en el bucket para limpiar objetos `pending` no confirmados y probar CORS con `Content-Length` en preflight si el proveedor lo exige.

### D-2026-12-30-04 - Patrón de overlays y objetivos táctiles
- **Decisión:** overlays fuera del árbol con `createPortal(..., document.body)`, sin ancestros con `transform` persistente; notificaciones como bottom sheet en móvil (<640px) y popover con `max-height` limitado por viewport en el resto; modales con cabecera/cuerpo scrollable/pie fijo, Escape y clic afuera; `AppShell` sin `overflow-hidden`; en `pointer: coarse` los controles principales tienen `min-height: 44px`.
- **Motivo:** evitar recortes y modales fuera de pantalla causados por containing blocks de `transform`/`overflow`, y mejorar uso táctil real. El teclado virtual queda a merced de `interactive-widget=resizes-content` en Chromium y requiere validación física en iOS/Android.

### D-2026-12-30-05 - Sanitización de búsqueda y limpieza offline al cerrar sesión
- **Decisión:** el frontend sanitiza el HTML resaltado de búsqueda (`sanitizeHighlightHtml`: solo `<mark>` sin atributos) aunque el backend ya escape; al hacer logout o recibir 401 se borran metadatos e IndexedDB `coopedocs.cloud.*`, sin tocar `coopedocs.guest.*`/historial invitado.
- **Motivo:** defensa en profundidad contra XSS y reducción de exposición de datos en dispositivos compartidos. Persisten riesgos de datos locales sin cifrado si el dispositivo es comprometido; se documenta como limitación aceptada.

### D-2026-12-30-06 - Medición estable de paginación ante saltos de página
- **Decisión:** calcular las alturas de los gaps a partir de su altura renderizada real (`Math.round(spacer) + DOC_PAGE_GAP + padTop`) y usar esa misma altura para descontar gaps existentes y acumular el desplazamiento de los nuevos; tras despachar una transacción de paginación se ignora el `ResizeObserver` del papel durante 120 ms.
- **Motivo:** evitar que el redondeo CSS de los widgets y la realimentación del `ResizeObserver` generen un bucle de medición en documentos largos sobre pantallas angostas (oscilación de páginas observada en 390 px).

### D-2026-12-30-07 - Verificación de Google Search Console servida desde el frontend estático
- **Decisión:** versionar el archivo `frontend/public/googlea00b8345bc0aca00.html` para que el build de Render lo copie a `dist/` y quede disponible en la raíz del dominio. El `SITE_URL` de Render genera `robots.txt` y `sitemap.xml` con `https://coopedocs.onrender.com` en el build de producción.
- **Motivo:** habilitar la verificación de propiedad por archivo HTML en Search Console sin tocar la API ni añadir rutas al backend.

### D-2026-12-30-08 - Apertura directa de archivos desde el sistema operativo
- **Decisión:** consumir `window.launchQueue` en `main.tsx`, normalizar `File`/`FileSystemFileHandle`, encolar en un módulo en memoria (`launchFiles.ts`) y navegar por SPA a `/open-file` con `navigateTo` + `popstate` (nunca `location.assign`). `OpenFilePage` se suscribe a nuevas aperturas, espera la resolución de sesión cuando no hay usuario cacheado y conserva la importación manual. Manifest PWA con `launch_handler.client_mode = "focus-existing"`.
- **Motivo:** en la implementación anterior la recarga completa perdía los archivos en memoria y el montaje único de `OpenFilePage` no atendía lanzamientos tardíos; además el handle real de la API requiere `getFile()`.
- **Alcance/limitación:** funciona con la PWA instalada en navegadores Chromium de escritorio; en pestañas normales el SO no puede inyectar archivos por seguridad. La importación manual sigue siendo el fallback y no cambia permisos, validaciones ni límites del backend.
- **Icono de archivo en Windows:** el `DefaultIcon` del ProgId de la PWA es un ajuste del registro de Windows (se corrigió localmente para el equipo del usuario); no se versiona ni se modifica desde la app.

### D-2026-12-30-09 - Uso offline y cuotas del plan gratuito
- **Decisión:** documentar que el uso offline de la PWA (service worker + IndexedDB) no genera tráfico a Render/Neon y por lo tanto no consume horas-instancia ni CU-hours; el sitio estático no consume horas-instancia. El límite de Render Free es de 750 horas-instancia/mes por workspace, compartidas entre API y colaboración (que se duermen a los 15 min sin tráfico), más 5 GB de egreso/mes y 500 min de build/mes en Hobby. Neon Free otorga 100 CU-hours/proyecto/mes, 1 GB de storage y 5 GB de transferencia, con scale-to-zero a los 5 min.
- **Motivo:** dejar explícito el consumo real para uso regular y evitar keep-alive/pings innecesarios; con uso normal de portafolio el consumo queda muy por debajo de los límites, pero dejar una sesión de edición abierta 24/7 o pings constantes sí puede agotar las horas.
