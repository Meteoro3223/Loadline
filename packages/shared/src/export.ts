import { z } from "zod";
import { availabilityDtoSchema } from "./availability.js";
import { courseDtoSchema } from "./courses.js";
import { taskDtoSchema } from "./tasks.js";

// Workspace JSON export (P3-T7): the user's safety copy while there are no
// accounts. The export is versioned so a future import can tell formats
// apart, and it deliberately carries no `workspaceId` or `tokenHash` at any
// level: ownership and credentials never leave the API. Course and task ids
// are kept so task -> course references stay intact inside the file.

export const WORKSPACE_EXPORT_VERSION = 1;

export const workspaceExportSchema = z.strictObject({
  version: z.literal(WORKSPACE_EXPORT_VERSION),
  exportedAt: z.iso.datetime(),
  timezone: z.string().min(1),
  courses: z.array(courseDtoSchema),
  tasks: z.array(taskDtoSchema),
  availability: availabilityDtoSchema,
});

export type WorkspaceExportDto = z.infer<typeof workspaceExportSchema>;
