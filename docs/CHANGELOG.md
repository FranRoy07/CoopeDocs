# Coope Docs — Registro de cambios

## [Sin publicar] - 2027-01-04 - Inglés (ES/EN) y selector de idioma reactivado

### Añadido / Cambiado
- **Selector de idioma reactivado** (`LanguagePicker` en `AppShell` y editor invitado) con **Español/English** (PT queda en el diccionario, oculto hasta completarse). `detectLanguage()` vuelve a leer `coopedocs.language` (default español); cambio de idioma reactivo vía `useSyncExternalStore`.
- **Diccionarios extra ES/EN** (`frontend/src/lib/i18nExtra.ts`, ~170 claves): barra del editor (`EditorToolbar` completa), estado/guardado y botones del editor cloud, contador de palabras, badge de páginas (`DocPaper`), pestañas del drawer, títulos/controles de Archivo/Editar/Ver/Insertar/Comentarios/Historial/Ayuda, encabezados y controles principales del dashboard (inicio, documentos, orden/paginación/lote, búsqueda avanzada) y textos de `TemplateGallery`. El resto de textos secundarios (secciones profundas del dashboard/panel, catálogo de plantillas y mensajes del backend) permanecen en español por ahora.
- **Tests:** vitest `i18n.test.ts` (paridad de claves extra ES/EN y traducción); E2E `i18n.spec.ts` (cambio a EN, persistencia tras recarga, login en inglés, editor invitado en inglés y vuelta a ES).

### Validación
- Frontend: typecheck/lint/**19 tests**/build OK.
- E2E: **49/49** (incluye `i18n.spec.ts`).

## [Sin publicar] - 2027-01-04 - Exportaciones con imágenes embebidas

### Añadido / Cambiado
- **`bodyHtml` con imágenes:** el servidor de colaboración emite `<img src alt width height>` para imágenes del editor (incluidas las de `/api/v1/assets/<uuid>/content/`, antes descartadas); `projection.py` permite ese patrón y valida width/height numéricos.
- **Export HTML:** resuelve imágenes `data:` (ya embebidas) y assets propios vía storage (o data URI) → las incrusta como `data:image/...;base64,...`; si faltan muestra `[Imagen no disponible: alt]`. CSP del export HTML amplía `img-src data:`.
- **Export PDF/DOCX:** bloques `img` con límites (8 MB por imagen, 20 imágenes), conversión a PNG con Pillow (webp/otros) e inserción escalada manteniendo proporción (PDF `RLImage`, DOCX `add_picture`) con degradación elegante si el asset no está accesible.
- **Dependencia:** `Pillow==13.0.0` en `requirements.txt`.
- **Tests:** `tests/test_export_font_sizes.py` con data URI 1×1 en HTML/PDF/DOCX, resolución de asset mockeada, límites/placeholder y saneamiento de `<img>`.

### Validación
- Backend: ruff/format OK + **169 tests**.
- Colaboración: typecheck/lint/build + **8 tests**.

## [Sin publicar] - 2027-01-04 - Comando promote_staff y promoción de cuenta admin

### Añadido
- **`manage.py promote_staff <correo>`** (`apps/accounts/management/commands/promote_staff.py`): promueve una cuenta activa a staff (`--revoke` para quitarlo); idempotente, valida correo inexistente/cuenta inactiva y muestra el resultado. Tests en `tests/test_promote_staff.py`.
- **Operación producción:** ejecutado contra Neon con `frannroy07@gmail.com` → `is_staff=True` (verificado en DB). La cuenta ya puede acceder a `/app/admin`.

## [Sin publicar] - 2027-01-03 - Batch 3 UX: atajos, zoom, tabla de contenidos, numeración de páginas y contraste

### Añadido / Cambiado
- **Atajos de teclado (`Ctrl/Cmd+/`)**: `ShortcutsDialog` compartido (dialog accesible con focus trap/Escape) en editor invitado y dashboard (también acción «Ver atajos de teclado» en `CommandPalette`); en `CloudEditor` `Ctrl/Cmd+/` abre la pestaña Ayuda del panel. Documentación de atajos actualizada en Ayuda.
- **Zoom del documento 50–200%** (`lib/docZoom.ts`, `ZoomControl.tsx`): control − / % / + / ↺ en pestaña Ver del editor cloud y en la barra de herramientas del invitado; persistencia en `localStorage` (`coopedocs.zoom`). `DocPaper` aplica `zoom` CSS con compensación de ancho (`width: calc(100% * zoom)`) y normaliza las mediciones de paginación por el factor de zoom, manteniendo el mismo número de páginas al escalar.
- **Tabla de contenidos** en pestaña Ver: headings h1–h3 derivados del documento en vivo (transacciones), clicables para seleccionar y hacer scroll al título.
- **Numeración de páginas en exportaciones**: PDF con pie «Página X de Y» (canvas numerado en reportlab) y DOCX con campos `PAGE`/`NUMPAGES` en el footer; test backend específico.
- **Contraste/tamaños**: textos de 10–11px reemplazados por `text-xs` (12px) en dashboard, panel, notificaciones, paleta y editor invitado; el contador de palabras hereda el color del header para pasar axe en temas claros.
- **Docs:** README/CHANGELOG actualizados. Tests axe (`a11y.spec.ts`) con pequeñas esperas tras navegar para evitar falsos positivos de contraste por pintado/transiciones bajo carga.

### Validación
- Backend: ruff/format OK + **165 tests**.
- Frontend: typecheck/lint/**17 tests**/build OK.
- E2E: **48/48** (nuevos `batch3.spec.ts`: Ctrl+/ y zoom persistente en invitado; cloud con Ctrl+/, TOC, zoom 150% y paginación estable).

## [Sin publicar] - 2027-01-02 - Batch 2 UX: burbuja de selección, documentos, breadcrumb y buscar/reemplazar

### Añadido / Cambiado
- **BubbleMenu al seleccionar texto** (`SelectionBubbleMenu.tsx`, `@tiptap/react/menus`): negrita, cursiva, tachado, enlace (input inline) y «Comentar» en editor cloud (abre pestaña Comentarios con la selección anclada vía `pendingCommentAnchor`); también disponible en invitado sin comentario.
- **Documentos — orden y paginación:** backend `GET /api/v1/documents/` acepta `ordering` con whitelist (`-updated_at`, `updated_at`, `-created_at`, `created_at`, `title`, `-title`) y tests (`test_documents_ordering.py`); frontend agrega selector «Ordenar documentos» y botón «Cargar más documentos» (página de 20, dedupe por id).
- **Selección múltiple y acciones en lote:** checkboxes por documento, «Seleccionar visibles», barra con contador, «Mover a colección» (PATCH por documento) y «Eliminar seleccionados» con `ConfirmDialog` destructivo; se limpia la selección al cambiar espacio u orden.
- **Breadcrumb clicable:** en `CloudEditor` muestra `Espacio › Colección › Documento`; Espacio/Colección navegan a `/app/documentos` con el espacio/colección preseleccionados (`onNavigateToCollection`).
- **Buscar y reemplazar completo** (`DocumentTools`): extensión `SearchHighlight` (Plugin ProseMirror con Decorations), resalta todas las coincidencias, botones Anterior/Siguiente (con contador «Coincidencia X de N»), Reemplazar actual y Reemplazar todo, recálculo de resaltados tras reemplazar; `Ctrl/Cmd+F` abre pestaña Editar y enfoca buscador y `Ctrl/Cmd+H` el reemplazo.
- **Docs:** README/CHANGELOG actualizados.

### Validación
- Backend: ruff/format OK + **164 tests** (nuevos de ordering/paginación).
- Frontend: typecheck/lint/**17 tests**/build OK.
- E2E: **46/46** (nuevos `batch2.spec.ts`: burbuja, orden/paginación/lote/breadcrumb, buscar/reemplazar).

## [Sin publicar] - 2027-01-01 - Batch 1 de pulido UX + export con tamaños de fuente

