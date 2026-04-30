import { describe, expect, it } from "vitest";

import {
  buildGuidedPolicyRego,
  createGuidedPolicyPackageName,
} from "./policy-builder";

describe("guided policy builder", () => {
  it("generates default-deny Rego for selected roles", () => {
    const result = buildGuidedPolicyRego({
      name: "Audit Readers",
      target: {
        label: "audit logs",
        resourceType: "gatekeeper.audit_logs",
        action: "read",
      },
      allowedRoles: ["admin", "owner"],
    });

    expect(result.packageName).toBe("gatekeeper.policies.audit_readers");
    expect(result.hasAllowRules).toBe(true);
    expect(result.regoSource).toContain("default allow := false");
    expect(result.regoSource).toContain('input.subject.role == "owner"');
    expect(result.regoSource).toContain('input.subject.role == "admin"');
    expect(result.summary).toBe(
      "Allow owner and admin to read audit logs. Deny everyone else.",
    );
  });

  it("allows member role access", () => {
    const result = buildGuidedPolicyRego({
      name: "Member directory",
      target: {
        label: "member directory",
        resourceType: "gatekeeper.members",
        action: "read",
      },
      allowedRoles: ["member"],
    });

    expect(result.regoSource).toContain('input.subject.role == "member"');
  });

  it("generates user id and lowercase email allow rules", () => {
    const result = buildGuidedPolicyRego({
      name: "Named users",
      target: {
        label: "audit logs",
        resourceType: "gatekeeper.audit_logs",
        action: "read",
      },
      allowedUsers: [
        { id: " user-1 ", label: "Priya", email: "PRIYA@EXAMPLE.COM" },
        { id: "user-1", label: "Duplicate" },
      ],
      allowedEmails: ["PRIYA@EXAMPLE.COM", "priya@example.com"],
    });

    expect(
      result.regoSource.match(/input\.subject\.id == "user-1"/g),
    ).toHaveLength(1);
    expect(
      result.regoSource.match(/lower\(input\.subject\.email\)/g),
    ).toHaveLength(1);
    expect(result.regoSource).toContain('"priya@example.com"');
    expect(result.summary).toContain(
      "Priya (priya@example.com, subject id user-1)",
    );
  });

  it("supports resource owner access", () => {
    const result = buildGuidedPolicyRego({
      name: "Owner access",
      target: {
        label: "custom resource",
        resourceType: "gatekeeper.custom",
        action: "read",
      },
      allowResourceOwner: true,
    });

    expect(result.regoSource).toContain(
      "input.subject.id == input.resource.ownerId",
    );
  });

  it("adds method and path target guards", () => {
    const result = buildGuidedPolicyRego({
      name: "Webhook operators",
      target: {
        label: "webhook endpoints",
        resourceType: "gatekeeper.webhooks",
        action: "manage",
        requests: [
          { method: "get", path: "/api/v1/webhooks" },
          { method: "POST", path: "/api/v1/webhooks" },
        ],
      },
      allowedRoles: ["admin"],
    });

    expect(result.regoSource).toContain("request_match if");
    expect(result.regoSource).toContain('input.context.method == "GET"');
    expect(result.regoSource).toContain(
      'input.context.path == "/api/v1/webhooks"',
    );
    expect(result.regoSource).toContain('input.context.method == "POST"');
  });

  it("adds advanced attribute constraints to every allow rule", () => {
    const result = buildGuidedPolicyRego({
      name: "Security team",
      target: {
        label: "audit logs",
        resourceType: "gatekeeper.audit_logs",
        action: "read",
      },
      allowedRoles: ["admin"],
      allowedEmails: ["security@example.com"],
      conditions: [
        { scope: "subject", key: "department", value: "security" },
        { scope: "resource", key: "environment", value: "production" },
        { scope: "context", key: "risk", value: "low" },
      ],
    });

    expect(
      result.regoSource.match(/input\.subject\.attributes\["department"\]/g),
    ).toHaveLength(2);
    expect(result.regoSource).toContain(
      'input.resource.attributes["environment"] == "production"',
    );
    expect(result.regoSource).toContain(
      'input.context.attributes["risk"] == "low"',
    );
  });

  it("marks an empty allow list as not savable while keeping valid Rego", () => {
    const result = buildGuidedPolicyRego({
      name: "Empty policy",
      target: {
        label: "audit logs",
        resourceType: "gatekeeper.audit_logs",
        action: "read",
      },
    });

    expect(result.hasAllowRules).toBe(false);
    expect(result.regoSource).toContain("default allow := false");
    expect(result.regoSource).not.toContain("allow if {");
  });

  it("creates valid package names from messy names", () => {
    expect(
      createGuidedPolicyPackageName(
        "2026 Audit Readers!",
        "gatekeeper.audit_logs",
        "read",
      ),
    ).toBe("gatekeeper.policies.p_2026_audit_readers");
    expect(
      createGuidedPolicyPackageName("   ", "gatekeeper.webhooks", "manage"),
    ).toBe("gatekeeper.policies.gatekeeper_webhooks_manage");
  });
});
