import { describe, expect, it } from "vitest";
import { EXPIRY_WARNING_DAYS, expiryPresentation } from "./federationStatus";

const now = Date.parse("2026-12-13T12:00:00Z");
const after = (days: number) => new Date(now + days * 86_400_000).toISOString();

describe("expiryPresentation", () => {
  it("is calm while the term has a while to run", () => {
    expect(expiryPresentation(after(EXPIRY_WARNING_DAYS + 1), now)).toEqual({
      note: `Expires in ${EXPIRY_WARNING_DAYS + 1} days`,
      tone: "ok",
    });
  });

  it("warns from the warning window on", () => {
    expect(expiryPresentation(after(EXPIRY_WARNING_DAYS), now).tone).toBe("warning");
    expect(expiryPresentation(after(0.5), now)).toEqual({
      note: "Expires within a day",
      tone: "warning",
    });
  });

  it("marks a term that has ended", () => {
    expect(expiryPresentation(after(0), now)).toEqual({ note: "Expired", tone: "error" });
    expect(expiryPresentation(after(-3), now).tone).toBe("error");
  });
});
