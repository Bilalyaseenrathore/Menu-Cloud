import { describe, expect, it } from "vitest";
import { createUploadAdmission } from "./uploadConcurrency";

describe("menu upload admission", () => {
  it("caps concurrent uploads and safely releases completed slots", () => {
    const admission = createUploadAdmission(5);
    const releases = Array.from({ length: 50 }, () => admission.tryAcquire());
    const accepted = releases.filter((release): release is () => void => release !== null);

    expect(accepted).toHaveLength(5);
    expect(releases.filter((release) => release === null)).toHaveLength(45);

    accepted[0]();
    accepted[0]();
    expect(admission.tryAcquire()).not.toBeNull();
  });
});