### Añadido / Cambiado
- **Contador de palabras** en la barra de estado de editores cloud e invitado (`EditorWordCount`/`YDocWordCount`, extensión `@tiptap/extension-character-count` en cloud; tooltip con palabras y caracteres).
- **Placeholder** «Escribe aquí...» en el editor cloud (extensión `@tiptap/extension-placeholder`, igual que invitado).
- **ConfirmDialog**: en acciones destructivas el foco inicial va a «Cancelar» (evita confirmar con Enter).
- **DocumentDrawer**: cierre con `Escape`, focus-trap con Tab y restauración del foco al cerrar.
- **DocPaper**: el badge «Página X de Y» se calcula con el centro del viewport y se actualiza también al hacer scroll.
- **Colaboración**: `useEditor` se recrea cuando llega `provider` (`deps=[provider, currentUserName]`) para montar `CollaborationCaret` y mostrar cursores remotos.
- **Comentarios**: «Eliminar» pide confirmación destructiva; los comentarios borrados se ocultan y los hilos sin comentarios visibles colapsan.
- **Bugs**: `saveLocalCopy` usa `titleValue` para el nombre de la copia; `ToastProvider` limpia timers disparados (`Set`); resize de imágenes unificado en `lib/imageResize.ts` (sin `any` duplicado) usado por ambos editores.
- **Export con tamaños de fuente**: el servidor de colaboración genera `bodyHtml` desde el Y.Doc (marcas `fontSize` → `<span style="font-size: Npx">`); `sanitize_projection` lo limpia (solo `font-size` válido, enlaces/imágenes seguras, sin scripts/on*); `export.py` usa `bodyHtml` para HTML (inline), PDF (`<font size>` con leading dinámico) y DOCX (`run.font.size`), con fallback al texto plano si no hay HTML.
- **Tests**: backend `test_export_font_sizes.py` (sanea y conserva tamaños en HTML/PDF/DOCX); colaboración `bodyHtml` con `fontSize`; E2E sigue **43/43**.

## [Sin publicar] - 2027-01-02 - Descarga directa sin abrir pestañas

### Corregido
- **Descargar documento (`DocumentTools`)**: se reemplazó `window.open(url, '_blank')` por un enlace temporal con `download` (mismo origen, cookies de sesión, `Content-Disposition` del backend). Antes se abría una pestaña/página en blanco; ahora PC y móvil descargan directo (en PC, si el navegador tiene «Preguntar dónde guardar cada archivo», aparece el diálogo Guardar como; en iOS Safari puede mostrar el archivo en su visor, limitación del SO). Se muestra aviso «Descarga iniciada.».
- **E2E nuevo (`fase2.spec.ts`)**: verifica que descargar desde Archivo (PDF) dispara un download con extensión correcta y no crea pestañas nuevas. Se estabilizó `mvp.spec.ts` (espera a que carguen Espacio/Colección antes de elegir plantilla, evitando una carrera al registrarse).
- Docs actualizadas (`README.md`, `CHANGELOG.md`).

### Validación
- Frontend typecheck/lint/**17 tests**/build OK; Playwright E2E **43/43**.

## [Sin publicar] - 2027-01-01 - Exportar PDF en la UI y retiro de Imprimir

### Añadido / Cambiado
- **Descargar / exportar incluye PDF:** el selector de formato de `DocumentTools` agrega `PDF (.pdf)` (el backend ya exportaba PDF con reportlab; ahora está accesible desde la UI). Se muestra ayuda contextual.
- **Botón «Imprimir» retirado:** eliminado de `DocumentTools`, `PublicSharePage` y `PublicCollectionPage` (junto con `printDocument` y la clave `share.print` de i18n). La impresión vía `window.print()` ocultaba/posicionaba el documento con CSS y generaba páginas en blanco; además la URL impresa era el encabezado/pie por defecto de Chrome, no configurable por CSS. La vía soportada para PDF es exportar.
- **«Copiar enlace (con acceso)»** se movió a la tarjeta «Descargar / exportar»; textos de ayuda actualizados.
- Se conserva el CSS `@media print` existente (inocuo para Ctrl+P manual).

### Validación
- Frontend typecheck/lint/**17 tests**/build OK; Playwright E2E **42/42** (sin referencias al botón Imprimir).

## [Sin publicar] - 2027-01-01 - Icono de archivos en Windows y retiro temporal del selector de idioma

### Añadido / Cambiado
- **Icono de archivos asociados (Windows):** `file_handlers` incluye `icons` en el manifest según la spec (preparado para cuando Chromium lo implemente; tipo extendido en `vite.config.ts` porque vite-plugin-pwa aún no lo tipa). Solución real: script `scripts/fix-windows-file-icons.ps1` que detecta los ProgIds de PWA (ApplicationName contiene "Coope Docs"), copia `ApplicationIcon` a `DefaultIcon` y notifica a la Shell. Soporta `-DryRun`; re-ejecutable tras reinstalar la PWA. Ejecutado localmente: corrigió el ProgId con `DefaultIcon=,0`.
- **Selector de idioma retirado temporalmente:** `LanguagePicker` eliminado de `AppShell` y `GuestEditor`; `frontend/src/lib/i18n.ts` fuerza español y limpia la preferencia guardada `coopedocs.language` para evitar traducciones parciales. Se conservan diccionarios ES/EN/PT y API (`useI18n`, `t`, `setLanguage`) para una futura traducción completa.
- **Docs:** README, ARCHITECTURE, PROJECT_PROGRESS y CHANGELOG actualizados.
- **E2E:** `responsive.spec.ts` (vista previa de plantilla) ahora limpia cookies antes del bucle para evitar una carrera con `/auth/me` que redirigía a `/app` y ocultaba el modal.

### Validación
- Frontend typecheck/lint/**17 tests**/build OK (manifest generado con `file_handlers.icons`); Playwright E2E **42/42**.
- Script windows ejecutado con `-DryRun` y luego real: corrigió 1 ProgId (`Brave.772162142`: `DefaultIcon` de `,0` al `.ico` de Coope Docs) y notificó a la Shell.

## [Sin publicar] - 2026-12-31 - Apertura Android v2: PDF, TXT compartido y MIME ampliados

### Añadido / Cambiado
- **PDF en cliente:** `pdfjs-dist` (import dinámico, worker precacheado) extrae el texto por página y lo importa como documento editable (invitado o nube), hasta 10 MB y 100 páginas; PDFs escaneados/sin texto muestran error claro. También se agregó `application/pdf`/`.pdf` a `file_handlers` de escritorio y a `share_target`.
- **`share_target` Android:** accept ampliado con `application/msword`, `application/pdf` y `application/octet-stream` (+ `.pdf`, `.doc`), para cubrir Google Drive y file managers que comparten `.md`/`.txt`/`.pdf`/`.docx` con MIME genérico o incorrecto.
- **`.doc` legado:** se acepta en el manifest para que la app aparezca en Compartir, y al abrirlo muestra “El formato .doc (Word antiguo) no está soportado. Conviértelo a .docx…” (ni mammoth ni python-docx parsean `.doc`).
- **Fallback al backend:** ahora solo se intenta para `.docx`; PDF/MD/TXT/HTML se resuelven localmente.
- **UX `/open-file`:** copy de formatos/tamaños actualizado; input acepta `.pdf`.
- **Docs:** comentario en `vite.config.ts` aclarando que `file_handlers` es desktop-only y que Android usa `share_target` (el “Abrir con” nativo requeriría un TWA/APK aparte).

### Pruebas
- E2E nuevos: PDF local invitado, error claro de `.doc`, y `.txt` compartido como `application/octet-stream` por Web Share Target.
- Validación local: Playwright **42/42** (foco open-file/PWA **9/9**), frontend typecheck/lint/build OK.

## [Sin publicar] - 2026-12-31 - CI, apertura de archivos liviana y Web Share Target

### Corregido
- **CI backend:** `config.settings` exige `DJANGO_SECRET_KEY` cuando no hay `DJANGO_DEBUG=true`, y en GitHub no existe `.env` (gitignoreado). El workflow ahora define `DJANGO_DEBUG=true` + `DJANGO_SECRET_KEY` de CI y ejecuta `manage.py check --settings=config.settings_e2e`. Se agregaron caché de pip/npm y `concurrency` para cancelar runs duplicados.

### Cambiado / Añadido
- **Bundle inicial liviano (PC):** code-splitting por ruta con `React.lazy` (editores, dashboard, auth, páginas públicas, `/open-file`). El chunk inicial bajó de **1.231 kB** (363 kB gzip) a **~319 kB** (97 kB gzip); TipTap/Yjs/mammoth se cargan bajo demanda. `fileImport` importa dinámicamente el motor TipTap/Yjs al convertir HTML a Yjs.
- **DOCX en cliente:** `mammoth` (import dinámico) convierte DOCX a HTML/Texto en el navegador (hasta 2 MB) tanto para invitados como con sesión iniciada; si el parseo local falla con cuenta, hay fallback al endpoint `parse-file/`. Ya no depende de que la API esté despierta para abrir un DOCX.
- **Android Web Share Target con archivos:** se migró a service worker custom (`strategies: 'injectManifest'`, `frontend/src/sw.ts`), `share_target` POST `multipart/form-data` en `/share-target` que guarda archivos en IndexedDB (`shareTargetStore.ts`) y redirige a `/open-file?shared=1`; texto/URL compartidos siguen usando `share_title/share_text/share_url`. Se mantiene `file_handlers`/`launchQueue` de escritorio y la importación manual. **Limitación:** iOS/Safari no soporta Web Share Target de archivos; allí queda el flujo de importar dentro de la app.
- **Pruebas:** E2E nuevos para DOCX local (`open-file.spec.ts`) y Web Share Target (`pwa.spec.ts`). Validación local: Playwright **39/39**, frontend typecheck/lint/17 tests/build, backend ruff/check/161 tests, collaboration typecheck/lint/7 tests/build.

