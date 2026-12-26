# Coope Docs — Arquitectura colaborativa (diseño)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-24 |
| Estado | Diseño inicial 23.2; Etapas 4 y 7 implementadas localmente. Etapa 7: 83 pruebas backend en Neon schema-only, E2E UI dirigidos y correo SMTP recibido; matriz completa de concurrencia/offline pendiente |
| Prompt | 23.2 — Arquitectura colaborativa |
| Referencias ERS | 8.4–8.7, 9, 10, 12, 14, 16.2, 18 |
| Ámbito | MVP (salvo lo marcado [V1]) |

## 0. Convención de fuentes

En este documento se distingue siempre entre:

- **[VERIFICADO]** Comportamiento o API de biblioteca/servicio comprobado en la documentación oficial listada en la sección 16 (consultada el 2026-12-24).
- **[CONTRATO PROPIO]** Diseño de Coope Docs que todavía no existe en código. Deberá implementarse y probarse en las etapas indicadas. Los nombres de endpoints, claims, campos stateless y tablas son propuestas de este diseño.
- **[A VERIFICAR EN ETAPA x]** Detalle que la documentación oficial no garantiza del todo o que depende de la versión fijada y debe comprobarse con una prueba real antes de darlo por bueno.

El diseño original se escribió antes de implementar las Etapas 4 y 7. Actualmente `collaboration/src/app.ts`, `backend/apps/documents/` y los componentes de `frontend/src/features/collaboration/` contienen JWT/C1–C4, persistencia/proyección, revocación, comentarios y restauración. Las tablas y contratos descritos aquí son referencia arquitectónica: para el comportamiento real prevalece el código y el avance verificado está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) y [TESTING.md](TESTING.md). Las migraciones y 83 pruebas backend pasaron en Neon schema-only; los E2E UI dirigidos pasaron localmente y un correo SMTP llegó al inbox. Quedan la matriz completa de concurrencia/offline, integración Hocuspocus/PostgreSQL y la investigación de tildes que aparecieron como `?`.

---

## 1. Objetivo y principios

La colaboración de Coope Docs debe permitir que varias personas editen a la vez el texto y el contenido estructurado del mismo documento, con presencia y cursores, trabajando también sin conexión, y con la garantía de que "Guardado" significa que el contenido está confirmado en Neon.

Principios aplicados (ERS 4.2):

1. Integridad del contenido antes que complejidad visual.
2. Seguridad en el servidor, no solo en la interfaz.
3. Una sola fuente de verdad por dato.
4. Primero local: lo escrito se guarda en el dispositivo y después se sincroniza.
5. No reinventar lo que resuelven Yjs, Hocuspocus y Tiptap.
6. Sencillez operativa: una instancia de Hocuspocus, sin Redis (ERS 8.6, RNF-005).

---

## 2. Vista general

```mermaid
flowchart LR
    subgraph NAV["Navegador (no confiable)"]
        UI["React + Tiptap 3"]
        YD["Y.Doc + Yjs"]
        IDB["y-indexeddb"]
        PRV["Hocuspocus Provider 4"]
        UI <--> YD
        YD <--> IDB
        YD <--> PRV
    end

    subgraph SERV["Servidores (confiables)"]
        API["Django REST API<br/>sesiones, permisos, JWT,<br/>configuración, metadatos"]
        COL["Hocuspocus 4<br/>salas, auth, sync, awareness,<br/>persistencia, proyección"]
    end

    DB[("Neon PostgreSQL<br/>metadatos · document_state<br/>document_projection · snapshots")]
    S3[("Almacenamiento S3<br/>(imágenes)")]

    UI -- "HTTPS: API REST + cookie de sesión + CSRF" --> API
    PRV -- "WSS: sala = UUID del documento<br/>token JWT en el handshake" --> COL
    API -- "HTTPS interno + secreto de servicio" --> COL
    COL -- "HTTPS interno + secreto de servicio" --> API
    API -- "pooler (PgBouncer, transacción)" --> DB
    COL -- "pooler, rol restringido" --> DB
    API -- "URLs prefirmadas" --> S3
```

**Frontera de confianza:**

- El navegador no es confiable: puede enviar IDs, roles, tokens manipulados, actualizaciones Yjs arbitrarias y mensajes stateless falsos.
- Django es la autoridad única sobre cuentas, sesiones, membresías, permisos, colecciones, metadatos, configuración visual y estado de los documentos. Es dueño del esquema completo de la base y de todas las migraciones (ERS 8.4).
- Hocuspocus no duplica reglas de negocio: valida criptográficamente el JWT, consulta el permiso vigente a Django por el contrato interno y aplica la decisión. Solo tiene la clave pública de firma y un rol restringido de base de datos.
- Neon solo es accesible desde los servidores con credenciales de entorno; nunca desde el navegador.
- El nombre de la sala (UUID del documento) no es un secreto: la autorización depende de la identidad y del permiso vigente, no de la dificultad de adivinar el ID (ERS 9.6).

---

## 3. Conexión

### 3.1 Extremos y nombres

- **Sala** [CONTRATO PROPIO]: `documentId` en formato UUID, el mismo de `Document.id` (generado por el servidor o por el cliente en creación offline, ERS 9.7). El `HocuspocusProvider` recibe `name: documentId`. No se usan nombres legibles ni rutas con información del workspace.
- **URL pública de WebSocket**: `COLLAB_PUBLIC_URL` (por ejemplo `wss://coope-collab.example/`). En desarrollo: `ws://localhost:<COLLAB_PORT>`. El token **no** viaja en la URL.
- **URL interna**: `COLLAB_INTERNAL_URL` para las llamadas Django → Hocuspocus de la sección 11. Puede compartir proceso con la pública o ser un puerto/red privada; el contrato exige que los endpoints `/internal/` requieran el secreto de servicio.
- **API**: `DJANGO_INTERNAL_API_URL` para las llamadas Hocuspocus → Django.

### 3.2 Configuración del provider (cliente)

Opciones de `HocuspocusProvider` y `HocuspocusProviderWebsocket` verificadas en la documentación oficial:

| Opción | Valor propuesto | Notas |
|---|---|---|
| `url` | `wsUrl` devuelto por `collab-token` | — |
| `name` | `documentId` (UUID) | Una sala por documento lógico |
| `document` | `Y.Doc` creado por la aplicación (el mismo que usa Tiptap y `y-indexeddb`) | — |
| `token` | función `async` que solicita un token nuevo a Django | [VERIFICADO] admite cadena, función o Promise. [A VERIFICAR EN ETAPA 4] que la función se invoque en cada intento de autenticación/reconexión |
| `awareness` | por defecto (adjunta al `Y.Doc`) | [VERIFICADO] |
| `websocketProvider` | uno por documento; compartir socket entre documentos queda como optimización futura | — |
| `minDelay` | `1000` (valor por defecto) | — |
| `maxDelay` | `30000` (valor por defecto) | — |
| `factor` | `2` (valor por defecto) | — |
| `jitter` | `true` (valor por defecto) | — |
| `messageReconnectTimeout` | `30000` (valor por defecto) | — |
| `maxAttempts` | `0` (reintenta indefinidamente, valor por defecto) | La aplicación decide cuándo dejar de reintentar según el código de cierre (sección 3.5) |
| `flushDelay` | `false` inicialmente | Existe para agrupar actualizaciones salientes; se evaluará con mediciones de RNF-002 antes de activarlo |
| `onAuthenticationFailed`, `onSynced`, `onStatus`, `onStateless`, `onAwarenessUpdate`, `onClose`, `onDisconnect` | manejadores de la aplicación | Eventos verificados |

`onMaxAttemptsFailed` solo aplica si se fija `maxAttempts > 0`; con `0` el provider reintenta siempre.

### 3.3 Configuración del servidor Hocuspocus

Node.js 22 o superior es requisito de Hocuspocus 4 ([VERIFICADO]: `engines: node >= 22` en `@hocuspocus/server@4.11.0`; la ERS fija Node 24 LTS como objetivo).

| Opción | Valor propuesto | Estado |
|---|---|---|
| `name` | `coope-docs-collab` | — |
| `port` | `COLLAB_PORT` | — |
| `timeout` | `60000` (por defecto en v4; era 30 s en v3) | [VERIFICADO] |
| `debounce` | `2000` (por defecto) | [VERIFICADO] |
| `maxDebounce` | `10000` (por defecto) | [VERIFICADO] |
| `websocketOptions.maxPayload` | Propuesta inicial: 1 MiB configurable (`COLLAB_MAX_PAYLOAD_BYTES`) | [VERIFICADO] que la opción existe dentro de `websocketOptions` en v4. Valor a ajustar con pruebas de tamaño de documento |
| `maxUnauthenticatedQueueSize` | `5242880` (5 MiB, por defecto) | [VERIFICADO] |
| `maxUnauthenticatedQueueMessages` | `1000` (por defecto) | [VERIFICADO] |
| `maxPendingDocuments` | `100` (por defecto) | [VERIFICADO] |
| `quiet` | `false` en desarrollo; `true` en producción | [VERIFICADO] |

Hocuspocus aplica esos límites de preautenticación a mensajes recibidos antes de completar `onAuthenticate`, y cierra la conexión si se superan. Además, `timeout` actúa como plazo absoluto de autenticación hasta el primer documento autenticado ([VERIFICADO]).

### 3.4 Flujo de apertura [CONTRATO PROPIO]

1. El usuario autenticado abre un documento en la interfaz.
2. El cliente crea el `Y.Doc`, lo enlaza a `IndexeddbPersistence` (base local del usuario) y espera a que IndexedDB cargue antes de montar el editor (sección 8.6).
3. El cliente pide un token: `POST /api/v1/documents/{id}/collab-token/` con cookie de sesión y CSRF. Cuerpo propuesto:

   ```json
   { "contentSchemaVersion": 1 }
   ```

   `contentSchemaVersion` es la versión de esquema de contenido que el cliente sabe editar. Django la compara con la del documento (sección 5.3).

4. Respuesta `200` propuesta:

   ```json
   {
     "documentId": "9f1c2f7e-6a1e-4b4e-9a0e-3a6f2c9b1d20",
     "wsUrl": "wss://coope-collab.example/",
     "token": "<JWT compacto>",
     "expiresAt": "2026-12-24T15:04:05Z",
     "role": "editor",
     "readOnly": false,
     "contentEpoch": 3,
     "contentSchemaVersion": 1
   }
   ```

   Códigos: `401` sin sesión; `403`/`404` sin acceso (sin distinguir si el documento existe, para no filtrar información); `409` si el documento está en un estado no abrible; `503` si Neon/Django no está disponible, con reintento en el cliente.

5. El cliente crea `HocuspocusProvider` con `token` como función que repite el paso 3. El token se mantiene solo en memoria: **no** se guarda en `localStorage` ni en IndexedDB (ERS RF-002).
6. El provider envía el token en el mensaje de autenticación del protocolo; Hocuspocus ejecuta `onAuthenticate` (sección 4.4).
7. Si la autenticación y la autorización tienen éxito, Hocuspocus carga o inicializa el documento (sección 8.5) y sincroniza: intercambio de vectores de estado y actualizaciones faltantes.
8. El cliente espera `synced` para considerar la sala sincronizada. La edición puede empezar antes; los cambios locales quedan en el `Y.Doc` y en IndexedDB.

### 3.5 Códigos de cierre y reacción del cliente [CONTRATO PROPIO]

Códigos de cierre estándar de Hocuspocus ([VERIFICADO] en `@hocuspocus/common`):

| Código | Nombre | Uso en Coope Docs | Reacción del cliente |
|---:|---|---|---|
| 1009 | `MessageTooBig` | Mensaje que supera `maxPayload` | Mostrar error de tamaño; no reintentar en bucle |
| 4205 | `ResetConnection` | El servidor pide reiniciar la vista del documento (por ejemplo tras una restauración [V1]) | Recargar estado del documento y reconectar con token nuevo |
| 4401 | `Unauthorized` | Token ausente, inválido, vencido o sesión no válida | Pedir token nuevo una vez; si sigue fallando, pedir inicio de sesión; los cambios locales se conservan (solo en el dispositivo) |
| 4403 | `Forbidden` | Sin permiso vigente, permiso revocado o documento no disponible | **No** reintentar automáticamente; marcar el documento como sin permiso; copia local en solo lectura hasta que el usuario la descarte (D-8); ofrecer iniciar sesión con otra cuenta si corresponde |
| 4408 | `ConnectionTimeout` | Tiempo de conexión agotado | Reintentar con retroceso exponencial |

