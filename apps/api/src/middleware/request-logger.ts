import { randomUUID } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Logger } from "../lib/logger.js";

// Request logging (P3-T8): one structured line per finished request with
// method, path, status, duration and request id. The query string is
// deliberately excluded (it can carry user input), and headers, cookies and
// bodies are never read here at all.

export const REQUEST_ID_HEADER = "X-Request-Id";

// An incoming id is honoured only when it is short and made of safe
// characters, so a client cannot inject log lines or unbounded strings
// through the header. Anything else gets a fresh UUID.
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

export function resolveRequestId(incoming: string | string[] | undefined): string {
  if (typeof incoming === "string" && SAFE_REQUEST_ID.test(incoming)) {
    return incoming;
  }
  return randomUUID();
}

// Pathname of the original URL, without the query string. `req.path` cannot
// be read at response time: by then the routers have stripped their mount
// prefixes and it would report "/" for /api/v1/health.
export function requestPath(req: Request): string {
  const queryStart = req.originalUrl.indexOf("?");
  return queryStart === -1 ? req.originalUrl : req.originalUrl.slice(0, queryStart);
}

export function getRequestId(res: Response): string | undefined {
  const value: unknown = res.locals["requestId"];
  return typeof value === "string" ? value : undefined;
}

export function createRequestLogger(logger: Logger): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = resolveRequestId(req.headers["x-request-id"]);
    res.locals["requestId"] = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    const path = requestPath(req);
    const startedAt = performance.now();
    let logged = false;
    const logOnce = (aborted: boolean): void => {
      if (logged) {
        return;
      }
      logged = true;
      const status = res.statusCode;
      const fields = {
        requestId,
        method: req.method,
        path,
        status,
        durationMs: Math.round(performance.now() - startedAt),
        ...(aborted ? { aborted: true } : {}),
      };
      if (status >= 500) {
        logger.error("request completed", fields);
      } else if (status >= 400) {
        logger.warn("request completed", fields);
      } else {
        logger.info("request completed", fields);
      }
    };

    res.on("finish", () => logOnce(false));
    // Client went away before the response finished: still one line, so
    // aborted traffic is visible instead of silently missing.
    res.on("close", () => logOnce(!res.writableEnded));
    next();
  };
}
