#!/usr/bin/env node

/**
 * A tiny static server for the built dist/ WITH an /api proxy.
 *
 * WHY THIS EXISTS
 *
 * `python3 -m http.server` returns 404 for every /api/... path, so a
 * client-hydrated island silently renders EMPTY and a page that looks
 * fine is actually broken. The browser pass needs the API to answer.
 *
 * So this serves the static files and forwards /api/* to the mock (or
 * the real API), which is what the built pages expect.
 *
 *   node scripts/serve-dist.mjs --dist=dist --port=8801 --api=http://127.0.0.1:8756
 */

import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

/*
 * FLAGS, IN EITHER FORM.
 *
 * `--port=4599` and `--port 4599` must both work, and a flag whose
 * value is missing must be an ERROR rather than a silent default.
 *
 * It used to split on "=" only, so `--port 4599` produced
 * `port -> true` and `4599 -> true` as two separate entries. The port
 * then became `Number(true)`, which is 1, and the server tried to bind
 * port 1 -- which fails with EACCES on a normal user account, and is a
 * genuinely confusing way to learn that a flag was written wrong.
 *
 * So: a flag with no inline value takes the NEXT argument as its
 * value, and a port that is not a usable number stops the script with
 * a message that names the flag.
 */
const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (!arg.startsWith("--")) continue;
  const body = arg.slice(2);
  const eq = body.indexOf("=");
  if (eq !== -1) {
    args[body.slice(0, eq)] = body.slice(eq + 1);
    continue;
  }
  const next = argv[i + 1];
  if (next !== undefined && !next.startsWith("--")) {
    args[body] = next;
    i++;
  } else {
    args[body] = true;
  }
}

const DIST = resolve(args.dist ?? "dist");
const PORT = Number(args.port ?? 8801);
const API = (args.api ?? "http://127.0.0.1:8756").replace(/\/+$/, "");

if (typeof args.port !== "undefined" && typeof args.port === "boolean") {
  console.error(
    `serve-dist: --port needs a value. Write it as --port=4599 or --port 4599.`,
  );
  process.exit(1);
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(
    `serve-dist: --port must be a number between 1 and 65535 (got ${JSON.stringify(args.port)}). ` +
      `Write it as --port=4599 or --port 4599.`,
  );
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
};

function serveFile(res, path) {
  const ext = extname(path).toLowerCase();
  res.writeHead(200, {
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
  });
  createReadStream(path).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  // ── The API proxy ────────────────────────────────────────────────────────
  if (url.pathname.startsWith("/api/")) {
    try {
      const upstream = await fetch(`${API}${url.pathname}${url.search}`, {
        method: req.method,
        headers: { accept: "application/json" },
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, {
        "Content-Type":
          upstream.headers.get("content-type") ?? "application/json",
        "Content-Length": body.length,
      });
      res.end(body);
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({ error: "upstream failed", detail: String(err) }),
      );
    }
    return;
  }

  // ── The static files ─────────────────────────────────────────────────────
  // The path is normalized and confined to DIST, so a crafted URL cannot
  // read outside the build.
  const rel = normalize(decodeURIComponent(url.pathname)).replace(
    /^(\.\.[/\\])+/,
    "",
  );
  let file = join(DIST, rel);
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end("forbidden");
    return;
  }

  if (existsSync(file) && statSync(file).isDirectory()) {
    file = join(file, "index.html");
  }
  if (!existsSync(file) && !extname(file)) {
    // Astro's trailing-slash URLs: /history/ -> /history/index.html
    const withIndex = join(file, "index.html");
    if (existsSync(withIndex)) {
      file = withIndex;
    } else if (!url.pathname.endsWith("/")) {
      // A redirect to the trailing-slash form, which is what nginx
      // does for these routes.
      res.writeHead(301, { Location: `${url.pathname}/${url.search}` }).end();
      return;
    }
  }

  if (existsSync(file)) {
    serveFile(res, file);
    return;
  }

  // The 404 page, if the build made one.
  const notFound = join(DIST, "404", "index.html");
  if (existsSync(notFound)) {
    res.writeHead(404, { "Content-Type": TYPES[".html"] });
    createReadStream(notFound).pipe(res);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain" }).end("not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(
    `serve-dist: ${DIST} on http://127.0.0.1:${PORT} (api -> ${API})`,
  );
});
