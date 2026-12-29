# Despliegue en Render (Fase B)

Blueprint: [`render.yaml`](../render.yaml). Hosting: todo en **Render plan free** (sin tarjeta).  
Datos: **Neon PostgreSQL** (ya configurado), **Neon Object Storage/S3** para imágenes y **Brevo SMTP** para correos.

## Estado actual del deploy (2026-12-29)

- **Blueprint conectado y servicios creados (plan free):**
  - Frontend: https://coopedocs-frontend.onrender.com (`live`, CDN estático).
  - API: https://coopedocs-api.onrender.com (`live`, `/api/v1/health/ready/` → `database: ok`).
  - Colaboración: wss://coopedocs-collaboration.onrender.com (`live`).
- **Secretos cargados vía API de Render:** Neon (`DATABASE_URL`, `DATABASE_URL_DIRECT`), Brevo (`EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`; puerto 2525), Neon Object Storage (`AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET`), `COLLAB_JWT_PRIVATE_KEY`/`PUBLIC_KEY` (par Ed25519 nuevo de producción) e `INTERNAL_SERVICE_SECRET` (compartido API/colaboración). `DJANGO_SECRET_KEY` lo generó Render.
- **S3:** bucket `coopedocs-covers` con CORS restringido a `https://coopedocs-frontend.onrender.com` (+ localhost) y métodos PUT/GET/HEAD.
- **Smoke productivo:** ejecutado con `cd frontend && node scripts/smoke-prod.mjs` → OK (registro, documento en UI, edición WSS 2 usuarios, presencia, comentario con mención/notificación, enlace público con contraseña + comentario, correo real Brevo, portada en Neon Object Storage). Datos de prueba limpiados.
- **Incidencias resueltas durante el deploy:**
  - `npm ci` en colaboración omitía devDependencies con `NODE_ENV=production` → `npm ci --include=dev`.
  - `DATABASE_URL_DIRECT` local apuntaba a un endpoint Neon viejo → se usó `DATABASE_URL_UNPOOLED` (main) y se corrigió `.env`.
  - Render free bloquea salida SMTP 25/465/587 → Brevo en puerto `2525`.
  - La URL prefirmada de S3 firma `cache-control;content-type;host` → el frontend ahora envía `Cache-Control` en los PUT.
- **Limitación conocida:** API y colaboración free se duermen a los 15 min sin tráfico (despertar ~1 min); el frontend estático no se duerme.

## Servicios que crea el Blueprint

| Servicio | Tipo | Plan | URL esperada | Notas |
|---|---|---|---|---|
| `coopedocs-api` | Web (Python) | free | `https://coopedocs-api.onrender.com` | Django + gunicorn; health check `/api/v1/health/ready/`; ejecuta `migrate` al arrancar |
| `coopedocs-collaboration` | Web (Node) | free | `wss://coopedocs-collaboration.onrender.com` | Hocuspocus/Yjs; health check `/health/` |
| `coopedocs-frontend` | Static | free (CDN) | `https://coopedocs-frontend.onrender.com` | `dist/` + rewrite `/api/*` → API (same-origin) + fallback SPA `/*` → `/index.html` |

Rutas/headers configurados en el Blueprint:
- Rewrite `/api/*` → `https://coopedocs-api.onrender.com/api/*` (proxy; cookies de sesión/CSRF first-party).
- Rewrite `/*` → `/index.html` (los archivos reales como `/assets/*`, `/plantillas/**`, `/robots.txt`, `/sitemap.xml` se sirven directo).
- Headers: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS y cache para `/assets/*` y `/sw.js`.

## Paso 1 (usuario): conectar el Blueprint

1. Render Dashboard → **New + → Blueprint**.
2. Elegir el repo `FranRoy07/CoopeDocs` (rama `main`).
3. Render detecta `render.yaml` y muestra los 3 servicios. **No pide variables ni tarjeta** (`plan: free` explícito en los dos web services; ninguna variable usa `sync: false`).
4. Confirmar **Apply/Deploy**.

Resultado esperado del primer deploy:
- `coopedocs-frontend` queda publicado (el sitio estático no necesita secretos).
- `coopedocs-api` y `coopedocs-collaboration` quedan en **deploy fallido a propósito** hasta cargar los secretos (la API no tiene `DATABASE_URL`; colaboración valida `COLLAB_JWT_PUBLIC_KEY` e `INTERNAL_SERVICE_SECRET` en producción). Es normal.

## Paso 2 (usuario): crear API key de Render

1. Render Dashboard → avatar (arriba a la derecha) → **Account Settings** → **API Keys** → **Create API Key**.
2. Nombre sugerido: `coopedocs-deploy`; permisos de workspace.
3. Copiarla y agregarla al final de `.env` local (archivo ignorado por Git):
   ```env
   RENDER_API_KEY=...
   ```
4. Avisar para continuar; **no pegar la key en el chat**.

## Paso 3 (agente, automático con la API de Render)

Con `RENDER_API_KEY` en `.env`:
1. Localizar los IDs de los 3 servicios (`GET /v1/services`).
2. Generar secretos de producción nuevos (no se reutilizan los de desarrollo):
   - par Ed25519 `COLLAB_JWT_PRIVATE_KEY` / `COLLAB_JWT_PUBLIC_KEY`,
   - `INTERNAL_SERVICE_SECRET` compartido entre API y colaboración.