Los cierres sin código de la lista (caída de red, reinicio del servidor) se tratan como desconexión temporal y los gestiona la reconexión automática del provider. El cliente debe poder distinguir cierres de autenticación de cierres de red para no entrar en un bucle de reconexión infinita ante un 4403; esto se implementa con un manejador propio en la capa de aplicación y se prueba en la Etapa 4.

### 3.6 Reconexión y recuperación de la conexión [CONTRATO PROPIO]

- **Detección y reintento.** Ante una caída de red o un reinicio de Hocuspocus, el provider emite `onClose`/`onDisconnect` y reconecta con los valores por defecto de la sección 3.2 (`minDelay` 1000 ms, `maxDelay` 30000 ms, `factor` 2, `jitter` true, `maxAttempts` 0, `messageReconnectTimeout` 30000 ms). Cada intento vuelve a pedir un token nuevo con la función `token` (a validar en la Etapa 4) y pasa de nuevo por `onAuthenticate` y C1: renovar la conexión no reutiliza la autorización anterior.
- **Estados visibles.** Mientras no hay conexión, la interfaz muestra "sin conexión" o "reconectando"; la edición continúa en el `Y.Doc` y en IndexedDB, y el estado de guardado es "Guardado en este dispositivo", nunca "Guardado en la nube" sin una marca `persisted` que cubra el vector local (sección 8.7).
- **Reacción según el cierre** (complementa la sección 3.5). `4403` no reintenta automáticamente: el documento pasa a "sin permiso" y la copia local queda en solo lectura hasta que la persona la descarte o se resuelva el acceso (D-8). `4401` pide un token nuevo una vez; si la sesión venció, solicita ingresar y conserva los cambios locales; si el fallo persiste, no entra en bucle. `4205` recarga el estado del documento y reconecta con token nuevo. `4408`, `1009` y los cierres de red se tratan según la tabla de la sección 3.5. El manejador de la aplicación debe impedir que el provider siga reintentando tras un `4403`; el comportamiento exacto del provider se valida en la Etapa 4.
- **Al reconectar.**
  1. El cliente no descarta su `Y.Doc` local: el provider y el servidor intercambian vectores de estado y actualizaciones faltantes; Yjs converge (sección 6.1). Los cambios locales pendientes se envían y los remotos se aplican con el origen del provider.
  2. Hocuspocus carga el estado persistido o inicializa si corresponde (sección 8.5) y comprueba `content_epoch`. Si el epoch del servidor difiere del que el cliente conoce, no se fusionan automáticamente los cambios locales: se aplica el flujo de guardar copia o descartar (sección 10.2).
  3. La presencia remota se limpia al desconectarse (`removeAwarenessStates`, sección 7) y el cliente vuelve a publicar su estado local de awareness al reconectar.
  4. La interfaz pasa por "sincronizando" y "conectado"; solo muestra "Guardado en la nube" cuando llega una marca `persisted` que cubre el vector de estado local (sección 8.7).
- **Si Django, Neon o C1 no responden.** La reconexión falla cerrada; el cliente reintenta con retroceso y la edición local sigue disponible. Si no hay revalidación exitosa tras `exp` más la gracia, el servidor cierra con `4401` y el cliente renueva el token; cuando el servicio vuelve, la sala converge (secciones 9.3 y 13).
- **Pruebas.** Escenarios 6, 7, 19 y 21–24 de la sección 14; validación real de la función `token` y del comportamiento del provider tras `4401`/`4403` en la Etapa 4 (sección 15.3).

---

## 4. Autenticación y formato del token

### 4.1 Resumen

1. El usuario inicia sesión en Django con cookie de sesión `HttpOnly`, `Secure`, `SameSite` y protección CSRF; frontend y API comparten dominio mediante proxy (ERS 10.1, 18.4).
2. Django valida el permiso efectivo sobre el documento y emite un JWT de corta vida firmado con clave asimétrica.
3. Hocuspocus valida el JWT con la clave pública y confirma con Django que el acceso sigue vigente (sección 5.1).
4. El provider solicita un token nuevo en cada reconexión.

### 4.2 JWT [CONTRATO PROPIO]

- Formato: JWS compacto (`header.payload.signature`).
- Algoritmo propuesto: `EdDSA` (Ed25519). Alternativa admitida por la ERS: `RS256`. Hocuspocus debe aceptar solo el algoritmo configurado (lista blanca) y rechazar `none` o algoritmos simétricos.
- Cabecera:

  ```json
  { "alg": "EdDSA", "typ": "JWT", "kid": "collab-2026-12" }
  ```

- Carga útil propuesta:

  ```json
  {
    "iss": "coope-docs-api",
    "aud": "coope-docs-collab",
    "sub": "3c0a6f1e-8a55-4a9e-9d0e-2f7f1a2b3c4d",
    "documentId": "9f1c2f7e-6a1e-4b4e-9a0e-3a6f2c9b1d20",
    "role": "editor",
    "readOnly": false,
    "epoch": 3,
    "schemaVersion": 1,
    "iat": 1766588645,
    "exp": 1766588765,
    "jti": "b6f1c8a0-5f3e-4a0e-9c2b-7d1e2f3a4b5c"
  }
  ```

| Claim | Tipo | Descripción |
|---|---|---|
| `iss` | string | Emisor: Django (`coope-docs-api`) |
| `aud` | string | Audiencia fija: `coope-docs-collab` |
| `sub` | UUID string | Usuario autenticado |
| `documentId` | UUID string | Documento autorizado; debe coincidir exactamente con la sala |
| `role` | string | Rol efectivo en el momento de emisión: `owner`, `editor`, `commenter`, `viewer` (el "rol" de la ERS 10.1) |
| `readOnly` | boolean | `true` para `viewer` y `commenter`, y también si el `contentSchemaVersion` del cliente no coincide con el del documento |
| `epoch` | integer | `content_epoch` del documento al emitir (sección 10) |
| `schemaVersion` | integer | Versión de esquema de contenido del documento al emitir |
| `iat`, `exp` | integer (epoch segundos) | Emisión y vencimiento. `exp - iat` = TTL |
| `jti` | UUID string | Identificador del token para trazabilidad en logs (nunca se registra el token completo) |

- **TTL**: la ERS fija 60–300 s. Propuesta: 120 s por defecto, configurable con `COLLAB_TOKEN_TTL_SECONDS` entre 60 y 300.
- **Claves y rotación**: Django guarda la clave privada en entorno (`COLLAB_JWT_PRIVATE_KEY`); Hocuspocus solo recibe claves públicas (`COLLAB_JWT_PUBLIC_KEY`, con posibilidad de varias indexadas por `kid`). El `kid` permite publicar una clave nueva, firmar con ella y mantener la anterior para verificar hasta que venza el último token emitido con ella. Las claves nunca están en el repositorio.
- **Alcance**: el token solo autoriza la sala `documentId`; no sirve para la API REST ni para otra sala.
- **`jti`**: en el MVP no se mantiene una lista de revocación por `jti`; la revocación se resuelve por roles y notificaciones (sección 9). El `jti` se registra en logs estructurados para correlación.

### 4.3 Emisión en Django [CONTRATO PROPIO]

En `POST /api/v1/documents/{id}/collab-token/`:

1. Autenticar la sesión (cookie) y validar CSRF.
2. Resolver el permiso efectivo del usuario sobre el documento: rol de workspace como base,ampliado por permiso directo sobre el documento (S-3; solo amplía). Rechazar si no hay acceso o el documento/workspace está eliminado.
3. Leer `content_epoch` y `content_schema_version` vigentes.
4. Calcular `readOnly = role in {viewer, commenter} or (contentSchemaVersion del cliente != content_schema_version del documento)`.
5. Firmar el JWT con `exp = iat + TTL`, `jti = uuid4()`.
6. Responder con el JSON de la sección 3.4. No devolver datos internos innecesarios.

### 4.4 Validación en Hocuspocus (`onAuthenticate`) [CONTRATO PROPIO]

1. Leer `token` del payload de `onAuthenticate` ([VERIFICADO] el hook recibe `token`, `documentName`, `connection`, `requestHeaders`, `requestParameters`). Rechazar token vacío.
2. Verificar la firma con la clave pública correspondiente a `kid` y el algoritmo de la lista blanca; rechazar algoritmos no permitidos, `kid` desconocido, `aud` distinto de `coope-docs-collab`, `exp` vencido y `nbf`/`iat` futuros fuera de una tolerancia de reloj propuesta de 5 s.
3. Exigir `documentId === documentName`. Un token de otro documento se rechaza aunque la firma sea válida.
4. Confirmar el acceso vigente con Django mediante el contrato interno C1 (sección 11): `access/resolve` con `documentId` y `[userId]`. Si Django deniega, o el documento no está activo, o el usuario ya no existe, rechazar. Si Django no responde tras los reintentos, rechazar (fallo cerrado) con motivo genérico.
5. Aplicar el resultado autoritativo: `readOnly` según rol y esquema (sección 5.3). Asignar `data.connection.readOnly = true` cuando corresponda ([VERIFICADO] el hook expone `connection.readOnly`).
6. Devolver el contexto tipado que usarán los hooks posteriores:

   ```ts
   interface CollabContext {
     userId: string
     displayName: string
     role: "owner" | "editor" | "commenter" | "viewer"
     readOnly: boolean
     jti: string
     tokenExpiresAt: number
     contentEpoch: number
     contentSchemaVersion: number
     lastAccessCheckAt: number
     schemaMismatch: boolean
   }
   ```

7. Ante cualquier fallo lanzar un error con forma de evento de cierre: `4401 Unauthorized` para token inválido/vencido o sesión no válida; `4403 Forbidden` para permiso denegado. No distinguir hacia el cliente si el documento existe o no.
8. Nunca registrar el token ni la cabecera de autorización; registrar solo `jti`, `userId`, `documentId` y resultado.

Nota sobre `onTokenSync`: Hocuspocus 4.11 documenta un hook `onTokenSync` y `provider.sendToken()`/`connection.requestToken()` para renovar o revalidar tokens en una sesión activa. No es imprescindible para este diseño porque la revalidación periódica la inicia el servidor (sección 9.3). Se deja anotado como alternativa a evaluar en la Etapa 4; no forma parte del contrato mínimo.

---

## 5. Autorización

### 5.1 Capas de control

| Capa | Qué controla | Cómo |
|---|---|---|
| Django (API REST) | Cuentas, sesiones, membresías, permisos, colecciones, diseño, metadatos, comentarios [V1], versiones [V1], URLs prefirmadas | Autorización por objeto en cada vista; nunca confía en IDs o roles del cliente |
| Emisión de token | Acceso a una sala concreta y rol efectivo | Permiso efectivo + esquema; JWT firmado |
| Hocuspocus al conectar | Identidad del JWT, sala correcta y permiso vigente | `onAuthenticate`: verificación local + C1 |
| Hocuspocus en caliente | Escritura del contenido y cambios de permiso | `connection.readOnly`; revocación por C2/C3 y revalidación periódica |
| Base de datos | Daño colateral si falla la lógica de aplicación | Rol restringido de Hocuspocus (sección 8.2) |
| Almacenamiento de imágenes | Lectura solo con permiso | URL prefirmada de corta duración generada por Django |

Regla general: el frontend puede ocultar controles, pero **nunca** es la autoridad. Los permisos se aplican en servidor.

### 5.2 Roles efectivos [CONTRATO PROPIO]

En el MVP no existen permisos que resten acceso (S-3, pendiente de confirmación): el rol efectivo sobre un documento es el rol de la membresía del workspace, ampliado como máximo al indicado por un permiso directo sobre el documento. Propuesta de orden: `viewer < commenter < editor < owner`; el rol efectivo es el mayor de los dos.

| Capacidad | Owner | Editor | Commenter | Viewer |
|---|---|---|---|---|
| Leer el Y.Doc | Sí | Sí | Sí | Sí |
| Escribir en el Y.Doc (texto y campos estructurados) | Sí | Sí | No (readOnly) | No (readOnly) |
| Publicar presencia, cursor y campo activo | Sí | Sí | Sí | Sí |
| Comentar, responder, resolver [V1] | Sí | Sí | Sí | No (solo lectura; ver ERS 15) |
| Administrar permisos y miembros del documento/workspace | Sí | No | No | No |
| Cambiar diseño de la colección (tema/layout/componentes) | Sí (propuesta; D-2 pendiente) | No | No | No |
| Restaurar versiones [V1] | Sí | Propuesta: no (definir en Etapa 7) | No | No |
| Ver historial [V1] | Sí | Sí | Sí | Sí |

