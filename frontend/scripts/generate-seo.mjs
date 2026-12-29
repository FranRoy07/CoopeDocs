import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const catalogPath = path.resolve(frontendDir, '../backend/apps/documents/templates_catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const publicDir = path.join(frontendDir, 'public');
const templatesDir = path.join(publicDir, 'plantillas');
const siteUrl = (process.env.SITE_URL || 'https://coopedocs.example').replace(/\/$/, '');

const SLUGS = {
  free: 'documento-en-blanco',
  cooking: 'receta',
  wiki: 'wiki-ficha',
  'meeting-notes': 'notas-de-reunion',
  'student-notes': 'apuntes-de-estudio',
  'project-brief': 'brief-de-proyecto',
  letter: 'carta',
  'birthday-card': 'tarjeta-de-cumpleanos',
  'game-guide': 'guia-de-juego',
  'travel-plan': 'plan-de-viaje',
  'reading-journal': 'diario-de-lectura',
  'fitness-log': 'rutina-bienestar',
  'product-catalog': 'catalogo-de-productos',
  budget: 'presupuesto',
  'event-plan': 'plan-de-evento',
  'habit-tracker': 'seguimiento-de-habitos',
  'task-list': 'lista-de-tareas',
  'assembly-minutes': 'acta-de-asamblea',
  'lesson-plan': 'plan-de-clases',
  'weekly-menu': 'menu-semanal',
  inventory: 'inventario',
  cv: 'cv',
  'video-script': 'guion-de-video',
  'content-plan': 'plan-de-contenidos',
  'client-record': 'ficha-de-cliente',
  'moving-checklist': 'checklist-de-mudanza',
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

fs.mkdirSync(templatesDir, { recursive: true });

function pageShell({ title, description, canonical, body }) {
  const image = `${siteUrl}/og-image.png`;
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Coope Docs" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(image)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(image)}" />
  <meta name="theme-color" content="#0f1722" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Segoe UI, system-ui, -apple-system, sans-serif; background: #0f1722; color: #e5e7eb; line-height: 1.6; }
    a { color: #9fc4ab; }
    .wrap { max-width: 880px; margin: 0 auto; padding: 32px 20px 64px; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 40px; }
    .brand { display: flex; align-items: center; gap: 12px; font-weight: 700; color: #e5e7eb; text-decoration: none; font-size: 18px; }
    .brand img { width: 40px; height: 40px; border-radius: 10px; }
    .btn { display: inline-block; padding: 11px 18px; border-radius: 10px; text-decoration: none; font-weight: 600; border: 1px solid #6f8f77; }
    .btn-primary { background: #5f8f6f; color: #f6fbf7; }
    .btn-secondary { background: #1a2232; color: #e5e7eb; border-color: #3c4c62; }
    .hero { background: #172130; border: 1px solid #28364a; border-radius: 24px; padding: 32px; }
    .eyebrow { color: #9fc4ab; text-transform: uppercase; letter-spacing: 0.16em; font-size: 12px; font-weight: 700; }
    h1 { font-size: clamp(30px, 5vw, 46px); line-height: 1.15; margin: 12px 0; }
    h2 { font-size: 20px; margin-top: 32px; }
    .lead { color: #b6c2d1; font-size: 18px; max-width: 640px; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
    .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); margin-top: 16px; }
    .card { background: #172130; border: 1px solid #28364a; border-radius: 18px; padding: 18px; }
    .card h3 { margin: 8px 0 4px; font-size: 18px; }
    .card p { margin: 0; color: #b6c2d1; font-size: 14px; }
    .pill { display: inline-block; border: 1px solid #3c4c62; border-radius: 999px; padding: 2px 10px; font-size: 12px; color: #b6c2d1; }
    ul { padding-left: 20px; color: #cbd5e1; }
    footer { margin-top: 40px; color: #8fa0b4; font-size: 13px; border-top: 1px solid #28364a; padding-top: 20px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <a class="brand" href="/"><img src="/logo.svg" alt="" /> Coope Docs</a>
      <nav><a class="btn btn-secondary" href="/plantillas/">Todas las plantillas</a></nav>
    </header>
    ${body}
    <footer>Coope Docs · Crea, guarda y comparte tus documentos. <a href="/">Ir a la aplicación</a></footer>
  </div>
</body>
</html>
`;
}

const entries = Object.entries(catalog.templates);
const cards = entries.map(([key, item]) => {
  const slug = SLUGS[key] || key;
  return `<article class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;"><span style="font-size:28px" aria-hidden="true">${escapeHtml(item.icon)}</span><span class="pill">${escapeHtml(item.category)}</span></div>
    <h3>${escapeHtml(item.name)}</h3>
    <p>${escapeHtml(item.description)}</p>
    <p style="margin-top:12px"><a href="/plantillas/${slug}/">Ver plantilla →</a></p>
  </article>`;
}).join('\n');

fs.writeFileSync(
  path.join(templatesDir, 'index.html'),
  pageShell({
    title: 'Plantillas de documentos gratis — Coope Docs',
    description: '26 plantillas listas para usar: recetas, presupuestos, actas, apuntes, planes de viaje, currículum y más. Úsalas gratis sin cuenta.',
    canonical: `${siteUrl}/plantillas/`,
    body: `<section class="hero">
      <div class="eyebrow">Catálogo de plantillas</div>
      <h1>Plantillas listas para empezar a escribir</h1>
      <p class="lead">Elige por propósito: receta, presupuesto, acta de asamblea, plan de clases, CV, inventario y más. Cada plantilla abre con estructura y campos listos para completar. Puedes probarla sin crear cuenta.</p>
      <div class="actions"><a class="btn btn-primary" href="/?plantilla=free">Empezar en blanco</a></div>
    </section>
    <h2>${entries.length} plantillas disponibles</h2>
    <div class="grid">${cards}</div>`,
  }),
);

const urls = [`${siteUrl}/`, `${siteUrl}/plantillas/`];
for (const [key, item] of entries) {
  const slug = SLUGS[key] || key;
  const dir = path.join(templatesDir, slug);
  fs.mkdirSync(dir, { recursive: true });
  const fields = (item.fields || []).map((field) => `<li><strong>${escapeHtml(field.label)}</strong> — ${escapeHtml(field.type)}</li>`).join('');
  const body = `<section class="hero">
    <div class="eyebrow">Plantilla · ${escapeHtml(item.category)}</div>
    <h1>${escapeHtml(item.icon)} ${escapeHtml(item.name)}</h1>
    <p class="lead">${escapeHtml(item.description)}</p>
    <div class="actions">
      <a class="btn btn-primary" href="/?plantilla=${encodeURIComponent(key)}">Usar esta plantilla sin cuenta</a>
      <a class="btn btn-secondary" href="/plantillas/">Ver más plantillas</a>
    </div>
  </section>
  ${fields ? `<h2>Datos que incluye la plantilla</h2><ul>${fields}</ul>` : '<p class="lead">Documento de texto libre, sin campos adicionales.</p>'}
  <h2>Cómo funciona</h2>
  <p class="lead">Puedes empezar sin registrarte: el documento se guarda en tu navegador y, si después creas una cuenta, puedes importarlo para colaborar en tiempo real.</p>`;
  fs.writeFileSync(
    dir + '/index.html',
    pageShell({
      title: `Plantilla de ${item.name} gratis — Coope Docs`,
      description: `${item.description} Plantilla editable en línea, gratis y sin registro.`,
      canonical: `${siteUrl}/plantillas/${slug}/`,
      body,
    }),
  );
  urls.push(`${siteUrl}/plantillas/${slug}/`);
}

fs.writeFileSync(
  path.join(publicDir, 'robots.txt'),
  `User-agent: *\nAllow: /\nDisallow: /app\nDisallow: /app/\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
);
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(
  path.join(publicDir, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `  <url><loc>${escapeHtml(url)}</loc><lastmod>${today}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`,
);
console.log(`Generated ${entries.length} template SEO pages.`);
