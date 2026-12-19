import { ValidationError } from "../errors.js";

// Structural view of a Zod schema, so the API does not need its own `zod`
// dependency: the schemas themselves live in `@proyecto-c/shared`.
interface SafeParseSchema<T> {
  safeParse(
    data: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

// Validates external input at the edge. Failures become the common
// `VALIDATION_ERROR` shape with one detail entry per issue.
export function parseOrThrow<T>(schema: SafeParseSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  throw new ValidationError(
    result.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  );
}
