#!/usr/bin/env node
import { readFile, stat } from "node:fs/promises";
/**
 * A STATIC SERVER FOR THE LOCAL BUILD.
 *
 * WHY IT EXISTS
 * -------------
 *
 * The built site is a directory of `index.html` files, and a review
 * screenshot needs them at their ROUTE (`/dishes/nasi-goreng/`) and
 * not at their file path (`/dishes/nasi-goreng/index.html`).
 *
 * `python3 -m http.server` answers a directory request with a 301 to
 * `?` -- which a browser then fails to follow into a page -- and
 * `serve` rewrites `/dishes/x/` to `/dishes/x` (no trailing slash).
 * Neither is the route the built site actually lives at.
 *
 * So the mapping is done here, the way the a11y gate does it: a
 * directory becomes its `index.html`, and an unknown route falls back
 * to the site's own `index.html`.
 *
 * The `/api/*` requests are proxied to the mock API, because the
 * built page asks for data at runtime too.
 *
 * USAGE
 * -----
 *     node scripts/hermes/serve-dist.mjs [port] [dist-dir]
 */
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4333);
const ROOT = resolve(process.argv[3] ?? "apps/web/dist");
const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8742";
const MEDIA_ORIGIN = process.env.MEDIA_ORIGIN ?? "https://gustale.com";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  /*
     `.mjs` IS JAVASCRIPT, AND A WEB WORKER MUST BE SERVED AS IT.

     MapLibre loads its worker through Vite's `?url` import, which
     emits an `_astro/maplibre-gl-worker.<hash>.mjs`. Without this
     entry the file was served as `application/octet-stream`, and the
     browser REFUSED to run it as a worker:

         Error: Worker failed to load. Check that the worker URL is
         correct.

     So every MapLibre map in the preview -- the dish page's map, the
     atlas, the journey maps -- showed its own fallback and never
     painted a tile. It was the preview server, not the maps.

     The atlas map's canvas appeared because MapLibre creates the
     canvas before the worker is needed; the tiles never arrived.
  */
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  /*
     THE MEDIA -- proxied to the live site, read-only.

     The dish photographs live in the object store, not in the build:
     the build's `dist/` has no `media/` directory, because the media
     is served by Caddy from MinIO in production and nothing copies it
     into the static output.

     So without this, EVERY review screenshot showed a grid of broken
     images with the alt text on show -- which looks like a defect in
     the page under review and is not one. The image cannot be
     assessed at all.

     The proxy is READ-ONLY and points at the live site, which is
     what `astro dev` already does for the same reason (see
     `astro.config.mjs`'s `DEV_MEDIA_URL`).
  */
  if (url.pathname.startsWith("/media/")) {
    try {
      const upstream = await fetch(
        `${MEDIA_ORIGIN}${url.pathname}${url.search}`,
      );
      const body = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, {
        "content-type":
          upstream.headers.get("content-type") ?? "application/octet-stream",
        "cache-control": upstream.headers.get("cache-control") ?? "no-cache",
      });
      res.end(body);
    } catch (err) {
      res.writeHead(502).end(`media proxy failed: ${err.message}`);
    }
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    try {
      const upstream = await fetch(`${API_ORIGIN}${url.pathname}${url.search}`);
      const body = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, {
        "content-type":
          upstream.headers.get("content-type") ?? "application/json",
      });
      res.end(body);
    } catch (err) {
      res.writeHead(502).end(`api proxy failed: ${err.message}`);
    }
    return;
  }

  let file = resolve(
    ROOT,
    decodeURIComponent(url.pathname).replace(/^\/+/, ""),
  );
  if (file !== ROOT && !file.startsWith(ROOT + sep)) {
    res.writeHead(403).end("forbidden");
    return;
  }
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = join(file, "index.html");
  } catch {
    res.writeHead(404).end("not found");
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`serve-dist: ${ROOT} on http://127.0.0.1:${PORT}`);
});
