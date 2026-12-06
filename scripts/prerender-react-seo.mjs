import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const BASE_HTML_PATH = path.join(DIST, "index.html");
const SITEMAP_PATH = path.join(DIST, "sitemap.xml");
const BASE_URL = "https://www.kloudaudit.eu";

function escapeAttribute(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function upsertHeadTag(html, pattern, replacement) {
  return pattern.test(html) ? html.replace(pattern, replacement) : `${html}\n${replacement}`;
}

function verifyPageHtml(html, canonical, slug, expectedHeading) {
  if (!html.includes(`<link rel="canonical" href="${canonical}"`)) {
    throw new Error(`Missing canonical URL for SEO route: ${slug}`);
  }
  const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/);
  if (!heading) {
    throw new Error(`Missing initial page heading for SEO route: ${slug}`);
  }
  if (expectedHeading && !heading[1].includes(escapeHtml(expectedHeading))) {
    throw new Error(`Incorrect initial page heading for SEO route: ${slug}`);
  }
}

function prepareHead(html, page, description, canonical, baseUrl) {
  const title = `${page.title} | KloudAudit`;
  const image = `${baseUrl}/android-chrome-512x512.png`;
  const metadata = {
    title,
    description,
    canonical,
    image,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: page.title,
      description,
      url: canonical,
      datePublished: "2026-01-01",
      dateModified: new Date().toISOString().split("T")[0],
      author: {
        "@type": "Person",
        name: "Samuel Ayodele Adomeh",
        url: "https://www.linkedin.com/in/samuel-ayodele-adomeh",
        jobTitle: "Senior DevOps Engineer",
        worksFor: { "@type": "Organization", name: "KloudAudit", url: baseUrl },
      },
      publisher: {
        "@type": "Organization",
        name: "KloudAudit",
        url: baseUrl,
        logo: {
          "@type": "ImageObject",
          url: `${baseUrl}/android-chrome-192x192.png`,
        },
      },
      about: {
        "@type": "Thing",
        name: `${page.provider} cloud cost optimisation`,
      },
      keywords: `${page.keyword}, cloud cost optimisation, ${page.provider} costs, FinOps, DevOps`,
      breadcrumb: {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "KloudAudit", item: baseUrl },
          {
            "@type": "ListItem",
            position: 2,
            name: page.provider,
            item: `${baseUrl}/#${page.provider.toLowerCase()}`,
          },
          { "@type": "ListItem", position: 3, name: page.title, item: canonical },
        ],
      },
    },
  };

  const updated = html.replace(/<head>([\s\S]*?)<\/head>/, (_, originalHead) => {
    let head = originalHead
      .replace(/<link rel="canonical"[^>]*\/?>/g, "")
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "");

    head = upsertHeadTag(
      head,
      /<title>[\s\S]*?<\/title>/,
      `<title>${escapeAttribute(metadata.title)}</title>`,
    );
    head = upsertHeadTag(
      head,
      /<meta name="description"[^>]*\/?>/,
      `<meta name="description" content="${escapeAttribute(metadata.description)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta name="robots"[^>]*\/?>/,
      '<meta name="robots" content="index, follow" />',
    );
    head = upsertHeadTag(
      head,
      /<meta property="og:type"[^>]*\/?>/,
      '<meta property="og:type" content="article" />',
    );
    head = upsertHeadTag(
      head,
      /<meta property="og:url"[^>]*\/?>/,
      `<meta property="og:url" content="${escapeAttribute(metadata.canonical)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta property="og:title"[^>]*\/?>/,
      `<meta property="og:title" content="${escapeAttribute(metadata.title)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta property="og:description"[^>]*\/?>/,
      `<meta property="og:description" content="${escapeAttribute(metadata.description)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta property="og:image"[^>]*\/?>/,
      `<meta property="og:image" content="${escapeAttribute(metadata.image)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta name="twitter:title"[^>]*\/?>/,
      `<meta name="twitter:title" content="${escapeAttribute(metadata.title)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta name="twitter:description"[^>]*\/?>/,
      `<meta name="twitter:description" content="${escapeAttribute(metadata.description)}" />`,
    );
    head = upsertHeadTag(
      head,
      /<meta name="twitter:image"[^>]*\/?>/,
      `<meta name="twitter:image" content="${escapeAttribute(metadata.image)}" />`,
    );

    const jsonLd = JSON.stringify(metadata.structuredData).replace(/</g, "\\u003c");
    const staticTheme = `<style id="seo-prerender-theme">:root{--bg:#f3f6fa;--bg2:#fff;--bg3:#edf2f7;--border:#dce4ed;--green:#087a55;--green-dim:#e9f6f0;--green-border:#b9e2ce;--text:#162235;--text-muted:#526174;--text-dim:#3d4d61;--display:Inter,ui-sans-serif,system-ui,sans-serif;--body:Inter,ui-sans-serif,system-ui,sans-serif}html,body{background:var(--bg);color:var(--text);font-family:var(--body)}#root h1,#root h2,#root h3{color:var(--text)!important}.display{font-family:var(--display)}</style>`;
    return `<head>${head.trim()}\n${staticTheme}\n<link rel="canonical" href="${escapeAttribute(metadata.canonical)}" />\n    <script type="application/ld+json" data-seo="kloudaudit-page">${jsonLd}</script>\n</head>`;
  });

  if (updated === html) {
    throw new Error("Could not locate the document head while pre-rendering SEO pages");
  }
  return updated;
}