Notas:

- **Commenter** no recibe permiso de escritura sobre el Y.Doc: los comentarios viven en Neon y se gestionan por REST (ERS 15), de modo que pueda comentar con `connection.readOnly = true`.
- **Owner de workspace**: el propietario del workspace administra miembros y permisos aunque no sea propietario del documento. La compartición de documentos (LIST `GET/PUT /documents/{id}/permissions/`) exige rol Owner sobre el documento o propietario/admin del workspace. El Editor no puede administrar lo que su rol no permite (prueba obligatoria, ERS 10.4).
- Los permisos directos sobre documentos permiten dar acceso a un usuario externo al workspace (solo a ese documento). Esa ampliación se resuelve siempre en Django y se refleja en C1.

### 5.3 Desajuste de esquema de contenido

Problema documentado de Tiptap: un documento compartido puede contener nodos que el esquema del cliente no conoce. Con `enableContentCheck: false` (por defecto), la extensión Collaboration **elimina** ese contenido y sincroniza la eliminación, de modo que todos los usuarios lo pierden; incluso un usuario de solo lectura envía esos cambios. Con `enableContentCheck: true`, el editor conserva el contenido desconocido, muestra lo que puede, pausa la edición, no envía cambios y emite `contentError`; la edición se reanuda si un cambio remoto hace que el contenido encaje en el esquema ([VERIFICADO]). Requiere `@tiptap/extension-collaboration` ≥ 3.33.0 y `@tiptap/y-tiptap` ≥ 3.2.0.

Diseño:

1. El cliente declara su `contentSchemaVersion` al pedir el token. Si no coincide con la del documento, Django emite el token con `readOnly: true` (aunque el rol sea Owner/Editor) y la respuesta indica `contentSchemaVersion` del documento. Hocuspocus aplica `connection.readOnly = true`: el cliente no puede escribir hasta recargar una versión compatible.
2. Todos los clientes montan Tiptap con `enableContentCheck: true` y manejan `onContentError`: pasan el editor a solo lectura, muestran el aviso ("este documento contiene contenido que esta versión no puede mostrar; recargá la aplicación") y no llaman a `setContent`. Solo se llama a `disableCollaboration()` si el usuario decide recargar/cerrar.
3. El servidor no confía en el esquema del cliente para lectores: la proyección y los componentes de solo lectura validan los datos (sección 8.4).

### 5.4 Identidad en presencia (awareness)

Los estados de awareness los envía el cliente y pueden ser falsificados. Hocuspocus reescribe la identidad en `beforeHandleAwareness` ([VERIFICADO]: el hook recibe `states` mutable por `clientId`, `context` y permite sobrescribir campos o descartar estados) fijando `state.user` con los datos verificados del contexto (`id`, `displayName`, `avatarUrl` opcional, `color` asignado por el servidor desde una paleta). El cliente solo aporta posición de cursor, selección y campo activo, que se validan y limitan. Detalle en la sección 7.

---

## 6. Sincronización

### 6.1 Flujo de sincronización

Hocuspocus implementa el protocolo de sincronización de Yjs sobre WebSocket (intercambio de vectores de estado y actualizaciones) y el protocolo de awareness; Coope Docs no implementa un protocolo propio. Las actualizaciones de Yjs son **conmutativas, asociativas e idempotentes**: se pueden aplicar en cualquier orden y repetidas veces y todos los clientes convergen ([VERIFICADO]). Esto cubre updates duplicados y fuera de orden.

Al conectar:

1. `onAuthenticate` autoriza (sección 4.4).
2. Hocuspocus carga el estado persistido o inicializa el documento una sola vez (sección 8.5).
3. El cliente y el servidor intercambian lo que falta; al terminar, el provider emite `synced` ([VERIFICADO]).
4. Las ediciones posteriores viajan como actualizaciones incrementales. El cliente nunca reemplaza el documento completo al escribir (ERS RF-009).

Sin bucles de actualización: las escrituras locales de la interfaz se hacen dentro de `ydoc.transact(...)` con un origen local propio; los observadores ignoran las actualizaciones cuyo `origin` es remoto o el propio binding, y los cambios remotos se aplican con el origen del provider ([VERIFICADO]: `Y.applyUpdate(doc, update, origin)` acepta origen; el provider de ejemplo de la documentación usa ese patrón).

### 6.2 Forma del Y.Doc

La definida en la ERS 9.2, sin cambios:

```text
Y.Doc (una sala por documento)
├── meta: Y.Map        { templateId, contentSchemaVersion }
├── title: Y.Text
├── body: Y.XmlFragment            (documento libre / descripción)
├── fields: Y.Map      { servings, prepMinutes, cookMinutes, cover }
├── categories: Y.Map  { etiqueta: true }
├── ingredients: Y.Map { uuid → Y.Map { order, amount, unit, name: Y.Text, note: Y.Text } }
└── steps: Y.Map       { uuid → Y.Map { order, duration, body: Y.XmlFragment } }
```

- El contenido estructurado vive en el mismo Y.Doc que el texto; no se edita por REST (ERS 9.1).
- Las listas (`ingredients`, `steps`) son mapas por UUID con un campo `order` de índice fraccional. Mover un elemento cambia solo su `order`; el desempate es por `id`. Eliminar un elemento mientras otra persona lo edita lo elimina y la interfaz ofrece deshacer (ERS 9.2).
- `meta.templateId` identifica la plantilla ("free", "cooking") y `meta.contentSchemaVersion` la versión de esquema de contenido; `templateVersion` y la configuración visual viven en la colección (Neon vía Django), no en el Y.Doc.

### 6.3 Enlace con Tiptap

- **Cuerpo principal** (`documento libre` y descripción de receta): editor Tiptap con `Collaboration.configure({ document: ydoc, field: 'body' })`. La opción `field` indica el nombre del fragmento Yjs que sincroniza el editor ([VERIFICADO]) y por defecto es `'default'`.
- **Cuerpo de cada paso** (`steps[uuid].body`): editor Tiptap con `Collaboration.configure({ fragment: stepMap.get('body') })`. La opción `fragment` acepta directamente un `Y.XmlFragment` ([VERIFICADO]). Cada paso tendría su propia instancia de editor ligada a su fragmento.
- **Título**: control de texto en React enlazado directamente a `ydoc.getText('title')` (observar + `transact` con origen local), no a Tiptap, porque el título es `Y.Text` y no un fragmento de ProseMirror.
- **Campos estructurados** (porciones, tiempos, ingredientes, categorías, orden): componentes React que leen y escriben los tipos Yjs dentro de `ydoc.transact(...)` con el origen local y se suscriben con `observe`/`observeDeep`. Se validan en la interfaz para dar feedback, pero la validación que importa es la del servidor al proyectar (sección 8.4).
- **Historial**: en los editores Tiptap se configura `StarterKit.configure({ undoRedo: false })` para desactivar el deshacer propio y usar el de Collaboration ([VERIFICADO]); el deshacer afecta solo cambios propios (ERS 9.6). En los campos estructurados se usa `Y.UndoManager` con `trackedOrigins` limitado al origen local ([VERIFICADO] `Y.UndoManager` acepta `trackedOrigins`; por defecto rastrea cambios locales sin origen).
- **Montaje**: el editor se monta cuando el `Y.Doc` local está listo (IndexedDB cargado y, si aplica, provider sincronizado). La documentación de Tiptap advierte que montar antes de tiempo con la extensión UniqueID puede dejar párrafos vacíos persistentes; no se usa UniqueID en el MVP, pero se mantiene el orden seguro.

[A VERIFICAR EN ETAPA 4/5] El enlace de varias instancias de Tiptap al mismo `Y.Doc` con fragmentos anidados en `Y.Map` (`steps[uuid].body`) y el comportamiento del historial en ese escenario se validarán con una prueba de integración antes de construir la plantilla Receta.

### 6.4 Inicialización única de la estructura (RF-006)

La estructura inicial se crea **una sola vez**: en el servidor si el documento nace en línea; en el cliente si nace sin conexión o como invitado. El servidor no la vuelve a crear.

Regla propuesta [CONTRATO PROPIO] basada en `Document.origin` (ERS 11.1):

| Origen del documento | `DocumentState` inicial | Quién crea la estructura |
|---|---|---|
| `origin = server` (creado en línea vía `POST /documents/`) | Hocuspocus, en `onLoadDocument`, si no existe fila de estado | Hocuspocus, a partir del manifiesto de la plantilla de la colección, y la persiste atómicamente antes de servir la sala |
| `origin = client` (creado offline o importado de invitado, con UUID del cliente) | Fila de estado vacía o inexistente hasta el primer guardado | El cliente, una sola vez en su Y.Doc; el servidor no inicializa nada |

Detalle de la inicialización del servidor:

1. En `onLoadDocument`, si no hay `document_state` para el documento y `origin = server`, se construye un `Y.Doc` con la estructura inicial de la plantilla (Documento libre o Receta en el MVP) dentro de `meta`, `title`, `body`, `fields`, `categories`, `ingredients`, `steps`, y se codifica con `Y.encodeStateAsUpdate`.
2. Se inserta la fila de estado inicial con `INSERT ... ON CONFLICT (document_id) DO NOTHING` y se vuelve a leer la fila resultante; si otra inserción ganó, se usa esa. Así no se sirve nunca una inicialización que no haya quedado persistida.
3. Solo después se devuelve el estado a la sala. Si el proceso muere antes del primer guardado, la próxima carga parte del mismo estado ya persistido y las actualizaciones que reenvíen los clientes se fusionan sobre él; no se duplica la estructura inicial.

Para `origin = client`, `onLoadDocument` devuelve un `Y.Doc` vacío (o la fila vacía existente) sin tocar `meta` ni crear campos: la estructura llega en las actualizaciones del cliente que la creó.

Los documentos de invitado nunca llegan al servidor hasta que el usuario decide importarlos (RF-030); al importarlos se comportan como `origin = client`.

### 6.5 Validación de datos Yjs

Quien tiene permiso de edición puede enviar datos Yjs arbitrarios; por tanto:

- Toda lectura (proyección, componentes, exportaciones futuras) valida tipos y tamaños (sección 8.4). El servidor no confía en que el cliente haya validado.
- Tiptap usa un esquema cerrado de nodos y marcas para el texto enriquecido; los campos estructurados se validan al proyectar y en los componentes.
- Límites: tamaño máximo de mensaje (`websocketOptions.maxPayload`), tamaño máximo del documento al persistir (rechazar/avisar sin descartar lo ya guardado), número máximo de ingredientes, pasos y categorías. Los valores numéricos se fijan en la Etapa 4/5 con pruebas.
- Los valores inválidos se señalan en la interfaz sin romper la sincronización (RF-024); en la proyección se ignoran o normalizan (sección 8.4).

---

## 7. Awareness (presencia y cursores)

- **Mecanismo**: el protocolo de awareness de `y-protocols` que implementa el provider; no es parte del núcleo de Yjs ([VERIFICADO]). Cada cliente tiene un estado JSON con reloj incremental; los demás lo consideran fuera de línea tras 30 s sin actualizaciones ([VERIFICADO]).
- **Efímero**: no se persiste en Neon ni en la proyección; desaparece al desconectarse (ERS 9.1, RF-010).
- **Contenido propuesto** [CONTRATO PROPIO]:

  ```json
  {
    "user": {
      "id": "3c0a6f1e-8a55-4a9e-9d0e-2f7f1a2b3c4d",
      "name": "Ana Pérez",
      "color": "#2563EB",
      "avatarUrl": null
    },
    "cursor": { "...": "posición relativa gestionada por CollaborationCaret" },
    "activeField": "ingredients:9b2e.../amount"
  }
  ```

