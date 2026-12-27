# Coope Docs — Estado del proyecto

## Última actualización

- **Fecha:** 2026-03-27
- **Estado general:** Fase 3 (navegación, diseño y personalización) ejecutada localmente y validada. Fases 1-2 cerradas previamente.
- **Rama de trabajo local:** cambios de Fase 3 sin commit en esta sesión (pendiente revisión/commit cuando se indique).
- **Despliegue:** no realizado.

## Reorganización de fases (acordada)

- **Fase 1** — Asegurar lo que ya existe. *(cerrada)*
- **Fase 2** — Seguridad y colaboración. *(cerrada localmente; CI remoto verde en commit `09289db`)*
- **Fase 3 (actual)** — Navegación y diseño + selector de tema/interfaz personalizable. *(ejecutada localmente)*
- **Fase 4 (siguiente, a definir por el usuario)** — Funciones diferenciales (ex Fase 5).
- **Fase 5 (última)** — Publicar la demo (ex Fase 3).

## Resumen ejecutivo

El producto ya cubre workspaces, colecciones, documentos, colaboración local/cloud (Yjs/Hocuspocus), importación invitado, búsqueda avanzada, exportación (MD/HTML/TXT/JSON/PDF/DOCX simple), papelera/actividad, admin base, accesibilidad/responsividad base y hardening de seguridad de Fase 2.

En Fase 3 se agregó el diferenciador visual/producto: temas personalizables y un inicio orientado a “¿Para qué es?” con plantillas variadas.

## Fase 3 — ejecutada localmente

### Entregado

- **Selector de tema/diseño personalizable (diferenciador):** 12 temas predefinidos (Grafito, Claro, Papel, Océano, Bosque, Atardecer, Lavanda, Alto contraste, Café, Medianoche, Menta, Rosa suave), con ajustes de tamaño de letra, densidad y color de acento. Persistencia en `localStorage` y aplicación temprana al cargar (`frontend/src/lib/themes.ts`, `frontend/src/features/theme/ThemePicker.tsx`, `frontend/src/styles/index.css`, `frontend/src/main.tsx`).
- **Gran variedad de plantillas:** catálogo ampliado a 13 plantillas (en blanco, receta, wiki/ficha, notas de reunión, apuntes de estudio, brief de proyecto, carta/documento, tarjeta de cumpleaños, guía de juego, plan de viaje, diario de lectura, rutina/bienestar, catálogo de productos), con metadata (`description/icon/category`) para UI (`backend/apps/documents/templates.py`, `frontend/src/lib/templateCatalog.ts`).
- **Inicio “¿Para qué es?”:** landing con tarjetas de plantillas y acción “Empezar en blanco” siempre visible (`frontend/src/App.tsx`).
- **Modo invitado orientado a plantillas:** selección de plantilla al crear documento local (`frontend/src/features/guest/GuestEditor.tsx`).
- **Ejemplos precargados al crear cuenta:** registro crea espacio inicial con colecciones/documentos de ejemplo (Receta y Wiki) borrables (`backend/apps/accounts/views.py`).
- **Navegación/UX:** breadcrumb en editor (`Espacio › Colección › Documento`), buscador rápido Ctrl+K en dashboard, estados vacíos más claros, panel de documento con pestañas básicas Comentarios/Historial/Exportar (`CloudEditor.tsx`, `WorkspaceDashboard.tsx`, `DocumentTools.tsx`).
- **Indicador de estado:** editor mantiene indicador único visible (Guardado en la nube / Guardado en este dispositivo / Restauración pendiente / Error al guardar-conectar / Cargando).

### Pulido adicional (misma Fase 3)

- Panel de documento más completo: pestañas **Comentarios / Historial / Archivo** con contadores.
- **Archivo**: descarga por formato (MD/HTML/TXT/JSON/PDF/DOCX), vista imprimible/Guardar como PDF, copiar enlace.
- Botón “Empezar en blanco” en modo invitado; correcciones de mojibake visibles en editor/dashboard.
- Estilos base de impresión.

### Validación Fase 3

| Verificación | Resultado |
|---|---|
| Backend suite (SQLite E2E) | `pytest --ds=config.settings_e2e -q --tb=no` → **117 passed** |
| Ruff backend | `ruff check .` → OK |
| Frontend typecheck | `npm run typecheck` → OK |
| Frontend lint | `npm run lint` → OK |
| Frontend tests (Vitest) | `npm run test` → **2 archivos / 9 tests passed** |
| Frontend build | `npm run build` → OK (warning de chunk grande preexistente) |
| Playwright E2E | **8/9 passed**. Falla: `fase2.spec.ts` colaboración real (sync inicial no llegó al 2º editor en esta corrida; pendiente de investigación, sin cambios en lógica Yjs/servidor de colaboración) |

### Alcance parcial / pendiente (Fase 3)

- QA manual fina de móvil (teclado abierto sobre barra de formato) y prueba con 2-3 usuarios no realizadas.
- El panel de editor tiene pestañas básicas; no es una barra lateral colapsable completa.
- El “mapa de relaciones”, “modo cocina”, impresión/PDF de receta con vista dedicada y recuperación de contraseña quedan para **Fase 4** (nueva).

## Estado por áreas (realista)

| Área | Estado | Nota |
|---|---|---|
| Auth / Workspaces / Permisos | Implementado | Registro crea ejemplos iniciales borrables |
| Plantillas / Catálogo | Implementado | 13 plantillas variadas + metadata |
| Temas / Personalización UI | Implementado (base fuerte) | 12 temas + acento/tamaño/densidad, persistencia local |
| Landing / onboarding | Implementado (base) | “¿Para qué es?” + plantillas + en blanco |
| Documentos / Editor / Colaboración | Implementado | Local + cloud, breadcrumb e indicador de estado |
| Búsqueda / Papelera / Actividad | Implementado | Búsqueda con Ctrl+K |
| Exportación | Implementada | MD/HTML/TXT/JSON/PDF/DOCX (simple) |
| Admin / Seguridad Fase 2 | Implementado | CI remoto Fase 2 verde |
| Deploy/demo | Pendiente | Fase 5 (última) |

## Pendientes principales

1. **Definir y ejecutar Fase 4** (funciones diferenciales) según lo que indique el usuario.
2. **QA manual** de Fase 3 (móvil, teclado, 2-3 usuarios).
3. **Commit/push** de Fase 3 cuando se apruebe (sin `.env`, DBs, `test-results`).
4. **Fase 5 (última):** deploy/demo + smoke real.

## Nota

- No se inició la Fase 4 ni la Fase 5. No se realizó deploy.
