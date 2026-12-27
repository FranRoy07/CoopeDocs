-- CoopeDocs: rol mínimo para colaboración (Fase 1 / seguridad)
-- Ejecutar en Neon (rama de pruebas primero) con un rol administrador.
-- Reemplazar <PASSWORD_SEGURA> antes de ejecutar. NO commitear contraseñas.
--
-- Objetivo:
-- - Permitir a Hocuspocus/collaboration consultar lo mínimo para resolver acceso
--   y persistir estado/proyección de documentos.
-- - NO dar acceso a usuarios, sesiones, contraseñas, admin, tokens, etc.

BEGIN;

-- 1) Rol (sin superuser)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'coopedocs_collab') THEN
    CREATE ROLE coopedocs_collab LOGIN PASSWORD '<PASSWORD_SEGURA>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- 2) Permisos de conexión/schema
GRANT CONNECT ON DATABASE neondb TO coopedocs_collab;
GRANT USAGE ON SCHEMA public TO coopedocs_collab;

-- 3) Tablas mínimas (ajustar si el servicio collaboration requiere más)
-- Lectura para resolver documento/workspace/miembros/permisos
GRANT SELECT ON TABLE
  public.documents_document,
  public.documents_documentstate,
  public.documents_documentprojection,
  public.documents_documentpermission,
  public.workspaces_workspace,
  public.workspaces_workspacemembership
TO coopedocs_collab;

-- Escritura mínima para persistencia/proyección (sin DELETE)
GRANT INSERT, UPDATE ON TABLE
  public.documents_documentstate,
  public.documents_documentprojection
TO coopedocs_collab;

-- Si el servicio actualiza timestamps/estado en documents_document, limitar a columnas necesarias:
GRANT UPDATE (updated_at, title) ON TABLE public.documents_document TO coopedocs_collab;

-- Secuencias (solo si alguna tabla usa sequences; UUID no requiere)
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO coopedocs_collab;

COMMIT;

-- 4) Verificación (ejecutar como coopedocs_collab)
-- Debe funcionar (ejemplos):
-- SELECT id, workspace_id FROM public.documents_document LIMIT 1;
-- SELECT document_id FROM public.documents_documentstate LIMIT 1;
--
-- Debe FALLAR (sin privilegios):
-- SELECT * FROM public.accounts_user;
-- SELECT * FROM public.django_session;
-- SELECT * FROM public.auth_group;
-- SELECT * FROM public.authtoken_token; -- si existiera
-- DELETE FROM public.documents_document;
