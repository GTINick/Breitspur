#!/usr/bin/env node
// Breitspur static site builder.  No dependencies.
// Reads site.json, content/concepts/*.json and content/products/*.json, writes the site to dist/.
// Concept status: "live" gets a full page, "soon" shows as an unveiling teaser, "draft" is skipped.
// Files starting with "_" are templates and never built.

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const OUT = path.join(ROOT, "dist");
const site = JSON.parse(fs.readFileSync(path.join(ROOT, "site.json"), "utf8"));
const errors = [];

// ---------- helpers ----------
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const two = (n) => String(n).padStart(2, "0");
// Same slug as assets/configurator.js, so build and browser agree on image paths.
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-");
// Rendered configurator image: <path>/<center>-<lip>/<view>[-800|-240].webp
const renderSrc = (cfg, center, lip, view, size = "") => `${cfg.renders.path}/${slugify(center)}-${slugify(lip)}/${view}${size}.webp`;
const write = (rel, body) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
};
const copyDir = (from, to) => {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) {
    const a = path.join(from, f), b = path.join(to, f);
    if (fs.statSync(a).isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
};
const loadDir = (rel, need) => {
  const dir = path.join(ROOT, rel);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
    .map((f) => {
      let d;
      try { d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); }
      catch (e) { errors.push(`${rel}/${f}: invalid JSON (${e.message})`); return null; }
      for (const k of need) if (d[k] === undefined || d[k] === "") errors.push(`${rel}/${f}: missing "${k}"`);
      if (!["live", "soon", "draft"].includes(d.status)) errors.push(`${rel}/${f}: status must be live, soon or draft`);
      d._file = f;
      return d;
    })
    .filter(Boolean);
};

// House style: no em or en dashes in any copy.
const dashCheck = (label, obj) => {
  const s = JSON.stringify(obj);
  if (/[–—]/.test(s)) errors.push(`${label}: contains an em or en dash`);
};

// ---------- load + validate ----------
const concepts = loadDir("content/concepts", ["status", "number", "slug", "name", "subtitle", "base", "room", "counterfactual"])
  .filter((c) => c.status !== "draft")
  .sort((a, b) => a.number - b.number);
for (const c of concepts) {
  dashCheck(c._file, c);
  if (c.status === "live") {
    if (!c.profile || !c.profile.image) errors.push(`${c._file}: live concepts need a profile image`);
    if (!c.story || !c.story.length) errors.push(`${c._file}: live concepts need a story`);
    for (const g of [c.profile, ...(c.gallery || [])].filter(Boolean)) {
      if (!g.alt) errors.push(`${c._file}: every image needs alt text`);
      if (!fs.existsSync(path.join(ROOT, g.image))) errors.push(`${c._file}: missing file ${g.image}`);
    }
  }
}
// Products: status "live" shows in the shop, "soon" and "draft" stay hidden.
// availability decides the call to action: "interest" shows the register interest form,
// "preorder" and "available" show a button to buyUrl.
const shopCats = (site.shop.categories || []).filter((k) => k.status !== "draft");
const products = site.shop.enabled
  ? loadDir("content/products", ["status", "number", "slug", "name", "category", "availability", "tagline"])
      .filter((p) => p.status === "live")
      .sort((a, b) => a.number - b.number)
  : [];
