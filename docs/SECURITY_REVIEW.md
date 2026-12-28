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
