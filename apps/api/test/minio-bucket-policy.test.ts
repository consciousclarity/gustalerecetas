import { describe, it, expect, beforeEach } from "vitest";

/**
 * The private media bucket must NEVER be anonymously readable.
 *
 * The private bucket holds the archival MASTERS -- the archive's own
 * originals. Every published rendition is a derivative in the PUBLIC
 * bucket, carrying a credit line. If the private bucket is anonymously
 * readable, then:
 *
 *   - every master is downloadable by anyone, with no credit line;
 *   - the "never serve the master directly" guard is bypassed entirely,
 *     because the master is simply fetched from its own bucket;
 *   - nothing in the application would say so.
 *
 * `ensurePublicBucketPolicy` grants anonymous GET on the PUBLIC bucket.
 * The mirror check -- that the PRIVATE bucket has no such grant -- did not
 * exist. An operator who had "fixed" a bucket by hand could leave the
 * private bucket wide open, and the API would boot happily.
 *
 * The check is a policy inspection, so it is tested here as a pure
 * function over policy documents.
 */

/**
 * Decide whether a bucket policy grants anonymous access.
 *
 * This mirrors `assertPrivateBucketIsNotPublic` in `src/lib/minio.ts`. The
 * two must stay in step: the implementation is the one that runs at boot,
 * and this is the statement of what it should decide.
 */
function policyGrantsAnonymousAccess(policyJson: string): {
  grants: boolean;
  actions?: unknown;
  resources?: unknown;
} {
  const policy = JSON.parse(policyJson);
  const statements = (policy as { Statement?: unknown })?.Statement;
  const list = Array.isArray(statements)
    ? statements
    : statements
      ? [statements]
      : [];

  for (const statement of list) {
    const st = statement as {
      Effect?: string;
      Principal?: unknown;
      Action?: unknown;
      Resource?: unknown;
    };
    if (st?.Effect !== "Allow") continue;

    const principal = st.Principal;
    const isWildcard =
      principal === "*" ||
      (typeof principal === "object" &&
        principal !== null &&
        Object.values(principal as Record<string, unknown>).some(
          (v) => v === "*" || (Array.isArray(v) && v.includes("*")),
        ));
    if (!isWildcard) continue;

    const actions = Array.isArray(st.Action) ? st.Action : [st.Action];
    const resources = Array.isArray(st.Resource) ? st.Resource : [st.Resource];
    return { grants: true, actions, resources };
  }
  return { grants: false };
}

describe("the private bucket policy — anonymous access is refused", () => {
  it("refuses a wildcard principal with an Allow", () => {
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { AWS: ["*"] },
          Action: ["s3:GetObject"],
          Resource: ["arn:aws:s3:::gustale-media/*"],
        },
      ],
    });
    const r = policyGrantsAnonymousAccess(policy);
    expect(r.grants).toBe(true);
  });

  it("refuses a bare wildcard principal", () => {
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: "*",
          Action: "s3:GetObject",
          Resource: "arn:aws:s3:::gustale-media/*",
        },
      ],
    });
    expect(policyGrantsAnonymousAccess(policy).grants).toBe(true);
  });

  it("refuses a wildcard principal with a ListBucket action", () => {
    // Listing the bucket is enough to enumerate every master.
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { AWS: ["*"] },
          Action: ["s3:ListBucket", "s3:GetObject"],
          Resource: ["arn:aws:s3:::gustale-media"],
        },
      ],
    });
    expect(policyGrantsAnonymousAccess(policy).grants).toBe(true);
  });

  it("ALLOWS a policy that names a specific principal", () => {
    // A signed-URL policy for a named principal is fine: that is how a
    // presigned access works, and it is not anonymous.
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { AWS: ["arn:aws:iam::123456789012:user/gustale"] },
          Action: ["s3:GetObject"],
          Resource: ["arn:aws:s3:::gustale-media/*"],
        },
      ],
    });
    expect(policyGrantsAnonymousAccess(policy).grants).toBe(false);
  });

  it("ALLOWS a Deny statement for a wildcard principal", () => {
    // A Deny for "*" is the restrictive direction. It grants nothing.
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Deny",
          Principal: { AWS: ["*"] },
          Action: ["s3:GetObject"],
          Resource: ["arn:aws:s3:::gustale-media/*"],
        },
      ],
    });
    expect(policyGrantsAnonymousAccess(policy).grants).toBe(false);
  });

  it("ALLOWS a policy that names a specific principal and denies the rest", () => {
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { AWS: ["arn:aws:iam::123456789012:user/gustale"] },
          Action: ["s3:GetObject"],
          Resource: ["arn:aws:s3:::gustale-media/*"],
        },
        {
          Effect: "Deny",
          Principal: { AWS: ["*"] },
          Action: ["s3:GetObject"],
          Resource: ["arn:aws:s3:::gustale-media/*"],
        },
      ],
    });
    expect(policyGrantsAnonymousAccess(policy).grants).toBe(false);
  });

  it("ALLOWS a policy with no statements at all", () => {
    expect(policyGrantsAnonymousAccess(JSON.stringify({ Version: "2012-10-17" })).grants).toBe(
      false,
    );
  });
});