- **Cursores y selección**: `CollaborationCaret` de Tiptap 3 (nombre actual de la extensión; en versiones anteriores era `CollaborationCursor`) requiere la extensión Collaboration y un provider; recibe `provider`, `user` (con `name` y `color` en formato `#RRGGBB`), `render` y `selectionRender`; incluye el comando `updateUser()` que admite atributos adicionales ([VERIFICADO]). Los cursores se muestran en el cuerpo del documento y en el cuerpo de los pasos que usen Tiptap.
- **Campo estructurado activo**: las interfaces de campos estructurados publican `activeField` en el estado de awareness local (`awareness.setLocalStateField(...)`) al enfocar un campo; se limpia al perder foco. Es un dato de presencia, no de contenido.
- **Identidad fijada por el servidor**: en `beforeHandleAwareness`, Hocuspocus reemplaza `state.user` por el usuario verificado del contexto y descarta valores con tipos o tamaños inválidos; conserva cursor, selección y `activeField` saneados. Un usuario no puede hacerse pasar por otro ni inyectar HTML en el nombre.
- **Solo lectura**: Viewer y Commenter tienen `connection.readOnly = true` para el Y.Doc, pero su awareness se acepta (su presencia y cursor son útiles). El servidor puede rechazar awareness de conexiones no autenticadas.
- **Desconexión**: al cerrarse la conexión, Hocuspocus elimina el estado de awareness de ese cliente y lo propaga. En el cliente, al cerrarse el WebSocket se eliminan los estados remotos con `removeAwarenessStates` ([VERIFICADO] patrón documentado) para no mostrar presencia fantasma; al volver la conexión se reenvía el estado completo.
- **Privacidad**: el awareness solo lleva nombre visible, avatar opcional, color, posición y campo activo. No lleva correo, rol, token ni IDs de otros documentos.

---

## 8. Persistencia y proyección

### 8.1 Fuentes de verdad

| Dato | Fuente de verdad |
|---|---|
| Título, cuerpo, campos, ingredientes, pasos, categorías | `DocumentState.yjs_state` (Y.Doc del documento) |
| Permisos, colección, estado, workspace | Neon vía Django |
| Plantilla, tema, layout, componentes de la colección | Neon vía Django |
| Comentarios [V1] | Neon vía Django |
| Presencia | Awareness (no se guarda) |
| Galería, filtros, búsqueda, título para listados, texto plano | `DocumentProjection` (derivada, reconstruible) |

La proyección es de un solo sentido: Y.Doc → proyección. Nunca se escribe de vuelta al Y.Doc (ERS 9.3).

### 8.2 Tablas y roles [CONTRATO PROPIO; nombres físicos se fijan en Etapa 2]

**`DocumentState`** (1:1 con `Document`):

| Columna | Tipo | Notas |
|---|---|---|
| `document_id` | UUID, PK, FK a `Document` | `ON DELETE CASCADE` |
| `yjs_state` | BYTEA NOT NULL | Estado binario completo (`Y.encodeStateAsUpdate`) |
| `revision` | BIGINT NOT NULL DEFAULT 0 | Aumenta en cada guardado exitoso |
| `content_schema_version` | INTEGER NOT NULL | Versión de esquema de contenido del documento |
| `content_epoch` | INTEGER NOT NULL DEFAULT 1 | Aumenta al restaurar [V1] |
| `updated_at` | TIMESTAMPTZ NOT NULL | Última persistencia |

**`DocumentProjection`** (1:1 con `Document`):

| Columna | Tipo | Notas |
|---|---|---|
| `document_id` | UUID, PK, FK a `Document` | `ON DELETE CASCADE` |
| `data` | JSONB NOT NULL | Proyección validada y limitada del contenido |
| `plain_text` | TEXT NOT NULL | Texto plano para búsqueda futura (RF-018) |
| `categories` | JSONB NOT NULL | Etiquetas normalizadas; índice GIN cuando exista búsqueda |
| `source_revision` | BIGINT NOT NULL | Debe coincidir con `DocumentState.revision` de la misma transacción |
| `updated_at` | TIMESTAMPTZ NOT NULL | — |

**`Document.title`, `Document.updated_at`**: se actualizan en la misma transacción de guardado a partir de la proyección; `Document.title` no se edita por REST (ERS 9.3).

**`DocumentSnapshot` [V1]**: `id`, `document_id`, `state` BYTEA, `projection` JSONB, `config_context` JSONB, `revision`, `content_epoch`, `reason`, `label`, `author_id`, `created_at`. Retención D-5 confirmada: 30 automáticos (incluye pre-restore) + 10 manuales por documento, sin vencimiento por antigüedad.

**Roles de base de datos** (ERS 8.5):

| Rol | Uso | Permisos |
|---|---|---|
| Rol de Django | API en ejecución (pooler) y migraciones/`pg_dump` (conexión directa) | Dueño del esquema; DML completo en tablas de la aplicación; DDL solo en migraciones |
| Rol de Hocuspocus (`COLLAB_DATABASE_URL`, pooler) | Servidor colaborativo | `SELECT` mínimo sobre `Document`, `Collection`, `Workspace`, `WorkspaceMembership`, `DocumentPermission`, `DocumentState`, `DocumentProjection`; `INSERT`/`UPDATE` en `DocumentState` y `DocumentProjection`; `UPDATE` a nivel de columna de `Document.title` y `Document.updated_at`; en V1 `SELECT`/`INSERT` en `DocumentSnapshot`. Sin `DELETE`, sin DDL, sin acceso a usuarios, contraseñas, sesiones, comentarios ni actividad |

Nota: la escritura de `Document.title` en la misma transacción obliga a incluir esas columnas en los permisos del rol restringido, aunque la ERS 8.5 lo resume como "escritura solo en `document_state`, proyección y snapshots". Se documenta como matiz de implementación; los `GRANT` concretos se definen y prueban en la Etapa 1/2 con migraciones propias.

### 8.3 Esquema de la proyección [CONTRATO PROPIO, ilustrativo]

El esquema exacto se fija en la Etapa 5 junto con los manifiestos de plantilla. Forma prevista:

```json
{
  "schemaVersion": 1,
  "template": "cooking",
  "title": "Tortilla de patatas",
  "descriptionText": "Receta clásica",
  "fields": { "servings": 4, "prepMinutes": 20, "cookMinutes": 25, "cover": null },
  "categories": ["vegetariano", "huevo"],
  "ingredients": [
    { "id": "uuid", "order": "a0", "amount": 4, "unit": "unidad", "name": "huevo", "note": "" }
  ],
  "steps": [
    { "id": "uuid", "order": "a0", "duration": 3, "bodyText": "Pelar y cortar..." }
  ],
  "bodyText": "Texto plano del cuerpo o descripción"
}
```

Reglas de proyección:

- Validar tipos y tamaños con Zod (u equivalente) en el servidor. Los valores inválidos se ignoran, se acotan o se reemplazan por un valor neutro según el campo; **nunca** lanzan una excepción que impida guardar el estado Yjs.
- Límites propuestos: longitudes máximas por texto, número máximo de ingredientes/pasos/categorías y tamaño máximo del JSONB. Los números se fijan con pruebas en la Etapa 5.
- `title` se obtiene de `title.toString()`; `plain_text` combina título y texto del cuerpo/descripción.
- `categories` se obtiene de las claves de `categories` con valor `true`.
- La proyección es reconstruible desde `yjs_state` en cualquier momento (RF-018 y tareas de mantenimiento futuras).
- La reconstrucción se valida con una prueba que, para cada documento de prueba, vuelve a proyectar desde el estado persistido y compara con la fila almacenada (escenario 16.2.17).

### 8.4 Transacción de guardado (`onStoreDocument`) [CONTRATO PROPIO]

`onStoreDocument` de Hocuspocus se ejecuta con debounce (`debounce` 2000 ms, `maxDebounce` 10000 ms por defecto), se dispara ante cualquier cambio del documento (incluidas conexiones directas) y, si lanza un error, el documento permanece en memoria y se reintenta ([VERIFICADO]). El diseño lo usa así:

1. **Disparo**: cambio en el documento; el debounce agrupa las pulsaciones. Nunca se guarda por pulsación.
2. **Serialización**: un mutex por documento en el proceso evita dos guardados simultáneos del mismo documento. La instancia única de Hocuspocus es la única que escribe estado (RNF-005).
3. **Captura**: `state = Y.encodeStateAsUpdate(doc)`; `stateVector = Y.encodeStateVector(doc)`; `revisionBase` conocida; construir la proyección desde el mismo `doc` en memoria y sanearla.
4. **Transacción SQL única** (conexión del pool, rol de Hocuspocus):

   ```sql
   BEGIN;
   SELECT content_epoch, revision FROM document_state
    WHERE document_id = $1 FOR UPDATE;
   -- si content_epoch de la fila != epoch esperado -> ABORTAR (ver sección 10)
   UPDATE document_state
      SET yjs_state = $state, revision = revision + 1, updated_at = now()
    WHERE document_id = $1
    RETURNING revision;
   INSERT INTO document_projection (document_id, data, plain_text, categories, source_revision, updated_at)
   VALUES ($1, $json, $text, $cats, $revision, now())
   ON CONFLICT (document_id) DO UPDATE SET
     data = EXCLUDED.data, plain_text = EXCLUDED.plain_text,
     categories = EXCLUDED.categories, source_revision = EXCLUDED.source_revision,
     updated_at = now();
   UPDATE documents SET title = $title, updated_at = now() WHERE id = $1;
   COMMIT;
   ```

   La transacción es corta para no retener conexiones del pooler. El estado y la proyección se confirman o fallan juntos (ERS 9.3).
5. **Éxito**: actualizar en memoria la última marca persistida `{revision, stateVector, epoch}` y enviar a las conexiones del documento un mensaje *stateless* `persisted` (sección 8.7), solo después del `COMMIT`.
6. **Fallo de base de datos**: registrar error estructurado (documento, código de error, duración; sin contenido), no actualizar la marca persistida, enviar (con límite de frecuencia) un mensaje *stateless* `persist-error` y relanzar el error para que Hocuspocus conserve el documento en memoria y reintente. El cliente mantiene los cambios en IndexedDB y muestra "error de persistencia", nunca "Guardado".

### 8.5 Carga e inicialización (`onLoadDocument`) [CONTRATO PROPIO]

1. Leer `DocumentState` del documento (y estado del documento). Si el documento no existe o no está activo, rechazar la carga.
2. Si hay estado guardado: devolver el `Uint8Array` almacenado o un `Y.Doc` construido con `Y.applyUpdate` ([VERIFICADO]: v4 permite devolver el `Uint8Array` directamente desde `onLoadDocument`). No crear un Y.Doc nuevo a partir de JSON/HTML: se perdería el historial y se duplicaría contenido ([VERIFICADO] advertencia de la documentación).
3. Si no hay estado: aplicar la regla de inicialización única de la sección 6.4 según `origin`, insertar atómicamente y adoptar la fila ganadora.
4. Si el estado en base tiene `content_epoch` distinto del que se obtuvo en la autorización (`resolve`), recargar la información o rechazar la conexión para que el cliente reintente con token nuevo; evita servir una base obsoleta tras una restauración.
5. Si Neon no responde tras los reintentos, `onLoadDocument` falla y la conexión se rechaza o se cierra; no se abre una sala "vacía" que pudiera sobrescribir contenido existente.

### 8.6 Persistencia local y offline (cliente)

- `IndexeddbPersistence` de `y-indexeddb`: se crea con `(docName, ydoc)` y emite `synced` cuando terminó de cargar; `clearData()` borra los datos locales ([VERIFICADO]). `docName` = `documentId` con un prefijo por espacio local.
- **Bases separadas por usuario** (ERS 9.7): una base IndexedDB por cuenta (identificador estable de cuenta) y una para invitado. Otra cuenta en el mismo navegador no ve ni sincroniza documentos ajenos.
- El `Y.Doc` se enlaza a IndexedDB antes de montar el editor y antes de conectar el provider, y se espera `synced` de IndexedDB. Así una edición offline y una sesión previa se combinan localmente antes de pedir sincronización.
- **Service worker** (`vite-plugin-pwa`): cachea la aplicación (shell, assets); no cachea respuestas privadas de la API. El índice de documentos disponibles offline es local y se mantiene aparte.
- `navigator.storage.persist()` se solicita, sabiendo que el navegador puede negarlo.
- **Documentos creados offline**: el cliente genera el UUID, crea el documento local y lo registra al volver la conexión con `POST /api/v1/documents/` idempotente (sección 8.9) antes de sincronizar el Y.Doc. El servidor no inicializa la estructura (`origin = client`).
- **Cierre de sesión**: si hay cambios sin sincronizar se avisa; al confirmar se borran los datos locales de esa cuenta (IndexedDB + índice + metadatos), ERS 9.7.
- **Sesión vencida**: se puede seguir editando; para sincronizar se pide ingresar y solo se sincroniza la misma cuenta.
- **Acceso revocado o reducido (D-8)**: los cambios offline no se suben; la copia local queda en solo lectura hasta que la persona la descarte.

### 8.7 Estados de guardado y mensajes *stateless*

Estados de conexión/guardado de la ERS 9.5: conectando, conectado, sincronizando, sin conexión, reconectando, error de sincronización, error de persistencia y guardado. "Sincronizado" (el servidor recibió) no es "Guardado" (está confirmado en Neon).

