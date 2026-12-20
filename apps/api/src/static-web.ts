import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import type { NextFunction, Request, Response, Router } from "express";

// Serves the production web build (P3-T4): Express is the single deployable
// unit, API under /api/v1 and the SPA everywhere else. Development keeps
// using the Vite dev server with its /api proxy, so this is only mounted
// when the composition root passes a web dist path.

const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const NO_CACHE = "no-cache";
const SHORT_CACHE = "public, max-age=3600";

// Vite emits content-hashed files under /assets/, which can be cached
// forever; index.html must never be cached or visitors would keep loading
// an old bundle after a deploy. Everything else (favicon, robots) gets a
// short cache.
export function cacheControlFor(filePath: string): string {
  const normalized = filePath.split(path.sep).join("/");
  if (normalized.includes("/assets/")) {
    return IMMUTABLE_CACHE;
  }
  if (normalized.endsWith("/index.html") || normalized.endsWith("index.html")) {
    return NO_CACHE;
  }
  return SHORT_CACHE;
}

// Returns a router serving static files plus the SPA fallback, or null when
// the build output is missing (the caller logs and the API still runs, which
// keeps a misconfigured deploy diagnosable instead of crash-looping).
export function createStaticWebRouter(webDistPath: string): Router | null {
  const indexHtml = path.join(webDistPath, "index.html");
  if (!existsSync(indexHtml)) {
    return null;
  }

  const router = express.Router();

  router.use(
    express.static(webDistPath, {
      index: false,
      setHeaders: (res: Response, filePath: string) => {
        res.setHeader("Cache-Control", cacheControlFor(filePath));
      },
    }),
  );

  // SPA fallback: client-side routes (/tareas, /asignaturas, ...) have no
  // file on disk, so hand them index.html and let React Router decide.
  // API paths are never captured: unknown /api/* stays a JSON 404.
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }
    if (req.path.startsWith("/api/") || req.path === "/api") {
      next();
      return;
    }
    if (!req.accepts("html")) {
      next();
      return;
    }
    res.setHeader("Cache-Control", NO_CACHE);
    res.sendFile(indexHtml);
  });

  return router;
}