3. Cargar variables desde `.env` en Render sin imprimir valores:
   - API: `DATABASE_URL`, `DATABASE_URL_DIRECT`, `COLLAB_JWT_PRIVATE_KEY`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET` (si está definido; si no, `coopedocs-covers`), `EMAIL_HOST`.
   - Colaboración: `COLLAB_JWT_PUBLIC_KEY`, `INTERNAL_SERVICE_SECRET`.
   - Si las URLs reales difieren de las esperadas, actualizar `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `DJANGO_ALLOWED_HOSTS`, `COLLAB_PUBLIC_URL`, `COLLAB_INTERNAL_URL`, `DJANGO_INTERNAL_API_URL` y la rewrite `/api/*` del sitio estático.
4. Disparar redeploy de API y colaboración; esperar health checks.
5. Configurar CORS del bucket de Neon Object Storage para permitir `PUT` desde `https://coopedocs-frontend.onrender.com` (con las credenciales S3 de `.env`).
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
| `DJANGO_ALLOWED_HOSTS` | literal hosts de Render + localhost |
| `FRONTEND_URL` | literal URL del frontend |
| `CORS_ALLOWED_ORIGINS` | literal frontend + API |
| `CSRF_TRUSTED_ORIGINS` | literal frontend + API |
| `COLLAB_PUBLIC_URL` | literal `wss://coopedocs-collaboration.onrender.com` |
| `COLLAB_INTERNAL_URL` | literal `https://coopedocs-collaboration.onrender.com` |
| `EMAIL_BACKEND` / `EMAIL_HOST` / `EMAIL_PORT` / `EMAIL_USE_TLS` | literales SMTP Brevo (`smtp-relay.brevo.com:2525` STARTTLS, porque Render free bloquea 25/465/587) |
| `S3_BUCKET` / `AWS_REGION` | literales (`coopedocs-covers` / `us-east-2`) |
| `DATABASE_URL`, `DATABASE_URL_DIRECT` | secreto (API de Render, desde `.env`) |
| `COLLAB_JWT_PRIVATE_KEY` | secreto generado en producción |
| `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` | secreto (desde `.env`) |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | secreto (desde `.env`) |

### `coopedocs-collaboration`
| Variable | Origen |
|---|---|
| `NODE_VERSION` | literal `24.22.3` |
| `NODE_ENV` | literal `production` |
| `COLLAB_HOST` / `COLLAB_PORT` | literal `0.0.0.0` / `10000` |
| `DJANGO_INTERNAL_API_URL` | literal `https://coopedocs-api.onrender.com` |
| `COLLAB_JWT_PUBLIC_KEY` | secreto generado en producción |
| `INTERNAL_SERVICE_SECRET` | secreto generado en producción (mismo valor que API) |

### `coopedocs-frontend`
| Variable | Origen |
|---|---|
| `NODE_VERSION` | literal `24.22.3` |
| `SITE_URL` | literal `https://coopedocs-frontend.onrender.com` (build SEO/sitemap) |

## Notas del plan free

- `coopedocs-frontend` es estático (CDN): siempre responde y no se duerme.
- `coopedocs-api` y `coopedocs-collaboration` se duermen tras 15 min sin tráfico HTTP/WebSocket; el siguiente request tarda ~1 min en despertar. Mientras hay una sesión de edición con WebSocket activo, colaboración permanece despierta.
- 750 horas-instancia/mes por workspace (compartidas entre los dos web services free). Suficiente para demo.
- Para escalar más adelante: cambiar `plan` en `render.yaml` (y agregar Redis/Upstash si se usan varios workers).

## Solución de problemas

- **Render pide tarjeta al crear el Blueprint:** verificar que ambos web services tengan `plan: free` (el Blueprint actual ya lo tiene). Los sitios estáticos son free sin `plan`.
- **Nombre de servicio ocupado:** Render puede rechazar `coopedocs-api`/etc. si el subdominio ya existe; cambiar `name` en `render.yaml` y actualizar las URLs literales asociadas (o pedir asistencia para actualizar por API tras crear el Blueprint).
- **`migrate` falla al arrancar la API:** revisar `DATABASE_URL` y `DATABASE_URL_DIRECT` (deben ser las de Neon main; la de test no se usa en Render).
- **Colaboración no arranca:** revisar que `COLLAB_JWT_PUBLIC_KEY` e `INTERNAL_SERVICE_SECRET` estén cargados (en producción el servidor falla rápido si faltan).
- **Health check de API falla:** `/api/v1/health/ready/` devuelve 503 si Neon no responde; revisar credenciales/rama de Neon.
- **Imágenes no suben:** verificar CORS del bucket S3 para `PUT` desde el origen del frontend y que el bucket exista (`coopedocs-covers`).
- **Correos no salen:** Render free bloquea salida a puertos SMTP 25/465/587; usar puerto `2525` de Brevo (ya configurado) o un backend HTTP API. Verificar credenciales SMTP de Brevo (la clave SMTP es distinta de la API key `xkeysib-...`) y que `DEFAULT_FROM_EMAIL` sea un remitente verificado en Brevo.