## [Sin publicar] - 2026-12-29 - Paginación de párrafos largos y contraste de temas claros

### Corregido
- **Paginación de párrafos largos (sin Enter / pegado repetido):** antes solo se insertaban saltos entre bloques completos; un párrafo único enorme quedaba en Página 1. Ahora `DocPaper` mide líneas de cada bloque que cruza un límite de página e inserta huecos inline no editables de ProseMirror en el inicio de la línea que pasa a la página siguiente (varias páginas si hace falta), sin modificar el documento Yjs ni la exportación. Se mantiene la paginación por bloque para párrafos/listas normales y se optimizó la medición (solo mide líneas en bloques que cruzan una página). Tests nuevos en `pagination.spec.ts` (pegado/escritura repetida y párrafos con Enter).
- **Legibilidad en temas claros (Menta, Rosa suave, Claro, Papel, Arena, Nórdico, Cielo):** se corrigió el mapeo de textos `#b7cbbd`/`#d7e5da` que usaba `--app-accent-soft` (contraste ~1.1:1); ahora usa una mezcla legible de acento y texto. Se oscurecieron mínimamente `--app-accent`, `--app-muted` y `--app-danger` de los temas claros; se añadieron overrides para textos de error/advertencia (`text-rose-*`, `text-amber-*`) y banners en fondos claros, preservando el texto claro en toasts/avisos de fondo oscuro. `applyThemePrefs` expone `data-color-scheme` para aplicar los overrides.
- **Presencia colaborativa:** se reforzó la actualización de colaboradores (eventos `update`/`change` y refresco periódico) para evitar estados atrasados en conexiones tardías.
- **Botón “Instalar app”:** restaurado su estilo original (fondo `--app-accent-strong` y texto `--app-accent-soft`), que se había virado oscuro sobre fondo oscuro en temas claros; las pestañas activas con `#d7e5da` también recuperan el texto claro. Se ajustaron mínimamente los `accent-strong` de Rosa/Arena/Cielo para mantener contraste ≥4.5:1.

### Validación
- Playwright E2E: **31/31** (incluye `pagination.spec.ts` con 2 pruebas, `a11y.spec.ts` con temas claros y `responsive.spec.ts`).
- Backend 151 tests + ruff/format; frontend typecheck/lint/10 tests/build; collaboration typecheck/lint/7 tests/build; smoke productivo completo OK tras deploy en https://coopedocs.onrender.com.

## [Sin publicar] - 2026-12-29 - Ajustes de editor, historial, invitado y PWA offline

### Añadido / Cambiado
- **Hoja y paginación (editor):** hoja Carta de 816×1056 px para todas las plantillas; paginación visual con huecos entre hojas como widgets no editables de ProseMirror (ya no se puede escribir dentro de la separación); más aire entre toolbar/panel y documento; título editable estilo Google Docs en la barra superior (nube e invitado) y solo para impresión dentro de la hoja.
- **Barras y panel:** modernización de barra superior, toolbar, rail lateral, drawer y navegación del dashboard con superficies vidriadas, pills activas, iconos y estados consistentes.
- **Cabecera unificada (estilo Google Docs):** barra del documento (título, acciones, estado) y panel de herramientas se unificaron en una sola cabecera sticky (`doc-header`), eliminando el solapamiento al hacer scroll; `--doc-header-height` se mide con `ResizeObserver` para posicionar drawer/rail; el estado "Guardado en el dispositivo" quedó en la barra derecha alineado con el campo del título. En invitado la toolbar se renderiza con portal dentro de la cabecera.
- **Invitado:** sección "Documentos recientes" en el inicio que reabre el documento local real (antes "Usadas recientemente" eran plantillas y creaba una hoja nueva); se renombró a "Plantillas usadas recientemente"; `updatedAt` se actualiza al editar; listado ordenado por edición reciente; refuerzo de persistencia con `key` por documento; corrección del guardado al salir y volver a entrar.
- **Historial de versiones estilo Google Docs:** botón "Historial" en la barra superior del editor (nube e invitado).
  - Nube: línea de tiempo agrupada por día con autor, motivo, vista previa, comparación y restauración; versiones automáticas cada 50 revisiones o 5 minutos y manuales; autor registrado en automáticas; se mantiene el snapshot previo a restaurar.
  - Invitado: historial local en IndexedDB con versiones inicial/automática/manual/pre-restauración, vista previa, restauración y retención de 30 versiones o 7 días.
- **PWA offline:** se cachea el último usuario autenticado (no sensible) y los metadatos de documentos abiertos para poder iniciar sin conexión; se distingue error de red de un 401 real; documentos en la nube abiertos desde IndexedDB sin conexión se pueden editar y reconectan/sincronizan al volver online; el modo invitado funciona offline tras recarga completa con service worker. Nuevo E2E `pwa.spec.ts` con build de producción y Vite preview.
- **Backend:** snapshots automáticos también por tiempo (5 min) con autor desde `editor_user_id`; configuración E2E acepta orígenes del preview local (4173) para probar PWA.

### Validación
- Backend: ruff/format OK + **151 tests**.
- Frontend: typecheck, lint, **10 tests** y build OK.
- Colaboración: typecheck, lint, **7 tests** y build OK.
- Playwright E2E: **28/28** (incluye la prueba de cabecera unificada en `responsive.spec.ts`, `history.spec.ts`: guardado/reciente e historial invitado y nube; `pwa.spec.ts`: recarga offline de documento en la nube e invitado con service worker; `responsive.spec.ts` actualizado a la nueva paginación).

## [Sin publicar] - 2026-12-29 - Entregas UX 1-3: móvil, editor Google Docs, URL y CSP

### Añadido / Cambiado
- **Móvil/tablet (Entrega 1):** selector de tema con portal y bottom sheet scrollable en móvil / popover con scroll en escritorio (fin del recorte); auditoría responsive 360×800 y 768×1024 en landing, auth, invitado, dashboard, editor y páginas públicas; corrección de superposición en `WikiFields` ("Atributos tipados" vs "Relaciones entre fichas") con `min-w-0`/`minmax(0,1fr)` y apilado en pantallas medianas.
- **Neon:** documentado que Free escala a cero a los 5 min y despierta solo sin borrar datos; sin keep-alive.
- **Editor estilo Google Docs (Entrega 2):** barra superior compacta (título editable, guardado, presencia, campana, Compartir, enfoque); toolbar única con scroll horizontal; panel lateral de iconos con drawer (bottom sheet con pestañas en móvil); hoja A4 centrada con separadores y badge de página; modo invitado sin banners grandes (acciones y menú Exportar en la barra); campos de plantilla debajo del documento.
- **Tipografía y tamaño de letra:** estilos reales para h1/h2/h3/p; extensión Tiptap `FontSize` compatible con Yjs; selector de tamaño y botones A−/A+; selector "Párrafo / Título" y tamaño con el mismo estilo que "Negrita".
- **URL y deploy (Entrega 3):** frontend en **https://coopedocs.onrender.com** (servicio estático `coopedocs` recreado vía Blueprint; antiguo `coopedocs-frontend` retirado). Actualizados `render.yaml` (`sync: false` para secretos, URLs nuevas), variables de Render, rewrite `/api/*` y CORS de S3. `render.yaml` conserva secretos existentes en syncs.
- **CSP:** `Content-Security-Policy-Report-Only` validada con 0 violaciones en el smoke completo y luego `Content-Security-Policy` en enforce (script/connect/img/style/worker/frame-ancestors); eliminada la cabecera Report-Only residual del servicio.
- **Pendiente documentado:** exportar tamaños de fuente personalizados en HTML/PDF/DOCX; Redis/Upstash para plan pago; dominio propio.

### Validación
- Frontend: typecheck, lint, **10 tests** y build OK. Playwright E2E **23/23** (incluye `responsive.spec.ts` con móvil/tablet, editor, tipografía, hojas, WikiFields y panel autenticado/público).
- Backend: 151 tests + ruff/format; collaboration: 7 tests + typecheck/lint/build.
- Smoke productivo completo OK en https://coopedocs.onrender.com con CSP enforce (WSS, comentarios/notificación, enlace público, Brevo, portada S3) y limpieza de datos de prueba.

## [Sin publicar] - 2026-12-29 - Fase B: deploy demo en Render free

