/**
 * Post-build step: turns the single SPA shell (build/index.html) into one static HTML file per
 * route, each with its own <title>, meta description, canonical, Open Graph / Twitter tags and
 * route-level JSON-LD, plus a real 404.html.
 *
 * Why: the app is client-rendered, so without this every URL is served the same homepage HTML.
 * Crawlers that do not execute JavaScript (Bing, social-preview scrapers) and Google's first
 * pass would otherwise see the homepage title/canonical for /about, /services, etc.
 *
 * The React app is unchanged: PageSEO still updates the head on the client and replaces the
 * `__page-structured-data__` script emitted here with the page's full structured data.
 *
 * Single source of truth: src/seo/seoData.json. Fails the build (non-zero exit) on any mismatch
 * so a broken SEO head can never be deployed silently.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const buildDir = path.join(root, 'build');
const seo = require(path.join(root, 'src', 'seo', 'seoData.json'));

const fail = (msg) => {
  console.error(`\n[prerender] ERROR: ${msg}\n`);
  process.exit(1);
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- head tag helpers (tolerant of the minifier's quoting / self-closing style) -------------
const metaRe = (attr, key) =>
  new RegExp(`<meta\\b[^>]*?\\b${attr}=(?:"${escRe(key)}"|'${escRe(key)}'|${escRe(key)})(?=[\\s/>])[^>]*>`, 'i');

function setMeta(html, attr, key, value) {
  const tag = `<meta ${attr}="${key}" content="${esc(value)}">`;
  if (!metaRe(attr, key).test(html)) fail(`<meta ${attr}="${key}"> not found in build/index.html`);
  return html.replace(metaRe(attr, key), tag);
}

function removeMeta(html, attr, key) {
  if (!metaRe(attr, key).test(html)) fail(`<meta ${attr}="${key}"> not found in build/index.html`);
  return html.replace(metaRe(attr, key), '');
}

const canonicalRe =/<link\b[^>]*?\brel=(?:"canonical"|'canonical'|canonical)(?=[\s/>])[^>]*>/i;
function setCanonical(html, href) {
  if (!canonicalRe.test(html)) fail('<link rel="canonical"> not found in build/index.html');
  return html.replace(canonicalRe, href === null ? '' : `<link rel="canonical" href="${esc(href)}">`);
}

function setTitle(html, title) {
  if (!/<title>[\s\S]*?<\/title>/i.test(html)) fail('<title> not found in build/index.html');
  return html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escText(title)}</title>`);
}

function setNoscript(html, inner) {
  if (!/<noscript>[\s\S]*?<\/noscript>/i.test(html)) fail('<noscript> not found in build/index.html');
  return html.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => `<noscript>${inner}</noscript>`);
}

function addJsonLd(html, data) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const script = `<script type="application/ld+json" id="__page-structured-data__">${json}</script>`;
  if (!/<\/head>/i.test(html)) fail('</head> not found in build/index.html');
  return html.replace(/<\/head>/i, () => `${script}</head>`);
}

// ---- per-route content ---------------------------------------------------------------------
const navLinks = Object.entries(seo.pages)
  .map(([p, m]) => `<a href="${p}">${escText(m.breadcrumb)}</a>`)
  .join(' · ');

const noscriptFor = (description) =>
  `<p>${escText(seo.siteName)} — ${escText(description)}</p><p>${navLinks}</p>` +
  '<p>Enable JavaScript to view the full site.</p>';

function routeSchema(route) {
  const ctx = 'https://schema.org';
  const graph = [];
  if (route !== '/') {
    graph.push({
      '@context': ctx,
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${seo.baseUrl}/` },
        { '@type': 'ListItem', position: 2, name: seo.pages[route].breadcrumb, item: `${seo.baseUrl}${route}` },
      ],
    });
  }
  if (route === '/about') graph.push({ '@context': ctx, ...seo.entities.founder });
  return graph;
}

function renderRoute(template, route) {
  const meta = seo.pages[route];
  const url = route === '/' ? `${seo.baseUrl}/` : `${seo.baseUrl}${route}`;
  let html = template;
  html = setTitle(html, meta.title);
  html = setMeta(html, 'name', 'title', meta.title);
  html = setMeta(html, 'name', 'description', meta.description);
  html = setCanonical(html, url);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:title', meta.title);
  html = setMeta(html, 'property', 'og:description', meta.description);
  html = setMeta(html, 'name', 'twitter:url', url);
  html = setMeta(html, 'name', 'twitter:title', meta.title);
  html = setMeta(html, 'name', 'twitter:description', meta.description);
  html = setNoscript(html, noscriptFor(meta.description));
  const schema = routeSchema(route);
  if (schema.length) html = addJsonLd(html, schema.length === 1 ? schema[0] : schema);
  return html;
}

function render404(template) {
  const { title, description } = seo.notFound;
  let html = template;
  html = setTitle(html, title);
  html = setMeta(html, 'name', 'title', title);
  html = setMeta(html, 'name', 'description', description);
  html = setMeta(html, 'name', 'robots', 'noindex, follow');
  html = setCanonical(html, null);
  // The 404 shell is served for any unknown URL, so it must not claim a URL of its own.
  html = removeMeta(html, 'property', 'og:url');
  html = setMeta(html, 'property', 'og:title', title);
  html = setMeta(html, 'property', 'og:description', description);
  html = removeMeta(html, 'name', 'twitter:url');
  html = setMeta(html, 'name', 'twitter:title', title);
  html = setMeta(html, 'name', 'twitter:description', description);
  html = setNoscript(html, `<p>Page not found. ${navLinks}</p>`);
  return html;
}

// ---- consistency checks (sitemap + vercel.json must list exactly the routes in seoData) -----
function checkSitemap() {
  const file = path.join(root, 'public', 'sitemap.xml');
  const xml = fs.readFileSync(file, 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expected = Object.keys(seo.pages).map((p) => (p === '/' ? `${seo.baseUrl}/` : `${seo.baseUrl}${p}`));
  const missing = expected.filter((u) => !locs.includes(u));
  const extra = locs.filter((u) => !expected.includes(u));
  if (missing.length || extra.length) {
    fail(`public/sitemap.xml is out of sync with src/seo/seoData.json.\n  missing: ${missing.join(', ') || '-'}\n  extra: ${extra.join(', ') || '-'}`);
  }
  if (new Set(locs).size !== locs.length) fail('public/sitemap.xml contains duplicate <loc> entries');
}

function checkVercelConfig() {
  const file = path.join(root, 'vercel.json');
  if (!fs.existsSync(file)) fail('vercel.json is missing (unknown URLs would return 200 instead of 404)');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  const dests = (cfg.routes || []).map((r) => r.dest);
  for (const route of Object.keys(seo.pages)) {
    const file = route === '/' ? '/index.html' : `${route}/index.html`;
    if (!dests.includes(file)) fail(`vercel.json has no route to ${file}`);
  }
  if (!dests.includes('/404.html')) fail('vercel.json has no 404 fallback to /404.html');
}

// ---- run -----------------------------------------------------------------------------------
if (!fs.existsSync(path.join(buildDir, 'index.html'))) fail('build/index.html not found — run the React build first');
checkSitemap();
checkVercelConfig();

const template = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
const written = [];

for (const route of Object.keys(seo.pages)) {
  const html = renderRoute(template, route);
  const out = route === '/' ? path.join(buildDir, 'index.html') : path.join(buildDir, route.slice(1), 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  written.push(path.relative(root, out));
}
fs.writeFileSync(path.join(buildDir, '404.html'), render404(template));
written.push('build/404.html');

console.log(`[prerender] wrote ${written.length} files:\n  ${written.join('\n  ')}`);
