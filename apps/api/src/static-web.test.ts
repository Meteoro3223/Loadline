import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { cacheControlFor, createStaticWebRouter } from "./static-web.js";

// Production static serving (P3-T4) against a temporary fixture build, so
// the test needs neither the real web build nor a database.
describe("static web serving", () => {
  let dist: string;

  beforeAll(() => {
    dist = mkdtempSync(path.join(tmpdir(), "loadline-web-"));
    mkdirSync(path.join(dist, "assets"));
    writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>Loadline</title>");
    writeFileSync(path.join(dist, "assets", "index-abc123.js"), "console.log('loadline');");
    writeFileSync(path.join(dist, "favicon.svg"), "<svg></svg>");
  });

  afterAll(() => {
    rmSync(dist, { recursive: true, force: true });
  });

  function app() {
    return createApp({
      checkDatabase: (): Promise<void> => Promise.resolve(),
      webDistPath: dist,
    });
  }

  it("serves index.html at the root without caching it", async () => {
    const res = await request(app()).get("/").set("Accept", "text/html");
    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>Loadline</title>");
    expect(res.headers["cache-control"]).toBe("no-cache");
  });

  it("serves hashed assets as immutable", async () => {
    const res = await request(app()).get("/assets/index-abc123.js");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("falls back to index.html for client-side routes", async () => {
    const res = await request(app()).get("/tareas").set("Accept", "text/html");
    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>Loadline</title>");
    expect(res.headers["cache-control"]).toBe("no-cache");
  });

  it("never captures unknown API routes", async () => {
    const res = await request(app()).get("/api/v1/does-not-exist").set("Accept", "text/html");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Not found" } });
  });

  it("keeps the API working next to the SPA", async () => {
    const res = await request(app()).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", db: "up" });
  });

  it("returns null when the build output is missing", () => {
    expect(createStaticWebRouter(path.join(dist, "missing"))).toBeNull();
  });
});

describe("cacheControlFor", () => {
  it("classifies hashed assets, index and everything else", () => {
    expect(cacheControlFor("/srv/web/dist/assets/index-abc.js")).toContain("immutable");
    expect(cacheControlFor("/srv/web/dist/index.html")).toBe("no-cache");
    expect(cacheControlFor("/srv/web/dist/favicon.svg")).toBe("public, max-age=3600");
  });
});