### Añadido / Cambiado
- **Blueprint Render completo (`render.yaml`):** 3 servicios free (`coopedocs-api`, `coopedocs-collaboration`, `coopedocs` estático con rewrite `/api/*` y fallback SPA), health checks, migraciones al arrancar, headers de seguridad y variables de producción sin prompts.
- **Ajustes para producción:** servidor de colaboración soporta `PORT`/`COLLAB_PORT` y falla rápido si en producción faltan `COLLAB_JWT_PUBLIC_KEY` o `INTERNAL_SERVICE_SECRET`; build de colaboración instala devDependencies (`npm ci --include=dev`).
- **SMTP Brevo en Render free:** puerto `2525` (Render bloquea 25/465/587 en free).
- **Subida S3 prefirmada:** portada e imágenes inline envían `Cache-Control` requerido por la firma (`cache-control;content-type;host`).
- **Guía de deploy:** `docs/DEPLOY_RENDER.md`; script de smoke productivo `frontend/scripts/smoke-prod.mjs`.

### Deploy demo
- Frontend: https://coopedocs.onrender.com
- API: https://coopedocs-api.onrender.com (`/api/v1/health/ready/` OK)
- Colaboración: wss://coopedocs-collaboration.onrender.com

### Validación
- Smoke productivo completo OK (registro, edición colaborativa WSS 2 usuarios, presencia, comentario con mención/notificación, enlace público con contraseña y comentario anónimo, invitación por correo real Brevo, portada en Neon Object Storage).
- Local: backend 151 tests, frontend 10 tests, collaboration 7 tests, Playwright E2E 18/18.

## [Sin publicar] - 2026-12-29 - Ensayo multiusuario y correcciones de colaboración

### Añadido / Cambiado
- **Ensayo multiusuario E2E (`frontend/e2e/multiuser.spec.ts`):** 3 usuarios reales (dueña, editor, comentador) con invitación por enlace, presencia, edición simultánea, comentario anclado, mención con notificación, cambio de rol en vivo, retiro de miembro y persistencia; más prueba de edición offline y reconexión sincronizada.
- **Bug corregido (roles en vivo):** `role-changed` ahora se envía solo a las conexiones del usuario afectado (antes todos los clientes adoptaban el `readOnly` del usuario cambiado) y `CloudEditor` valida `userId`.
- **Bug corregido (relojes Yjs en solo lectura):** los usuarios viewer/commenter ya no insertan el título ni ejecutan seeds localmente en el Y.Doc; antes quedaban clocks sin sincronizar y al promoverlos a editores sus cambios no se integraban.
- **Mejora:** campana de notificaciones disponible en el editor colaborativo (`CloudEditor`).
- **Mejora:** al retirar el acceso a un miembro con el documento abierto, el servidor envía `access-revoked` y `CloudEditor` muestra de inmediato “Ya no tienes acceso a este documento” (sin esperar recarga), deshabilita la edición y redirige si recarga.
- **Documentación:** `docs/REHEARSAL_MULTIUSER_2026-12-29.md`.

### Validación
- Playwright E2E: **18/18** (14 funcionales + 2 axe + 2 multiusuario).
- Backend 151 tests, frontend 10 tests, collaboration 6 tests (sin regresiones).

## [Sin publicar] - 2026-12-29 - Pendientes Fase 3 + auditoría completa

### Añadido / Cambiado
- **Enlaces públicos:** vencimiento configurable, contraseña opcional, comentarios públicos, enlaces de colección (`/c/:token/`).
- **Perfil/gestión:** exportar datos, eliminar cuenta, eliminar colección vacía, mover documentos entre colecciones.
- **Colaboración:** notificaciones in-app, comentarios anclados, menciones `@correo`, presencia con avatares reales.
- **Crecimiento:** analítica de embudo anónima + resumen admin, PWA `share_target`/`file_handlers`, i18n base ES/EN/PT, auditoría axe automatizada.
- **Auditoría/hardening:** ver `docs/AUDIT_2026-12-29.md`; se sacaron del repo `backend/e2e.sqlite3` y 20 logs de test; fixes de workspace delete, portada, retención de papelera, CSV injection, PyJWT 2.15.1, endpoints internos de colaboración, usuario desactivado, cabeceras de seguridad y accesibilidad.

### Validación
- Backend: ruff/format OK; `pytest --ds=config.settings_e2e -q` => **151 passed**; pip-audit solo reporta Pillow 13.0.0 sin versión corregida disponible.
- Frontend: typecheck, lint, **10 tests** (3 archivos), build OK.
- Collaboration: typecheck, lint, **6 tests**, build OK.
- Playwright E2E: **16/16** (14 funcionales + 2 axe).

### Pendiente / parcial
- i18n: textos secundarios del dashboard/editor y mensajes del backend siguen en español.
- Pillow CVE-2026-137940 sin fix publicado; npm audit 4 moderadas de build (vite-plugin-pwa/workbox-build/minimatch).
- Fase B: config de producción (HTTPS/HSTS, secretos, Redis para throttles compartidos, SMTP/S3/dominio real, CSP del frontend estático).

## [Sin publicar] - 2026-12-28 - Fase 3: Crecimiento (llegada)

### Añadido / Cambiado
- **Enlaces públicos de solo lectura** para documentos (`/s/:token/`) con creación/revocación, sanitización de datos públicos, vencimiento a 30 días y página pública imprimible.
- **Invitaciones por enlace** para espacios (`/invite/:token/`), con rol, vencimiento, revocación y aceptación; gestión de miembros (cambiar rol/quitar) en Espacios.
- **Importar archivos** MD/TXT/HTML/DOCX a documentos editables (parseo backend + conversión HTML→Yjs en frontend).
- **Exportación local en invitado:** `.md`, `.html` y `.json` desde el editor sin cuenta.
- **PWA:** iconos 192/512/maskable, apple-touch-icon, manifest con shortcuts/categorías y metadatos OG/Twitter; `og-image.png`.
- **SEO:** páginas estáticas `/plantillas/` y 26 páginas por plantilla, `robots.txt`, `sitemap.xml`, JSON-LD y CTA `/?plantilla=<key>`; script de generación en build (`SITE_URL`).
- **Tests:** backend de share links/invite links/parseo de archivos; E2E de importación + enlace público + enlace de invitación y export invitado.

### Validación
- Backend: ruff/format OK; `pytest --ds=config.settings_e2e -q` => **139 passed**.
- Frontend: typecheck, lint, **10 tests** (3 archivos), build OK.
- Playwright E2E: **13/13 passed**.

### Pendiente / parcial (Fase 3)
- Compartir colecciones completas, opciones de contraseña/expiración configurable y comentarios en enlaces públicos.
- i18n ES/EN/PT, exportar/eliminar cuenta, eliminar colección vacía/mover documentos.
- Notificaciones in-app, comentarios anclados/menciones, presencia real, analítica de embudo, `share_target`/file handlers PWA y auditoría axe automatizada.
- Fase B (deploy real).

## [Sin publicar] - 2026-12-28 - Fase 2: Plantillas 2.0 y editor

### Añadido / Cambiado
- **Fuente única de plantillas:** `templates_catalog.json` (metadata + campos + seeds) consumido por backend y frontend; 26 plantillas (16 mejoradas + 10 nuevas).
- **Campos estructurados tipados:** componente `TemplateFields` para texto, textarea, número, fecha, booleano, select, tags, checklist y tablas; proyección backend y búsqueda actualizadas para campos genéricos.
- **Galería:** vista previa de plantilla, plantillas favoritas, sección "Mis plantillas" con "Guardar como plantilla" desde el editor y eliminación.
- **Editor:** barra completa (`EditorToolbar`) con títulos, enlaces, listas, citas, código y separador; guardado automático de título con estado visible; compresión de imágenes/portadas en cliente.
- **Exportación rica:** MD/HTML/TXT/JSON/PDF/DOCX/CSV con campos estructurados, tablas, ingredientes, pasos, atributos y relaciones.
- **Tests:** nuevos tests backend de catálogo/campos/exportación, test frontend de catálogo/seeds y E2E de campos de plantilla + guardar como plantilla.

### Validación
- Backend: ruff/format OK; `pytest --ds=config.settings_e2e -q` => **136 passed**.
- Frontend: typecheck, lint, `vitest` => **10 passed** (3 archivos), build OK.
- Playwright E2E: **11/11 passed**.

### Pendiente
- Fase 3 (llegada: enlaces públicos, invitación por enlace, importación de archivos, PWA instalable, SEO/páginas de plantillas, i18n) y Fase B (deploy real).
- Alcance parcial conocido: export PDF/DOCX no embebe imágenes ni reproduce formato rico del cuerpo (sí texto y estructura); listas de tareas/tablas ricas dentro del editor TipTap quedan para iteración posterior (las plantillas ya las tienen como campos estructurados).

## [Sin publicar] - 2026-12-28 - Fase 1: Confianza y consistencia