async function main() {
  if (!fs.existsSync(BASE_HTML_PATH) || !fs.existsSync(SITEMAP_PATH)) {
    throw new Error("Build output missing; run vite build and scripts/prerender.js first");
  }

  const sitemap = fs.readFileSync(SITEMAP_PATH, "utf8");
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const exactRedirects = new Set(
    config.redirects
      .map(redirect => redirect.source)
      .filter(source => /^\/[a-z0-9/-]+\/?$/i.test(source))
      .map(source => source.replace(/^\/|\/$/g, "")),
  );

  const vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
  });

  try {
    const { default: SEOPage, SEO_BASE_URL, SEO_PAGES, getSEODescription } =
      await vite.ssrLoadModule("/src/SEOPages.jsx");
    const baseHtml = fs.readFileSync(BASE_HTML_PATH, "utf8");
    let renderedPages = 0;
    let preservedStaticPages = 0;

    for (const page of SEO_PAGES) {
      const canonical = `${SEO_BASE_URL}/${page.slug}/`;
      if (!exactRedirects.has(page.slug) && !sitemap.includes(`<loc>${canonical}</loc>`)) {
        throw new Error(`SEO route is missing from sitemap: ${canonical}`);
      }

      const outputPath = path.resolve(DIST, page.slug, "index.html");
      if (!outputPath.startsWith(`${DIST}${path.sep}`)) {
        throw new Error(`Invalid SEO page path: ${page.slug}`);
      }

      const alreadyGenerated = fs.existsSync(outputPath);
      let html = alreadyGenerated
        ? fs.readFileSync(outputPath, "utf8")
        : baseHtml;
      if (alreadyGenerated && !/<div id="root">/.test(html)) {
        verifyPageHtml(html, canonical, page.slug);
        preservedStaticPages++;
        continue;
      }

      html = prepareHead(
        html,
        page,
        getSEODescription(page),
        canonical,
        SEO_BASE_URL,
      );

      html = html
        .replace(/<h1 class="seo-h1">[\s\S]*?<\/h1>\s*/, "")
        .replace(/<div id="lcp-overlay"[\s\S]*?<\/div>\s*/, "");

      const markup = renderToStaticMarkup(
        React.createElement(SEOPage, {
          page,
          onStartAudit: () => {},
          currency: {},
        }),
      );
      const rootPattern = /<div id="root">\s*<\/div>/;
      if (!rootPattern.test(html)) {
        throw new Error(`Could not find empty app root for SEO route: ${page.slug}`);
      }
      html = html.replace(rootPattern, `<div id="root">${markup}</div>`);
      verifyPageHtml(html, canonical, page.slug, page.title);

      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, html);
      renderedPages++;
    }

    console.log(
      `Pre-rendered page content for ${renderedPages} React SEO routes; preserved ${preservedStaticPages} existing standalone pages.`,
    );
  } finally {
    await vite.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
