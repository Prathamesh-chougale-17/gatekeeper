import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

import type { PublishedPolicyVersionRecord } from "@acme/db";

export type PolicyBundle = {
  content: Buffer;
  checksum: string;
  etag: string;
};

const BASELINE_REASON = "Baseline Gatekeeper policy allowed this request";

const escapeRegoString = (value: string): string => JSON.stringify(value);

const packageToDataPath = (packageName: string): string =>
  `data.${packageName.replace(/^data\./, "")}`;

const packageToFilePath = (packageName: string): string =>
  `${packageName.replace(/\./g, "/")}.rego`;

const createBaselineRego = (): string => `package gatekeeper.baseline
import rego.v1

privileged_role if input.subject.role == "owner"
privileged_role if input.subject.role == "admin"

member_role if input.subject.role == "member"
member_role if privileged_role

matched if {
  input.resource.type == "gatekeeper.members"
  input.action == "read"
}

matched if {
  input.resource.type == "gatekeeper.audit_logs"
  input.action == "read"
}

matched if {
  input.resource.type == "gatekeeper.invitations"
  input.action == "create"
}

matched if {
  input.resource.type == "gatekeeper.webhooks"
  input.action == "manage"
}

allow if {
  input.resource.type == "gatekeeper.members"
  input.action == "read"
  member_role
}

allow if {
  input.resource.type == "gatekeeper.audit_logs"
  input.action == "read"
  privileged_role
}

allow if {
  input.resource.type == "gatekeeper.invitations"
  input.action == "create"
  privileged_role
}

allow if {
  input.resource.type == "gatekeeper.webhooks"
  input.action == "manage"
  privileged_role
}

reason := ${escapeRegoString(BASELINE_REASON)} if allow
`;

const createPolicyMatchRuleName = (policyVersionId: string): string =>
  `policy_${policyVersionId.replace(/-/g, "_")}_match`;

export const createRoutingRego = (
  publishedPolicies: PublishedPolicyVersionRecord[],
): string => {
  const policyBlocks = publishedPolicies
    .map(({ policy, version }) => {
      const matchRule = createPolicyMatchRuleName(version.id);
      const dataPath = packageToDataPath(version.packageName);

      return `${matchRule} if {
  input.organizationId == ${escapeRegoString(policy.organizationId)}
  input.resource.type == ${escapeRegoString(policy.resourceType)}
  input.action == ${escapeRegoString(policy.action)}
}

matched_policy if { ${matchRule} }

allow if {
  matched_policy
  ${matchRule}
  ${dataPath}.allow with input as input
}

reason := ${dataPath}.reason if {
  ${matchRule}
  ${dataPath}.reason with input as input
}

reason := "Policy allowed this request" if {
  ${matchRule}
  ${dataPath}.allow with input as input
  not ${dataPath}.reason with input as input
}

reason := "Policy denied this request" if {
  ${matchRule}
  not ${dataPath}.allow with input as input
  not ${dataPath}.reason with input as input
}

policy_id := ${escapeRegoString(policy.id)} if { ${matchRule} }
policy_version_id := ${escapeRegoString(version.id)} if { ${matchRule} }`;
    })
    .join("\n\n");

  return `package gatekeeper.authz
import rego.v1

default allow := false
default reason := "No published policy matched this request"
default policy_id := null
default policy_version_id := null
default matched_policy := false

allow if {
  not matched_policy
  data.gatekeeper.baseline.allow with input as input
}

reason := data.gatekeeper.baseline.reason if {
  not matched_policy
  data.gatekeeper.baseline.allow with input as input
}

reason := "Baseline Gatekeeper policy denied this request" if {
  not matched_policy
  data.gatekeeper.baseline.matched with input as input
  not data.gatekeeper.baseline.allow with input as input
}

${policyBlocks}

decision := {
  "allowed": allow,
  "reason": reason,
  "policy_id": policy_id,
  "policy_version_id": policy_version_id,
}
`;
};

const writeTarString = (
  buffer: Buffer,
  offset: number,
  length: number,
  value: string,
): void => {
  buffer.write(value.slice(0, length), offset, length, "utf8");
};

const writeTarOctal = (
  buffer: Buffer,
  offset: number,
  length: number,
  value: number,
): void => {
  const octal = value.toString(8).padStart(length - 1, "0");
  buffer.write(`${octal}\0`, offset, length, "ascii");
};