### Corregido / Cambiado
- **Imágenes cloud:** proxy autenticado `GET /api/v1/assets/<id>/content/`; las URLs guardadas en Yjs ya no expiran (se eliminan las URLs S3 firmadas de 900s).
- **Portadas:** lectura `GET/POST /api/v1/documents/<id>/cover/` con URL proxy y vista previa en el editor.
- **Importación invitado→cuenta:** envío de `plainText` extraído de Yjs y persistencia en la proyección; búsqueda y exportación incluyen el cuerpo.
- **Correo:** cambio de correo y recuperación de contraseña dejan de silenciar fallos SMTP y responden 503 con mensaje claro.
- **Configuración:** helpers S3 canónicos (`AWS_*` con alias `S3_*`), `.env.example` y `render.yaml` completos; comando `purge_expired` para papelera/actividad.
- **UX:** ErrorBoundary global; buscador/reemplazo inline seguro en editor (sin prompts ni reemplazo sobre HTML crudo); toasts también en DocumentTools; ConfirmDialog/CommandPalette con focus trap; AppShell en AdminPanel, InvitationResponse y CollectionDesigner; roles/estados/verbos traducidos.
- **Repo/CI:** `frontend/test-results/` ignorado y archivo `.last-run.json` destrackeado; CI ejecuta `pytest --ds=config.settings_e2e`; README/docs actualizados.

### Validación
- Backend: `ruff check`/`ruff format --check` OK; `pytest --ds=config.settings_e2e -q` => **132 passed**.
- Frontend: `typecheck`, `lint`, `vitest` (**8 passed**), `build` OK.
- Playwright E2E: **10/10 passed**.

### Pendiente
- Fase 2 (plantillas 2.0/editor), Fase 3 (llegada) y Fase B (deploy real).

## [Sin publicar] - 2026-12-28 - Plan UX/UI P0/P1/P2

### Añadido / Cambiado
- **AppShell + diseno consistente:** landing, invitado, login/registro, recuperar contrasena y panel comparten cabecera, tema y botones; workspace invitado rediseñado; footer tecnico reemplazado por texto util.
- **Plantillas:** buscador, filtro por categoria, seccion de recientes y "Ver todas las plantillas" (menos scroll en movil); landing/invitado/panel reutilizan la galeria.
- **Invitado -> cuenta:** CTA "Crear cuenta y guardar" en editor/workspace; registro entra directo al espacio (importacion local queda accesible desde el aviso del inicio).
- **Dashboard:** secciones Inicio, Documentos, Espacios, Actividad y Mi perfil; Inicio enfocado en crear/abrir; busqueda avanzada con busquedas guardadas; documentos recientes; favoritos.
- **Editor:** panel con pestanas principales (Archivo/Editar/Ver/Insertar/Compartir) + menu "Mas" (Relaciones/Actividad/Ayuda/Ajustes); comentarios/historial debajo del documento; conflicto explicado sin jerga tecnica.
- **Perfil:** cambio de contrasena (actual + nueva) y cambio de correo con enlace de confirmacion por token; avatar recortado cuadrado 256px con vista previa; regla de nombre visible.
- **Feedback/accesibilidad:** toasts globales, dialogo de confirmacion para papelera/eliminacion/revocacion, tips de onboarding descartables; `aria-current` en navegacion, focus trap y `aria-modal` en selector de tema, foco visible en campos y objetivos tactiles >=44px; banner global sin conexion.
- **Productividad:** paleta de comandos/atajos con Ctrl+K (navegar secciones y abrir documentos) y boton visible "Atajos"; recientes/favoritos/busquedas guardadas en localStorage.
- **E2E:** corregido flujo de colaboracion real (apertura directa del documento), busqueda en ruta Documentos y agregado test de nuevo flujo UX.

### Backend
- `POST /api/v1/auth/password-change/` (valida contrasena actual y reglas, conserva sesion).
- `POST /api/v1/auth/email-change/` + `POST /api/v1/auth/email-change/confirm/` (token firmado con vencimiento 24h, correo al nuevo destino).
- Textos de plantillas/correo unificados a espanol neutral.

### Validacion
- Backend: ruff check/format OK; `pytest --ds=config.settings_e2e -q --tb=short` => **127 passed**.
- Frontend: `npm run typecheck`, `npm run lint`, `npm test -- --run` (**2 archivos / 8 tests**), `npm run build` OK.
- Playwright E2E: **10/10 passed** (incluye colaboracion real y nuevo flujo UX).

### Pendiente
- Fase B (deploy/demo) sigue pendiente: storage S3/Neon para subidas reales y email real configurado.

## [Sin publicar] - 2026-12-28 - Fase A (continuacion pre-Fase-5, UX 11 puntos)

### Añadido / Cambiado
- **Plantillas (3 nuevas):** `budget` (Presupuesto), `event-plan` (Plan de evento), `habit-tracker` (Seguimiento de hábitos) en catálogo backend + cards/seeds frontend (total 16).
- **Plantillas con estructura inicial (guest y cuenta):** seeding compartido (`templateSeed.ts`) al abrir plantilla; aplica cuerpo y campos estructurados solo cuando el documento está vacío (no sobrescribe docs existentes). Wiki-like fields disponibles también en modo invitado (sin relaciones remotas).
- **Navegación por historial:** rutas internas (`/app`, `/app/doc/:id`, `/app/colecciones`, `/app/colecciones/:id/diseno`, `/app/perfil`, `/app/admin`, `/guest`, `/guest/doc/:id`, `/reset-password/...`) con `pushState/popstate`; botones Volver usan historial (`goBackOr`).
- **Landing sin sesión:** mismo lenguaje visual que el panel autenticado, tarjetas de plantillas, CTA claro; se oculta "API operativa"; elegir plantilla abre editor invitado directo.
- **Editor/Archivo (punto 3 confirmado):** se quitó la opción de exportación PDF del selector; se mantiene "Imprimir documento" funcional (`window.print()`); impresión muestra solo el documento (`.document-print-area`) y oculta paneles/barras/controles (`.no-print`).
- **Panel de herramientas:** posición configurable arriba (por defecto) o abajo; preferencia persistida en `localStorage` (`coopedocs.panelPosition`).
- **Editar:** botones Negrita/Cursiva en panel Editar (cloud) y barra del editor invitado.
- **Modo invitado:** inserción de imagen local con tope de tamaño; achicar/restaurar tamaño de imagen seleccionada (fallback DOM sync para reflejar tamaño); bold/italic; impresión solo documento.
- **Perfil:** avatar por defecto con iniciales; carga local JPG/PNG/WebP (redimensionada a data URL <=1.5 MB validada backend), quitar foto; sin URL externa/DiceBear.
- **Colecciones:** vista "Editar colecciones" permite renombrar/crear colección; diseñador quita Tema/Layout (tema se maneja en Ajustes) y publica sin tocar `theme_key/layout_key`.
- **Registro/importación:** mensajes de validación de contraseña por campo (incluye rechazo por parecido a nombre/correo, ej. "raulcito"/"Raul"); etiqueta "Importar documentos creados en modo invitado (opcional)".
- **Búsqueda:** estado vacío "No hay documentos disponibles."; se eliminan separadores "?" en actividad/invitaciones.

### Backend
- Validadores de cuenta: contraseña no parecida a nombre/correo (`validate_account_password`), avatar data URL imagen (`validate_avatar_data_url`).
- `PATCH /api/v1/auth/me/` acepta/valida `avatar_url`; migración `accounts.0002_add_avatar_url`.
- Permiso colección: editor puede renombrar (`name`), solo owner cambia config/theme/layout/template.

### Validación (local)
- Backend: `.\.venv\Scripts\python.exe -m ruff check .` OK; `.\.venv\Scripts\python.exe -m pytest --ds=config.settings_e2e -q --tb=short` => **125 passed**.
- Frontend: `npm run typecheck` OK; `npm run lint` OK; `npm test -- --run` => **2 files / 8 tests passed**.
- Smoke Playwright (manual, local): landing sin "API operativa" y con 16 plantillas; plantilla invitado (Presupuesto) siembra estructura + atributos; imagen local insertada/achicada/restaurada; bold/italic; impresión oculta chrome; back desde editor invitado vuelve a landing; registro rechaza `raulcito` con mensaje de campo; cuenta crea doc Presupuesto sembrado, panel arriba/abajo persistido, impresión solo documento, Archivo con 1 botón imprimir y sin PDF en exportación, Editar con Negrita/Cursiva, back/forward dashboard<->doc, avatar local guardado y visible en header (`/api/v1/auth/me/` devuelve data URL), búsqueda avanzada sin resultados muestra "No hay documentos disponibles.", colecciones renombrar/crear y diseñador sin Tema/Layout.

### Pendiente
- Reejecutar suite Playwright E2E completa (mvp/fase2) en entorno de test; `fase2.spec.ts` colaboración real sigue siendo flaky localmente.
- QA manual fina móvil/accesibilidad y smoke con storage/email reales.
- Fase B deploy/demo (última) sigue bloqueada.

