import type { RankableTask } from "@loadline/core";

// Zod schemas and DTO types shared by the api and web apps (P2 onwards).
export * from "./availability.js";
export * from "./courses.js";
export * from "./export.js";
export * from "./demo.js";
export * from "./sessions.js";
export * from "./tasks.js";
export * from "./today.js";

/** Re-exported from `core` so workspace type resolution stays covered (ADR-0003). */
export type { RankableTask };
