/**
 * The depth tier rule, and its teeth.
 *
 * The rule is the owner's: "Documented only with S1/S2."
 *
 * The case that matters most is the one where a stored confidence says
 * `documented` and the source class does NOT support it. That is the
 * defect the rule exists to catch, so the test asserts the COMPUTED
 * label refuses to follow the stored word.
 */
import { describe, expect, it } from "vitest";
import {
  DEPTH_EVIDENCE_LABELS,
  depthEvidenceLabel,
  depthEvidenceLabelText,
  expectedStoredConfidence,
  sourceClassCanDocument,
} from "../src/lib/depth-tier.js";

describe("the depth tier rule", () => {
  it("calls an S1 claim Documented", () => {
    expect(depthEvidenceLabel({ sourceClass: "S1" })).toBe("documented");
  });

  it("calls an S2 claim Documented", () => {
    expect(depthEvidenceLabel({ sourceClass: "S2" })).toBe("documented");
  });

  it("calls an S3 claim Likely", () => {
    expect(depthEvidenceLabel({ sourceClass: "S3" })).toBe("likely");
  });

  it("calls an S4 claim Likely", () => {
    expect(depthEvidenceLabel({ sourceClass: "S4" })).toBe("likely");
  });

  it("calls an S5 claim Likely", () => {
    expect(depthEvidenceLabel({ sourceClass: "S5" })).toBe("likely");
  });

  it("calls an S6 claim Unverified, because a reference work is not a source", () => {
    expect(depthEvidenceLabel({ sourceClass: "S6" })).toBe("unverified");
  });

  it("calls an S7 claim Unverified", () => {
    expect(depthEvidenceLabel({ sourceClass: "S7" })).toBe("unverified");
  });

  it("calls a claim with no source class Unverified", () => {
    expect(depthEvidenceLabel({ sourceClass: null })).toBe("unverified");
    expect(depthEvidenceLabel({})).toBe("unverified");
    expect(depthEvidenceLabel({ sourceClass: "" })).toBe("unverified");
  });

  it("calls a claim with an unknown source class Unverified", () => {
    expect(depthEvidenceLabel({ sourceClass: "S9" })).toBe("unverified");
    expect(depthEvidenceLabel({ sourceClass: "primary" })).toBe("unverified");
  });

  // ── The teeth ───────────────────────────────────────────────────────────

  it("REFUSES to call an S3 claim Documented even when the row says so", () => {
    // The editor's word says 'documented'. The source class is S3.
    // The rule computes the label, so the label is Likely.
    const row = { sourceClass: "S3", storedConfidence: "documented" };
    expect(depthEvidenceLabel(row)).toBe("likely");
    expect(row.storedConfidence).toBe("documented");
  });

  it("REFUSES to call an S6 claim Likely", () => {
    expect(depthEvidenceLabel({ sourceClass: "S6" })).not.toBe("likely");
    expect(depthEvidenceLabel({ sourceClass: "S6" })).not.toBe("documented");
  });

  it("lets a dispute win over the tier", () => {
    // An S1 claim whose sources conflict is Disputed, not Documented.
    expect(depthEvidenceLabel({ sourceClass: "S1", disputed: true })).toBe(
      "disputed",
    );
    expect(depthEvidenceLabel({ sourceClass: "S6", disputed: true })).toBe(
      "disputed",
    );
  });

  it("does not treat a false dispute as one", () => {
    expect(depthEvidenceLabel({ sourceClass: "S1", disputed: false })).toBe(
      "documented",
    );
    expect(depthEvidenceLabel({ sourceClass: "S1", disputed: null })).toBe(
      "documented",
    );
  });

  // ── The class helper ────────────────────────────────────────────────────

  it("lets only S1 and S2 carry a Documented claim", () => {
    expect(sourceClassCanDocument("S1")).toBe(true);
    expect(sourceClassCanDocument("S2")).toBe(true);
    for (const cls of ["S3", "S4", "S5", "S6", "S7", "", null]) {
      expect(sourceClassCanDocument(cls)).toBe(false);
    }
  });

  // ── The stored value ────────────────────────────────────────────────────

  it("expects the stored confidence to match the computed tier", () => {
    expect(expectedStoredConfidence("S1")).toBe("documented");
    expect(expectedStoredConfidence("S2")).toBe("documented");
    expect(expectedStoredConfidence("S3")).toBe("likely");
    expect(expectedStoredConfidence("S5")).toBe("likely");
    expect(expectedStoredConfidence("S6")).toBe("unverified");
    expect(expectedStoredConfidence("S7")).toBe("unverified");
    expect(expectedStoredConfidence(null)).toBe("unverified");
  });

  it("reads the source class case-insensitively", () => {
    expect(depthEvidenceLabel({ sourceClass: "s1" })).toBe("documented");
    expect(depthEvidenceLabel({ sourceClass: " s3 " })).toBe("likely");
  });

  it("uses the house label vocabulary and no other", () => {
    expect(depthEvidenceLabelText({ sourceClass: "S1" })).toBe("Documented");
    expect(depthEvidenceLabelText({ sourceClass: "S3" })).toBe("Likely");
    expect(depthEvidenceLabelText({ sourceClass: "S6" })).toBe("Unverified");
    expect(depthEvidenceLabelText({ sourceClass: "S1", disputed: true })).toBe(
      "Disputed",
    );
    expect(Object.keys(DEPTH_EVIDENCE_LABELS).sort()).toEqual([
      "disputed",
      "documented",
      "likely",
      "unverified",
    ]);
  });
});
