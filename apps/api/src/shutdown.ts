import type { Logger } from "./lib/logger.js";

// Graceful shutdown (P3-T8). Railway sends SIGTERM on redeploy and when the
// free service sleeps: stop accepting connections, let in-flight requests
// finish (bounded by a timeout), disconnect Prisma, exit 0. A second signal
// forces an immediate exit. Everything is injected so tests drive it with a
// fake server and never kill the test process.

export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;

// Structural subset of `http.Server` so tests can pass a fake.
export interface ClosableServer {
  close(callback: (error?: Error) => void): void;
  closeIdleConnections?: () => void;
  closeAllConnections?: () => void;
}

export interface GracefulShutdownOptions {
  server: ClosableServer;
  // Prisma `$disconnect` in production.
  disconnect: () => Promise<void>;
  logger: Logger;
  timeoutMs?: number;
  // `process.exit` in production; a recorder in tests.
  exit?: (code: number) => void;
}

export type ShutdownHandler = (signal: string) => Promise<void>;

export function createGracefulShutdown(options: GracefulShutdownOptions): ShutdownHandler {
  const timeoutMs = options.timeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  const exit = options.exit ?? ((code: number): void => process.exit(code));
  let shuttingDown = false;

  return async (signal: string): Promise<void> => {
    if (shuttingDown) {
      options.logger.warn("second signal received, forcing exit", { signal });
      options.server.closeAllConnections?.();
      exit(1);
      return;
    }
    shuttingDown = true;
    options.logger.info("shutdown started", { signal, timeoutMs });

    // Idle keep-alive sockets would otherwise hold `close()` open until
    // their own timeout; in-flight requests are left alone.
    options.server.closeIdleConnections?.();

    const closed = new Promise<void>((resolve) => {
      options.server.close(() => resolve());
    });
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(true), timeoutMs);
      timer.unref();
    });
    const didTimeOut = await Promise.race([closed.then(() => false), timedOut]);
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    if (didTimeOut) {
      options.logger.warn("shutdown timed out, closing remaining connections", { timeoutMs });
      options.server.closeAllConnections?.();
      await closed;
    }

    try {
      await options.disconnect();
    } catch (err) {
      options.logger.error("database disconnect failed during shutdown", { err });
      exit(1);
      return;
    }

    options.logger.info("shutdown complete", { signal });
    exit(0);
  };
}

// Minimal emitter shape so tests can use a fake instead of `process`.
export interface SignalEmitter {
  on(signal: "SIGTERM" | "SIGINT", listener: () => void): unknown;
}

export function registerShutdownHandlers(
  handler: ShutdownHandler,
  emitter: SignalEmitter = process,
): void {
  emitter.on("SIGTERM", () => void handler("SIGTERM"));
  emitter.on("SIGINT", () => void handler("SIGINT"));
}
