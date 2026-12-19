import { describe, expect, it } from "vitest";
import { filenameFromContentDisposition } from "./download.js";

const FALLBACK = "loadline-export.json";

describe("filenameFromContentDisposition", () => {
  it("reads the quoted filename the API sends", () => {
    expect(
      filenameFromContentDisposition(
        'attachment; filename="loadline-export-2030-01-07.json"',
        FALLBACK,
      ),
    ).toBe("loadline-export-2030-01-07.json");
  });

  it("reads unquoted and RFC 5987 filenames", () => {
    expect(filenameFromContentDisposition("attachment; filename=export.json", FALLBACK)).toBe(
      "export.json",
    );
    expect(
      filenameFromContentDisposition(
        "attachment; filename*=UTF-8''loadline-export-2030-01-07.json",
        FALLBACK,
      ),
    ).toBe("loadline-export-2030-01-07.json");
  });

  it("falls back when the header is missing or has no filename", () => {
    expect(filenameFromContentDisposition(null, FALLBACK)).toBe(FALLBACK);
    expect(filenameFromContentDisposition("attachment", FALLBACK)).toBe(FALLBACK);
    expect(filenameFromContentDisposition('attachment; filename=""', FALLBACK)).toBe(FALLBACK);
  });

  it("strips path separators from a hostile filename", () => {
    expect(
      filenameFromContentDisposition('attachment; filename="../../etc/passwd"', FALLBACK),
    ).toBe("passwd");
  });
});