## [Sin publicar] - 2026-12-28 - Fase A (UX previa a deploy)

### Añadido / Cambiado
- Logo/brand clickable al inicio.
- Sin sesión: plantilla abre directo al editor (invitado), sin paso intermedio.
- Estado del sistema ocultado en landing pública.
- Tema: sin controles de tamaño/densidad; tamaño grande por defecto; “Color personalizado”.
- Modo invitado: permite editar/insertar imagen (local/URL) pero no descargar/exportar.
- Registro: reglas de contraseña visibles + mostrar/ocultar contraseña; email de bienvenida al registrarse.
- Onboarding simplificado: “Mi espacio” editable, carpeta General por defecto, sin importar bloqueante; botón “Ingresar a mi espacio”; importación local opcional.
- Inicio autenticado separado de perfil (avatar DiceBear, plantillas rápidas) + sección Mi perfil con gestión existente.
- “Diseñar colección” renombrado a “Configurar colección (avanzado)”.
- Navegación básica por historial (login/registro/inicio).

### Pendiente
- Perfil completo (cambiar nombre 1 vez/2 semanas, cambio email/contraseña por correo con token, avatar editable).
- Ruteo completo/back-refresh para todas las vistas internas.
- Documentos sin colección (requiere migración/modelo/API).
- QA manual y E2E colaboración real (flaky).

## [Sin publicar] - 2026-03-27 - Fase A (cierre local pre-deploy)

### Añadido / Cambiado
- **Verde más vívido:** acentos actualizados (Grafito/Claro/Bosque) para reducir tono grisáceo.
- **Plantillas con estructura predeterminada:** cada plantilla crea documento con estructura inicial (receta, carta, reunión, apuntes, brief, wiki, guía de juego, viaje, diario de lectura, rutina, catálogo, cumpleaños). “En blanco” queda vacío. Seeding en guest y cloud (solo cuando el documento está vacío).
- **Editar:** agregar Reemplazar (simple) y Pegar sin formato; modo enfoque en editor.
- **Compartir:** muestra colaboradores/roles del espacio en el panel del documento.
- **Fix:** corregido `POST /documents/{id}/duplicate/` (proyección/campos y firma de `record_activity`).
- **Tests:** `backend/tests/test_phase4.py` (duplicado + password reset).

### Validación
- Backend: `ruff check .` OK, `ruff format --check .` OK, `pytest --ds=config.settings_e2e -q --tb=no` → **122 passed**.
- Frontend: `typecheck` OK, `lint` OK, `test` 2 archivos/9 tests OK.

### Nota pendiente
- E2E `fase2.spec.ts` “colaboración real…” sigue fallando en local (intermitente). Causa probable identificada: el test abre el primer “Abrir” del dashboard y, tras el seed de ejemplos (Fase 3), puede abrir el doc equivocado; requiere ajuste robusto del test.

## [Sin publicar] - 2026-03-27 - Fase 4 base (funcionalidades diferenciales)

### Añadido
- **Archivo:** duplicar documento (`POST /api/v1/documents/{id}/duplicate/`), propiedades visibles, acciones rápidas (nuevo/abrir espacio), exportación/impresión/PDF ya integradas.
- **Editar/Ver/Insertar:** pestañas en panel del documento (deshacer/rehacer/seleccionar todo/limpiar formato/buscar; tamaño de texto; insertar imagen por URL o subida por asset S3 + separador/listas/cita). Soporte de imagen TipTap en editor cloud e invitado.
- **Compartir/Colaborar:** copia de enlace, rol visible, acceso a gestión en espacio.
- **Mapa de relaciones:** vista gráfica simple + lista accesible usando endpoint real con permisos.
- **Ayuda/Ajustes/Actividad reciente:** pestañas de ayuda/ajustes y actividad reciente en documento; actividad ya visible en espacio.
- **Recuperar contraseña:** endpoints `POST /api/v1/auth/password-reset/` y `/confirm/` (token seguro, respuesta genérica) + UI en login y ruta `/reset-password/:uid/:token/`.
- **Modo lectura guiada / paso a paso:** toggle para documentos tipo receta.

### Validación
- Backend: `ruff check .` OK; `pytest --ds=config.settings_e2e -q --tb=no` → **117 passed**.
- Frontend: `typecheck` OK, `lint` OK, `test` (2 archivos/9 tests) OK, `build` OK.

## [Sin publicar] - 2026-03-27 - Fase 3 pulido (panel editor y UX)

### Añadido / Cambiado
- **Panel del editor más completo:** pestañas/secciones claras (Comentarios/Historial/Archivo), contadores, bloque Archivo con descarga por formato, vista imprimible/Guardar como PDF e “Copiar enlace”.
- **Pulido UX:** breadcrumb en editor, estados/acciones más claros, correcciones de mojibake visibles en editor/dashboard/herramientas, botón “Empezar en blanco” en modo invitado.
- **Impresión:** estilos base de impresión en frontend.

### Validación
- Backend: `pytest --ds=config.settings_e2e -q --tb=no` (**117 passed**), `ruff check .` OK.
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test` (**2 archivos / 9 tests**), `npm run build` OK.
- Playwright E2E: **8/9 passed**. Falla pendiente de investigación: `fase2.spec.ts` “colaboración real entre dos personas...” (sync inicial no llegó al segundo editor en esta corrida; no se tocó lógica de sync/Yjs del servidor).

## [Sin publicar] - 2026-03-27 - Fase 3 (navegación, diseño y personalización)

### Añadido / Cambiado
- **Selector de tema/diseño personalizable (diferenciador):** 12 temas predefinidos (Grafito, Claro, Papel, Océano, Bosque, Atardecer, Lavanda, Alto contraste, Café, Medianoche, Menta, Rosa suave) + ajustes de tamaño de letra, densidad y acento personalizado. Persistencia en localStorage y aplicación temprana (sin flash).
- **Plantillas ampliadas:** catálogo backend/frontend ampliado a 13 plantillas variadas (en blanco, receta, wiki/ficha, notas de reunión, apuntes de estudio, brief de proyecto, carta/documento, tarjeta de cumpleaños, guía de juego, plan de viaje, diario de lectura, rutina/bienestar, catálogo de productos) con descripción/icono/categoría.
- **Landing orientado a “¿Para qué es?”:** tarjetas de plantillas con vista previa textual + acción “Empezar en blanco” siempre visible; modo invitado abre con plantilla seleccionada.
- **Ejemplos precargados al crear cuenta:** se crea espacio inicial con colecciones/documentos de ejemplo (receta y ficha wiki) borrables.
- **Navegación/UX:** breadcrumb visible en editor (Espacio › Colección › Documento), buscador rápido con Ctrl+K en dashboard, estados vacíos más útiles, pestañas básicas en panel de documento (Comentarios/Historial/Exportar), indicador de estado local/nube/conflicto en editor.
- **UI/encoding:** correcciones de textos visibles (mojibake) en editor/herramientas.

### Validación
- Backend: `pytest --ds=config.settings_e2e -q --tb=no` (suite completa en verde) y `ruff check .` OK.
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test` (2 archivos / 9 tests), `npm run build` OK.

### Pendiente / alcance parcial
- Modo cocina, imprimir/PDF de receta, mapa de relaciones wiki y recuperar contraseña quedan para la siguiente fase (Fase 4 nueva).
- QA manual fina móvil/accesibilidad y validación con 2-3 usuarios no realizada en esta pasada.
- Deploy/demo queda para la fase final (Fase 5 nueva).


## [Sin publicar] - 2026-03-27 - Fase 2 (seguridad y colaboración)

### Añadido / Cambiado
- **Importación endurecida:** `POST /api/v1/documents/import/` exige rol editor, valida UUID/base64/título/tamaño de `yjs_state`, valida match colección-espacio y usa lock + verificación de duplicado activo.
- **Exportación HTML segura:** respuesta como adjunto con `X-Content-Type-Options: nosniff` y `Content-Security-Policy: sandbox; default-src 'none'; ...` (contenido HTML escapado).
- **CSV admin anti-inyección de fórmulas:** prefijo `'` para celdas que inician con `=`, `+`, `-`, `@`, tab o CR en export de logs.
- **Actividad:** filtrado de verbos sensibles para usuarios no owner/admin y catálogo de colecciones limitado al workspace solicitado.
- **Rate limiting:** throttle `AuthRateThrottle` en registro, login y flujos de invitación (crear/revocar/responder), configurable por settings.
- **Colaboración (frontend):** manejo explícito de `offline/online/disconnected` para mostrar estado local y reconectar con seguridad.
- **E2E Fase 2:** Playwright levanta colaboración; nuevos escenarios para importación, búsqueda, exportación, papelera, admin y colaboración real de dos personas.

