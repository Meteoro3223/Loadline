import { Router } from "express";
import type { Request, Response } from "express";
import { silentLogger } from "../lib/logger.js";
import type { Logger } from "../lib/logger.js";

export interface HealthCheckOptions {
  checkDatabase: () => Promise<void>;
  logger?: Logger;
}

export function createHealthRouter(options: HealthCheckOptions): Router {
  const router = Router();
  const logger = options.logger ?? silentLogger;

  router.get("/", async (_req: Request, res: Response) => {
    try {
      await options.checkDatabase();
      res.status(200).json({ status: "ok", db: "up" });
    } catch (err) {
      // Log server-side only, without credentials: just the message, never
      // connection strings or env vars. The HTTP response stays unchanged.
      logger.warn("health check database probe failed", {
        error: err instanceof Error ? err.message : String(err),
      });
      res.status(503).json({ status: "degraded", db: "down" });
    }
  });

  return router;
}
