import { describe, expect, it } from "vitest";
import { createConfirmQueue } from "./ConfirmDialog.js";

const options = { title: "¿Eliminar la tarea «X»?", confirmLabel: "Eliminar" };

describe("createConfirmQueue", () => {
  it("resolves true when the user confirms", async () => {
    const seen: unknown[] = [];
    const queue = createConfirmQueue((pending) => seen.push(pending?.options.title ?? null));
    const result = queue.request(options);
    queue.settle(true);
    await expect(result).resolves.toBe(true);
    expect(seen).toEqual([options.title, null]);
  });

  it("resolves false when the user cancels", async () => {
    const queue = createConfirmQueue(() => undefined);
    const result = queue.request(options);
    queue.settle(false);
    await expect(result).resolves.toBe(false);
  });

  it("resolves a superseded request as cancelled", async () => {
    const queue = createConfirmQueue(() => undefined);
    const first = queue.request(options);
    const second = queue.request({ ...options, title: "¿Eliminar la tarea «Y»?" });
    await expect(first).resolves.toBe(false);
    queue.settle(true);
    await expect(second).resolves.toBe(true);
  });

  it("ignores settle when nothing is pending", () => {
    const seen: unknown[] = [];
    const queue = createConfirmQueue((pending) => seen.push(pending));
    queue.settle(true);
    expect(seen).toEqual([null]);
  });
});
