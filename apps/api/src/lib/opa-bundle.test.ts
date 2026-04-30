import { gunzipSync } from "node:zlib";

import type { PublishedPolicyVersionRecord } from "@acme/db";
import { describe, expect, it } from "vitest";

import { buildOpaBundle, createRoutingRego } from "./opa-bundle";

const publishedPolicies: PublishedPolicyVersionRecord[] = [
  {
    policy: {
      id: "45f96164-1e34-4282-a344-bf75216e010a",
      organizationId: "0faef1a3-1a0f-4cf6-96a0-a9382c006f17",
      name: "Audit readers",
      description: null,
      resourceType: "gatekeeper.audit_logs",
      action: "read",
      activeVersionId: "45f96164-1e34-4282-a344-bf75216e010b",
      createdBy: "4d94bf8f-b3d9-49d2-a737-932b40db673a",
      createdAt: "2026-01-02T12:00:00.000Z",
      updatedAt: "2026-01-02T12:00:00.000Z",
    },
    version: {
      id: "45f96164-1e34-4282-a344-bf75216e010b",
      policyId: "45f96164-1e34-4282-a344-bf75216e010a",
      version: 1,
      status: "published",
      packageName: "gatekeeper.policies.audit_readers",
      regoSource:
        'package gatekeeper.policies.audit_readers\nimport rego.v1\nallow if input.subject.attributes.team == "security"\n',
      tests: [],
      validationError: null,
      publishedAt: "2026-01-02T12:00:00.000Z",
      createdBy: "4d94bf8f-b3d9-49d2-a737-932b40db673a",
      createdAt: "2026-01-02T12:00:00.000Z",
      updatedAt: "2026-01-02T12:00:00.000Z",
    },
  },
];

describe("OPA bundle generation", () => {
  it("builds deterministic bundle checksums for unchanged policies", () => {
    const first = buildOpaBundle(publishedPolicies);
    const second = buildOpaBundle(publishedPolicies);

    expect(first.checksum).toBe(second.checksum);
    expect(first.etag).toBe(second.etag);
    expect(first.content.equals(second.content)).toBe(true);
  });

  it("routes matching published policies before falling back to baseline RBAC", () => {
    const routingRego = createRoutingRego(publishedPolicies);

    expect(routingRego).toContain("default matched_policy := false");
    expect(routingRego).toContain("matched_policy if {");
    expect(routingRego).toContain("allow if {\n  matched_policy");
    expect(routingRego).toContain(
      "allow if {\n  not matched_policy\n  data.gatekeeper.baseline.allow",
    );
  });

  it("includes active policy metadata and Rego modules in the tarball", () => {
    const bundle = buildOpaBundle(publishedPolicies);
    const tarballText = gunzipSync(bundle.content).toString("utf8");

    expect(tarballText).toContain("gatekeeper/authz.rego");
    expect(tarballText).toContain("gatekeeper/policies/audit_readers.rego");
    expect(tarballText).toContain(
      '"packageName": "gatekeeper.policies.audit_readers"',
    );
    expect(tarballText).toContain(
      "package gatekeeper.policies.audit_readers\nimport rego.v1\nallow",
    );
  });
});
