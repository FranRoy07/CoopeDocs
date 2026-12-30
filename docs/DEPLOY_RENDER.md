# Despliegue en Render (Fase B + Entregas UX 1-3)

Blueprint: [`render.yaml`](../render.yaml). Hosting: todo en **Render plan free** (sin tarjeta).  
Datos: **Neon PostgreSQL** (main), **Neon Object Storage/S3** para imágenes y **Brevo SMTP** para correos.

## Estado actual del deploy (2026-12-29)

- **Blueprint conectado y servicios activos (plan free):**
  - Frontend: https://coopedocs.onrender.com (`coopedocs`, `srv-dcq0rcsipgvc73cjip4g`, CDN estático).
  - API: https://coopedocs-api.onrender.com (`coopedocs-api`, `srv-dcpk1ukipgvc73b2cdtg`, `/api/v1/health/ready/` → `database: ok`).
  - Colaboración: wss://coopedocs-collaboration.onrender.com (`coopedocs-collaboration`, `srv-dcpk1ukipgvc73b2cdo0`).
- **URL anterior retirada:** `coopedocs-frontend.onrender.com` fue el nombre original del sitio estático; Render **no cambia el slug/subdominio al renombrar** un servicio, así que se recreó el sitio estático como `coopedocs` vía Blueprint y se eliminó el servicio legacy (la URL anterior devuelve 404).
- **Variables de URLs actualizadas:** en API `DJANGO_ALLOWED_HOSTS`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` y `CSRF_TRUSTED_ORIGINS`; en el frontend `SITE_URL`; rewrite `/api/*` del sitio estático; CORS del bucket S3.
- **Secretos:** `render.yaml` declara ahora las variables secretas con `sync: false` (Neon, Brevo, S3, claves JWT, `INTERNAL_SERVICE_SECRET`) para que el Blueprint quede completo y documentado. Render **preserva los valores ya cargados** en los syncs; solo los pediría si se recreara el Blueprint desde cero. `DJANGO_SECRET_KEY` sigue con `generateValue: true`. Verificado tras el sync: la API conserva sus 28 variables (incluidos todos los secretos) y colaboración sus 7.
- **CSP aplicada (modo enforce):** `Content-Security-Policy` en `frontend` mediante `render.yaml`. Antes se validó `Content-Security-Policy-Report-Only` recorriendo el smoke productivo completo con **0 violaciones**. Directivas principales: `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob: https://*.neon.tech`, `connect-src 'self' https://coopedocs-api.onrender.com https://coopedocs-collaboration.onrender.com wss://coopedocs-collaboration.onrender.com https://*.neon.tech`, `worker-src 'self' blob:`, `frame-ancestors 'none'`, `base-uri 'self'`, `object-src 'none'`, `form-action 'self'`.
  - Nota: al reemplazar la cabecera Report-Only por la definitiva, Render agregó la nueva pero no prunó automáticamente la anterior en el servicio ya existente; se eliminó por API (`DELETE /v1/services/{id}/headers/{headerId}`) y se redeployó con `clearCache: "clear"`.
- **S3/Neon Object Storage:** bucket `coopedocs-covers` con CORS restringido a `https://coopedocs.onrender.com`, `http://127.0.0.1:5173` y `http://localhost:5173` (PUT/GET/HEAD).
- **Smoke productivo:** ejecutado con `cd frontend && node scripts/smoke-prod.mjs` contra https://coopedocs.onrender.com → **OK** (registro, documento en UI, edición WSS 2 usuarios, presencia, comentario con mención/notificación, enlace público con contraseña + comentario, correo real Brevo, portada en Neon Object Storage), tanto en Report-Only como tras aplicar CSP enforce. Datos de prueba limpiados.
- **Limitación conocida:** API y colaboración free se duermen a los 15 min sin tráfico (despertar ~1 min); el frontend estático no se duerme ni consume horas-instancia.

## Servicios que crea el Blueprint

| Servicio | Tipo | Plan | URL esperada | Notas |
|---|---|---|---|---|
| `coopedocs-api` | Web (Python) | free | `https://coopedocs-api.onrender.com` | Django + gunicorn; health check `/api/v1/health/ready/`; ejecuta `migrate` al arrancar |
| `coopedocs-collaboration` | Web (Node) | free | `wss://coopedocs-collaboration.onrender.com` | Hocuspocus/Yjs; health check `/health/` |
| `coopedocs` | Static | free (CDN) | `https://coopedocs.onrender.com` | `dist/` + rewrite `/api/*` → API (same-origin) + fallback SPA `/*` → `/index.html` |

Rutas/headers configurados en el Blueprint:
- Rewrite `/api/*` → `https://coopedocs-api.onrender.com/api/*` (proxy; cookies de sesión/CSRF first-party).
- Rewrite `/*` → `/index.html` (los archivos reales como `/assets/*`, `/plantillas/**`, `/robots.txt`, `/sitemap.xml` se sirven directo).
- Headers: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS, CSP enforce y cache para `/assets/*` y `/sw.js`.

## Paso 1 (usuario): conectar el Blueprint

1. Render Dashboard → **New + → Blueprint**.
2. Elegir el repo `FranRoy07/CoopeDocs` (rama `main`).
3. Render detecta `render.yaml` y muestra los 3 servicios. **No pide tarjeta** (`plan: free` explícito en los dos web services). Como las variables secretas usan `sync: false`, Render pedirá sus valores al crear el Blueprint desde cero (se toman de `.env` / `.env.render.local`; nunca se pegan en el chat ni se commitean).
4. Confirmar **Apply/Deploy**.

Resultado esperado del primer deploy:
- `coopedocs` queda publicado (el sitio estático no necesita secretos).
- `coopedocs-api` y `coopedocs-collaboration` quedan en **deploy fallido a propósito** hasta cargar los secretos (la API no tiene `DATABASE_URL`; colaboración valida `COLLAB_JWT_PUBLIC_KEY` e `INTERNAL_SERVICE_SECRET` en producción). Es normal.

## Paso 2 (usuario): crear API key de Render

1. Render Dashboard → avatar (arriba a la derecha) → **Account Settings** → **API Keys** → **Create API Key**.
2. Nombre sugerido: `coopedocs-deploy`; permisos de workspace (Services read/write, Env vars read/write, Deploys run, Monitoring read, Blueprints read/write).
3. Copiarla y agregarla al final de `.env` local (archivo ignorado por Git):
   ```env
   RENDER_API_KEY=...
   ```
4. Avisar para continuar; **no pegar la key en el chat**.

## Paso 3 (agente, automático con la API de Render)

Con `RENDER_API_KEY` en `.env`:
1. Localizar los IDs de los servicios (`GET /v1/services`).
2. Generar secretos de producción nuevos (no se reutilizan los de desarrollo):
   - par Ed25519 `COLLAB_JWT_PRIVATE_KEY` / `COLLAB_JWT_PUBLIC_KEY`,
   - `INTERNAL_SERVICE_SECRET` compartido entre API y colaboración.
3. Cargar variables desde `.env` en Render sin imprimir valores:
   - API: `DATABASE_URL`, `DATABASE_URL_DIRECT`, `COLLAB_JWT_PRIVATE_KEY`, `INTERNAL_SERVICE_SECRET`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET`, `EMAIL_HOST`.
   - Colaboración: `COLLAB_JWT_PUBLIC_KEY`, `INTERNAL_SERVICE_SECRET`.
   - URLs: `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `DJANGO_ALLOWED_HOSTS`, `SITE_URL` y las rewrite `/api/*` apuntando a `https://coopedocs.onrender.com` / `https://coopedocs-api.onrender.com`.
4. Disparar redeploy de API y colaboración; esperar health checks. (Los cambios de env vars no se aplican solos: hay que redeployar.)
5. Configurar CORS del bucket de Neon Object Storage para permitir `PUT` desde `https://coopedocs.onrender.com` (con las credenciales S3 de `.env`).
6. Probar SMTP de Brevo enviando un correo de prueba; si falla, revisar clave SMTP / remitente verificado.
7. Migrar Neon (la API lo hace al arrancar con `DATABASE_URL_DIRECT`); no se toca la rama de test.
8. Smoke test productivo: salud, registro/login, edición colaborativa con 2 usuarios, comentario/notificación, enlace público con contraseña, invitación por enlace y por correo, recuperación de contraseña, portada/imagen en S3, SEO y PWA.

## Variables usadas por los servicios

### `coopedocs-api`
| Variable | Origen |
|---|---|
| `PYTHON_VERSION` | literal `3.12.8` |
| `DJANGO_SECRET_KEY` | `generateValue: true` (Render) |
| `DJANGO_DEBUG` | literal `false` |
| `DJANGO_SECURE_COOKIES` | literal `true` |
| `DJANGO_HSTS_SECONDS` / `DJANGO_HSTS_INCLUDE_SUBDOMAINS` | literal `31536000` / `false` |
| `DJANGO_ALLOWED_HOSTS` | literal `coopedocs-api.onrender.com,coopedocs.onrender.com,localhost,127.0.0.1` |
| `FRONTEND_URL` | literal `https://coopedocs.onrender.com` |
| `CORS_ALLOWED_ORIGINS` | literal `https://coopedocs.onrender.com,https://coopedocs-api.onrender.com` |
| `CSRF_TRUSTED_ORIGINS` | literal `https://coopedocs.onrender.com,https://coopedocs-api.onrender.com` |
| `COLLAB_PUBLIC_URL` | literal `wss://coopedocs-collaboration.onrender.com` |
| `COLLAB_INTERNAL_URL` | literal `https://coopedocs-collaboration.onrender.com` |
| `EMAIL_BACKEND` / `EMAIL_HOST` / `EMAIL_PORT` / `EMAIL_USE_TLS` | literales SMTP Brevo (`smtp-relay.brevo.com:2525` STARTTLS, porque Render free bloquea 25/465/587) |
| `S3_BUCKET` / `AWS_REGION` | literales (`coopedocs-covers` / `us-east-2`) |
| `DATABASE_URL`, `DATABASE_URL_DIRECT` | `sync: false` (secreto cargado en Render) |
| `COLLAB_JWT_PRIVATE_KEY` | `sync: false` (secreto generado en producción) |
| `INTERNAL_SERVICE_SECRET` | `sync: false` (mismo valor que colaboración) |
| `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` | `sync: false` |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | `sync: false` |

### `coopedocs-collaboration`
| Variable | Origen |
|---|---|
| `NODE_VERSION` | literal `24.22.3` |
| `NODE_ENV` | literal `production` |
| `COLLAB_HOST` / `COLLAB_PORT` | literal `0.0.0.0` / `10000` |
| `DJANGO_INTERNAL_API_URL` | literal `https://coopedocs-api.onrender.com` |
| `COLLAB_JWT_PUBLIC_KEY` | `sync: false` (secreto generado en producción) |
| `INTERNAL_SERVICE_SECRET` | `sync: false` (mismo valor que API) |

### `coopedocs` (frontend estático)
| Variable | Origen |
|---|---|
| `NODE_VERSION` | literal `24.22.3` |
| `SITE_URL` | literal `https://coopedocs.onrender.com` (build SEO/sitemap) |

## Notas del plan free

- `coopedocs` es estático (CDN): siempre responde y **no consume horas-instancia** ni se duerme.
- `coopedocs-api` y `coopedocs-collaboration` se duermen tras 15 min sin tráfico HTTP/WebSocket; el siguiente request tarda ~1 min en despertar. Mientras hay una sesión de edición con WebSocket activo, colaboración permanece despierta. Mientras están dormidos no consumen horas-instancia.
- 750 horas-instancia/mes por workspace (compartidas entre los dos web services free). El ítem estático no consume de ese cupo. Suficiente para demo.
- **Neon Free:** el compute se escala a cero tras **5 minutos de inactividad** (fijo en Free) y despierta automáticamente en la siguiente consulta; los datos quedan guardados y Neon **no pausa ni borra proyectos por inactividad**. No se configura keep-alive: mantenerlo despierto 24/7 consumiría más de las 100 CU-hours/mes del plan Free y sí agotaría la cuota. Para compute siempre activo habría que pasar a un plan pago (Launch/Scale).
- **Redis/Upstash:** pendiente para cuando se escale a plan pago; hoy los throttles usan memoria del proceso y la API corre con 1 worker, suficiente para la demo.
- **CSP:** ya aplicada en el frontend; si en el futuro se agregan recursos externos (nuevo dominio de API, fuentes, storage), actualizar `connect-src`/`img-src` en `render.yaml` y probar primero en `Report-Only`.
- **Solución de problemas con headers del Blueprint:** si se elimina una cabecera de `render.yaml`, el sync puede agregar las nuevas sin borrar las viejas en servicios ya existentes; revisar `GET /v1/services/{id}/headers` y borrar la sobrante por API, luego redeployar con `clearCache: "clear"`.

## Solución de problemas

- **Render pide tarjeta al crear el Blueprint:** verificar que ambos web services tengan `plan: free` (el Blueprint actual ya lo tiene). Los sitios estáticos son free sin `plan`.
- **Nombre de servicio ocupado:** Render puede rechazar `coopedocs`/etc. si el subdominio ya existe; cambiar `name` en `render.yaml` y actualizar las URLs literales asociadas (o pedir asistencia para actualizar por API tras crear el Blueprint). Renombrar un servicio existente **no** cambia su URL `*.onrender.com`; para cambiar la URL hay que crear un servicio nuevo (por eso se recreó `coopedocs`).
- **`migrate` falla al arrancar la API:** revisar `DATABASE_URL` y `DATABASE_URL_DIRECT` (deben ser las de Neon main; la de test no se usa en Render).
- **Colaboración no arranca:** revisar que `COLLAB_JWT_PUBLIC_KEY` e `INTERNAL_SERVICE_SECRET` estén cargados (en producción el servidor falla rápido si faltan).
- **Health check de API falla:** `/api/v1/health/ready/` devuelve 503 si Neon no responde; revisar credenciales/rama de Neon.
- **Imágenes no suben:** verificar CORS del bucket S3 para `PUT` desde `https://coopedocs.onrender.com` y que el bucket exista (`coopedocs-covers`).
- **Correos no salen:** Render free bloquea salida a puertos SMTP 25/465/587; usar puerto `2525` de Brevo (ya configurado) o un backend HTTP API. Verificar credenciales SMTP de Brevo (la clave SMTP es distinta de la API key `xkeysib-...`) y que `DEFAULT_FROM_EMAIL` sea un remitente verificado en Brevo.

## Consumo en uso real y offline (2026-12-30)

- **Offline no consume Render ni Neon:** al usar la PWA sin conexión (service worker + IndexedDB), no hay requests a la API ni al servicio de colaboración ni a PostgreSQL; por lo tanto no se consumen horas-instancia ni CU-hours mientras está offline. El sitio estático (`coopedocs`) no consume horas-instancia; solo cuenta ancho de banda y minutos de build. Al volver online, la primera petición despierta API/colaboración/Neon.
- **Render Free (Hobby):** 750 horas-instancia por workspace y mes, compartidas por los dos web services free (`coopedocs-api` y `coopedocs-collaboration`). Consumen solo mientras están despiertos; se duermen tras 15 min sin tráfico HTTP/WebSocket y despertar tarda ~1 min. También hay 5 GB de egreso/mes y 500 minutos de build/mes; sin método de pago, agotar horas o egreso suspende los servicios free hasta el mes siguiente (no hay cobro automático).
- **Neon Free:** 100 CU-hours por proyecto y mes, 1 GB de storage, 5 GB de transferencia pública y scale-to-zero a los 5 min. Con el compute mínimo (0.25 CU) equivalen a ~400 horas activas/mes; si se agotan, el compute se suspende hasta el próximo mes sin borrar datos.
- **Uso mensual esperado:** sesiones normales de portafolio (minutos u horas por día, con servicios que se duermen solos) quedan muy por debajo de ambos límites. Lo que sí agotaría cuotas es un keep-alive/ping constante o dejar una sesión de edición abierta 24/7; no se recomienda hacerlo en plan free.
