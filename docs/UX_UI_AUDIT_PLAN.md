# Auditoría UX/UI y plan de mejora — Coope Docs (2026-12-28)

## Alcance y método

- Revisión de código de las pantallas principales (`App`, `GuestEditor`, `GuestWorkspace`, `WorkspaceDashboard`, `CloudEditor`, `DocumentTools`, auth, temas y estilos).
- Smoke test con Playwright local (desktop y viewport móvil 390x844) sobre landing, modo invitado, registro, login, dashboard, perfil, editor invitado y editor cloud.
- Verificación de las 16 plantillas en modo invitado (creación y cuerpo inicial).
- Estado de calidad: backend `ruff check` / `ruff format --check` OK, `pytest` 125 passed; frontend `typecheck`, `lint`, `vitest` (2 archivos / 8 tests) OK.

### Correcciones aplicadas durante esta auditoría

- Panel de herramientas del editor invitado ahora se muestra **arriba del título** (y el título arriba del documento), igual que en el editor con cuenta.
- Panel del documento (cuenta): se eliminó la pestaña inicial vacía; al abrir muestra **Editar** por defecto. Las pestañas **Comentarios/Historial** se quitaron del panel superior y quedan **debajo del documento** para evitar duplicación.
- En cuenta, el orden verificado es: **Panel → Título → Documento → Comentarios/Historial**.

## Hallazgos de auditoría

### 1. Nuevo usuario (primera visita)

| Área | Estado | Hallazgo |
|---|---|---|
| Landing | Bueno | Propuesta clara, 16 plantillas con descripción, CTA "Empezar en blanco", sin estado técnico visible. |
| Elección de plantilla | Mejorable | 16 tarjetas sin categorías/filtro ni búsqueda; en móvil es una página muy larga (~4700 px). Puede abrumar. |
| Modo invitado | Bueno/Mejorable | Abre editor directo con estructura lista. El editor invitado no tiene logo ni navegación de cuenta, y el CTA para crear cuenta/importar está solo como texto informativo. |
| Registro | Bueno | Reglas de contraseña visibles y mensajes por campo. Paso posterior "Configura tu espacio" agrega fricción (2 pasos para entrar). |
| Tema/diseño | Parcial | Temas aplican en general, pero el workspace invitado conserva estilos/estructura heredados y no se siente idéntico al panel con cuenta. |
| Textos | Parcial | Mezcla de variantes ("Elegí" en landing vs "Elige" en plantillas/workspace invitado) y "Tienes"/"Tenés". |

### 2. Usuario recurrente

| Área | Estado | Hallazgo |
|---|---|---|
| Dashboard inicio | Mejorable | Conviven en una sola página larga (~3700 px en móvil): plantillas, selector de espacio/colección, documentos, búsqueda, papelera, actividad e invitaciones. Falta jerarquía/progressive disclosure. |
| Mi perfil | Mejorable | La vista de perfil muestra además toda la gestión (workspaces, búsqueda, papelera, actividad, invitaciones). Se percibe como página saturada; conviene separar "Perfil/Ajustes" de "Gestión del espacio". |
| Editor cloud | Bueno | Panel arriba, título, documento y comentarios debajo; exportación, impresión solo documento, duplicar/restaurar y colaboración disponibles. |
| Panel de herramientas | Mejorable | 9 pestañas en el panel superior (Archivo, Editar, Ver, Insertar, Compartir, Relaciones, Actividad, Ayuda, Ajustes); en móvil se apilan en varias filas. Conviene jerarquizar y agrupar opciones avanzadas. |
| Búsqueda | Bueno | Estado vacío claro ("No hay documentos disponibles."), filtros y paginación. Falta resultado/atajo visible en móvil. |
| Feedback | Parcial | Acciones de colecciones/documentos muestran estado textual, pero faltan toasts consistentes y confirmación en acciones destructivas (papelera/eliminar). |
| Accesibilidad | Parcial | Buen foco visible, `aria-label` y `prefers-reduced-motion`; falta `aria-current` en navegación y revisión de contraste/tamaño táctil en botones pequeños. |

### 3. Diseño y consistencia visual

- El editor invitado ya comparte selector de tema, pero su cabecera (Volver + tema + estado) no es la misma que la cabecera con cuenta (logo + usuario + Inicio/Perfil/Cerrar sesión).
- `GuestWorkspace` mantiene el diseño anterior (tarjetas/encabezados con estilos heredados) frente al landing rediseñado; unificar en un `AppShell`/`PageHeader` compartido.
- Footer del landing muestra stack técnico ("Django · Hocuspocus · React"), poco útil para usuario final.
- Densidad móvil: landing y dashboard son muy largos; las tarjetas de plantilla y el toolbar invitado (13 botones) generan mucho scroll vertical.

### 4. Textos y microcopy

- Unificar idioma/variante (recomendado: español neutro o rioplatense consistente en toda la app).
- Unificar "Workspace"/"Espacio" y "Carpeta"/"Colección" (elegir un término y usarlo en labels, títulos y mensajes).
- Reemplazar footer técnico por contenido de usuario ("Privacidad", "Ayuda", "Atajos").
- En editor invitado, convertir el texto "Para descargar/exportar, creá una cuenta" en un CTA real ("Crear cuenta y guardar en la nube").