Mensajes *stateless* del servidor al cliente [CONTRATO PROPIO] (JSON en cadena, campo `v: 1`; el cliente valida antes de usar y nunca los usa como autorización):

```json
{ "v": 1, "type": "persisted", "revision": 42, "epoch": 3, "stateVector": "<base64 de Y.encodeStateVector>" }
{ "v": 1, "type": "persist-error", "retryInMs": 2000 }
{ "v": 1, "type": "role-changed", "role": "viewer", "readOnly": true }
{ "v": 1, "type": "restored", "epoch": 4 }
```

Envío con `connection.sendStateless(...)` o `document.broadcastStateless(...)` ([VERIFICADO]); recepción en `provider.onStateless` o la opción `onStateless` ([VERIFICADO]).

**Criterio de "Guardado en la nube"**:

1. El cliente mantiene su `Y.Doc`, sincronizado en IndexedDB. Se lee el vector de estado local con `Y.encodeStateVector(ydoc)`.
2. Por cada mensaje `persisted`, decodifica el `stateVector` recibido. `Y.decodeStateVector(Uint8Array)` devuelve un `Map<clientID, clock>` ([VERIFICADO] en tipados de Yjs 13.6).
3. La marca cubre los cambios locales si para cada `clientID` presente en el vector local, el reloj del vector persistido es mayor o igual. Solo entonces se muestra "Guardado en la nube" y se recuerda `lastPersistedRevision`/`stateVector`.
4. Si el usuario sigue editando, el vector local avanza y la marca anterior deja de cubrirlo: el estado pasa a "Guardado en este dispositivo" (local) hasta que llegue una marca nueva que cubra los cambios.
5. `persist-error` cambia el estado a "error de persistencia" y se reintenta; ningún fallo puede mostrar "Guardado".
6. `revision` y `epoch` se muestran solo como diagnóstico; la decisión de cobertura es por vector de estado y `epoch` debe coincidir con el que el cliente conoce.
7. El estado `persisted` guardado en IndexedDB permite reabrir el documento offline sabiendo cuál fue la última confirmación conocida.

### 8.8 Snapshots [V1]

- Se almacenan como estado binario completo en `DocumentSnapshot`, junto con `content_schema_version`, `content_epoch`, `config_context` (para poder mostrar la versión con su contexto de diseño), autor, motivo y etiqueta.
- Cuándo y cuántos: automático cada 50 revisiones persistidas; máximo 30 automáticos/pre-restore y 10 manuales por documento. D-5 no aplica vencimiento por antigüedad. Nunca por pulsación.
- La restauración se describe en la sección 10.

### 8.9 Limitaciones y reglas de Neon aplicadas [VERIFICADO]

- **Pooler** (`-pooler`, PgBouncer en modo transacción): Django en ejecución y Hocuspocus usan la cadena con pooler. No están soportados en conexiones pooled: `SET`/`RESET` de sesión (salvo `SET LOCAL` dentro de transacción), `LISTEN`/`NOTIFY`, cursores con `WITH HOLD`, `PREPARE`/`DEALLOCATE` SQL, tablas temporales con `PRESERVE`/`DELETE ROWS` y advisory locks de sesión. Los *prepared statements* a nivel de protocolo sí están soportados (PgBouncer ≥ 1.22; Neon indica `max_prepared_statements=1000`).
- **Conexión directa**: migraciones, `pg_dump`/`pg_restore`, `CREATE INDEX CONCURRENTLY` y cualquier operación que necesite sesión continua. `DATABASE_URL_DIRECT` solo se usa para eso.
- **Django**: `DISABLE_SERVER_SIDE_CURSORS = True` y `sslmode=require` (ERS 8.5; los ejemplos de Neon incluyen además `channel_binding=require`).
- **Ramas**: una rama por entorno (desarrollo, pruebas, producción); nunca datos reales en pruebas; los objetos de Postgres (tablas, roles) viven por rama. Las ramas hijas pueden tener TTL para controlar almacenamiento ([VERIFICADO]).
- **Plan Free** (consultado 2026-12-23): 100 CU-horas por proyecto y mes, hasta 2 CU de autoscaling, 1 GB de almacenamiento Postgres por proyecto (20 GB por cuenta), 5 GB de transferencia pública por proyecto y mes compartida entre Postgres, Object Storage y Functions, 10 ramas por proyecto, scale-to-zero fijo a los 5 minutos sin actividad (no se puede desactivar), historial de restauración de 6 horas (hasta 1 GB de cambios), 1 snapshot manual. Al agotar CU-horas o transferencia, el proyecto se suspende hasta el siguiente ciclo o hasta pagar; al llenar el 1 GB fallan las escrituras que necesiten más espacio ([VERIFICADO]).
- **Despertar**: tras inactividad, la reactivación tarda unos pocos cientos de milisegundos ([VERIFICADO]); con la distancia de red y arranques de servicios puede ser mayor. Se aplican tiempos de espera, reintentos con retroceso exponencial y avisos de "base de datos despertando" en la interfaz. `GET /api/v1/health/` no consulta la base; `GET /api/v1/health/ready/` sí, para uso manual o de despliegue (ERS 12).
- **Sin sondeos periódicos**: no hay tareas que consulten Neon periódicamente sin actividad. La única tarea periódica es la revalidación de permisos, y solo existe mientras haya conexiones activas (sección 9.3); cada llamada a Django implica consulta a Neon mientras haya edición activa.
- **Almacenamiento de objetos**: Neon Object Storage es compatible con S3, con 5 GB gratis por proyecto, disponible en `aws-us-east-2` (Ohio), `us-east-1`, `eu-central-1` y `ap-southeast-1`; sin CDN y con límite de tasa que devuelve `503 SlowDown` (hay que reintentar con retroceso). Los objetos se ramifican con el proyecto; las peticiones no pasan por el compute ([VERIFICADO]). Elección definitiva: D-4, ligada a D-3.

---

## 9. Revocación y revalidación

### 9.1 Principio

- Revocar impide nuevas conexiones y corta o degrada las activas (ERS RF-011).
- Los tokens cortos (60–300 s) limitan la ventana de una conexión no autorizada.
- Como respaldo siempre existe la revalidación periódica mientras haya conexiones activas (ERS 10.2).

### 9.2 Disparos desde Django (push) [CONTRATO PROPIO]

Eventos que obligan a notificar a Hocuspocus, siempre **después del commit** de la transacción (`transaction.on_commit`):

- Cambio o retiro de permiso directo sobre un documento (C2 con `userIds` afectados).
- Cambio de rol o eliminación de un miembro del workspace (C2 para todos los documentos del workspace o para los que el usuario tenga acceso; el alcance concreto se decide en Django).
- Eliminación o papelera [V1] de un documento (C2 con `userIds` omitido = todos) o de un workspace.
- Cierre de sesión o desactivación de cuenta (C3 con `userId`).
- Restauración completada (la ejecuta Hocuspocus; no requiere push adicional).

La llamada es best-effort con reintentos; si falla, la revalidación periódica y la comprobación de `onAuthenticate` cierran la ventana. Los detalles de reintentos y registro de fallos se describen en las secciones 11 y 13.

### 9.3 Revalidación periódica [CONTRATO PROPIO]

- **Cuándo**: solo para documentos con al menos una conexión WebSocket activa. Sin conexiones no hay temporizador ni consultas (respeta RNF-010). Se cancela al quedar el documento sin conexiones.
- **Intervalo propuesto**: 30 s por defecto (`ACCESS_REVALIDATION_INTERVAL_MS`), configurable y siempre menor que el TTL mínimo del token (60 s).
- **Qué hace**: por cada documento activo, reúne los `userId` distintos de las conexiones y llama a C1 (`access/resolve`). Con la respuesta:
  - Si `allowed = false` o el documento no está activo: cierra las conexiones afectadas con `connection.close({ code: 4403, reason: "forbidden" })`.
  - Si el rol cambia a uno de solo lectura: `connection.readOnly = true` y envía `role-changed` por stateless; la interfaz pasa a solo lectura sin expulsar al usuario.
  - Si el rol cambia a escritura: `connection.readOnly = false` y notifica `role-changed`.
  - Si `content_epoch` cambia (por restauración ocurrida o por otra vía): trata la conexión según la sección 10 (probablemente cierre con `ResetConnection`).
- **Fallo de revalidación**: reintenta con retroceso exponencial; no corta de inmediato. Si no hay ninguna revalidación exitosa desde `tokenExpiresAt + gracia` (gracia propuesta: 30 s), cierra las conexiones con `4401 Unauthorized` para forzar reconexión y token nuevo. La reconexión siempre pasa por `onAuthenticate` y C1.
- **Observación de seguridad**: el `role` del JWT es informativo; el rol vigente es siempre el que devuelve C1.

### 9.4 Cierre de sesión y multi-cuenta

- Al cerrar sesión, Django invalida la sesión y llama a C3 para cerrar las conexiones de ese usuario; si Hocuspocus está caído, las conexiones ya no existen. El cliente, al confirmar el cierre de sesión, borra los datos locales de esa cuenta (IndexedDB, índice de documentos offline y metadatos; ERS 9.7).
- Si otra cuenta inicia sesión en el mismo navegador, usa otra base IndexedDB y no puede abrir documentos de la anterior.
- El servidor mantiene los tokens viejos como máximo su TTL; no hay lista de revocación por `jti` en el MVP.

### 9.5 Acceso revocado o reducido con cambios offline (D-8)

- Los cambios offline viven solo en IndexedDB y en memoria.
- Al reconectar, la petición de token incluye `contentEpoch` y el esquema; Django responde `403`/`404` si no hay acceso. No hay conexión WebSocket y los cambios no se suben.
- El cliente muestra "no se pudo sincronizar: acceso revocado" y deja la copia local en **solo lectura** hasta que el usuario la descarte explícitamente (decisión confirmada D-8).
- Si el rol se redujo a Viewer o Commenter, la respuesta del token trae `readOnly: true`; tampoco se abre conexión de escritura. La copia local queda igualmente en solo lectura; el usuario puede seguir viendo o puede descartar los cambios locales para volver a sincronizar la versión del servidor (flujo de interfaz a definir en la Etapa 4).

---

## 10. Restauración y `content_epoch` [V1]

Aplicar un estado antiguo de Yjs sobre el documento actual **no revierte** nada, porque los cambios posteriores ya están integrados (ERS 14). Restaurar significa reemplazar el contenido del documento vivo por el de la versión elegida.

### 10.1 Flujo [IMPLEMENTADO LOCALMENTE; matriz integrada/offline pendiente]

1. Django autoriza (Owner) y valida que la versión exista y pertenezca al documento.
2. Django llama a C4 (`POST /internal/v1/documents/{id}/restore`) con `{ eventId, snapshotId, expectedEpoch, actorUserId }`.
3. Hocuspocus adquiere el lock por documento y pone `readOnly` temporalmente a todas las conexiones (o las cierra si se decide así tras las pruebas).
4. Obtiene la conexión directa al documento vivo con `openDirectConnection(documentName, context)` ([VERIFICADO] método y `transact((doc) => ...)`). Si el documento no estaba cargado, lo abre desde la base.
5. Guarda primero el estado actual como snapshot pre-restauración (`reason = pre_restore`) dentro de la misma operación.
6. Carga el snapshot elegido en un `Y.Doc` temporal y, en una transacción sobre el documento vivo, **reemplaza** el contenido de los tipos raíz gestionados (vacía mapas y fragmentos y copia el contenido del temporal; no aplica el estado antiguo encima). El detalle de copia por tipo se implementa y prueba en la Etapa 7.
7. En una transacción SQL, persiste el estado reemplazado, incrementa `content_epoch` (comprobando `expectedEpoch`), incrementa `revision` y recalcula la proyección. Devuelve `newEpoch`.
8. Difunde `restored { epoch }` por stateless y cierra las conexiones con `ResetConnection` (4205) para que los clientes recarguen la vista con el epoch nuevo y soliciten otro token. Libera el lock y responde a Django `{ ok, newEpoch, revision, preRestoreSnapshotId }`.
9. Django registra el evento de actividad y muestra la versión restaurada.

### 10.2 Clientes con epoch anterior

