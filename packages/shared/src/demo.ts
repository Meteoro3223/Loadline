import { z } from "zod";

// Demo reset DTO (P3-T1). `POST /demo/reset` answers with how many example
// courses and tasks the workspace now holds, so the web can confirm the
// restore without refetching everything first. No workspace id, as usual.

export const demoResetResponseSchema = z.strictObject({
  demo: z.strictObject({
    courses: z.number().int().min(0),
    tasks: z.number().int().min(0),
  }),
});

export type DemoResetResponseDto = z.infer<typeof demoResetResponseSchema>;