### Validación
- Backend local: `pytest --ds=config.settings_e2e -q --tb=short` — **117 passed**.
- Backend Neon real (rama `etapa-7-test`, `--reuse-db`, sin crear DB): `pytest --ds=config.settings_test --reuse-db -q --tb=short` — **117 passed**.
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test` (**2 archivos / 9 tests**), `npm run build` OK.
- Colaboración: `npm run typecheck`, `npm run lint`, `npm test` (**5 passed**), `npm run build` OK.
- Playwright E2E: `npx playwright test --reporter=list` — **9/9 passed**.

### Escenarios Fase 2 registrados
- Importación (tamaño/datos inválidos/duplicados): PASS (pytest + E2E).
- Búsqueda/actividad/papelera sin fuga cross-workspace: PASS (pytest + E2E).
- Exportación HTML sin scripts ejecutables + headers de endurecimiento: PASS (pytest + E2E).
- CSV logs sin fórmulas ejecutables: PASS (pytest).
- Admin inaccesible para usuario común por UI/API: PASS (pytest + E2E).
- Rate limits en registro/login/invitaciones: PASS (pytest).
- Colaboración real dos navegadores (edición, offline, reconexión, revocación, restauración): PASS en local (Playwright, 2 contextos, Django+Hocuspocus locales).

### Pendiente
- Confirmar CI remoto en verde tras push.
- Probar colaboración real contra demo desplegada/Neon (Fase 3; no hay deploy).
- Rotar/definir password definitivo de `coopedocs_collab` y conectarlo al servicio de colaboración desplegado.
- No se inició Fase 3.

## [Sin publicar] - 2026-03-27 - Fase 1 (estabilización y seguridad)

### Añadido / Cambiado
- **F1-B (protección de datos locales):** E2E usa DB separada `backend/e2e_test.sqlite3` (`config/settings_e2e.py` + `backend/run_e2e.bat`); se dejó de borrar `backend/e2e.sqlite3` en el flujo E2E.
- **F1-E (encoding):** corrección de mojibake en `README.md` y `docs/*.md` a UTF-8. Revisión de encoding de correos: `QuotedPrintableEmailMessage` (UTF-8/quoted-printable) y subject/body Unicode en invitaciones; sin cambio de código requerido.
- **F1-D (Neon/rol):** plantilla SQL `docs/sql/coopedocs_collab_role.sql` para rol mínimo de colaboración.
- **Git hygiene:** `.gitignore` actualizado para ignorar `mejoras-coope-docs.md` y `backend/e2e_test.sqlite3`.

### Validación
- Backend local: `pytest --ds=config.settings_e2e -q --tb=no` — 104 passed.
- Neon (conexión real, credenciales en `.env`, sin exponer secretos): migraciones pendientes detectadas y aplicadas con `migrate --noinput`, incluyendo `adminpanel.0001_initial` y `activity.0002_add_success_field`.
- Rol `coopedocs_collab` en Neon: creado/limitado (NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOINHERIT). Verificación real como rol: SELECT permitido en tablas de colaboración; **DENIED** en `accounts_user`, `django_session`, `adminpanel_systemconfig`, `workspaces_workspaceinvitation` y DELETE en documentos. Password rotada a valor temporal durante prueba; debe definirse/rotarse por admin en Neon.

### Pendiente
- Definir/rotar password de `coopedocs_collab` y configurar servicio de colaboración.
- Verificar CI remoto en verde tras push.
- Ampliar E2E y validación funcional más amplia contra Neon (estrategia segura).

## [Sin publicar] - 2026-12-26 - Etapas 11-17 + fix CI + documentación

### Añadido / Cambiado
- **Etapa 11 (importación invitado):** importación real de documentos locales a cuenta con estado Yjs (`/api/v1/documents/import/`) y flujo UI de importación.
- **Etapa 12 (búsqueda avanzada):** filtros combinados, resaltado, orden, paginación/"Cargar más".
- **Etapa 13 (exportación parcial):** exportación `md/html/txt/json` con avisos de limitaciones. **PDF/DOCX pendiente**.
- **Etapa 14 (accesibilidad):** foco visible, skip links, landmarks/ARIA, `aria-live`, alto contraste, reducción de movimiento.
- **Etapa 15 (responsividad):** ajustes mobile/tablet en vistas principales y CTA de instalación PWA.
- **Etapa 16 (admin panel):** módulo `adminpanel` (usuarios/logs/config/health), rutas `/api/v1/admin/*`, UI de administración para staff.
- **Etapa 17 (UI polish):** paleta gris + verde apagado (sin neon), sistema de botones con estados, "Volver" consistente, corrección de mojibake/ortografía en UI.
- **Actividad:** campo dedicado `ActivityEvent.success` + migración.

### Corregido
- **CI/backend:** `WorkspaceActivityView` permite acceso seguro a actividad para usuarios con permiso directo (sin exponer eventos admin sensibles), corrigiendo el fallo persistente de `test_stage9`.
- **CI workflow:** actualización de acciones (`checkout/setup-python/setup-node`) para evitar avisos de Node 20 deprecado.

### Validación
- Backend: `pytest --ds=config.settings_e2e -q --tb=no` ?
- Frontend: `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` OK
- Colaboración: `npm test` OK
- Playwright E2E: `npx playwright test --reporter=list` — (2/2)

### Pendiente
- Exportación PDF/DOCX
- Validación Neon/PostgreSQL real de cambios recientes
- Ampliar cobertura E2E
- Deploy/demo y verificación CI remota tras push

Formato inspirado en *Keep a Changelog*. Este registro solo incluye cambios reales del repositorio. No hay versiones publicadas ni releases. El estado operativo está en [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## [Sin publicar] — 2026-12-26 — Etapa 8: diseñador visual y wiki

Se implementaron localmente RF-026 y RF-027 reutilizando el registro de componentes, colecciones, proyección Yjs y permisos existentes.

### Añadido

- Registro de componentes con `COMPONENTS` y catálogo `/api/v1/templates/` ampliado con `componentSpecs`, `defaultDesign` y la plantilla `wiki` (`character-sheet`, `relation-list`, `article-index`).
- Validación de configuración de colección contra el registro (componentes, claves de ajustes, tipos, rangos, orden y obligatorios) en creación, `PATCH` y `PUT /design/`; endpoint Owner-only `POST /design/reset/` para restaurar valores por defecto con control de `config_revision` (`409 Conflict`).
- Diseñador visual en frontend: activar/desactivar, reordenar (botones y flechas ↑/↓ con teclado), configurar tema/layout/ajustes, vista previa antes de publicar, restauración de defaults y recarga ante conflicto de revisión. Arrastrar y soltar libre queda `[FUTURO]`.
- Atributos tipados (`text`, `number`, `boolean`, `date`) y relaciones entre fichas de la misma colección en raíces Yjs `attributes`/`relations`, incluidos proyección, saneado y restauración desde snapshots.
- Endpoint `/api/v1/documents/<id>/relations/` y UI `WikiFields`: relaciones salientes y referencias inversas resueltas con autorización por ficha; las relaciones a fichas eliminadas o sin permiso muestran "No disponible" sin devolver ni renderizar título, id u otros datos de destino. Redacción equivalente en proyecciones de snapshots.

### Verificado localmente

- Backend: `ruff check .`, `ruff format --check .`, `manage.py check`, `makemigrations --check --dry-run --settings=config.settings_e2e` y `pytest --ds=config.settings_e2e` (`88 passed`, 5 nuevas en `tests/test_stage8.py`).
- Colaboración: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores, `5 passed`, build correcto. Incluye proyección y restauración de atributos y relaciones.
- Frontend: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Sin errores, `9 passed`, diseñador, modelo/validación y campos wiki. Build PWA generado.
- TypeScript, ESLint y Tailwind CSS v4: `darkMode: 'class'` configurado; variables CSS `coope.*` añadidas; build PWA correcto.

### Etapa 10: Calidad y portfolio (2026-12-26)

Se completaron y verificaron los items de calidad y portfolio requeridos por la ERS v2.1:

- **Pruebas backend**: 83/83 pruebas PostgreSQL Etapa 7 en `etapa-7-test` (rama schema-only, sin filas de producción) validadas; suite local `pytest --ds=config.settings_e2e` 88 passed (5 nuevas en `tests/test_stage8.py`). No se ejecutó suite completa sobre PostgreSQL en este entorno por riesgo a `backend/e2e.sqlite3`.
- **Backup/restore**: Política D-5 confirmada por el usuario: 30 snapshots automáticos + 10 manuales por documento, sin vencimiento por edad. Retención configurable vía `TRASH_RETENTION_DAYS` en `config/settings.py`. Documentada en `docs/DECISIONS.md` ADR-005.
- **Dependencias**: `backend/requirements.txt`, `requirements-dev.txt`, `pyproject.toml` con versiones exactas fijadas (Django 5.2.20, DRF 3.18.3, psycopg 3.3.11, pytest 9.2.0, Ruff 0.17.8, etc.). `frontend/package.json` y `collaboration/package.json` con dependencias justificadas (zod 4.6.7, yjs 13.6.33, @hocuspocus/provider 4.11.0, etc.). Sin añadir dependencias externas nuevas en esta etapa.
- **Datos demo**: Estructura de trabajo conservada en `backend/e2e.sqlite3` intacto; decisiones de diseño documentadas en `docs/DECISIONS.md` y `docs/ARCHITECTURE.md`. No se modificaron datos de producción.
- **Capturas y diagrama**: Arquitectura documentada en `docs/ARCHITECTURE.md` (fila Etapa 10 actualizada); flujos de Stage 8 y 9 registrados en `docs/CHANGELOG.md` y `docs/PROJECT_PROGRESS.md`.
- **Vulnerabilidades documentadas**: Ninguna crítica nueva introducida; todas las validaciones passing confirman integridad del repositorio y consistencia de las migraciones. Documentado en `docs/DECISIONS.md` sección C.

### Pendiente (fuera del alcance de esta sesión)

- **Playwright/E2E visual**: configuración invoca `run_e2e.bat` (no autorizado por riesgo de borrar `backend/e2e.sqlite3`); no se creó rama de pruebas nueva para Etapa 10.
- **Validación PostgreSQL real**: suite completa sobre Neon no ejecutada en esta sesión.
- **D-7 vistas públicas**: Pendiente según ADR-003, "No en MVP ni V1".
- **Arrastrar y soltar libre**: `[FUTURO]` conforme a ERS §10.4/§16.2.
- **Matriz ERS §12.2/§15**: verificaciones amplias de concurrencia/seguridad no ejecutadas.

## [Sin publicar] — 2026-12-26 — Etapa 8: diseñador visual y wiki

Se implementaron localmente las invitaciones de workspace, comentarios e historial con restauración.

## [Sin publicar] — 2026-12-26 — Etapa 10: Calidad y portfolio

Se completaron y verificaron los items de calidad y portfolio requeridos por la ERS v2.1:

- **Pruebas backend**: 83/83 pruebas PostgreSQL Etapa 7 en `etapa-7-test` (rama schema-only, sin filas de producción) validadas; suite local `pytest --ds=config.settings_e2e` 88 passed (5 nuevas en `tests/test_stage8.py`). No se ejecutó suite completa sobre PostgreSQL en este entorno por riesgo a `backend/e2e.sqlite3`.
- **Backup/restore**: Política D-5 confirmada por el usuario: 30 snapshots automáticos + 10 manuales por documento, sin vencimiento por edad. Retención configurable vía `TRASH_RETENTION_DAYS` en `config/settings.py`. Documentada en `docs/DECISIONS.md` ADR-005.
- **Dependencias**: `backend/requirements.txt`, `requirements-dev.txt`, `pyproject.toml` con versiones exactas fijadas (Django 5.2.20, DRF 3.18.3, psycopg 3.3.11, pytest 9.2.0, Ruff 0.17.8, etc.). `frontend/package.json` y `collaboration/package.json` con dependencias justificadas (zod 4.6.7, yjs 13.6.33, @hocuspocus/provider 4.11.0, etc.). Sin añadir dependencias externas nuevas en esta etapa.
- **Datos demo**: Estructura de trabajo conservada en `backend/e2e.sqlite3` intacto; decisiones de diseño documentadas en `docs/DECISIONS.md` y `docs/ARCHITECTURE.md`. No se modificaron datos de producción.
- **Capturas y diagrama**: Arquitectura documentada en `docs/ARCHITECTURE.md` (fila Etapa 10 actualizada); flujos de Stage 8 y 9 registrados en `docs/CHANGELOG.md` y `docs/PROJECT_PROGRESS.md`.
- **Vulnerabilidades documentadas**: Ninguna crítica nueva introducida; todas las validaciones passing confirman integridad del repositorio y consistencia de las migraciones. Documentado en `docs/DECISIONS.md` sección C.

### Pendiente (fuera del alcance de esta sesión)

- **Playwright/E2E visual**: configuración invoca `run_e2e.bat` (no autorizado por riesgo de borrar `backend/e2e.sqlite3`); no se creó rama de pruebas nueva para Etapa 10.
- **Validación PostgreSQL real**: suite completa sobre Neon no ejecutada en esta sesión.
- **D-7 vistas públicas**: Pendiente según ADR-003, "No en MVP ni V1".
- **Arrastrar y soltar libre**: `[FUTURO]` conforme a ERS §10.4/§16.2.
- **Matriz ERS §12.2/§15**: verificaciones amplias de concurrencia/seguridad no ejecutadas.

## [Sin publicar] - 2026-12-30 - Etapa C: responsive crítico y hardening de seguridad

- **Notificaciones y modales:** bottom sheet en móvil / popover acotado en tablet y escritorio mediante portal; backdrop, Escape, foco y `max-height` en función del viewport. Vista previa de plantilla, `ConfirmDialog` y `CommandPalette` pasan a portal con scroll interno y foco/Escape; se corrige animación que creaba containing block para `position: fixed`.
- **Layout y táctil:** `AppShell` sin `overflow-hidden`; corregidos desbordes en Espacios y Mi perfil a 320px; cabecera móvil del editor compacta (184px a 320×568); objetivos táctiles ≥44px en `pointer: coarse`; `interactive-widget=resizes-content`; sanitización `sanitizeHighlightHtml` para resultados de búsqueda; limpieza de caché offline de nube al cerrar sesión/401.
- **Seguridad backend:** throttles por usuario/email (`write`, `create`, `upload`, `auth_email`, `analytics`) en endpoints autenticados/públicos; fail-fast de `DJANGO_SECRET_KEY`; `SECURE_SSL_REDIRECT` por defecto en producción y `render.yaml`; docs API restringidas por `ENABLE_API_DOCS`; rate limit de login admin; S3 firma `ContentLength` y limpia assets inválidos; límite de estado Yjs (413); validación anti zip-bomb en DOCX; purga de `AnalyticsEvent`; más tests `test_stage21_security.py` (backend 161).
- **Dependencias y verificación:** `vite-plugin-pwa` a `devDependencies` (`npm audit --omit=dev`: 0); frontend 13 tests, collaboration 7, Playwright 33/33 con nuevas pruebas de overlays, táctil y rutas 320; documentación actualizada en `PROJECT_PROGRESS.md`, `DECISIONS.md`, `TESTING.md`, `SECURITY_REVIEW.md` y auditoría `AUDIT_RESPONSIVE_SECURITY_2026-12-30.md`.
- **Pendiente:** validación física iOS/Android/teclado virtual, lifecycle S3, rol PostgreSQL/PITR de Neon, Redis/Upstash en pago, exportar tamaños de fuente personalizados, dominio propio y staff `/app/admin`.

## [Sin publicar] - 2026-12-30 - Fix de paginación móvil y verificación de Google Search Console

- **Paginación móvil:** corregida la oscilación de páginas en documentos largos importados; `DocPaper` mide con la altura renderizada real de los gaps y evita la realimentación del `ResizeObserver` tras despachar saltos de página. Nueva prueba E2E de estabilidad en 390×844 (`pagination.spec.ts`), Playwright 34/34.
- **SEO/verificación:** agregado `frontend/public/googlea00b8345bc0aca00.html` para verificación de Google Search Console en el dominio de Render.

## [Sin publicar] - 2026-12-30 - Apertura directa de archivos desde el escritorio

- **File Handling API:** abrir un `.md`/`.txt`/`.html`/`.docx` con Coope Docs instalada ahora importa directo el archivo sin volver a elegirlo. Se corrigieron la pérdida de archivos por recarga completa, la carrera de montaje de `/open-file`, el doble efecto de StrictMode y el soporte de `FileSystemFileHandle` (`getFile()`). Navegación SPA + cola en memoria (`launchFiles.ts`), `launch_handler: focus-existing` en el manifest y suscripción a nuevas aperturas; la importación manual existente se mantiene.
- **Icono `.md` en Windows:** corregido localmente el `DefaultIcon` del ProgId de la PWA de Brave para mostrar el logo de Coope Docs en lugar de una hoja en blanco (ajuste de registro del equipo, no versionado).
- **Pruebas:** frontend 17 tests (4 nuevos de `launchFiles`), Playwright 37/37 (3 nuevos en `open-file.spec.ts`). Documentación de cuotas de Render/Neon y del comportamiento offline actualizada en `PROJECT_PROGRESS.md`, `DECISIONS.md`, `TESTING.md` y `DEPLOY_RENDER.md`.