- Cada cliente guarda junto a su copia local el último `contentEpoch` confirmado por el servidor (respuesta de token o mensaje `persisted`/`restored`).
- Al reabrir o reconectar, compara el `contentEpoch` del servidor con el suyo. Si difieren, **no fusiona automáticamente** sus cambios locales con el Y.Doc del servidor (aunque Yjs podría hacerlo y resucitaría contenido que la restauración quitó).
- Ofrece "guardar mis cambios como copia": crear un documento nuevo (local o, si tiene permiso, en el servidor mediante `POST /documents/` idempotente con UUID nuevo) y descartar el estado local del documento original.
- Si el usuario no guarda copia, el estado local del documento original se descarta y se recarga desde el servidor.

### 10.3 Concurrencia

- El lock por documento y `readOnly` temporal impiden escrituras durante el reemplazo.
- Dos restauraciones simultáneas: la segunda recibe `409` por `expectedEpoch`.
- La operación es idempotente por `eventId`: repetir C4 con el mismo `eventId` devuelve el resultado ya aplicado sin volver a incrementar el epoch.
- Las pruebas con usuarios editando y con un cliente offline son los escenarios 16.2.11, 16.2.25 y las pruebas de restauración de la Etapa 7.

---

## 11. Contrato Django–Hocuspocus [CONTRATO PROPIO]

### 11.1 Reglas comunes

- **Transporte**: HTTPS (TLS) en la red interna o entre servicios; nunca a través del proxy público del frontend. `INTERNAL_SERVICE_SECRET` es un secreto independiente de las claves JWT y de `DJANGO_SECRET_KEY`, no se expone al navegador y se compara en tiempo constante.
- **Autenticación**: `Authorization: Bearer <INTERNAL_SERVICE_SECRET>` en todas las peticiones internas. Rotación coordinada por entorno; si el secreto no coincide, `401` sin pistas.
- **Formato**: JSON UTF-8; errores con `{ "error": { "code": "...", "message": "..." } }` sin detalles internos.
- **Trazabilidad**: cabecera `X-Request-Id`; en logs solo IDs y resultados, nunca contenido, tokens, secretos ni cuerpos completos.
- **Reintentos** (propuesta a validar en Etapa 4): tiempo de conexión 2 s, total 5 s; hasta 3 intentos con retroceso exponencial y jitter (200/500/1000 ms) ante error de red, timeout o `5xx`; sin reintento ante `4xx` salvo `429`. Las operaciones de mutación llevan `eventId` (UUID) para idempotencia.
- **Versionado**: prefijo `/internal/v1/`; cambios incompatibles crean `/v2/`.
- **Despliegue**: los endpoints internos de Hocuspocus no deben quedar publicados por el proxy del frontend. Si comparten puerto público con el WebSocket, el proxy solo enruta la ruta de WebSocket y bloquea `/internal/`. La verificación concreta de red en Render se hará en la Etapa 6 (los planes gratuitos pueden no ofrecer red privada; el secreto sigue siendo obligatorio).

### 11.2 Endpoints

#### C1. Resolver acceso vigente (Hocuspocus → Django)

`POST {DJANGO_INTERNAL_API_URL}/internal/v1/collab/access/resolve`

Solicitud:

```json
{
  "documentId": "9f1c2f7e-6a1e-4b4e-9a0e-3a6f2c9b1d20",
  "userIds": ["3c0a6f1e-8a55-4a9e-9d0e-2f7f1a2b3c4d"]
}
```

Respuesta `200`:

```json
{
  "document": {
    "exists": true,
    "status": "active",
    "contentEpoch": 3,
    "schemaVersion": 1,
    "templateId": "cooking"
  },
  "users": [
    {
      "userId": "3c0a6f1e-8a55-4a9e-9d0e-2f7f1a2b3c4d",
      "allowed": true,
      "role": "editor",
      "readOnly": false
    }
  ]
}
```

- Se llama en `onAuthenticate` (un usuario) y en cada revalidación (todos los usuarios distintos del documento activo).
- Si el documento no existe o está eliminado, `document.exists = false` y `users[].allowed = false` (HTTP 200; la decisión de negar es de negocio, no un error del contrato).
- Django resuelve el rol efectivo (workspace + permiso directo, S-3) y `readOnly` (rol o desajuste de esquema). No devuelve contenido, títulos ni datos de otros documentos.
- Errores: `400` cuerpo inválido; `401` secreto inválido; `5xx` o timeout → el llamador aplica reintentos y, si persiste, falla cerrado.

#### C2. Cambio de acceso a un documento (Django → Hocuspocus)

`POST {COLLAB_INTERNAL_URL}/internal/v1/documents/{documentId}/access-changed`

Solicitud:

```json
{
  "eventId": "0e6a...",
  "reason": "permission_changed",
  "userIds": ["3c0a6f1e-8a55-4a9e-9d0e-2f7f1a2b3c4d"]
}
```

`userIds` omitido significa "todos los conectados a ese documento". `reason` es un código cerrado (`permission_changed`, `member_removed`, `member_role_changed`, `document_deleted`, `workspace_deleted`, etc.) solo para logs.

Comportamiento de Hocuspocus:

1. Validar secreto y cuerpo.
2. Si el documento no está cargado o no tiene conexiones, responder `200 { "ok": true, "closed": 0, "updated": 0 }`.
3. Para los `userIds` afectados (o todos los conectados), llamar a C1 y aplicar: cerrar con 4403 si no permitido; ajustar `readOnly` y notificar `role-changed` si cambió; cerrar con `ResetConnection` si cambió el epoch (contenido reemplazado).
4. Registrar solo conteos y códigos.
5. Si C1 falla tras reintentos, responder `503`; Django reintenta según su política. Mientras tanto, la revalidación periódica (sección 9.3) corregirá el estado; las conexiones nuevas ya pasan por C1.

Respuesta `200`: `{ "ok": true, "closed": 1, "updated": 0 }`. Idempotente por `eventId` (caché en memoria de corta duración, por ejemplo 5 minutos).

#### C3. Cierre de conexiones de un usuario (Django → Hocuspocus)

`POST {COLLAB_INTERNAL_URL}/internal/v1/users/{userId}/access-changed`

```json
{ "eventId": "4d1b...", "reason": "logout" }
```

Hocuspocus recorre los documentos cargados y cierra las conexiones cuyo `context.userId` coincide, con `4401 Unauthorized` y motivo `session-ended` (no se usa 4403 para distinguir sesión cerrada de permiso revocado). Respuesta `{ "ok": true, "closed": 2 }`. Se usa en cierre de sesión y desactivación de cuenta. Si no hay conexiones, `200` con `closed: 0`.

#### C4. Restarar versión [V1] (Django → Hocuspocus)

`POST {COLLAB_INTERNAL_URL}/internal/v1/documents/{documentId}/restore`

```json
{
  "eventId": "c7f2...",
  "snapshotId": "uuid-del-snapshot",
  "expectedEpoch": 3,
  "actorUserId": "uuid-del-owner"
}
```

Respuesta `200`:

```json
{ "ok": true, "newEpoch": 4, "revision": 118, "preRestoreSnapshotId": "uuid-nuevo-snapshot" }
```

Errores: `404` documento o snapshot inexistente; `409` epoch distinto o restauración en curso; `503` base no disponible. Idempotente por `eventId`. Detalle en la sección 10.

### 11.3 Resumen

| ID | Dirección | Ruta | Cuándo | Idempotencia |
|---|---|---|---|---|
| C1 | H → D | `POST /internal/v1/collab/access/resolve` | Autenticación y revalidación periódica | Consulta (sin efectos) |
| C2 | D → H | `POST /internal/v1/documents/{documentId}/access-changed` | Cambios de permiso/miembro/estado del documento | `eventId` |
| C3 | D → H | `POST /internal/v1/users/{userId}/access-changed` | Logout, baja de cuenta | `eventId` |
| C4 | D → H | `POST /internal/v1/documents/{documentId}/restore` | Restauración de versión [V1] | `eventId` |

---

## 12. Diagramas de secuencia

### 12.1 Abrir, sincronizar y confirmar guardado

```mermaid
sequenceDiagram
    autonumber
    participant U as Navegador (React + Tiptap + Provider)
    participant API as Django API
    participant DB as Neon
    participant H as Hocuspocus

    U->>API: POST /api/v1/documents/{id}/collab-token/ (cookie + CSRF, contentSchemaVersion)
    API->>DB: Permiso efectivo, estado, epoch y esquema del documento
    DB-->>API: Rol, contentEpoch, schemaVersion
    API-->>U: 200 { token JWT, wsUrl, role, readOnly, contentEpoch, contentSchemaVersion }
    U->>U: IndexeddbPersistence cargada; HocuspocusProvider con token = función
    U->>H: WSS connect + autenticación con token
    H->>H: Verifica JWT: firma (kid), alg permitido, aud, exp, documentId == sala
    H->>API: POST /internal/v1/collab/access/resolve { documentId, userIds }
    API->>DB: Permisos vigentes y estado actual
    DB-->>API: Rol efectivo, readOnly, contentEpoch, schemaVersion
    API-->>H: 200 { document, users }
    H->>H: connection.readOnly = readOnly; guarda CollabContext
    H->>DB: SELECT document_state (o inicializa una sola vez si origin=server)
    DB-->>H: yjs_state o estado inicial insertado
    H-->>U: sync (vectores de estado + actualizaciones faltantes)
    U->>U: IndexedDB guarda cambios locales
    U->>H: Update Yjs local (texto o campo estructurado)
    H->>H: Aplica update en memoria; debounce onStoreDocument (2 s, máx 10 s)
    H->>DB: BEGIN; UPDATE document_state; UPSERT document_projection; UPDATE documents.title; COMMIT
    DB-->>H: revision nueva, commit OK
    H-->>U: stateless { type: "persisted", revision, epoch, stateVector }
    U->>U: Compara stateVector persistido con el local: cubre los cambios -> "Guardado en la nube"
```

### 12.2 Revocación durante una sesión activa

```mermaid
sequenceDiagram
    autonumber
    participant AD as Administrador (UI)
    participant API as Django API
    participant DB as Neon
    participant H as Hocuspocus
    participant B as Cliente del usuario afectado

    AD->>API: Quitar permiso / cambiar rol / eliminar miembro
    API->>DB: Actualiza permiso o membresía
    DB-->>API: COMMIT
    API->>API: transaction.on_commit -> notificar
    API->>H: POST /internal/v1/.../access-changed { eventId, reason, userIds }
    H->>API: POST /internal/v1/collab/access/resolve { documentId, userIds }
    API->>DB: Permisos vigentes
    DB-->>API: Rol efectivo y readOnly
    API-->>H: 200 { users }
    alt Sin acceso
        H->>B: close 4403 Forbidden (reason "forbidden")
        B->>B: No reintenta; copia local solo lectura (D-8)
    else Rol reducido a lectura
        H->>B: connection.readOnly = true + stateless { type: "role-changed", readOnly: true }
        B->>B: Pasa a solo lectura sin expulsar
    else Rol ampliado
        H->>B: connection.readOnly = false + stateless role-changed
    end
    H-->>API: 200 { ok, closed, updated }
    Note over H,B: Respaldo si el push falla: revalidación periódica cada 30 s mientras haya conexiones activas; las conexiones nuevas siempre pasan por C1.
```

### 12.3 Restauración de versión [V1]

```mermaid
sequenceDiagram
    autonumber
    participant API as Django API
    participant H as Hocuspocus
    participant DB as Neon
    participant C as Clientes conectados
    participant O as Cliente offline

    API->>API: Autoriza Owner; valida snapshot y expectedEpoch
    API->>H: POST /internal/v1/documents/{id}/restore { eventId, snapshotId, expectedEpoch, actorUserId }
    H->>H: Lock por documento; conexiones -> readOnly
    H->>DB: Guarda snapshot pre-restauración del estado actual
    H->>H: Carga snapshot en Y.Doc temporal y reemplaza contenido del doc vivo en una transacción
    H->>DB: Persiste estado + proyección; content_epoch + 1; revision + 1
    DB-->>H: newEpoch, revision
    H->>C: stateless { type: "restored", epoch }; close ResetConnection (4205)
    H-->>API: 200 { ok, newEpoch, revision, preRestoreSnapshotId }
    API->>DB: Registra evento de actividad
    C->>API: Pide token nuevo (epoch nuevo) y recarga desde el servidor
    Note over O,API: Al volver sin conexión, O compara su epoch con el del servidor: si difiere no fusiona; ofrece guardar copia o descartar.
```

---

## 13. Manejo de fallos