const createTarEntry = (name: string, content: Buffer): Buffer => {
  const header = Buffer.alloc(512);

  writeTarString(header, 0, 100, name);
  writeTarOctal(header, 100, 8, 0o644);
  writeTarOctal(header, 108, 8, 0);
  writeTarOctal(header, 116, 8, 0);
  writeTarOctal(header, 124, 12, content.length);
  writeTarOctal(header, 136, 12, 0);
  header.fill(" ", 148, 156);
  header.write("0", 156, 1, "ascii");
  writeTarString(header, 257, 6, "ustar");
  writeTarString(header, 263, 2, "00");

  let checksum = 0;
  for (const byte of header) {
    checksum += byte;
  }

  const checksumValue = checksum.toString(8).padStart(6, "0");
  header.write(`${checksumValue}\0 `, 148, 8, "ascii");

  const paddingLength = (512 - (content.length % 512)) % 512;
  return Buffer.concat([header, content, Buffer.alloc(paddingLength)]);
};

const createTarball = (
  files: Array<{ name: string; content: string }>,
): Buffer => {
  const entries = files.map((file) =>
    createTarEntry(file.name, Buffer.from(file.content, "utf8")),
  );
  return Buffer.concat([...entries, Buffer.alloc(1024)]);
};

const createBundleRevision = (
  publishedPolicies: PublishedPolicyVersionRecord[],
): string => {
  const payload = publishedPolicies.map(({ policy, version }) => ({
    policyId: policy.id,
    organizationId: policy.organizationId,
    resourceType: policy.resourceType,
    action: policy.action,
    activeVersionId: policy.activeVersionId,
    versionId: version.id,
    version: version.version,
    packageName: version.packageName,
    regoSource: version.regoSource,
    publishedAt: version.publishedAt,
    updatedAt: version.updatedAt,
  }));

  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
};

const getBundleGeneratedAt = (
  publishedPolicies: PublishedPolicyVersionRecord[],
): string =>
  publishedPolicies.reduce((latest, { policy, version }) => {
    const candidates = [
      policy.updatedAt,
      version.updatedAt,
      version.publishedAt,
    ].filter((value): value is string => Boolean(value));
    const candidate = candidates.reduce(
      (max, value) => (value > max ? value : max),
      latest,
    );

    return candidate > latest ? candidate : latest;
  }, "1970-01-01T00:00:00.000Z");

export const buildOpaBundle = (
  publishedPolicies: PublishedPolicyVersionRecord[],
): PolicyBundle => {
  const revision = createBundleRevision(publishedPolicies);
  const generatedAt = getBundleGeneratedAt(publishedPolicies);
  const files = [
    {
      name: ".manifest",
      content: JSON.stringify(
        {
          revision,
          roots: ["gatekeeper"],
          metadata: {
            generatedAt,
          },
        },
        null,
        2,
      ),
    },
    {
      name: "data.json",
      content: JSON.stringify(
        {
          gatekeeper: {
            bundle: {
              generatedAt,
              policies: publishedPolicies.map(({ policy, version }) => ({
                id: policy.id,
                versionId: version.id,
                organizationId: policy.organizationId,
                resourceType: policy.resourceType,
                action: policy.action,
                packageName: version.packageName,
              })),
            },
          },
        },
        null,
        2,
      ),
    },
    {
      name: "gatekeeper/baseline.rego",
      content: createBaselineRego(),
    },
    {
      name: "gatekeeper/authz.rego",
      content: createRoutingRego(publishedPolicies),
    },
    ...publishedPolicies.map(({ version }) => ({
      name: packageToFilePath(version.packageName),
      content: version.regoSource,
    })),
  ];

  const tarball = createTarball(files);
  const content = gzipSync(tarball);
  const checksum = createHash("sha256").update(content).digest("hex");

  return {
    content,
    checksum,
    etag: `sha256-${checksum}`,
  };
};

export const extractRegoPackageName = (regoSource: string): string | null => {
  const match = regoSource.match(
    /^\s*package\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)/m,
  );
  return match?.[1] ?? null;
};

export const validateRegoModule = (
  regoSource: string,
): { packageName: string } => {
  const packageName = extractRegoPackageName(regoSource);

  if (!packageName) {
    throw new Error("Rego source must declare a package.");
  }

  if (!packageName.startsWith("gatekeeper.policies.")) {
    throw new Error("Rego package must start with gatekeeper.policies.");
  }

  if (!/\ballow\b/.test(regoSource)) {
    throw new Error("Rego source must define an allow decision.");
  }

  return { packageName };
};
