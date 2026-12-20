import { describe, expect, it, vi } from "vitest";
import { createLogger } from "./lib/logger.js";
import { createGracefulShutdown, registerShutdownHandlers } from "./shutdown.js";
import type { ClosableServer, SignalEmitter } from "./shutdown.js";

function fakeServer(closeBehaviour: "immediate" | "never" = "immediate"): {
  server: ClosableServer;
  calls: string[];
} {
  const calls: string[] = [];
  let closeCallback: ((error?: Error) => void) | undefined;
  const server: ClosableServer = {
    close: (callback) => {
      calls.push("close");
      closeCallback = callback;
      if (closeBehaviour === "immediate") {
        callback();
      }
    },
    closeIdleConnections: () => calls.push("closeIdleConnections"),
    closeAllConnections: () => {
      calls.push("closeAllConnections");
      closeCallback?.();
    },
  };
  return { server, calls };
}

function harness(closeBehaviour: "immediate" | "never" = "immediate", timeoutMs = 50) {
  const { server, calls } = fakeServer(closeBehaviour);
  const exits: number[] = [];
  const raw: string[] = [];
  const disconnect = vi.fn((): Promise<void> => Promise.resolve());
  const handler = createGracefulShutdown({
    server,
    disconnect,
    logger: createLogger({ write: (line) => raw.push(line) }),
    timeoutMs,
    exit: (code) => exits.push(code),
  });
  const lines = (): Record<string, unknown>[] =>
    raw.map((line) => JSON.parse(line) as Record<string, unknown>);
  return { handler, calls, exits, disconnect, lines };
}

describe("createGracefulShutdown", () => {
  it("closes the server, disconnects Prisma and exits 0", async () => {
    const { handler, calls, exits, disconnect, lines } = harness();
    await handler("SIGTERM");
    expect(calls).toEqual(["closeIdleConnections", "close"]);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(exits).toEqual([0]);
    expect(lines().map((line) => line["msg"])).toEqual(["shutdown started", "shutdown complete"]);
    expect(lines()[0]).toMatchObject({ signal: "SIGTERM" });
  });

  it("forces remaining connections closed after the timeout", async () => {
    const { handler, calls, exits, disconnect, lines } = harness("never", 20);
    await handler("SIGINT");
    expect(calls).toContain("closeAllConnections");
    expect(disconnect).toHaveBeenCalledOnce();
    expect(exits).toEqual([0]);
    expect(lines().some((line) => String(line["msg"]).includes("timed out"))).toBe(true);
  });

  it("a second signal forces immediate exit", async () => {
    const { handler, calls, exits } = harness("never", 60_000);
    const first = handler("SIGTERM");
    await handler("SIGTERM");
    expect(calls).toContain("closeAllConnections");
    expect(exits).toEqual([1]);
    // Let the first shutdown settle so no timer leaks into other tests.
    await first;
  });

  it("exits 1 when the database disconnect fails", async () => {
    const { server } = fakeServer();
    const exits: number[] = [];
    const handler = createGracefulShutdown({
      server,
      disconnect: () => Promise.reject(new Error("disconnect failed")),
      logger: createLogger({ write: () => undefined }),
      exit: (code) => exits.push(code),
    });
    await handler("SIGTERM");
    expect(exits).toEqual([1]);
  });
});

describe("registerShutdownHandlers", () => {
  it("wires SIGTERM and SIGINT to the handler", async () => {
    const listeners = new Map<string, () => void>();
    const emitter: SignalEmitter = {
      on: (signal, listener) => listeners.set(signal, listener),
    };
    const seen: string[] = [];
    registerShutdownHandlers((signal) => {
      seen.push(signal);
      return Promise.resolve();
    }, emitter);
    listeners.get("SIGTERM")?.();
    listeners.get("SIGINT")?.();
    expect(seen).toEqual(["SIGTERM", "SIGINT"]);
  });
});