| Escenario | Detección | Comportamiento del servidor | Comportamiento y estado visible del cliente |
|---|---|---|---|
| Neon suspendida (cold start) | Error/timeout de conexión o primera consulta lenta | Reintentos con retroceso en Django y Hocuspocus; `health/` no toca la base; `health/ready/` sí | "Base de datos despertando" / "conectando"; reintenta; no muestra "Guardado" |
| Neon inaccesible durante un guardado | `onStoreDocument` lanza error | El documento queda en memoria y Hocuspocus reintenta; se emite `persist-error` con límite de frecuencia; no se actualiza la marca | "Error de persistencia"; los cambios siguen en IndexedDB; al recuperarse llega `persisted` y el estado cubre los cambios → "Guardado en la nube" |
| Almacenamiento Free lleno (1 GB) | Error de escritura de Postgres | Igual que el anterior; alerta de operación; no se descartan documentos | Error de persistencia visible; nunca "Guardado" falso |
| Apagado ordenado de Hocuspocus | `SIGTERM`/`SIGINT` → `hocuspocus.destroy()` + cierre del servidor HTTP/adaptador (`adapter.close(1001, ...)`); `server.destroy()` es la API de alto nivel equivalente | Cierra conexiones, vuelca los guardados pendientes (debounce), descarga documentos y ejecuta `onDestroy` ([VERIFICADO] v4.11) | Cierre de WS → "reconectando" con retroceso; al volver, sincroniza |
| Caída abrupta de Hocuspocus | Proceso muerto sin `destroy()` | Se pierde lo no persistido dentro de la ventana de debounce (máximo 10 s, por defecto 2 s); al reiniciar carga el último estado guardado | Los clientes conectados conservan su Y.Doc + IndexedDB y al reconectar reenvían lo que falta; si nadie queda conectado con esos cambios, esa ventana se pierde (limitación documentada en ERS 9.4) |
| Corte de red del cliente | `onClose`/`onDisconnect`, `messageReconnectTimeout` | Hocuspocus elimina awareness del cliente y descarga el documento si queda sin conexiones | "Sin conexión"/"reconectando" con retroceso exponencial + jitter; se sigue editando en local; al volver, sincroniza |
| Token vencido o inválido al conectar | `onAuthenticate` rechaza | `4401 Unauthorized` | El provider emite `authenticationFailed`; la aplicación pide token nuevo con la sesión; si la sesión venció, pide ingresar y conserva los cambios locales |
| Token vencido durante sesión activa | Revalidación periódica | Si C1 responde bien, la sesión sigue; si no hay revalidación exitosa tras `exp` + gracia, cierra | Reconecta y renueva token; sin pérdida local |
| Django dormido o inaccesible en C1 | Timeout/error de red | `onAuthenticate` falla cerrado tras reintentos; revalidación con gracia y reintentos; tras la gracia, cierra | "Reconectando" / "servicio despertando"; la edición local continúa; no se marca guardado sin confirmación |
| Hocuspocus inaccesible desde Django (C2/C3/C4) | Error de red al llamar al endpoint interno | Django reintenta con retroceso; si persiste, registra el fallo y la UI administrativa lo muestra; C2/C3 quedan cubiertos por revalidación y C1; C4 devuelve error | La revocación se aplica en la próxima revalidación (≤30 s) o al reconectar; la restauración no se ejecuta y se informa para reintentar |
| Secreto interno incorrecto | `401` en endpoint interno | Se registra el evento sin detalle sensible | Error de configuración; se corrige en despliegue |
| Actualización maliciosa o corrupta en Yjs | Validación de proyección y límites | La proyección ignora/acota lo inválido sin impedir el guardado del estado; los mensajes demasiado grandes se cierran con 1009 | Los componentes validan antes de renderizar; si Tiptap emite `contentError`, la interfaz pasa a solo lectura y avisa |
| Desajuste de esquema del cliente | `contentSchemaVersion` en la petición de token | Django emite `readOnly: true`; Hocuspocus lo aplica | Solo lectura hasta recargar una versión compatible |
| Guardado concurrente con restauración | Comprobación de `content_epoch` en la transacción | El guardado con epoch viejo se aborta; el documento debe recargarse con el epoch nuevo | Recibe `restored`/cierre `ResetConnection` y recarga |
| Updates duplicados o desordenados | — | Yjs los aplica sin efecto adicional ([VERIFICADO] idempotencia, conmutatividad, asociatividad) | Convergencia |
| Documento creado offline con UUID ya usado | Inserción/consulta en `POST /documents/` | Si es el mismo creador y la petición es idempotente, `200`; si pertenece a otro, `409` genérico sin revelar información | Muestra "no se pudo registrar el documento"; conserva la copia local |
| Restauración con cliente offline | Comparación de epoch al reconectar | El servidor está en el epoch nuevo | No fusiona; ofrece guardar copia o descartar (sección 10.2) |
| Error al extraer la proyección | Excepción controlada en el saneado | El saneado nunca lanza por datos inválidos; si fallara por un bug, se registra el error y se guarda el estado igualmente (la proyección se puede reconstruir) | Sin efecto visible; la proyección se regenera en el siguiente guardado o tarea de reconstrucción |

---

## 14. Pruebas concurrentes (diseño)

La matriz de 26 escenarios de esta sección define **qué**, **con qué nivel** y **qué se asserta**. Existe cobertura automatizada parcial: sincronización real entre providers, pruebas de backend por API y una prueba C4 local que verifica reemplazo Yjs, proyección previa, notificaciones y cierre del cliente conectado. La ejecución integral con PostgreSQL, autenticación real, offline y concurrencia queda pendiente; los resultados están en [TESTING.md](TESTING.md).

### 14.1 Niveles

| Nivel | Herramientas previstas | Qué cubre |
|---|---|---|
| **L1 — Yjs puro** | Vitest; dos o más `Y.Doc` en el mismo proceso comunicados con `doc.on('update', ...)` + `Y.applyUpdate` ([VERIFICADO] patrón de la documentación) | Semántica CRDT de texto y campos estructurados, convergencia, duplicados, reordenamiento, inicialización, sin red ni servidor |
| **L2 — Hocuspocus real** | Vitest + Node 22/24 + `@hocuspocus/server` + `@hocuspocus/provider` + `ws` + PostgreSQL de prueba (rama Neon descartable o contenedor local) | Hooks, autenticación, autorización, readOnly, awareness, persistencia, proyección, marcas stateless, reinicios, revocación, epoch |
| **L3 — API y contrato interno** | pytest + pytest-django sobre Django/DRF y los endpoints C1–C4 | Permisos por objeto, emisión/validación de tokens, resolve, idempotencia, aislamiento |
| **L4 — E2E navegador** | Playwright con dos o más contextos de navegador (sesiones distintas), IndexedDB y service worker reales | Flujo 16.4, offline real, multi-cuenta, UI de estados |
| **L5 — Operación** | Comandos y verificación manual/script de despliegue | Apagado ordenado y abrupto, suspensión de Neon, cuota, latencia del despertar |

Cada escenario debe dejar aserciones de **contenido** (texto, ingredientes, pasos, proyección) y no solo de presencia. Los tiempos se controlan con esperas por evento y, donde se pueda, temporizadores falsos para el debounce; nunca `sleep` largos fijos.

### 14.2 Matriz de los 26 escenarios (ERS 16.2)

| # | Escenario | Nivel | Aserciones clave |
|---:|---|---|---|
| 1 | Dos clientes abren el mismo documento | L2, L4 | Ambos reciben `synced`; ambos ven el mismo contenido inicial; no aparecen salas duplicadas |
| 2 | A escribe y B recibe | L2, L4 | El Y.Doc de B contiene exactamente el cambio de A; la proyección tras guardar coincide |
| 3 | B escribe a la vez en otra posición | L1, L2 | Ambos cambios presentes en ambos clientes |
| 4 | Ambos convergen | L1, L2 | Mismo contenido lógico (título, cuerpo, campos, listas y proyección) y mismos relojes por `clientID` en ambos |
| 5 | Inserciones en posiciones cercanas | L1, L2 | Ningún texto perdido; orden final idéntico en ambos clientes |
| 6 | Un cliente se desconecta, edita y reconecta | L2, L4 | Los cambios offline llegan al otro cliente; ambos convergen; el estado visible pasa por "sin conexión" y "guardado" |
| 7 | Reinicio de Hocuspocus ordenado y abrupto con recuperación | L2, L5 | Ordenado: el guardado pendiente se vuelca y está en base; abrupto: solo se pierde la ventana no persistida y los clientes reconectados reenvían y recuperan; un cliente nuevo lee lo persistido |
| 8 | Updates duplicados | L1, L2 | Aplicar dos veces la misma actualización no cambia el contenido; proyección y revisión coherentes |
| 9 | Updates fuera de orden | L1 | Aplicar las actualizaciones en orden invertido/barajado produce el mismo contenido |
| 10 | Usuario sin permiso intenta conectarse | L2, L3 | Rechazo 4403/4401; no se recibe estado del documento ni awareness; el contenido del dueño no cambia |
| 11 | Revocación durante una sesión activa | L2, L4 | La conexión se cierra o degrada; los cambios posteriores del revocado no llegan; el cliente no entra en bucle de reconexión; la copia local queda en solo lectura (D-8) |
| 12 | Viewer intenta editar | L2, L4 | El servidor ignora/rechaza sus actualizaciones (también tramas construidas a mano); el documento de los editores no cambia; el Viewer sigue recibiendo cambios |
| 13 | Dos personas agregan ingredientes a la vez | L1, L2 | Ambos UUID presentes con sus datos; sin duplicados ni pérdida; orden determinista |
| 14 | Reordenar en paralelo sin duplicar elementos | L1, L2 | Conjunto de UUID igual al esperado; cada elemento una sola vez; orden final idéntico en ambos clientes (desempate por id) |
| 15 | Editar y eliminar el mismo paso a la vez | L1, L2 | El paso queda eliminado en ambos; no reaparece ni queda huérfano; la UI ofrece deshacer |
| 16 | Inicialización simultánea de una receta nueva | L2 | Una sola estructura inicial (un título, un body, campos únicos, cero ingredientes/pasos duplicados); una sola fila de estado; revisión coherente |
| 17 | La proyección coincide con el Y.Doc | L2, L3 | Reprojectar el `yjs_state` persistido produce el mismo `data`, `plain_text`, `categories`, `title` y `source_revision == revision` |
| 18 | Cambiar tema o layout durante una edición no altera el contenido | L3, L4 | El Y.Doc y el `yjs_state` no cambian; solo cambia la configuración de la colección; dos cambios concurrentes de diseño → `409` con `config_revision` |
| 19 | Neon suspendida o inaccesible: no mostrar "Guardado" falso | L2, L5 | Tras un fallo de escritura no se emite `persisted`; el cliente muestra error de persistencia; al recuperarse llega la marca y el contenido persiste íntegro |
| 20 | Dos workspaces no comparten datos | L2, L3 | Token o petición cruzada rechazados; listados y galería no mezclan; permisos del workspace A no dan acceso en B; el rol restringido de BD no puede leer tablas ajenas |
| 21 | Editar offline, cerrar el navegador, reabrir sin red y sincronizar | L4 | Reabrir sin red muestra lo editado (IndexedDB); al volver la red se sincroniza y coincide con el servidor |
| 22 | Dos clientes offline editan el mismo documento y convergen al reconectar | L2, L4 | Ambos conservan sus cambios; tras reconectar ambos convergen; la proyección coincide |
| 23 | Crear offline y reintentar la subida sin duplicar | L3, L4 | `POST /documents/` idempotente: un solo documento para el mismo UUID y cliente; reintentos no duplican; el Y.Doc se sincroniza una vez |
| 24 | Sesión vencida o permiso revocado durante el trabajo offline | L2, L4 | Sesión vencida: se pide ingresar y los cambios locales siguen; permiso revocado: no se sube nada, copia local en solo lectura hasta descartar |
| 25 | Restaurar una versión mientras otro cliente está offline | L2, L4 (V1) | `content_epoch` aumenta; el cliente offline no fusiona al volver; se le ofrece guardar copia; el servidor y los clientes en línea muestran el contenido restaurado |
| 26 | Importar documentos de invitado, incluso con la importación interrumpida | L3, L4 | Importación idempotente; la copia local no se borra hasta confirmación del servidor; reintento no duplica; lo no importado sigue en el espacio de invitado |

### 14.3 Pruebas de seguridad obligatorias (ERS 10.4) relacionadas

