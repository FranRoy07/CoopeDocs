# Ensayo multiusuario (2026-12-29, local)

Objetivo: simular personas reales compartiendo un documento antes de Fase B. Se ejecutó con el stack completo local (Django `settings_e2e` + Hocuspocus + Vite) mediante Playwright con contextos de navegador independientes (cookies, IndexedDB y WebSocket propios). Automatizado en `frontend/e2e/multiuser.spec.ts`.

## Escenarios ejecutados

### 1) 3 usuarios en el mismo documento

| Paso | Actor | Resultado |
|---|---|---|
| Registro y creación de espacio/colección/documento | Ana (dueña) | OK |
| Enlace de invitación con rol editor | Ana → Bruno | OK |
| Enlace de invitación con rol comentador | Ana → Carla | OK |
| Presencia | Ana + Bruno (2) y luego + Carla (3) | Avatares y contador “2/3 conectados” correctos |
| Solo lectura para comentador | Carla | Banner de solo lectura y editor `contenteditable=false` |
| Edición simultánea | Ana escribe “Hola de Ana”; Bruno agrega texto | Ambos y Carla ven los cambios en segundos |
| Comentario anclado a selección | Bruno selecciona todo y comenta | Se muestra cita «…» y el comentario llega a Ana en tiempo real |
| Mención `@correo` | Carla comenta mencionando a Ana | Ana recibe notificación “te mencionó” en la campana |
| Cambio de rol en vivo | Ana pasa a Carla de comentador → editor | Carla puede editar y Bruno ve su texto sin recargar |
| Degradación en vivo | Ana pasa a Carla a lector | Carla vuelve a solo lectura; Ana y Bruno siguen pudiendo editar |
| Persistencia | Espera del debounce + `GET export/md` | Markdown contiene los textos de Ana, Bruno y Carla |
| Retiro de miembro | Ana quita a Carla | Al recargar el documento, Carla es redirigida a `/app` sin acceso |
| Recarga de documento | Bruno recarga | Contenido sincronizado se conserva |

### 2) Edición offline y reconexión (2 usuarios)

- Ana y Bruno abren el mismo documento y se confirma presencia de 2.
- Se corta la red de Bruno (`context.setOffline(true)`): estado pasa a “Guardado en este dispositivo”, Bruno escribe sin conexión y Ana no ve el texto todavía.
- Se restaura la red: estado vuelve a “Guardado en la nube” y Ana recibe el texto escrito offline.

## Problemas encontrados y corregidos durante el ensayo

1. **`role-changed` se difundía a todos los clientes.** Al promover/degradar a Carla, el servidor hacía `document.broadcastStateless(...)` y todos los clientes (incluidos Ana y Bruno) adoptaban el `readOnly` de Carla.
   **Fix:** el aviso se envía con `connection.sendStateless(...)` solo a las conexiones del usuario afectado, incluye `userId`, y `CloudEditor` valida que coincida con el usuario actual. También se notifica en la revalidación periódica si cambia `readOnly`.

2. **Un lector que luego es promovido no podía sincronizar.** Al abrir el documento, `CloudEditor` insertaba el título localmente en el Y.Doc aun para roles de solo lectura. El servidor rechazaba esos updates (por `readOnly`), dejando un hueco en los relojes de Yjs del cliente (clocks 0–23 locales); los updates posteriores de Carla (clock 24+) quedaban pendientes y nunca se integraban.
   **Fix:** los usuarios en solo lectura no mutan el Y.Doc local: no insertan título y no ejecutan seeds de plantilla. Con eso, al ser promovidos, su primer update parte de un estado limpio y sincroniza (verificado en el ensayo).

3. **Notificaciones inaccesibles desde el editor.** La campana existía solo en `WorkspaceDashboard`; Ana, mirando el documento, no podía ver la mención.
   **Fix:** se agregó `NotificationBell` al encabezado de `CloudEditor` (navega con recarga completa al abrir una notificación).

4. **Miembro removido seguía viendo el editor hasta recargar.** Al quitar a Carla, el servidor cerraba la conexión pero su editor local seguía visible (podía escribir cambios que ya no se sincronizaban).
   **Fix:** el servidor envía `access-revoked` (WebSocket stateless) antes de cerrar la conexión, en `access-changed`, revalidación periódica y cierre por usuario. `CloudEditor` muestra de inmediato la pantalla “Ya no tienes acceso a este documento”, deshabilita el editor y ofrece “Volver al inicio”; si recarga la URL también es redirigida a `/app`. Cubierto por el E2E multiusuario.

## Observaciones / mejoras futuras (no bloqueantes)

- Al volver a abrir un documento tras perder acceso, la API devuelve 404 y la app redirige a `/app` con un toast genérico; se podría mostrar un mensaje específico “sin acceso”.
- Los avisos `role-changed` se emiten al cambiar el rol; no se probó todavía el caso de dos pestañas del mismo usuario ni cambios simultáneos de rol.
- El ensayo usó correos reales ficticios y contraseña de prueba en DB SQLite e2e; no se tocó ningún entorno externo.

## Validación

- `npx playwright test e2e/multiuser.spec.ts` → **2/2 passed**.
- Suite completa Playwright → **18/18 passed**.
- Backend 151 tests; frontend 10 tests; collaboration 6 tests; builds OK.