for (const p of products) {
  dashCheck(p._file, p);
  if (!shopCats.some((k) => k.slug === p.category)) errors.push(`${p._file}: category "${p.category}" is not in site.json shop.categories`);
  if (!["interest", "preorder", "available"].includes(p.availability)) errors.push(`${p._file}: availability must be interest, preorder or available`);
  if (p.availability !== "interest" && !p.buyUrl) errors.push(`${p._file}: ${p.availability} products need a buyUrl`);
  // tileRoom: optional backdrop for the product's card in the shop grids (defaults to room)
  if (p.tileRoom && !/^#[0-9a-f]{6}$/i.test(p.tileRoom)) errors.push(`${p._file}: tileRoom must be a hex like #3F4A58`);
  if (p.configurator) {
    const cfg = p.configurator;
    if (!cfg.centers || !cfg.centers.length) errors.push(`${p._file}: configurator needs at least one center color`);
    for (const c of cfg.centers || []) if (!c.name || !/^#[0-9a-f]{6}$/i.test(c.hex || "")) errors.push(`${p._file}: center colors need a name and a hex like #B8975A`);
    for (const l of cfg.lips || []) if (!["Polished", "Matched"].includes(l)) errors.push(`${p._file}: lips can be Polished or Matched`);
    if (cfg.renders) {
      if (!cfg.renders.path || !(cfg.renders.views || []).length) errors.push(`${p._file}: configurator renders need a path and views`);
      for (const c of cfg.centers || []) for (const l of cfg.lips || ["Matched"]) for (const v of cfg.renders.views || [])
        for (const size of ["", "-800", "-240"]) {
          const f = renderSrc(cfg, c.name, l, v.key, size);
          if (!fs.existsSync(path.join(ROOT, f))) errors.push(`${p._file}: missing render ${f}`);
        }
    }
  }
  for (const g of [p.image, p.front, p.angled, p.pair, ...(p.gallery || [])].filter(Boolean)) {
    if (!g.alt) errors.push(`${p._file}: every image needs alt text`);
    if (!fs.existsSync(path.join(ROOT, g.image))) errors.push(`${p._file}: missing file ${g.image}`);
  }
  if (p.seenOn && !concepts.some((c) => c.slug === p.seenOn && c.status === "live")) errors.push(`${p._file}: seenOn "${p.seenOn}" is not a live concept`);
}
dashCheck("site.json", site);

if (errors.length) {
  console.error("Build stopped:\n  " + errors.join("\n  "));
  process.exit(1);
}

// ---------- brand ----------
// Drop the crest at assets/brand/crest.svg and it appears in the header and footer automatically.
const crestFile = path.join(ROOT, "assets", "brand", "crest.svg");
const crest = fs.existsSync(crestFile)
  ? fs.readFileSync(crestFile, "utf8").replace(/<\?xml[^>]*\?>/, "").replace(/<!DOCTYPE[^>]*>/i, "")
      .replace("<svg", '<svg class="crest" aria-hidden="true" focusable="false"')
  : "";

const live = concepts.filter((c) => c.status === "live");
const total = concepts.length;
const url = (p) => site.domain.replace(/\/$/, "") + p;

// ---------- layout ----------
const nav = [
  ...(site.shop.enabled ? [["/shop/wheels/", "Wheels", "wheels"]] : []),
  ...(site.shop.enabled && products.some((p) => p.category === "restoration") ? [["/shop/restoration/", "Restoration", "restoration"]] : []),
  ["/concepts/", "Concepts", "concepts"],
  ...(site.shop.enabled && products.some((p) => p.category === "apparel") ? [["/shop/apparel/", "Apparel", "apparel"]] : []),
  ["/studio/", "Studio", "studio"],
  ["/commission/", "Commission", "commission"],
];

const page = ({ title, description, path: p, room = "#2E2C29", active = "", body, image = "/assets/img/og.jpg", noindex = false, scripts = [] }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url(p)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url(p)}">
<meta property="og:image" content="${url(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${esc(room)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ""}<link rel="preload" href="/assets/fonts/bodoni-moda.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/archivo-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/styles.css">
<link rel="icon" href="/assets/brand/favicon.svg" type="image/svg+xml">
</head>
<body style="--room: ${esc(room)}">
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
  <a class="brand" href="/" aria-label="${esc(site.name)} home">${crest}<span class="brand-word">BREITSPUR</span></a>
  <nav aria-label="Main">
    <ul>${nav.map(([h, l, k]) => `<li><a href="${h}"${k === "commission" ? ' class="nav-cta"' : ""}${k === active ? ' aria-current="page"' : ""}>${l}</a></li>`).join("")}</ul>
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="foot-brand">${crest}<span>${esc(site.name.toUpperCase())}</span></div>
  <div class="foot-tag-col"><p class="foot-tag">${esc(site.tagline)}</p><p class="foot-place">${esc(site.location.toUpperCase())}</p></div>
  <nav class="foot-nav" aria-label="Footer">
    <ul>${nav.map(([h, l]) => `<li><a href="${h}">${l.toUpperCase()}</a></li>`).join("")}</ul>
    <ul>
      ${site.email ? `<li><a href="mailto:${esc(site.email)}">${esc(site.email.toUpperCase())}</a></li>` : ""}
      ${site.social.instagram ? `<li><a href="${esc(site.social.instagram)}" rel="me">INSTAGRAM</a></li>` : ""}
      <li><a href="/privacy/">PRIVACY</a></li>
    </ul>
  </nav>
  <form class="foot-signup" name="shop-updates" method="POST" action="/shop/thanks/" data-netlify="true" netlify-honeypot="company">
    <input type="hidden" name="form-name" value="shop-updates">
    <input type="hidden" name="subject" value="Footer signup (%{submissionId})">
    <input type="hidden" name="interests[]" value="Everything">
    <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
    <label for="foot-email" class="label">HEAR FIRST</label>
    <div class="foot-signup-row"><input id="foot-email" name="email" type="email" autocomplete="email" placeholder="Your email" required><button class="btn btn-light" type="submit">Join</button></div>
    <p class="foot-signup-note">New concepts, wheels and drops.  A few emails a year.</p>
  </form>
</footer>
${scripts.map((src) => `<script src="${src}" defer></script>`).join("\n")}
</body>
</html>
`;

// ---------- components ----------
const paras = (text) => text.split(/\n+/).map((t) => `<p>${esc(t)}</p>`).join("");
const bigName = (c, tag = "h2") => {
  const [word, ...rest] = c.name.split(" ");
  return `<${tag} class="room-name">${esc(word)}<br>${esc(rest.join(" "))}</${tag}>`;
};
const plateImg = (img, eager) => `<figure class="plate" style="--ar: ${(img.width / img.height).toFixed(3)}">
  <img src="${img.image}" srcset="${img.small} 1200w, ${img.image} ${img.width}w" sizes="(min-width: 861px) min(92vw, 2080px), 100vw" width="${img.width}" height="${img.height}" alt="${esc(img.alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">
  ${img.shadow === false ? "" : '<div class="plate-shadow" aria-hidden="true"></div>'}
</figure>`;

const room = (c, i, { first = false, linked = true } = {}) => {
  const isLive = c.status === "live";
  const href = `/concepts/${c.slug}/`;
  return `<section class="room${first ? " room-first" : ""}" style="--room: ${esc(c.room)}" aria-labelledby="room-${c.slug}">
  <div class="room-head">
    ${bigName(c, first ? "h1" : "h2").replace('class="room-name"', `class="room-name" id="room-${c.slug}"`)}
    <div class="room-meta">
      <p class="room-lede">${esc(c.counterfactual)}</p>
      <ul class="labels">
        <li>${esc(c.base.toUpperCase())}</li>
        <li>${esc(c.subtitle.toUpperCase())}</li>
        <li>PLATE ${two(c.number)} OF ${two(total)}</li>
      </ul>
    </div>
  </div>
  ${isLive && c.profile ? plateImg(c.profile, first) : `<div class="unveil" role="img" aria-label="${esc(c.name)} is in the studio">
    <span class="unveil-word">Unveiling soon</span>
  </div>`}
  ${isLive && linked ? (() => {
    const w = site.shop.enabled ? products.find((p) => p.category === "wheels" && p.seenOn === c.slug && p.seenRole !== "alternate") : null;
    return `${w ? `<p class="room-wheel">${w.seenOnImage === false ? "Debuted with" : "Wears"} <a class="text-link" href="${productHref(w)}">${esc(w.name)}</a>, made to order for your car</p>` : ""}<p class="room-cta"><a class="btn btn-light" href="${href}">View ${esc(c.name)}</a></p>`;
  })() : ""}
</section>`;
};

// The way on from a page that ends: a short row of next steps.
const nextLinks = (items) => `<nav class="next-links" aria-label="Keep exploring">${items.map(([h, l, primary]) => primary ? `<a class="btn btn-light" href="${h}">${esc(l)}</a>` : `<a class="text-link" href="${h}">${esc(l)}</a>`).join("")}</nav>`;

const form = (id) => `<form class="inquiry" name="inquiry" method="POST" action="/inquire/thanks/" data-netlify="true" netlify-honeypot="company">
  <input type="hidden" name="form-name" value="inquiry">
  <input type="hidden" name="subject" value="New Breitspur inquiry (%{submissionId})">
  <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <div class="field"><label for="${id}-name">Name</label><input id="${id}-name" name="name" type="text" autocomplete="name" required></div>
  <div class="field"><label for="${id}-email">Email</label><input id="${id}-email" name="email" type="email" autocomplete="email" required></div>
  <div class="field"><label for="${id}-type">Looking for</label>
    <select id="${id}-type" name="type">
      ${site.services.map((s) => `<option>${esc(s.title)}</option>`).join("")}
      <option>Something else</option>
    </select>
  </div>
  <div class="field"><label for="${id}-car">The car</label><input id="${id}-car" name="car" type="text" placeholder="Year, make, model"></div>
  <div class="field field-wide"><label for="${id}-message">What should it have been</label><textarea id="${id}-message" name="message" rows="4" required></textarea></div>
  <p class="field-wide"><button class="btn btn-solid" type="submit">Send inquiry</button></p>
</form>`;

const services = () => `<div class="services">
  ${site.services.map((s) => `<article class="service" id="${s.slug}">
    <h3>${esc(s.title)}</h3>
    ${s.price || s.time ? `<p class="service-terms">${s.price ? `<span>${esc(s.price)}</span>` : ""}${s.time ? `<span>${esc(s.time)}</span>` : ""}</p>` : ""}
    <p>${esc(s.body)}</p>
    ${s.details && s.details.length ? `<ul class="ticks">${s.details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
  </article>`).join("")}
</div>`;

const index = () => `<section class="index" aria-labelledby="collection">
  <h2 class="label" id="collection">THE COLLECTION</h2>
  <ol>
    ${concepts.map((c) => `<li>
      <span class="index-num">${two(c.number)}</span>
      ${c.status === "live" ? `<a class="index-name" href="/concepts/${c.slug}/">${esc(c.name)}</a>` : `<span class="index-name index-soon">${esc(c.name)}</span>`}
      <span class="index-sub">${esc(c.subtitle.toUpperCase())}</span>
      <span class="index-state">${c.status === "live" ? esc(c.base.toUpperCase()) : "UNVEILING SOON"}</span>
    </li>`).join("")}
  </ol>
</section>`;

// ---------- shop components ----------
const catOf = (p) => shopCats.find((k) => k.slug === p.category);
const productHref = (p) => `/shop/${p.category}/${p.slug}/`;
const AVAIL = { interest: "Taking inquiries", preorder: "Pre-order open", available: "Available" };
// "Coming soon" badge on anything not yet for sale.  A product can set its own "badge" text, or "badge": "" to hide it.
const badgeText = (p) => (p.badge !== undefined ? p.badge : p.availability === "interest" ? "Coming soon" : "");
const badge = (p, cls = "") => (badgeText(p) ? `<span class="badge${cls ? " " + cls : ""}">${esc(badgeText(p))}</span>` : "");

const wheelArt = (p, { eager = false, big = false } = {}) => p.image
  ? `<img src="${p.image.small || p.image.image}" srcset="${p.image.small ? `${p.image.small} 1000w, ` : ""}${p.image.image} ${p.image.width}w" sizes="${big ? "(min-width: 860px) 560px, 80vw" : "(min-width: 860px) 30vw, 80vw"}" width="${p.image.width}" height="${p.image.height}" alt="${esc(p.image.alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`
  : pendingArt(p);
// A wheel without studio renders yet: its code on the room color, no stand in drawing.
const pendingArt = (p) => `<div class="wheel-pending" role="img" aria-label="${esc(p.name)}, renders in progress"><span class="pending-code" aria-hidden="true">${esc((p.code || two(p.number)).toUpperCase())}</span><span class="pending-note" aria-hidden="true">Renders in progress</span></div>`;

const productCard = (p) => `<article class="product-card">
  <a href="${productHref(p)}" class="product-link" aria-label="${esc(p.name)}, ${esc(p.tagline)}">
    <div class="product-tile${p.category === "wheels" ? "" : " product-tile-photo"}" style="--room: ${esc(p.tileRoom || p.room || "#2E2C29")}">${badge(p, "badge-tile")}${wheelArt(p)}</div>
    <div class="product-info">
      <p class="product-code">${esc((p.code || two(p.number)).toUpperCase())}</p>
      <h3 class="product-name">${esc(p.name)}</h3>
      <p class="product-tag">${esc(p.tagline)}</p>
      <ul class="product-facts">
        ${p.construction ? `<li>${esc(p.construction.toUpperCase())}</li>` : ""}
        ${p.category === "wheels" ? `<li>MADE TO ORDER</li>` : p.sizes && p.sizes.length ? `<li>${esc(p.sizes.join(" / ").toUpperCase())}</li>` : ""}
        ${p.price ? `<li>${esc(p.price.toUpperCase())}</li>` : ""}
      </ul>
    </div>
  </a>
</article>`;

// A restoration part, given the full width: one large photo, then the pitch.
const partFeature = (p, { title = p.name, body = p.lede, cta = `Reserve yours`, id = `part-${p.slug}` } = {}) => `<section class="part-feature" aria-labelledby="${id}">
  <a class="part-photo" href="${productHref(p)}" tabindex="-1" aria-hidden="true"><img src="${(p.pair || p.gallery[0]).small}" srcset="${(p.pair || p.gallery[0]).small} 1000w, ${(p.pair || p.gallery[0]).image} ${(p.pair || p.gallery[0]).width}w" sizes="90vw" width="${(p.pair || p.gallery[0]).width}" height="${(p.pair || p.gallery[0]).height}" alt="" loading="lazy" decoding="async"></a>
  <div class="part-text">
    <div><p class="product-code">${esc(p.code)}${badge(p, "badge-inline")}</p><h2 class="serif-xl" id="${id}">${esc(title)}</h2></div>
    <div><p class="body-lg muted">${esc(body)}</p><p class="ask-links"><a class="btn btn-light" href="${productHref(p)}">${esc(cta)}</a>${p.price ? `<span class="product-price">${esc(p.price)}</span>` : ""}</p></div>
  </div>
</section>`;

const partRequestForm = () => `<form class="inquiry" name="part-request" method="POST" action="/shop/thanks/" data-netlify="true" netlify-honeypot="company">
  <input type="hidden" name="form-name" value="part-request">
  <input type="hidden" name="subject" value="Part request (%{submissionId})">
  <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <div class="field"><label for="pr-email">Email</label><input id="pr-email" name="email" type="email" autocomplete="email" required></div>
  <div class="field"><label for="pr-car">Your car</label><input id="pr-car" name="car" type="text" placeholder="Year, make, model" required></div>
  <div class="field field-wide"><label for="pr-part">The part</label><textarea id="pr-part" name="part" rows="3" placeholder="What it is, and what is wrong with the one you have" required></textarea></div>
  <p class="field-wide"><button class="btn btn-solid" type="submit">Request the part</button></p>
  <p class="form-fine field-wide">We will only email you about this part.  Unsubscribe any time.  <a href="/privacy/">Privacy</a></p>
</form>`;

// Fills the last slot of a product row, so two wheels in a three column grid do not leave a hole.
const nextCard = (href, linkText) => `<article class="product-card product-next">
  <a href="${href}" class="product-link">
    <div class="product-tile product-tile-next"><span class="next-mark" aria-hidden="true">W${two(products.length + 1)}</span></div>
    <div class="product-info">
      <p class="product-code">NEXT</p>
      <h3 class="product-name">In the studio</h3>
      <p class="product-tag">${esc(linkText)}</p>
    </div>
  </a>
</article>`;
const productRow = (items, href, linkText) => `<div class="product-grid">${items.map(productCard).join("")}${items.length % 3 && items.every((p) => p.category === "wheels") ? nextCard(href, linkText) : ""}</div>`;

// A set of four, from the per wheel price: "From $2,125 per wheel" gives "$8,500".
const setOf4 = (p) => { const m = /\$([\d,]+)/.exec(p.price || ""); return m ? "$" + (Number(m[1].replace(/,/g, "")) * 4).toLocaleString("en-US") : ""; };
const setPrice = (p, t) => (setOf4(p) ? t.replace("{price}", setOf4(p)) : t.replace(/, from \{price\} for a set of four/, ""));
// Short collapsed rows under the Inquire button: sizes, pricing, ordering, shipping.
const heroDetails = (p) => {
  const d = site.shop.heroDetails || [];
  const range = (p.fitment && p.fitment.range) || "";
  return d.length ? `<div class="hero-details">${d.map((x) => `<details><summary>${esc(x.title)}</summary><p>${esc(setPrice(p, range ? x.body.replace("{range}", range) : x.body.replace("Most cars run {range}.  ", "")))}</p></details>`).join("")}</div>` : "";
};

// Common questions, as native disclosure rows.
const faqSection = () => {
  const q = site.shop.faq || [];
  return q.length ? `<section class="paper faq" aria-labelledby="faq">
  <h2 class="label" id="faq">QUESTIONS</h2>
  <div class="faq-list">${q.map((x) => `<details><summary><span>${esc(x.q)}</span></summary><p>${esc(x.a)}</p></details>`).join("")}</div>
</section>` : "";
};

// Rendered configurator: the front view of the wheel, cut out on the room
// color, in the chosen center color and lip.  The other angles, shot in the
// studio, sit in wheelGallery below the hero.  assets/configurator.js swaps
// every image when the choice changes.
const cfgStart = (p) => {
  const cfg = p.configurator, def = cfg.default || {};
  return {
    c0: (cfg.centers.find((c) => c.name === def.center) || cfg.centers[0]).name,
    l0: def.lip || (cfg.lips || ["Matched"])[0],
  };
};
const renderAlt = (p, center, lip, label) => `${p.name} in ${center} with a ${lip === "Matched" ? "color matched" : lip.toLowerCase()} lip, ${label.toLowerCase()} view`;
const renderImg = (p, view, sizes, extra) => {
  const cfg = p.configurator, { c0, l0 } = cfgStart(p);
  return `<img class="${extra.cls}" src="${renderSrc(cfg, c0, l0, view.key, "-800")}" srcset="${renderSrc(cfg, c0, l0, view.key, "-800")} 800w, ${renderSrc(cfg, c0, l0, view.key)} 1600w" sizes="${sizes}" width="1600" height="1600" alt="${esc(renderAlt(p, c0, l0, view.label))}" data-view="${esc(view.key)}" data-label="${esc(view.label)}"${extra.eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
};
// One hash over every render of a wheel: configurator.js adds it as ?v= to the images it swaps in,
// so a re-render shows up despite the year-long asset cache (the build versions links in the HTML itself).
const rendersVersion = (dir) => {
  const h = require("crypto").createHash("md5");
  const walkR = (d) => fs.readdirSync(d).sort().flatMap((f) => { const a = path.join(d, f); return fs.statSync(a).isDirectory() ? walkR(a) : [a]; });
  const root = path.join(ROOT, dir.replace(/^\//, ""));
  if (fs.existsSync(root)) for (const f of walkR(root)) h.update(f.slice(root.length)).update(fs.readFileSync(f));
  return h.digest("hex").slice(0, 10);
};
const wheelPhoto = (p) => `<div class="wheel-photo" data-renders="${esc(p.configurator.renders.path)}" data-v="${rendersVersion(p.configurator.renders.path)}" data-name="${esc(p.name)}">
  ${renderImg(p, p.configurator.renders.views[0], "(min-width: 860px) 560px, 90vw", { cls: "wheel-photo-main", eager: true })}
</div>`;
const wheelGallery = (p, room) => `<section class="wheel-gallery" style="--room: ${esc(room)}" aria-label="${esc(p.name)} from every angle">
  <div class="wheel-gallery-grid">
    ${p.configurator.renders.views.slice(1).map((v) => `<figure>${renderImg(p, v, "(min-width: 860px) 46vw, 92vw", { cls: "wheel-angle" })}</figure>`).join("\n    ")}
  </div>
</section>`;

// Reserve page: for a product sold on one screen.  Front view, price and a one field form first, then
// every readout laid out in the open.  Used when a product has a "reserve" block.
const reserveForm = (p, id) => `<form class="reserve-form" name="reservation" method="POST" action="/shop/reserved/" data-netlify="true" netlify-honeypot="company" data-reserve>
  <input type="hidden" name="form-name" value="reservation">
  <input type="hidden" name="subject" value="Reservation: ${esc(p.name)} (%{submissionId})">
  <input type="hidden" name="product" value="${esc(p.name)}">
  <input type="hidden" name="price-shown" value="${esc(p.price)}">
  <input type="hidden" name="placement" value="${esc(id)}">
  <input type="hidden" name="look-viewed" value="not switched" data-look-field>
  <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <label class="sr" for="${id}-email">Email</label>
  <div class="reserve-row"><input id="${id}-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="Your email" required><button class="btn btn-solid" type="submit">${esc(p.reserve.button)}</button></div>
</form>`;
const reservePage = (p, room) => {
  const r = p.reserve, d = p.display, [x, y, w, h] = d.crop, cat = catOf(p);
  const pic = (g, sizes, eager) => `<img src="${g.small}" srcset="${g.small} ${g === p.front ? 820 : 1000}w, ${g.image} ${g.width}w" sizes="${sizes}" width="${g.width}" height="${g.height}" alt="${esc(g.alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
  return `<section class="room room-first buy" style="--room: ${esc(room)}" aria-labelledby="product-name" data-buy>
  <div class="buy-art">
    <div class="buy-photo">${pic(p.front, "(min-width: 860px) 46vw, 80vw", true)}
      <img class="buy-screen" src="${d.path}modern-time.webp" alt="" data-screen style="left: ${x}%; top: ${y}%; width: ${w}%; height: ${h}%">
      <button class="buy-date" type="button" tabindex="-1" aria-hidden="true" data-look style="${d.dateButton}"></button>
    </div>
    <p class="buy-look">${esc(r.both)}  <button type="button" data-look data-look-label="${esc(r.bothBack)}">${esc(r.bothShow)}</button></p>
  </div>
  <div class="buy-text">
    <p class="product-code"><a href="/shop/${cat.slug}/">${esc(cat.title.toUpperCase())}</a>${badge(p, "badge-inline")}</p>
    <h1 class="buy-name" id="product-name">${esc(p.name)}</h1>
    <p class="buy-price">${esc(p.price)}</p>
    <p class="buy-blurb">${esc(p.lede)}</p>
    <dl class="buy-compare">${r.compare.map((c) => `<div><dt>${esc(c.label)}</dt><dd>${esc(c.value)}</dd></div>`).join("")}</dl>
    ${reserveForm(p, "top")}
    <ul class="buy-reassure">${r.reassure.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
  </div>
</section>

<section class="readouts" style="--room: ${esc(room)}" aria-label="What the clock does">
  ${[["kept", false], ["added", true]].map(([k, isNew]) => `<div class="readouts-group readouts-${k}">
  <div class="readouts-head"><h2 class="serif-xl">${esc(r[k].title)}</h2><p class="body-lg muted">${esc(r[k].lead)}</p></div>
  <ul>${d.functions.filter((f) => !!f.new === isNew).map((f) => `<li>
    <img src="${d.path}${f.image || `orig-${f.key}.webp`}" width="795" height="265" alt="The clock showing ${esc(f.name.toLowerCase())}" loading="lazy" decoding="async">
    <h3>${esc(f.name)}</h3><p>${esc(f.body)}</p></li>`).join("")}</ul>
  </div>`).join("")}
</section>

<section class="paper why" aria-labelledby="why">
  <h2 class="serif-lead" id="why">${esc(r.why.title)}</h2>
  <ul>${r.why.items.map((i) => `<li><h3>${esc(i.title)}</h3><p>${esc(i.body)}</p></li>`).join("")}</ul>
</section>

<section class="looks" aria-labelledby="looks">
  <figure>${pic(p.pair, "90vw")}</figure>
  <div class="looks-text"><h2 class="serif-xl" id="looks">${esc(r.looks.title)}</h2><p class="body-lg muted">${esc(r.looks.body)}</p></div>
</section>

<section class="shots" aria-label="${esc(p.name)} photos">${p.gallery.map((g, i) => `<figure>${pic(g, i < 2 ? "(min-width: 860px) 45vw, 92vw" : "(min-width: 860px) 30vw, 92vw")}</figure>`).join("")}</section>

<section class="paper concept-story" aria-labelledby="details">
  <h2 class="label" id="details">THE DETAILS</h2>
  <dl class="specs specs-first">${p.specs.map((s) => `<div><dt>${esc(s.label.toUpperCase())}</dt><dd>${esc(s.value)}</dd></div>`).join("")}</dl>
  <div class="faq-list buy-faq">${r.faq.map((q) => `<div><h3>${esc(q.q)}</h3><p>${esc(q.a)}</p></div>`).join("")}</div>
  ${p.specsNote ? `<p class="concept-note buy-note">${esc(p.specsNote)}</p>` : ""}
</section>

<section class="ask buy-last" aria-labelledby="ask">
  <h2 class="serif-xl" id="ask">Put one in your dash.</h2>
  <div><p class="buy-price">${esc(p.price)}</p>${reserveForm(p, "bottom")}<ul class="buy-reassure">${r.reassure.map((t) => `<li>${esc(t)}</li>`).join("")}</ul><p class="form-fine">We email you about the ${esc(p.name)} only.  <a href="/privacy/">Privacy</a></p></div>
</section>
<div class="buy-bar" data-bar hidden><span class="buy-bar-name">${esc(p.name)}</span><span class="buy-bar-price">${esc(p.price)}</span><a class="btn btn-solid" href="#product-name" data-jump>${esc(p.reserve.button)}</a></div>`;
};

// Center color and lip choices, shown in the product hero beside the live preview.
const cfgControls = (p) => {
  const cfg = p.configurator;
  if (!cfg || !cfg.centers || !cfg.centers.length) return "";
  const def = cfg.default || {};
  const c0 = def.center || cfg.centers[0].name, l0 = def.lip || (cfg.lips || [])[0];
  return `<div class="cfg-panel">
      <fieldset class="cfg-group">
        <legend>Center <span data-center-name>${esc(c0)}</span></legend>
        <div class="swatches">${cfg.centers.map((c) => `<label class="swatch" title="${esc(c.name)}"><input type="radio" name="cfg-center" value="${esc(c.name)}" data-hex="${esc(c.hex)}" data-finish="${esc(c.finish || "")}"${c.name === c0 ? " checked" : ""}><span style="--swatch: ${esc(c.hex)}"></span><span class="sr">${esc(c.name)}</span></label>`).join("")}</div>
        ${cfg.custom ? `<p class="cfg-note">Want another color?  <a href="#interest" data-pick-custom>Ask for a custom color</a></p>` : ""}
        ${cfg.centers.some((c) => c.finish) ? `<p class="cfg-note" data-center-note>${esc((cfg.centers.find((c) => c.name === c0) || {}).finish || "")}</p>` : ""}
      </fieldset>
      ${cfg.lips && cfg.lips.length === 1 ? `<p class="cfg-group cfg-fixed"><span class="cfg-fixed-label">Lip</span> <span data-lip-name>${esc(l0 === "Matched" ? "Color matched" : l0)}</span><input type="radio" name="cfg-lip" value="${esc(l0)}" checked hidden></p>` : ""}
      ${cfg.lips && cfg.lips.length > 1 ? `<fieldset class="cfg-group">
        <legend>Lip <span data-lip-name>${esc(l0 === "Matched" ? "Color matched" : l0)}</span></legend>
        <div class="segments">${cfg.lips.map((l) => `<label class="segment"><input type="radio" name="cfg-lip" value="${esc(l)}"${l === l0 ? " checked" : ""}><span>${esc(l === "Matched" ? "Color matched" : l)}</span></label>`).join("")}</div>
      </fieldset>` : ""}
    </div>`;
};

const options = (list, extra) => [...list, ...(extra ? [extra] : [])].map((o) => `<option>${esc(o)}</option>`).join("");

// One Netlify form for every product, so all interest lands in one list you can export as CSV.
const interestForm = (p) => p.category === "apparel" ? apparelForm(p) : `<form class="inquiry" name="product-interest" method="POST" action="/shop/thanks/" data-netlify="true" netlify-honeypot="company">
  <input type="hidden" name="form-name" value="product-interest">
  <input type="hidden" name="subject" value="Interest: ${esc(p.name)} (%{submissionId})">
  <input type="hidden" name="product" value="${esc(p.name)}">
  <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <div class="field"><label for="pi-name">Name</label><input id="pi-name" name="name" type="text" autocomplete="name" required></div>
  <div class="field"><label for="pi-email">Email</label><input id="pi-email" name="email" type="email" autocomplete="email" required></div>
  <div class="field field-wide"><label for="pi-car">Your car${p.category === "wheels" ? "" : ' <span class="opt">(optional)</span>'}</label><input id="pi-car" name="car" type="text" placeholder="Year, make, model"${p.category === "wheels" ? " required" : ""}></div>
  ${p.sizes && p.sizes.length ? `<div class="field"><label for="pi-size">${p.category === "wheels" ? "Diameter" : "Size"}</label><select id="pi-size" name="size">${options(p.category === "wheels" ? [...p.sizes, "Another size"] : p.sizes, "Not sure yet")}</select></div>` : ""}
  ${(() => {
    // Every product posts the same fields (center, lip), so the Netlify list stays one clean table.
    const cfg = p.configurator;
    const centers = cfg ? cfg.centers.map((c) => c.name) : p.finishes || [];
    const def = cfg && cfg.default ? cfg.default : {};
    const sel = (list, pick, extra) => [...list, extra].map((o) => `<option${o === pick ? " selected" : ""}>${esc(o)}</option>`).join("");
    const list = cfg && cfg.custom ? [...centers, "Custom color"] : centers;
    return `${centers.length ? `<div class="field"><label for="pi-center">${cfg ? "Center color" : p.category === "apparel" ? "Color" : "Finish"}</label><select id="pi-center" name="center">${sel(list, def.center, "No preference")}</select></div>${cfg && cfg.custom ? `<div class="field field-wide" data-custom-field hidden><label for="pi-custom">Your custom color</label><input id="pi-custom" name="custom-color" type="text" placeholder="Paint code, or describe it"></div>` : ""}` : '<input type="hidden" name="center" value="">'}
  ${cfg && cfg.lips && cfg.lips.length === 1 ? `<input type="hidden" name="lip" value="${esc(cfg.lips[0])}">` : ""}
  ${cfg && cfg.lips && cfg.lips.length > 1 ? `<div class="field"><label for="pi-lip">Lip</label><select id="pi-lip" name="lip">${sel(cfg.lips, def.lip, "No preference")}</select></div>` : cfg && cfg.lips && cfg.lips.length === 1 ? "" : '<input type="hidden" name="lip" value="">'}`;
  })()}
  <div class="field field-wide"><label for="pi-notes">Anything else</label><textarea id="pi-notes" name="notes" rows="3" placeholder="${p.category === "wheels" ? "Sizes you have in mind, your brakes, anything we should know" : "Anything we should know"}"></textarea></div>
  <label class="check field-wide"><input type="checkbox" name="studio-news" value="yes"> Also send occasional studio news, like new concepts and new products.</label>
  <p class="field-wide"><button class="btn btn-solid" type="submit">${p.category === "wheels" ? "Inquire" : "Notify me"}</button></p>
  <p class="form-fine field-wide">We will only email you about ${esc(p.name)}: progress, pricing and when orders open.  Unsubscribe any time.  <a href="/privacy/">Privacy</a></p>
</form>`;

// Apparel: just what we need to hold a size for someone.  Same Netlify form, so every signup lands in one list.
const apparelForm = (p) => `<form class="inquiry" name="product-interest" method="POST" action="/shop/thanks/" data-netlify="true" netlify-honeypot="company">
  <input type="hidden" name="form-name" value="product-interest">
  <input type="hidden" name="subject" value="Interest: ${esc(p.name)} (%{submissionId})">
  <input type="hidden" name="product" value="${esc(p.name)}">
  <input type="hidden" name="center" value="${esc((p.finishes || [])[0] || "")}">
  <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <div class="field"><label for="pi-email">Email</label><input id="pi-email" name="email" type="email" autocomplete="email" required></div>
  ${p.sizes && p.sizes.length ? `<div class="field"><label for="pi-size">Size</label><select id="pi-size" name="size" required><option value="" selected disabled>Choose a size</option>${options(p.sizes)}</select></div>` : ""}
  <p class="field-wide"><button class="btn btn-solid" type="submit">Notify me</button></p>
  <p class="form-fine field-wide">We will email you when the ${esc(p.name)} is ready to order.  Unsubscribe any time.  <a href="/privacy/">Privacy</a></p>
</form>`;

const notifyForm = (id = "su") => `<form class="inquiry" name="shop-updates" method="POST" action="/shop/thanks/" data-netlify="true" netlify-honeypot="company">
  <input type="hidden" name="form-name" value="shop-updates">
  <input type="hidden" name="subject" value="Shop updates signup (%{submissionId})">
  <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <div class="field"><label for="${id}-name">Name <span class="opt">(optional)</span></label><input id="${id}-name" name="name" type="text" autocomplete="name"></div>
  <div class="field"><label for="${id}-email">Email</label><input id="${id}-email" name="email" type="email" autocomplete="email" required></div>
  <div class="field field-wide"><label for="${id}-car">Your car <span class="opt">(optional)</span></label><input id="${id}-car" name="car" type="text" placeholder="Year, make, model"></div>
  <fieldset class="field-wide checks"><legend>Interested in</legend>
    ${(site.shop.categories || []).filter((k) => k.status !== "draft").map((k) => `<label class="check"><input type="checkbox" name="interests[]" value="${esc(k.title)}"> ${esc(k.title)}</label>`).join("")}
    <label class="check"><input type="checkbox" name="interests[]" value="New concepts"> New concepts</label>
  </fieldset>
  <p class="field-wide"><button class="btn btn-solid" type="submit">Keep me posted</button></p>
  <p class="form-fine field-wide">A few emails a year, only about what you ticked.  Unsubscribe any time.  <a href="/privacy/">Privacy</a></p>
</form>`;

// ---------- pages ----------
copyDir(path.join(ROOT, "assets"), path.join(OUT, "assets"));
const firstRoom = concepts[0] ? concepts[0].room : "#2E2C29";

// Home
write("index.html", page({
  title: `${site.name}: ${site.tagline}`,
  description: site.description,
  path: "/",
  room: firstRoom,
  body: `${site.home.oneLiner ? `<p class="home-oneliner">${esc(site.home.oneLiner)}</p>` : ""}<div id="concepts">${concepts.map((c, i) => room(c, i, { first: i === 0 })).join("\n")}</div>

${(() => {
  const wheels = products.filter((p) => p.category === "wheels");
  if (!wheels.length) return "";
  const k = shopCats.find((c) => c.slug === "wheels");
  return `<section class="shop-cat home-shop" aria-labelledby="home-wheels">
  <div class="shop-cat-head">
    <h2 class="serif-xl" id="home-wheels">The wheels from these cars.</h2>
    <div class="shop-cat-intro">
      <p class="body-lg muted">${esc(k.body || "")}</p>
      <p><a class="btn btn-light" href="/shop/wheels/">Explore the wheels</a></p>
    </div>
  </div>
  ${productRow(wheels.slice(0, 3), "#signup", "More wheels are in development.  Leave your car and hear first.")}
</section>`;
})()}

${(() => {
  const part = products.find((p) => p.category === "restoration"), h = site.home.restoration;
  return part && h ? partFeature(part, { ...h, id: "home-restoration" }) : "";
})()}

<section class="paper manifesto" aria-labelledby="mission">
  <h2 class="label" id="mission">THE STUDIO</h2>
  <div class="manifesto-body">
    <p class="serif-lead">${esc((site.home && site.home.intro) || site.manifesto.lead)}</p>
    <p class="body-lg">${esc(site.manifesto.body)}</p>
    <figure class="founder">
      <blockquote><p>${esc(site.founder.quote)}</p></blockquote>
      <figcaption>${esc(site.founder.name)}, ${esc(site.founder.role)}</figcaption>
    </figure>
    <p class="manifesto-link"><a class="text-link" href="/studio/">The story behind the studio</a></p>
  </div>
</section>

<section class="ask ask-cta home-pitch" aria-labelledby="pitch">
  <h2 class="serif-xl" id="pitch">${esc(site.home.pitch.title)}</h2>
  <div>
    <p class="body-lg muted">${esc(site.home.pitch.body)}</p>
    <p class="ask-links"><a class="btn btn-light" href="/commission/">${esc(site.home.pitch.cta)}</a></p>
  </div>
</section>

<section class="paper home-signup" id="signup" aria-labelledby="signup-title">
  <div class="signup-head">
    <h2 class="serif-xl" id="signup-title">${esc(site.home.signup.title)}</h2>
    <p class="body-lg">${esc(site.home.signup.body)}</p>
  </div>
  ${notifyForm("hs")}
</section>`,
}));

// Concepts index: every car, each with its wheel.
write("concepts/index.html", page({
  title: `Concepts | ${site.name}`,
  description: "The concept cars from Breitspur, each with the wheel it debuted.",
  path: "/concepts/",
  room: firstRoom,
  active: "concepts",
  body: `<section class="room room-first page-hero" style="--room: ${esc(firstRoom)}">
  <h1 class="room-name">Concepts</h1>
  <p class="room-lede">${esc(site.manifesto.lead)}</p>
</section>
<section class="concept-index" aria-label="The concepts">
  ${live.map((c) => {
    const w = site.shop.enabled ? products.find((p) => p.category === "wheels" && p.seenOn === c.slug && p.seenRole !== "alternate") : null;
    const img = c.profile;
    return `<article class="concept-card">
    <a class="concept-card-art" href="/concepts/${c.slug}/" style="--room: ${esc(c.room)}" aria-label="${esc(c.name)}, ${esc(c.subtitle)}">${img ? `<img src="${img.small}" srcset="${img.small} 1200w, ${img.image} ${img.width}w" sizes="(min-width: 861px) 46vw, 92vw" width="${img.width}" height="${img.height}" alt="${esc(img.alt)}" loading="lazy" decoding="async">` : ""}</a>
    <p class="product-code">PLATE ${two(c.number)}</p>
    <h2 class="product-name"><a href="/concepts/${c.slug}/">${esc(c.name)}</a></h2>
    <p class="product-tag">${esc(c.subtitle)}</p>
    ${w ? `<p class="concept-card-wheel">${w.seenOnImage === false ? "Debuted with" : "Wears"} <a class="text-link" href="${productHref(w)}">${esc(w.name)}</a></p>` : ""}
  </article>`;
  }).join("")}
</section>
${nextLinks([["/commission/", "Commission a concept", true], ["/shop/wheels/", "Explore the wheels"]])}`,
}));

// Concept pages
live.forEach((c, i) => {
  const next = live[(i + 1) % live.length];
  write(`concepts/${c.slug}/index.html`, page({
    title: `${c.name}: ${c.subtitle} | ${site.name}`,
    description: `${c.counterfactual}  ${c.summary || ""}`.trim(),
    path: `/concepts/${c.slug}/`,
    room: c.room,
    active: "concepts",
    body: `${room(c, i, { first: true, linked: false })}

<section class="paper concept-story" aria-labelledby="story">
  <h2 class="label" id="story">THE STORY</h2>
  <div class="story-body">
    <p class="serif-lead">${esc(c.summary || c.counterfactual)}</p>
    ${(c.story || []).map((t) => `<p class="body-lg">${esc(t)}</p>`).join("")}
  </div>
  <dl class="specs">
    ${(c.specs || []).map((s) => `<div><dt>${esc(s.label.toUpperCase())}</dt><dd>${esc(s.value)}</dd></div>`).join("")}
  </dl>
  ${c.note ? `<p class="concept-note">${esc(c.note)}</p>` : ""}
</section>

${(() => {
  // Wheels for this car.  "seenRole": "alternate" marks a second wheel; the car is shown on the other one.
  const ws = products.filter((p) => p.seenOn === c.slug).sort((a, b) => (a.seenRole === "alternate") - (b.seenRole === "alternate") || a.number - b.number);
  if (!ws.length) return "";
  const cta = (p) => `<a class="btn btn-light" href="${productHref(p)}">View ${esc(p.name)}</a>`;
  if (ws.length === 1) { const p = ws[0]; return `<section class="concept-product" aria-label="${esc(p.name)}">
  <div class="concept-product-art">${wheelArt(p)}</div>
  <div>
    <p class="label">${esc(catOf(p).single ? `THE ${catOf(p).single.toUpperCase()}` : catOf(p).title.toUpperCase())}</p>
    <p class="seen-name">${esc(p.name)}${badge(p, "badge-inline")}</p>
    <p class="muted">${esc(p.tagline)}</p>
    <p>${cta(p)}</p>
  </div>
</section>`; }
  return `<section class="concept-product concept-wheels" aria-labelledby="wheels-${c.slug}">
  <h2 class="label concept-wheels-head" id="wheels-${c.slug}">WHEELS FOR ${esc(c.name.toUpperCase())}</h2>
  ${ws.map((p) => `<article class="concept-wheel">
    <a class="concept-wheel-art" href="${productHref(p)}" tabindex="-1" aria-hidden="true">${wheelArt(p)}</a>
    <p class="label">${p.seenRole === "alternate" ? "ALTERNATE" : "AS SHOWN"}</p>
    <p class="seen-name">${esc(p.name)}${badge(p, "badge-inline")}</p>
    <p class="muted">${esc(p.tagline)}</p>
    <p>${cta(p)}</p>
  </article>`).join("")}
</section>`;
})()}

${c.film ? `<section class="concept-film" aria-label="${esc(c.film.alt)}">
  <div class="film-frame">
    <video preload="none" playsinline width="${c.film.width}" height="${c.film.height}" poster="${c.film.poster}">
      <source src="${c.film.small}" type="video/mp4" media="(max-width: 860px)">
      <source src="${c.film.video}" type="video/mp4">
    </video>
    <button class="film-play" type="button" aria-label="Play the film, ${esc(c.film.duration)}"><span class="film-play-icon" aria-hidden="true"></span><span class="film-play-label">Play the film<span>${esc(c.film.duration)}</span></span></button>
  </div>
  <p class="film-caption"><span class="label">THE FILM</span><span>${esc(c.film.title)}, ${esc(c.film.duration)}</span></p>
</section>
<script>document.querySelectorAll(".film-frame").forEach(function (f) { var v = f.querySelector("video"), b = f.querySelector(".film-play"); b.addEventListener("click", function () { v.controls = true; f.classList.add("is-playing"); v.play(); }); });</script>` : ""}
${c.gallery && c.gallery.length ? `<section class="gallery" aria-label="${esc(c.name)} gallery">
  ${c.gallery.map((g) => `<figure class="${g.wide ? "wide" : ""}"><img src="${g.small}" srcset="${g.small} 1000w, ${g.image} ${g.width}w" sizes="${g.wide ? "90vw" : "(min-width: 860px) 45vw, 90vw"}" width="${g.width}" height="${g.height}" alt="${esc(g.alt)}" loading="lazy" decoding="async"></figure>`).join("")}
</section>` : ""}
${c.badge ? `<section class="concept-badge" aria-label="${esc(c.badge.alt)}"><img src="${c.badge.image}" width="${c.badge.width}" height="${c.badge.height}" alt="${esc(c.badge.alt)}" loading="lazy" decoding="async"></section>` : ""}

<section class="ask ask-cta" aria-labelledby="ask">
  <h2 class="serif-xl" id="ask">What should your car have been?</h2>
  <div>
    <p class="body-lg muted">We define commissioned concepts for private owners, shops and makers.</p>
    <p class="ask-links"><a class="btn btn-light" href="/commission/">Commission a concept</a>${live.length > 1 ? `<a class="text-link" href="/concepts/${next.slug}/">Next: ${esc(next.name)}</a>` : ""}</p>
  </div>
</section>`,
  }));
});

// Studio
write("studio/index.html", page({
  title: `Studio | ${site.name}`,
  description: `${site.manifesto.lead}  Concept commissions and design consulting.`,
  path: "/studio/",
  room: firstRoom,
  active: "studio",
  body: `<section class="room room-first page-hero" style="--room: ${esc(firstRoom)}">
  <h1 class="room-name">The<br>studio</h1>
  <p class="room-lede">${esc(site.manifesto.lead)}</p>
</section>

<section class="paper manifesto">
  <h2 class="label">THE STORY</h2>
  <div class="manifesto-body story-first">
    ${(site.story || []).map((t) => `<p class="body-lg">${esc(t)}</p>`).join("")}
    <figure class="founder">
      <blockquote><p>${esc(site.founder.quote)}</p></blockquote>
      <figcaption>${esc(site.founder.name)}, ${esc(site.founder.role)}</figcaption>
    </figure>
  </div>
</section>

${nextLinks([["/commission/", "Commission a concept", true], ["/concepts/", "See the concepts"], ["/shop/wheels/", "Explore the wheels"]])}`,
}));

// Commission: services and prices beside the form, in one place.
write("commission/index.html", page({
  title: `Commission | ${site.name}`,
  description: "Commission a concept of your car, production CAD for parts, or design review.  Services and starting prices.",
  path: "/commission/",
  room: firstRoom,
  active: "commission",
  body: `<section class="room room-first page-hero" style="--room: ${esc(firstRoom)}">
  <h1 class="room-name room-name-long">Commission</h1>
  <p class="room-lede">${esc(site.home.pitch.title)}  ${esc(site.home.pitch.body)}</p>
</section>

<section class="paper studio-band" aria-labelledby="work">
  <h2 class="label" id="work">SERVICES</h2>
  <div>${services()}</div>
</section>
${site.commission && (site.commission.steps || []).length ? `<section class="paper studio-band commission-steps" aria-labelledby="how">
  <h2 class="label" id="how">${esc(site.commission.title.toUpperCase())}</h2>
  <ol class="steps">${site.commission.steps.map((s, i) => `<li><span class="step-num">${two(i + 1)}</span><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></li>`).join("")}</ol>
</section>` : ""}

<section class="ask" id="start" aria-labelledby="ask">
  <div>
    <h2 class="serif-xl" id="ask">Tell us the car.</h2>
    <p class="body-lg muted">Commissions, consulting, or an idea of your own.  The designer reads every inquiry.</p>
  </div>
  ${form("commission")}
</section>
${nextLinks([["/concepts/", "See the concepts"], ["/shop/wheels/", "Explore the wheels"]])}`,
}));
write("inquire/thanks/index.html", page({
  title: `Thank you | ${site.name}`,
  description: "Your inquiry is in.",
  path: "/inquire/thanks/",
  room: firstRoom,
  noindex: true,
  body: `<section class="ask ask-page">
  <div>
    <h1 class="serif-xl">Received.</h1>
    <p class="body-lg muted">Thank you.  We read every inquiry and will reply by email.</p>
    <p class="ask-links"><a class="btn btn-light" href="/concepts/">See the concepts</a><a class="text-link" href="/shop/wheels/">Explore the wheels</a></p>
  </div>
</section>`,
}));

// Privacy
write("privacy/index.html", page({
  title: `Privacy | ${site.name}`,
  description: "How Breitspur handles your information.",
  path: "/privacy/",
  room: firstRoom,
  body: `<section class="paper prose">
  <div class="prose-body">
  <h1 class="serif-xl">Privacy</h1>
  <p class="label">UPDATED ${esc(site.privacy.updated.toUpperCase())}</p>
  <p class="body-lg">${esc(site.privacy.intro)}</p>
  ${site.privacy.sections.map((s) => `<h2>${esc(s.heading)}</h2>${s.body.map((b) => `<p>${esc(b)}</p>`).join("")}`).join("")}
  </div>
</section>`,
}));

// Shop (built only when enabled)
if (site.shop.enabled) {
  const shopRoom = "#2E2C29";

  // Apparel: the studio's own pieces.
  {
    const apparel = products.filter((p) => p.category === "apparel");
    const k = shopCats.find((c) => c.slug === "apparel") || {};
    if (apparel.length) write("shop/apparel/index.html", page({
      title: `Apparel | ${site.name}`,
      description: k.body || "Apparel from Breitspur.",
      path: "/shop/apparel/",
      room: shopRoom,
      active: "apparel",
      body: `<section class="room room-first page-hero" style="--room: ${shopRoom}">
  <h1 class="room-name">Apparel</h1>
  <p class="room-lede">${esc(site.shop.apparelIntro || k.body || "")}</p>
</section>
<section class="shop-cat wheels-index" aria-label="Apparel">
  <div class="product-grid">${apparel.map(productCard).join("")}</div>
</section>
<section class="ask" aria-labelledby="ask">
  <div>
    <h2 class="serif-xl" id="ask">Hear first.</h2>
    <p class="body-lg muted">New pieces arrive in small runs.  Leave your email and you hear first when the next one drops.</p>
  </div>
  ${notifyForm()}
</section>`,
    }));
  }

  // Restoration: factory parts made new, and a way to ask for the next one.
  {
    const parts = products.filter((p) => p.category === "restoration");
    const r = site.shop.restorationPage || {};
    if (parts.length) write("shop/restoration/index.html", page({
      title: `Restoration parts | ${site.name}`,
      description: r.intro || "",
      path: "/shop/restoration/",
      room: shopRoom,
      active: "restoration",
      image: parts[0].pair ? parts[0].pair.image : undefined,
      body: `<section class="room room-first page-hero" style="--room: ${shopRoom}">
  <h1 class="room-name room-name-long">Restoration</h1>
  <p class="room-lede">${esc(r.intro || "")}</p>
</section>
${parts.map((p) => partFeature(p)).join("\n")}
<section class="paper concept-story" aria-labelledby="how">
  <h2 class="label" id="how">${esc(r.label || "")}</h2>
  <div class="story-body"><p class="serif-lead">${esc(r.lead || "")}</p></div>
  <dl class="specs">${(r.principles || []).map((s) => `<div><dt>${esc(s.label.toUpperCase())}</dt><dd>${esc(s.value)}</dd></div>`).join("")}</dl>
</section>
<section class="ask" aria-labelledby="ask">
  <div>
    <h2 class="serif-xl" id="ask">${esc(r.requestTitle || "")}</h2>
    <p class="body-lg muted">${esc(r.requestBody || "")}</p>
  </div>
  ${partRequestForm()}
</section>`,
    }));
  }

  // Wheels: the main product line, with a page of its own.
  {
    const wheels = products.filter((p) => p.category === "wheels");
    const w = site.shop.wheelsPage || {};
    if (wheels.length) write("shop/wheels/index.html", page({
      title: `Wheels | ${site.name}`,
      description: w.intro || "",
      path: "/shop/wheels/",
      room: shopRoom,
      active: "wheels",
      body: `<section class="room room-first page-hero" style="--room: ${shopRoom}">
  <h1 class="room-name">Wheels</h1>
  <p class="room-lede">${esc(w.intro || "")}</p>
</section>
<section class="shop-cat wheels-index" aria-label="The wheels">
  ${productRow(wheels, "#ask", "More wheels are in development.  Leave your car below and hear first.")}
</section>
${w.facts && w.facts.length ? `<section class="paper wheels-facts" aria-labelledby="made">
  <h2 class="label" id="made">${esc(w.factsLabel || "MADE TO ORDER")}</h2>
  <div class="story-body"><p class="serif-lead">${esc(w.lead || "")}</p></div>
  <dl class="specs">${w.facts.map((s) => `<div><dt>${esc(s.label.toUpperCase())}</dt><dd>${esc(s.value)}</dd></div>`).join("")}</dl>
</section>` : ""}
${(() => {
  const later = shopCats.filter((k) => !["wheels", "apparel"].includes(k.slug) && !(k.status === "live" && products.some((p) => p.category === k.slug)));
  return later.length ? `<section class="shop-later" aria-labelledby="later">
  <h2 class="label" id="later">ALSO IN DEVELOPMENT</h2>
  <ul>${later.map((k) => `<li id="${k.slug}"><h3 class="shop-soon-title">${esc(k.title)}</h3><p class="muted">${esc(k.body || "")}</p></li>`).join("")}</ul>
</section>` : "";
})()}
<section class="ask" aria-labelledby="ask">
  <div>
    <h2 class="serif-xl" id="ask">Hear first.</h2>
    <p class="body-lg muted">New wheels debut with every concept.  Leave your email and your car, and you hear first when orders open.</p>
  </div>
  ${notifyForm("wh")}
</section>`,
    }));
  }

  // Product pages
  for (const p of products) {
    const k = catOf(p);
    const concept = p.seenOn ? concepts.find((c) => c.slug === p.seenOn) : null;
    // "seenOnImage": false hides the concept photo, for when the concept car wears a stand in wheel.
    // "seenImage" is the car wearing this wheel.  Without one, the concept's first gallery photo is used, unless "seenOnImage" is false.
    const seenImg = concept ? p.seenImage || (p.seenOnImage !== false ? (concept.gallery && concept.gallery[0]) || concept.profile : null) : null;
    const pRoom = p.room || shopRoom;
    if (p.reserve) {
      write(`shop/${p.category}/${p.slug}/index.html`, page({
        title: `${p.name} for the BMW E30, ${p.price} | ${site.name}`,
        description: p.lede,
        path: productHref(p),
        room: pRoom,
        active: p.category,
        image: p.pair.image,
        scripts: ["/assets/reserve.js"],
        body: reservePage(p, pRoom),
      }));
      continue;
    }
    const cta = p.availability === "interest"
      ? `<a class="btn btn-solid" href="#interest">${p.category === "wheels" ? "Inquire" : "Notify me"}</a>`
      : `<a class="btn btn-solid" href="${esc(p.buyUrl)}">${p.availability === "preorder" ? "Pre-order" : "Buy"}${p.price ? `, ${esc(p.price)}` : ""}</a>`;
    write(`shop/${p.category}/${p.slug}/index.html`, page({
      title: `${p.name}: ${p.tagline} | ${site.name}`,
      description: `${p.tagline}  ${p.lede || ""}`.trim(),
      path: productHref(p),
      room: pRoom,
      active: p.category === "wheels" ? "wheels" : p.category,
      image: p.image ? p.image.image : "/assets/img/og.jpg",
      scripts: p.configurator ? ["/assets/configurator.js"] : [],
      body: `<section class="room room-first product-hero" style="--room: ${esc(pRoom)}" aria-labelledby="product-name"${p.configurator ? ` data-config data-polish="wr-${p.slug}-polish"` : ""}>
  <p class="crumbs label">${p.category === "wheels" ? `<a href="/shop/wheels/">WHEELS</a>` : `<a href="/shop/${k.slug}/">${esc(k.title.toUpperCase())}</a>`}</p>
  <div class="product-hero-grid">
    <div class="product-hero-art">${p.configurator && p.configurator.renders ? wheelPhoto(p) : wheelArt(p, { eager: true, big: true })}</div>
    <div class="product-hero-text">
      <p class="product-code">${esc((p.code || two(p.number)).toUpperCase())}${badge(p, "badge-inline")}</p>
      <h1 class="product-title${p.name.length > 8 ? " product-title-long" : ""}" id="product-name">${esc(p.name)}</h1>
      <p class="room-lede">${esc(p.tagline)}</p>
      ${p.lede && !p.configurator ? `<p class="product-lede">${esc(p.lede)}</p>` : ""}
      ${cfgControls(p)}
      <p class="product-cta">${cta}${p.price ? `<span class="product-price">${esc(p.price)}</span>` : ""}</p>
      ${p.category === "wheels" ? `<p class="cfg-note product-lead">Made to order${p.fitment && p.fitment.range ? ` in ${esc(p.fitment.range)}` : ""}, with the width, offset and bolt pattern machined for your car.</p>` : ""}
      ${p.category === "wheels" ? heroDetails(p) : ""}
    </div>
  </div>
</section>
<section class="paper concept-story" aria-labelledby="about">
  <h2 class="label" id="about">THE ${esc(k.single ? k.single.toUpperCase() : "PIECE")}</h2>
  <div class="story-body">
    ${(p.story || []).map((t, i) => `<p class="${i === 0 ? "serif-lead" : "body-lg"}">${esc(t)}</p>`).join("")}
  </div>
  ${p.specs && p.specs.length ? `<dl class="specs">
    ${p.specs.map((s) => `<div><dt>${esc(s.label.toUpperCase())}</dt><dd>${esc(s.value)}</dd></div>`).join("")}
  </dl>` : ""}
  ${p.specsNote ? `<p class="concept-note">${esc(p.specsNote)}</p>` : ""}
  ${concept && !seenImg ? `<p class="drawn-for"><span class="label">DEBUTED ON</span><a class="text-link" href="/concepts/${concept.slug}/">${esc(concept.name)}, ${esc(concept.subtitle.charAt(0).toLowerCase() + concept.subtitle.slice(1))}</a></p>` : ""}
</section>
${p.configurator && p.configurator.renders ? wheelGallery(p, pRoom) : ""}
${!p.configurator && p.gallery && p.gallery.length ? `<section class="gallery product-gallery" style="--room: ${esc(pRoom)}" aria-label="${esc(p.name)} photos">
  ${p.gallery.map((g) => `<figure class="${g.wide ? "wide" : g.tall ? "tall" : ""}"><img src="${g.small}" srcset="${g.small} ${g.width > g.height ? 1000 : 800}w, ${g.image} ${g.width}w" sizes="${g.wide ? "90vw" : "(min-width: 860px) 45vw, 90vw"}" width="${g.width}" height="${g.height}" alt="${esc(g.alt)}"${g.position ? ` style="object-position: ${esc(g.position)}"` : ""} loading="lazy" decoding="async">${g.note ? `<figcaption class="gallery-note">${esc(g.note)}</figcaption>` : ""}</figure>`).join("")}
</section>` : ""}
${p.engineering && p.engineering.length ? `<section class="paper concept-story product-engineering" aria-labelledby="engineering">
  <h2 class="label" id="engineering">ENGINEERING</h2>
  <div class="story-body">
    ${p.engineeringIntro ? `<p class="body-lg">${esc(p.engineeringIntro)}</p>` : ""}
  </div>
  <dl class="specs">
    ${p.engineering.map((s) => `<div><dt>${esc(s.label.toUpperCase())}</dt><dd>${esc(s.value)}</dd></div>`).join("")}
  </dl>
  ${p.engineeringNote ? `<p class="concept-note">${esc(p.engineeringNote)}</p>` : ""}
</section>` : ""}

${concept && seenImg ? `<section class="seen-on${seenImg ? "" : " seen-on-text"}" style="--room: ${esc(concept.room)}" aria-labelledby="seen">
  ${seenImg ? `<figure>
    <img src="${seenImg.small}" srcset="${seenImg.small} 1000w, ${seenImg.image} ${seenImg.width}w" sizes="(min-width: 860px) 60vw, 90vw" width="${seenImg.width}" height="${seenImg.height}" alt="${esc(seenImg.alt)}" loading="lazy" decoding="async">
  </figure>` : ""}
  <div>
    <h2 class="label" id="seen">${p.seenRole === "alternate" ? "THE ALTERNATE FOR" : "DEBUTED ON"}</h2>
    <p class="seen-name">${esc(concept.name)}</p>
    <p class="muted">${esc(concept.subtitle)}</p>
    <p><a class="text-link" href="/concepts/${concept.slug}/">View the concept</a></p>
  </div>
</section>` : ""}

${p.category === "wheels" ? faqSection() : ""}

${p.availability === "interest" ? `<section class="ask" id="interest" aria-labelledby="ask">
  <div>
    <h2 class="serif-xl" id="ask">${p.category === "wheels" ? "Start your set." : "Hear first."}</h2>
    <p class="body-lg muted">${p.category === "wheels" ? `${esc(p.name)} opens for orders soon.  Tell us your car and the size you have in mind, and we work out the fitment together and send a price for your exact set.` : p.category === "apparel" ? `The first run of the ${esc(p.name)} is coming.  Leave your size and you are first in line when it lands.` : `The first run of the ${esc(p.name)} is small.  Leave your email and you hear first when it opens.`}</p>
  </div>
  ${interestForm(p)}
</section>` : ""}

${(() => {
  // Wheel pages show the other wheels; other pieces show the wheels.
  const more = p.category === "wheels" ? products.filter((o) => o.category === "wheels" && o !== p) : products.filter((o) => o.category === "wheels");
  return more.length ? `<section class="shop-cat" aria-labelledby="more">
  <div class="shop-cat-head"><h2 class="label" id="more">${p.category === "wheels" ? "MORE WHEELS" : "THE WHEELS"}</h2></div>
  <div class="product-grid">${more.slice(0, 3).map(productCard).join("")}</div>
</section>` : "";
})()}`,
    }));
  }

  // After a reservation: say it worked, then three optional taps that tell us who wants one.
  if (products.some((p) => p.reserve)) write("shop/reserved/index.html", page({
    title: `You have one reserved | ${site.name}`,
    description: "Your reservation is in.",
    path: "/shop/reserved/",
    room: shopRoom,
    noindex: true,
    scripts: ["/assets/reserve.js"],
    body: `<section class="ask ask-page">
  <div>
    <h1 class="serif-xl">One is yours.</h1>
    <p class="body-lg muted">Your reservation is in.  We will email you the ship date first, and you pay when yours is ready.</p>
    <p class="body-lg muted">If you have a moment, tell us about your car.  It helps us decide how many to build.</p>
  </div>
  <form class="inquiry" name="reservation-details" method="POST" action="/shop/thanks/" data-netlify="true" netlify-honeypot="company">
    <input type="hidden" name="form-name" value="reservation-details">
    <input type="hidden" name="email" value="" data-reserved-email>
    <p class="hp"><label>Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label></p>
    <fieldset class="field-wide checks"><legend>Your clock today</legend>${["Works fine", "Faded or dim", "Dead", "Missing"].map((t) => `<label class="check"><input type="radio" name="clock-today" value="${t}"> ${t}</label>`).join("")}</fieldset>
    <fieldset class="field-wide checks"><legend>Your clock has both displays.  Which will you use most?</legend>${["Original", "Modern", "A bit of both"].map((t) => `<label class="check"><input type="radio" name="display-preference" value="${t}"> ${t}</label>`).join("")}</fieldset>
    <fieldset class="field-wide checks"><legend>How many would you like?</legend>${["1", "2", "3 or more"].map((t, i) => `<label class="check"><input type="radio" name="quantity" value="${t}"${i ? "" : " checked"}> ${t}</label>`).join("")}</fieldset>
    <div class="field field-wide"><label for="rd-car">Your E30</label><input id="rd-car" name="car" type="text" placeholder="1989 325i"></div>
    <p class="field-wide"><button class="btn btn-solid" type="submit">Send</button></p>
  </form>
</section>`,
  }));

  write("shop/thanks/index.html", page({
    title: `You are on the list | ${site.name}`,
    description: "Your inquiry is in.",
    path: "/shop/thanks/",
    room: shopRoom,
    noindex: true,
    body: `<section class="ask ask-page">
  <div>
    <h1 class="serif-xl">You are on the list.</h1>
    <p class="body-lg muted">Thank you.  We read every one.  You will hear from us by email when there is real news: pricing, fitment and build slots.</p>
    <p class="ask-links"><a class="btn btn-light" href="/shop/wheels/">Explore the wheels</a><a class="text-link" href="/concepts/">See the concepts</a></p>
  </div>
</section>`,
  }));
}

// 404
write("404.html", page({
  title: `Not found | ${site.name}`,
  description: "This page does not exist.  Yet.",
  path: "/404.html",
  room: firstRoom,
  noindex: true,
  body: `<section class="room room-first page-hero">
  <h1 class="room-name">Never<br>built</h1>
  <p class="room-lede">This page does not exist.  Yet.</p>
  <p class="room-cta"><a class="btn btn-light" href="/">Back to the collection</a></p>
</section>`,
}));

// Cache busting: every asset link gets ?v=<content hash>, so browsers can cache files for a year
// (see netlify.toml) and still pick up a changed image or stylesheet on the next visit.
// Fonts are left alone because styles.css links them without a version and they never change.
const crypto = require("crypto");
const hashes = {};
const version = (rel) => {
  if (!(rel in hashes)) {
    const f = path.join(ROOT, rel);
    hashes[rel] = fs.existsSync(f) ? crypto.createHash("md5").update(fs.readFileSync(f)).digest("hex").slice(0, 10) : null;
  }
  return hashes[rel];
};
const walk = (d) => fs.readdirSync(d).flatMap((f) => { const a = path.join(d, f); return fs.statSync(a).isDirectory() ? walk(a) : [a]; });
for (const file of walk(OUT).filter((f) => f.endsWith(".html"))) {
  const html = fs.readFileSync(file, "utf8").replace(/\/assets\/(?!fonts\/)[A-Za-z0-9_\-./]+\.(?:webp|jpg|jpeg|png|svg|css|js|mp4|webm)/g, (m) => {
    const v = version(m.slice(1));
    return v ? `${m}?v=${v}` : m;
  });
  fs.writeFileSync(file, html);
}

// Keep alloy designations like 7075-T6 on one line.
for (const file of walk(OUT).filter((f) => f.endsWith(".html"))) {
  const html = fs.readFileSync(file, "utf8").replace(/>([^<]*)</g, (m, t) => ">" + t.replace(/\b(\d{4}-T\d)\b/g, '<span class="nw">$1</span>') + "<");
  fs.writeFileSync(file, html);
}

// SEO files
const pages = ["/", "/concepts/", ...live.map((c) => `/concepts/${c.slug}/`), "/studio/", "/commission/", "/privacy/", ...(site.shop.enabled ? ["/shop/wheels/", ...(products.some((p) => p.category === "apparel") ? ["/shop/apparel/"] : []), ...(products.some((p) => p.category === "restoration") ? ["/shop/restoration/"] : []), ...products.map(productHref)] : [])];
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${url(p)}</loc></url>`).join("\n")}
</urlset>
`);
write("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${url("/sitemap.xml")}\n`);

// Redirects: concepts still unveiling, and the shop while it is off, go somewhere useful instead of a 404.
const redirects = [
  ...concepts.filter((c) => c.status === "soon").map((c) => `/concepts/${c.slug}/*  /#concepts  302`),
  ...(site.shop.enabled ? [] : ["/shop/*  /  302", "/shop  /  302"]),
  // Renamed products keep their old address working.
  "/shop/apparel/wappen/*  /shop/apparel/embossed-hoodie/  301",
  // The shop is split into Wheels and Apparel; the old inquiry page is now Commission.
  ...(site.shop.enabled ? ["/shop  /shop/wheels/  301", "/shop/  /shop/wheels/  301"] : []),
  "/inquire  /commission/  301",
  "/inquire/  /commission/  301",
];
write("_redirects", redirects.join("\n") + "\n");

console.log(`Built ${pages.length} pages: ${live.length} live concept(s), ${concepts.length - live.length} unveiling soon${site.shop.enabled ? `, shop on with ${products.length} product(s)` : ", shop off"}${crest ? ", crest in header" : ", no crest yet (add assets/brand/crest.svg)"}.`);