Se cubrirán en L2/L3 (y se auditarán en 23.4): A no abre un documento privado de B; Viewer/Commenter no modifican ni por WebSocket; Editor no administra; miembro eliminado pierde acceso con la sesión abierta; conexiones sin token, vencidas o de otro documento se rechazan; enumerar IDs no filtra información; un usuario no lee updates, imágenes ni proyecciones de otro workspace; configuración con componentes desconocidos se rechaza; enlace o invitación revocado deja de funcionar; cambios offline de revocado no llegan; tras cerrar sesión no quedan datos locales accesibles; otra cuenta en el mismo navegador no ve ni sincroniza documentos ajenos.

### 14.4 Limitaciones de las pruebas

- Requieren PostgreSQL de prueba (rama de Neon descartable o contenedor local; hoy no hay Docker instalado ni credenciales Neon en el entorno, ver `PROJECT_PROGRESS.md`).
- Los escenarios de red real (latencia, cortes, suspensión de Neon, apagado abrupto) son más lentos e inestables que las pruebas L1; se usan puntos de fallo controlados donde sea posible y se documenta lo que solo se verifica manualmente.
- El alcance es una sola instancia de Hocuspocus (RNF-005): no se prueban múltiples instancias ni Redis.
- La ventana de pérdida en una caída abrupta depende del debounce; la prueba puede forzar el fallo entre guardados, pero no garantiza reproducir todos los instantes.
- La restauración con usuarios editando (V1) y la importación de invitados se diseñan aquí y se ejecutan en sus etapas.

---

## 15. Riesgos, pendientes y límites

### 15.1 Riesgos específicos de colaboración

| Riesgo | Mitigación diseñada | Dónde se verifica |
|---|---|---|
| "Guardado" falso o persistencia incompleta | Marca `persisted` solo tras COMMIT; comparación de vectores de estado; reintentos; prueba con Neon caída | Secciones 8.4, 8.7; escenario 19 |
| Permisos solo en Django | Validación en `onAuthenticate` + C1, `connection.readOnly`, revocación por push y revalidación periódica, rol restringido de BD | Secciones 5, 9, 11; escenarios 10–12, 20 |
| Datos Yjs maliciosos que rompen la proyección o el render | Validación y límites en servidor y clientes; `enableContentCheck`; tamaños máximos; solo lectura por desajuste de esquema | Secciones 5.3, 6.5, 8.3 |
| Dos fuentes de verdad | Proyección de un solo sentido, `source_revision`, prueba de reproyección | Sección 8; escenario 17 |
| Inicialización duplicada de estructura | `origin` + inserción atómica del estado inicial | Sección 6.4; escenario 16 |
| Pérdida de cambios offline | IndexedDB por usuario, aviso de borrado, sincronización al reconectar, bloqueo tras revocación | Sección 8.6; escenarios 21–24 |
| Límites de Neon (5 min de suspensión, 1 GB, 100 CU-horas) | Sin sondeos; revalidación solo con conexiones activas; transacciones cortas; monitoreo de tamaño; reintentos | Sección 8.9 |
| Dos instancias de Hocuspocus o falta de Redis | Una sola instancia (RNF-005); sin estado compartido | Sección 8.4 |
| Hocuspocus/Django dormidos en planes gratuitos | Reintentos con retroceso, avisos de "despertando", sin depender de que estén siempre arriba | Sección 13 |

### 15.2 Decisiones pendientes que afectan el diseño

| ID | Pregunta | Efecto en colaboración | Resolver antes de |
|---|---|---|---|
| D-3 | Región de Neon y servicios | Latencia de C1/persistencia y despertar; Object Storage disponible en Ohio si se elige esa región | Etapa 1 |
| D-4 | Neon Object Storage u otro S3 | No afecta la sincronización; sí las URL prefirmadas de portadas | Etapa 5 |
| D-5 | Retención de snapshots | Tamaño de `document_snapshot`, coste en Neon, restauración | **Confirmada: 30 automáticos + 10 manuales, sin caducidad por edad** |
| D-1, D-2 | Cambio de plantilla; quién cambia el diseño | Solo afectan a la colección, no al protocolo colaborativo | Etapa 5 |
| S-3 | Los permisos directos solo amplían | Define el rol efectivo en C1 | Etapa 2 |
| S-4, S-6 | Límites de portada; alcance del invitado | Indirecto | Etapas 3/5 |

D-3 quedó confirmada por el usuario el 2026-12-24: Ohio (`us-east-2`), ver ADR-014. D-5 también está confirmada y aplicada. S-3 se confirmó antes de la Etapa 2; D-7 permanece pendiente.

### 15.3 Puntos de validación pendientes

- Que la función `token` del provider se invoca de nuevo en cada intento de reconexión y qué evento recibe la aplicación si falla.
- Comportamiento exacto del provider tras un cierre 4403/4401 (si reconecta solo y cómo evitar el bucle).
- Enlace de varias instancias de Tiptap al mismo `Y.Doc` con fragmentos anidados y el historial.
- Efectividad de `beforeHandleAwareness` para sanear estados y del formato de `CollaborationCaret` con atributos extra.
- Tiempos reales de reintento y del debounce para fijar valores definitivos (TTL 120 s, revalidación 30 s, `maxPayload` 1 MiB, reintentos internos).
- Si `onStoreDocument` reintenta por sí solo de forma indefinida o solo en el siguiente ciclo de debounce, y ajustar el reintento explícito.

### 15.4 Límites de este documento

- Este documento conserva detalles propuestos de 23.2 que pueden diferir de la implementación; consultar los módulos indicados en la sección 0 y [TESTING.md](TESTING.md) para el estado comprobado. No hay mediciones de latencia ni matriz completa de concurrencia ejecutada.
- Los nombres de endpoints internos, claims, campos stateless, tablas y mensajes son propuestas modificables.
- Invitaciones, comentarios, snapshots y restauración se implementaron localmente en Etapa 7; las pruebas PostgreSQL en rama schema-only, E2E UI dirigidos y entrega SMTP están verificadas. La matriz completa y la integración Hocuspocus/PostgreSQL siguen pendientes. El correo llegó al inbox, pero los tildes aparecieron como `?`; investigar la codificación sin reenviar sin autorización.

---

## 16. Fuentes oficiales consultadas (2026-12-24)

**Yjs**
- Document Updates — `https://docs.yjs.dev/api/document-updates`
- Y.Doc API — `https://docs.yjs.dev/api/y.doc`
- Awareness — `https://docs.yjs.dev/api/about-awareness`
- Y.UndoManager — `https://docs.yjs.dev/api/undo-manager`
- y-indexeddb — `https://docs.yjs.dev/ecosystem/database-provider/y-indexeddb`
- Tipados de utilidades de codificación (incluye `decodeStateVector`) — `https://cdn.jsdelivr.net/npm/yjs@13.6.32/dist/src/utils/encoding.d.ts`

**Tiptap**
- Install Collaboration — `https://tiptap.dev/docs/collaboration/getting-started/install`
- Collaboration extension — `https://tiptap.dev/docs/editor/extensions/functionality/collaboration`
- CollaborationCaret extension — `https://tiptap.dev/docs/editor/extensions/functionality/collaboration-caret`
- Invalid schema handling (`enableContentCheck`, `contentError`) — `https://tiptap.dev/docs/guides/invalid-schema`

**Hocuspocus**
- Server configuration — `https://tiptap.dev/docs/hocuspocus/server/configuration`
- Server hooks — `https://tiptap.dev/docs/hocuspocus/server/hooks`
- Server usage y métodos (`openDirectConnection`, `destroy`, `closeConnections`) — `https://tiptap.dev/docs/hocuspocus/server/usage`
- Server examples (conexión directa, `disconnect({ unloadImmediately })`) — `https://tiptap.dev/docs/hocuspocus/server/examples`
- Database extension — `https://tiptap.dev/docs/hocuspocus/server/extensions/database`
- Authentication guide (readOnly) — `https://tiptap.dev/docs/hocuspocus/guides/authentication`
- Provider configuration — `https://tiptap.dev/docs/hocuspocus/provider/configuration`
- Provider events — `https://tiptap.dev/docs/hocuspocus/provider/events`
- Códigos de cierre (`@hocuspocus/common`): `https://github.com/ueberdosis/hocuspocus/blob/main/packages/common/src/CloseEvents.ts` y `https://www.jsdelivr.com/package/npm/@hocuspocus/common`
- Código fuente de `DirectConnection` y `Connection` (consulta vía búsqueda en GitHub) — `https://github.com/ueberdosis/hocuspocus/tree/main/packages/server/src`

**Neon**
- Connection pooling — `https://neon.com/docs/connect/connection-pooling`
- Plans and limits — `https://neon.com/docs/introduction/plans`
- Scale to zero — `https://neon.com/docs/introduction/scale-to-zero`
- Branching — `https://neon.com/docs/introduction/branching`
- Connection latency and timeouts — `https://neon.com/docs/connect/connection-latency`
- Object Storage — `https://neon.com/docs/storage/overview`

**Versiones consultadas en registros (sin instalar) el 2026-12-24**

- npm: `yjs 13.6.33`, `y-indexeddb 9.0.12`, `@tiptap/core 3.35.3` (y extensiones de la misma versión), `@hocuspocus/server 4.11.0`, `@hocuspocus/provider 4.11.0`, `react 19.3.1`, `vite 8.4.5`, `typescript 7.1.2` (candidata consultada), `tailwindcss 4.3.5`, `@tanstack/react-query 5.108.9`, `react-hook-form 7.94.0`, `zod 4.6.7`, `react-router-dom 7.18.8`, `vite-plugin-pwa 2.0.0`. La versión de TypeScript finalmente fijada para la base es 6.0.3 (ver ADR-014).
- PyPI: `Django 5.2.20` (última 5.2 LTS; también existe 6.1.4), `djangorestframework 3.18.3`, `psycopg 3.3.11`, `drf-spectacular 0.30.0`, `pytest-django 4.14.0`, `ruff 0.17.8`.
- Peer dependencies verificadas: `@hocuspocus/server@4.11.0` → `yjs ^13.6.8`, `y-protocols ^1.0.6`, `engines.node >=22`; `@tiptap/extension-collaboration@3.35.3` → `@tiptap/y-tiptap ^3.0.7`, `@tiptap/core 3.35.3`, `@tiptap/pm 3.35.3`, `yjs ^13`.

---

## 17. Trazabilidad con el prompt 23.2

Comprobación de cumplimiento del diseño contra el prompt 23.2, realizada el 2026-12-24 a partir de la documentación oficial consultada (sección 16). Nada de lo listado en este diseño está implementado en la Etapa 1: solo existe el esqueleto base del servidor; el estado operativo está en `docs/PROJECT_PROGRESS.md`.

| Exigencia del prompt 23.2 | Dónde está documentado |
|---|---|
| Verificar la documentación oficial de Yjs, Tiptap Collaboration, Hocuspocus y Neon | Sección 0 (convención de fuentes), sección 16 (fuentes y versiones consultadas) y marcas [VERIFICADO] en el texto |
| Conexión | Secciones 3.1–3.6 (URL, sala, configuración del provider y del servidor, apertura, cierres y reconexión) |
| Autenticación | Sección 4 (resumen, formato del JWT, emisión en Django y `onAuthenticate`) |
| Autorización | Sección 5 (capas, roles efectivos, desajuste de esquema y presencia) y sección 9 (revocación y revalidación) |
| Sincronización | Sección 6 (flujo, forma del Y.Doc, enlace con Tiptap, inicialización única y validación) |
| Awareness | Sección 7 |
| Persistencia | Secciones 8.1–8.6, 8.8 y 8.9 |
| Proyección | Secciones 8.2–8.4 y 8.7 |
| Reconexión | Secciones 3.2, 3.5, 3.6, 8.6, 9.3 y 13 |
| Revocación | Secciones 5, 9, 11.2 y 12.2 |
| Diagramas de secuencia | Sección 2 (vista de componentes) y sección 12 (12.1–12.3) |
| Contrato Django–Hocuspocus | Secciones 11.1–11.3 (C1–C4) |
| Formato del token | Secciones 4.2 (cabecera, claims, TTL y claves) y 4.3 (emisión) |
| Modelo de persistencia | Secciones 8.1–8.5 (fuentes de verdad, tablas, transacción y carga) |
| Manejo de fallos | Sección 13 |
| Pruebas concurrentes | Secciones 14.1–14.4 (niveles L1–L5, 26 escenarios, pruebas de seguridad y limitaciones) |
| No inventar APIs ni implementar todavía | Sección 0 (distinción [VERIFICADO] / [CONTRATO PROPIO] / [A VERIFICAR]) y secciones 15.3–15.4; no se modificó código ni se instalaron dependencias |
