# Revisión de seguridad — Etapa 6

Fecha: 2026-12-28 (actualizado tras Fase 1)

Esta revisión es operativa y no sustituye una auditoría externa.

## Controles implementados

- Django mantiene la autoridad sobre usuarios, workspaces, membresías y permisos.
- Las mutaciones autenticadas requieren CSRF.
- Las sesiones usan cookie `HttpOnly`, `SameSite=Lax` y cookie segura configurable.
- Los tokens de colaboración usan EdDSA, `iss`, `aud`, expiración corta y sala UUID.
- Hocuspocus rechaza tokens de otro documento y consulta C1 en Django.
- Viewer y Commenter reciben `readOnly`.
- Los recursos internos requieren `INTERNAL_SERVICE_SECRET` con comparación constante.
- Las portadas usan bucket privado, URL prefirmada corta y límites de 5 MB.
- Los errores no exponen mensajes internos ni tokens.
- Los secretos no se escriben en código ni se registran con los requests.

## Validaciones existentes

- 77 pruebas backend aisladas cubren autenticación, aislamiento, permisos, CSRF, JWT, C1 y persistencia.
- 2 pruebas Playwright cubren invitado, dos contextos, membresía, tokens y revocación.
- La suite de colaboración valida 404/health y sincronización Yjs real.

## Pendientes antes del despliegue público

- Ejecutar los 26 escenarios concurrentes con dos navegadores y Neon de pruebas.
- Crear y limitar el rol PostgreSQL `coopedocs_collab`.
- Validar CORS/CSRF con dominios reales y cookies seguras.
- Probar C2/C3 contra Hocuspocus desplegado.
- Ejecutar una revisión de secretos y dependencias en CI.
- Publicar solo después de aprobar el flujo 16.4 contra la demo externa.

## Actualización Etapa C — 2026-12-30

Controles añadidos y verificados con tests automáticos (ver `backend/tests/test_stage21_security.py` y `frontend/src/lib/sanitizeHighlight.test.ts`):

- **Cuotas y anti-bots:** throttles por usuario/email normalizado en auth, mutaciones, creación, uploads y analytics; login de `/admin/` limitado a 5 POST/min por IP; `purge_expired` elimina `AnalyticsEvent` fuera de retención.
- **Configuración segura:** fail-fast de `DJANGO_SECRET_KEY` en producción (mínimo 32 caracteres, sin valor de desarrollo); `SECURE_SSL_REDIRECT` activo por defecto en producción y en `render.yaml`; OpenAPI/Swagger bloqueados salvo `ENABLE_API_DOCS=true` (por defecto solo DEBUG/e2e).
- **Uploads y contenido:** URLs prefirmadas S3 firman `ContentLength` (además de tipo/cache); confirmación inválida borra objeto y registro; límite de 8 MB para estado Yjs en servicio interno; validación de DOCX comprimido (entradas y bytes descomprimidos) para mitigar zip bombs; límites de assets/imágenes existentes mantenidos.
- **Frontend:** sanitización de HTML de búsqueda a solo `<mark>`; limpieza de caché offline de nube (localStorage + IndexedDB) al cerrar sesión/401; `vite-plugin-pwa` fuera de dependencias de producción (`npm audit --omit=dev` en 0).
- **Controles previos re-verificados:** ORM sin SQL dinámico, CSRF, aislamiento por workspace/permisos directos, JWT EdDSA con audiencia/documento/epoch, revocación viva, tokens de share/invitación hasheados, headers CSP/HSTS, `pip check` limpio, tests de SQLi/XSS/roles/CSV existentes.

### Pendientes recomendados (no bloquean Render free)

- Configurar lifecycle en S3 para objetos `pending` no confirmados y verificar preflight CORS con `Content-Length` en el proveedor.
- Verificar/definir rol PostgreSQL de mínimo privilegio distinto del de migraciones en Neon y probar restauración/PITR en una rama de prueba.
- Mover throttles a Redis/Upstash al pasar a plan pago (hoy `LocMem`, válido con 1 worker).
- Evaluar cifrado/expiración de datos offline y limpieza automática de IndexedDB de invitado si el dispositivo es compartido.
- Auditoría externa/pentest y validación física en iOS/Android reales (teclado virtual, safe areas, PWA instalada).
