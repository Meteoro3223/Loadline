import type { RankableTask } from "@proyecto-c/core";

// Zod schemas and DTO types shared by the api and web apps (P2 onwards).
export * from "./courses.js";

/** Re-exported from `core` so workspace type resolution stays covered (ADR-0003). */
export type { RankableTask };
