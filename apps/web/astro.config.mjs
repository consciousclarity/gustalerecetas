// @ts-check

import preact from "@astrojs/preact";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

// https://astro.build/config
export default defineConfig({
  integrations: [preact({ compat: true })],

  vite: {
    plugins: [tailwindcss()],
    server: {
      // Client islands fetch same-origin `/api/*`. In prod, Caddy proxies
      // that to the API. In local `astro dev` there is no Caddy — forward
      // to the Fastify process on :4000 so the homepage/list islands work.
      proxy: {
        "/api": {
          // The API's dev port is overridable.
          //
          // It was hardcoded to 4000, which means the dev web cannot
          // talk to a dev API on any other port — and on this host
          // 4000 is already held by another user's long-running
          // process, so the proxy always reached a STALE API. The
          // symptom was a 404 on a route that existed in the source.
          //
          // DEV_API_URL is read from the environment and falls back to
          // the old default, so nothing that relies on 4000 changes.
          target: process.env.DEV_API_URL ?? "http://127.0.0.1:4000",
          changeOrigin: true,
        },
        // THE MEDIA.
        //
        // In production, Caddy serves /media from the object store. In
        // local `astro dev` there is no Caddy and no object store, so
        // every dish's cover and every anatomy drawing 404s — and an
        // anatomy drawing that 404s has no shape, so the explorer
        // correctly holds its markers back and the page looks broken
        // for a reason that has nothing to do with the code.
        //
        // So the media is proxied to the live site, read-only, and the
        // local preview sees the real drawings.
        "/media": {
          target: process.env.DEV_MEDIA_URL ?? "https://gustale.com",
          changeOrigin: true,
        },
        // THE NOTO FONTS.
        //
        // The same story as the media: production serves them from the
        // edge, and the local build has hashed copies under different
        // names. So the local preview asks for them by their
        // production names and gets them from the live site.
        "/fonts": {
          target: process.env.DEV_MEDIA_URL ?? "https://gustale.com",
          changeOrigin: true,
        },
      },
    },
  },
});