### 5. Disponibilidad y funcionamiento

- Sin overflow horizontal detectado en móvil (landing, guest workspace, guest doc, registro, dashboard, perfil).
- Plantillas: las 16 crean documento y cargan cuerpo/estructura inicial; "En blanco" queda vacío.
- PWA registrada; modo invitado funciona local (IndexedDB) y la nube requiere backend/colaboración activos.
- Errores 401 esperables en la comprobación de sesión del landing; no hay errores de página en los flujos probados.
- Pendiente estructural (no UX): E2E completo y `fase2.spec.ts` de colaboración real sigue flaky; storage/email reales para Fase B.

### 6. Éxito en uso

- Funciona bien: creación desde plantilla, edición, imágenes locales (insertar/achicar/agrandar/restaurar), negrita/cursiva, cambio de tema, avatar local, renombrar/crear colección, búsqueda vacía, navegación atrás/adelante e impresión solo documento.
- Brechas: no hay CTA de conversión invitado→cuenta dentro del editor; falta autoguardado explícito por estado en invitado (solo chip de estado); no hay indicador de cambios sin guardar en edición de título; faltan toasts de confirmación; no hay ayuda contextual de primer uso.

## Plan de cambios propuesto (priorizado)

### P0 — Consistencia y flujo base (siguiente iteración)

1. **AppShell único** para landing/invitado/cuenta: mismo header, logo, tema y estilos de botones; migrar `GuestWorkspace` y editor invitado al lenguaje visual actual.
2. **Flujo invitado→cuenta visible:** agregar "Crear cuenta y guardar en la nube" en editor y workspace invitado, explicando importación automática; reducir fricción del registro (crear espacio automáticamente o simplificar paso de configuración).
3. **Orden y limpieza del editor:** mantener Panel → Título → Documento → Comentarios/Historial; agrupar pestañas avanzadas del panel en un menú "Más" (Relaciones, Actividad, Ayuda, Ajustes) y dejar principales (Archivo, Editar, Insertar, Compartir).
4. **Unificar copy:** decidir variante (ej. neutro: "Elige", "Tienes") y reemplazar todas las cadenas; unificar "Espacio" y "Colección".
5. **Jerarquía del dashboard:** separar en pestañas/secciones "Inicio", "Documentos", "Espacios", "Actividad"; mover gestión a "Mi perfil"/Configuración y dejar el inicio enfocado en crear/abrir.

### P1 — Facilidad de uso y móvil

6. **Catálogo de plantillas:** filtros por categoría + búsqueda; mostrar primero "Recientes/Favoritas" y "Ver todas" para acortar el landing en móvil.
7. **Toolbar invitado móvil:** barra compacta con overflow "Más" y botones táctiles ≥44px; evitar 13 botones en varias filas.
8. **Feedback consistente:** toasts para guardar/renombrar/crear/eliminar; confirmación antes de papelera/eliminación definitiva; estado "Guardando…/Guardado" en título y editor invitado.
9. **Accesibilidad:** `aria-current` en navegación activa, revisión de contraste en todos los temas, focus trap en popover de tema, etiquetas claras para lectores de pantalla.
10. **Onboarding:** tips contextuales de primer uso (plantilla, guardado local, importar a cuenta) descartables; no bloquear el flujo.

### P2 — Experiencia avanzada

11. **Perfil completo:** cambio de email/contraseña con token desde Mi perfil, recorte/preview de avatar y reglas de cambio de nombre visibles.
12. **Atajos y productividad:** paleta de comandos/atajos visibles, documentos recientes, favoritos y búsqueda guardada.
13. **PWA/offline:** banner claro de sin conexión y cola de sincronización visible; estados de conflicto explicados en lenguaje simple.
14. **Calidad:** corregir `fase2.spec.ts` (colaboración real) y ampliar E2E a los flujos nuevos (panel, plantillas, avatar, colecciones).

## Fase siguiente

- **Fase B (deploy/demo) queda pendiente**, como fue acordado. No se inicia en esta iteración.
- Bloqueos conocidos para Fase B: storage S3/Neon Object Storage para subida real de imágenes y backend de email real para correos; además resolver E2E de colaboración real.

## Estado de ejecución (2026-12-28)

- **P0:** ejecutado (AppShell, CTA invitado->cuenta, registro directo, copy unificado, dashboard por secciones, panel con "Más").
- **P1:** ejecutado (galería de plantillas con filtros/recientes, toolbar compacta, toasts/confirmaciones, onboarding tips, accesibilidad).
- **P2:** ejecutado (cambio de contraseña/correo con token, recorte/preview avatar, paleta Ctrl+K, recientes/favoritos/búsquedas guardadas, banner offline, E2E corregido/ampliado).
- **Validación:** backend 127 tests; frontend 8 tests + build; Playwright E2E 10/10.
- **Fase B (deploy/demo):** pendiente, no iniciada.
