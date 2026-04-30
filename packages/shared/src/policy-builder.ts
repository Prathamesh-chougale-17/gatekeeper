import type { AuthRole } from "./contracts";

export type GuidedPolicyRequestScope = {
  method: string;
  path: string;
};

export type GuidedPolicyAttributeCondition = {
  scope: "subject" | "resource" | "context";
  key: string;
  value: string;
};

export type GuidedPolicyUser = {
  id: string;
  label?: string | null;
  email?: string | null;
};

export type GuidedPolicyInput = {
  name: string;
  target: {
    label?: string | null;
    resourceType: string;
    action: string;
    requests?: GuidedPolicyRequestScope[];
  };
  allowedRoles?: AuthRole[];
  allowedUsers?: GuidedPolicyUser[];
  allowedEmails?: string[];
  allowResourceOwner?: boolean;
  conditions?: GuidedPolicyAttributeCondition[];
};

export type GuidedPolicyBuildResult = {
  packageName: string;
  regoSource: string;
  summary: string;
  hasAllowRules: boolean;
};

const ROLE_ORDER: AuthRole[] = ["owner", "admin", "member"];

const compactUnique = (values: string[]) => {
  const seen = new Set<string>();

  return values
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => {
      if (seen.has(value)) {
        return false;
      }

      seen.add(value);
      return true;
    });
};

const normalizeRoles = (roles: AuthRole[] | undefined) => {
  const roleSet = new Set(roles ?? []);

  return ROLE_ORDER.filter((role) => roleSet.has(role));
};

const normalizeEmails = (emails: string[] | undefined) =>
  compactUnique((emails ?? []).map((email) => email.toLowerCase()));

const normalizeUsers = (users: GuidedPolicyUser[] | undefined) => {
  const seen = new Set<string>();

  return (users ?? [])
    .map((user) => ({
      id: user.id.trim(),
      label: user.label?.trim() || null,
      email: user.email?.trim().toLowerCase() || null,
    }))
    .filter((user) => {
      if (!user.id || seen.has(user.id)) {
        return false;
      }

      seen.add(user.id);
      return true;
    });
};

const normalizeRequests = (requests: GuidedPolicyRequestScope[] | undefined) =>
  compactUnique(
    (requests ?? []).map((request) => {
      const method = request.method.trim().toUpperCase();
      const path = request.path.trim();

      return method && path ? `${method} ${path}` : "";
    }),
  ).map((request) => {
    const separatorIndex = request.indexOf(" ");

    return {
      method: request.slice(0, separatorIndex),
      path: request.slice(separatorIndex + 1),
    };
  });

const normalizeConditions = (
  conditions: GuidedPolicyAttributeCondition[] | undefined,
) =>
  (conditions ?? [])
    .map((condition) => ({
      ...condition,
      key: condition.key.trim(),
      value: condition.value.trim(),
    }))
    .filter((condition) => condition.key && condition.value);

const toRegoString = (value: string) => JSON.stringify(value);

const normalizePackageSegment = (value: string) => {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");

  if (!normalized) {
    return "policy";
  }

  return /^[a-z_]/.test(normalized) ? normalized : `p_${normalized}`;
};

export const createGuidedPolicyPackageName = (
  name: string,
  resourceType: string,
  action: string,
) => {
  const preferred = normalizePackageSegment(name);
  const fallback = normalizePackageSegment(`${resourceType}_${action}`);

  return `gatekeeper.policies.${preferred === "policy" ? fallback : preferred}`;
};

const createConditionLine = (condition: GuidedPolicyAttributeCondition) => {
  const attributePath = {
    context: "input.context.attributes",
    resource: "input.resource.attributes",
    subject: "input.subject.attributes",
  }[condition.scope];

  return `${attributePath}[${toRegoString(condition.key)}] == ${toRegoString(
    condition.value,
  )}`;
};

const renderBlock = (head: string, lines: string[]) =>
  `${head} {\n${lines.map((line) => `  ${line}`).join("\n")}\n}`;

const humanizeTarget = (target: GuidedPolicyInput["target"]) =>
  target.label?.trim() ||
  `${target.resourceType.trim() || "selected resource"} ${target.action.trim() || "action"}`;

const shortenSubjectId = (id: string) =>
  id.length > 12 ? `${id.slice(0, 8)}...${id.slice(-4)}` : id;

const summarizeUser = (user: GuidedPolicyUser) => {
  const subjectId = `subject id ${shortenSubjectId(user.id)}`;

  if (!user.label || user.label === user.id) {
    return subjectId;
  }

  return `${user.label} (${user.email ? `${user.email}, ` : ""}${subjectId})`;
};

const summarizeSubjects = ({
  roles,
  users,
  emails,
  allowResourceOwner,
}: {
  roles: AuthRole[];
  users: GuidedPolicyUser[];
  emails: string[];
  allowResourceOwner: boolean;
}) => {
  const subjects = [
    ...roles,
    ...users.map(summarizeUser),
    ...emails,
    ...(allowResourceOwner ? ["resource owner"] : []),
  ];

  if (subjects.length === 0) {
    return "no one";
  }

  if (subjects.length === 1) {
    return subjects[0] ?? "no one";
  }

  return `${subjects.slice(0, -1).join(", ")} and ${subjects.at(-1)}`;
};

export const buildGuidedPolicyRego = (
  input: GuidedPolicyInput,
): GuidedPolicyBuildResult => {
  const resourceType = input.target.resourceType.trim();
  const action = input.target.action.trim();
  const roles = normalizeRoles(input.allowedRoles);
  const users = normalizeUsers(input.allowedUsers);
  const emails = normalizeEmails(input.allowedEmails);
  const requests = normalizeRequests(input.target.requests);
  const conditions = normalizeConditions(input.conditions);
  const allowResourceOwner = Boolean(input.allowResourceOwner);
  const packageName = createGuidedPolicyPackageName(
    input.name,
    resourceType,
    action,
  );
  const conditionLines = conditions.map(createConditionLine);
  const allowBlocks: string[] = [];
  const targetLabel = humanizeTarget(input.target);
  const allowReason = `Guided policy allowed ${targetLabel}`;
  const denyReason = `Deny everyone else for ${targetLabel}`;

  const addAllowBlock = (lines: string[]) => {
    allowBlocks.push(renderBlock("allow if", ["target_match", ...lines]));
  };

  for (const role of roles) {
    addAllowBlock([
      `input.subject.role == ${toRegoString(role)}`,
      ...conditionLines,
    ]);
  }

  for (const user of users) {
    addAllowBlock([
      "input.subject.id != null",
      `input.subject.id == ${toRegoString(user.id)}`,
      ...conditionLines,
    ]);
  }

  for (const email of emails) {
    addAllowBlock([
      "is_string(input.subject.email)",
      `lower(input.subject.email) == ${toRegoString(email)}`,
      ...conditionLines,
    ]);
  }

  if (allowResourceOwner) {
    addAllowBlock([
      "input.subject.id != null",
      "input.resource.ownerId != null",
      "input.subject.id == input.resource.ownerId",
      ...conditionLines,
    ]);
  }

  const requestBlocks = requests.map((request) =>
    renderBlock("request_match if", [
      `input.context.method == ${toRegoString(request.method)}`,
      `input.context.path == ${toRegoString(request.path)}`,
    ]),
  );
  const targetMatchLines = [
    `input.resource.type == ${toRegoString(resourceType)}`,
    `input.action == ${toRegoString(action)}`,
    ...(requests.length > 0 ? ["request_match"] : []),
  ];
  const summary = `Allow ${summarizeSubjects({
    roles,
    users,
    emails,
    allowResourceOwner,
  })} to ${action || "access"} ${targetLabel}. Deny everyone else.`;
  const sections = [
    `package ${packageName}`,
    "import rego.v1",
    "default allow := false",
    renderBlock("target_match if", targetMatchLines),
    ...requestBlocks,
    ...allowBlocks,
    `reason := ${toRegoString(allowReason)} if allow`,
    `reason := ${toRegoString(denyReason)} if not allow`,
  ];

  return {
    packageName,
    regoSource: `${sections.join("\n\n")}\n`,
    summary,
    hasAllowRules: allowBlocks.length > 0,
  };
};
