"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import type {
  AccessClientDto,
  AccessDecisionInput,
  AccessDecisionResultDto,
  AuthRole,
  CreatePolicyInput,
  CurrentUserDto,
  GuidedPolicyBuildResult,
  GuidedPolicyInput,
  GuidedPolicyRequestScope,
  OrganizationMemberDto,
  PolicyDetailDto,
  PolicyDto,
  PolicyVersionDto,
} from "@acme/shared";
import { buildGuidedPolicyRego } from "@acme/shared";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertTriangleIcon,
  Badge,
  Button,
  CheckCircle2Icon,
  Checkbox,
  Code2Icon,
  CopyIcon,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
  KeyRoundIcon,
  LockKeyholeIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ShieldCheckIcon,
  Skeleton,
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ToggleGroup,
  ToggleGroupItem,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  Trash2Icon,
  UploadCloudIcon,
  UserRoundIcon,
  UsersIcon,
  WandSparklesIcon,
  cn,
} from "@acme/ui";

import { ApiClientError, apiClient } from "@/lib/api-client";
import {
  useAccessClientsQuery,
  useHealthQuery,
  usePoliciesQuery,
  usePolicyDetailQuery,
  useUsersWorkspaceQuery,
} from "@/lib/queries";
import { queryKeys } from "@/lib/query-keys";

type AccessTab = "registry" | "versions" | "lab" | "clients";
type DecisionSource = "live" | "demo" | null;

type DecisionForm = {
  subjectId: string;
  subjectRole: AuthRole | "null";
  subjectEmail: string;
  subjectAttributes: string;
  resourceType: string;
  resourceId: string;
  resourceOwnerId: string;
  resourceAttributes: string;
  action: string;
  method: string;
  path: string;
  contextAttributes: string;
};

const ACTIVE_ROLES: AuthRole[] = ["owner", "admin", "member"];
const CUSTOM_SELECT_VALUE = "__custom__";

type AccessTargetOption = {
  label: string;
  resourceType: string;
  action: string;
  method: string;
  path: string;
};

const ACCESS_TARGET_OPTIONS: AccessTargetOption[] = [
  {
    label: "Member directory",
    resourceType: "gatekeeper.members",
    action: "read",
    method: "GET",
    path: "/api/v1/users",
  },
  {
    label: "Audit log reads",
    resourceType: "gatekeeper.audit_logs",
    action: "read",
    method: "GET",
    path: "/api/v1/audit-logs",
  },
  {
    label: "Invitations",
    resourceType: "gatekeeper.invitations",
    action: "create",
    method: "POST",
    path: "/api/v1/invitations",
  },
  {
    label: "Webhook endpoint list",
    resourceType: "gatekeeper.webhooks",
    action: "manage",
    method: "GET",
    path: "/api/v1/webhooks",
  },
  {
    label: "Webhook endpoint create",
    resourceType: "gatekeeper.webhooks",
    action: "manage",
    method: "POST",
    path: "/api/v1/webhooks",
  },
  {
    label: "Webhook endpoint revoke",
    resourceType: "gatekeeper.webhooks",
    action: "manage",
    method: "DELETE",
    path: "/api/v1/webhooks/endpoint_demo",
  },
];

const RESOURCE_TYPE_OPTIONS = Array.from(
  new Map(
    ACCESS_TARGET_OPTIONS.map((target) => [
      target.resourceType,
      {
        label: target.label.replace(/ reads?| list| create| revoke/g, ""),
        value: target.resourceType,
      },
    ]),
  ).values(),
);

const ALL_ACTION_OPTIONS = Array.from(
  new Set(ACCESS_TARGET_OPTIONS.map((target) => target.action)),
).map((value) => ({ label: value, value }));

const getActionOptionsForResource = (resourceType: string) => {
  const actions = Array.from(
    new Set(
      ACCESS_TARGET_OPTIONS.filter(
        (target) => target.resourceType === resourceType,
      ).map((target) => target.action),
    ),
  );

  return (
    actions.length > 0 ? actions : ALL_ACTION_OPTIONS.map((a) => a.value)
  ).map((value) => ({ label: value, value }));
};

const getTargetForPolicySelection = (resourceType: string, action?: string) =>
  ACCESS_TARGET_OPTIONS.find(
    (target) =>
      target.resourceType === resourceType &&
      (!action || target.action === action),
  );

const getRequestOptionValue = (
  target: Pick<AccessTargetOption, "method" | "path">,
) => `${target.method} ${target.path}`;

const getRequestSelectValue = (method: string, path: string) => {
  const value = getRequestOptionValue({ method, path });
  return ACCESS_TARGET_OPTIONS.some(
    (target) => getRequestOptionValue(target) === value,
  )
    ? value
    : CUSTOM_SELECT_VALUE;
};

const getResourceSelectValue = (resourceType: string) =>
  RESOURCE_TYPE_OPTIONS.some((option) => option.value === resourceType)
    ? resourceType
    : CUSTOM_SELECT_VALUE;

const getActionSelectValue = (resourceType: string, action: string) =>
  getActionOptionsForResource(resourceType).some(
    (option) => option.value === action,
  )
    ? action
    : CUSTOM_SELECT_VALUE;

type PolicyComposerMode = "guided" | "advanced";

type PolicyFeatureOption = {
  value: string;
  label: string;
  description: string;
  resourceType: string;
  action: string;
  requests: GuidedPolicyRequestScope[];
};

type PolicyBuilderFormState = {
  featureValue: string;
  customResourceType: string;
  customAction: string;
  customMethod: string;
  customPath: string;
  coveredRequestValues: string[];
  allowedRoles: AuthRole[];
  selectedMemberIds: string[];
  manualUserIds: string;
  manualEmails: string;
  allowResourceOwner: boolean;
  subjectAttributeKey: string;
  subjectAttributeValue: string;
  resourceAttributeKey: string;
  resourceAttributeValue: string;
  contextAttributeKey: string;
  contextAttributeValue: string;
};

const POLICY_FEATURE_OPTIONS: PolicyFeatureOption[] = [
  {
    value: "members-read",
    label: "Member directory",
    description: "Workspace member list and profiles",
    resourceType: "gatekeeper.members",
    action: "read",
    requests: [{ method: "GET", path: "/api/v1/users" }],
  },
  {
    value: "audit-logs-read",
    label: "Audit logs",
    description: "Organization activity history",
    resourceType: "gatekeeper.audit_logs",
    action: "read",
    requests: [{ method: "GET", path: "/api/v1/audit-logs" }],
  },
  {
    value: "invitations-create",
    label: "Invitations",
    description: "Invite new organization members",
    resourceType: "gatekeeper.invitations",
    action: "create",
    requests: [{ method: "POST", path: "/api/v1/invitations" }],
  },
  {
    value: "webhooks-manage",
    label: "Webhook endpoints",
    description: "List, create, and revoke webhook endpoints",
    resourceType: "gatekeeper.webhooks",
    action: "manage",
    requests: [
      { method: "GET", path: "/api/v1/webhooks" },
      { method: "POST", path: "/api/v1/webhooks" },
      { method: "DELETE", path: "/api/v1/webhooks/endpoint_demo" },
    ],
  },
];

const CUSTOM_FEATURE_VALUE = "custom-feature";

const getFeatureByTarget = (resourceType: string, action: string) =>
  POLICY_FEATURE_OPTIONS.find(
    (feature) =>
      feature.resourceType === resourceType && feature.action === action,
  );

const getFeatureByValue = (value: string) =>
  POLICY_FEATURE_OPTIONS.find((feature) => feature.value === value);

const getRequestValues = (requests: GuidedPolicyRequestScope[]) =>
  requests.map((request) => getRequestOptionValue(request));

const createBuilderStateForTarget = ({
  resourceType = "gatekeeper.audit_logs",
  action = "read",
  allowedRoles = ["owner", "admin"],
}: {
  resourceType?: string;
  action?: string;
  allowedRoles?: AuthRole[];
} = {}): PolicyBuilderFormState => {
  const feature = getFeatureByTarget(resourceType, action);

  return {
    featureValue: feature?.value ?? CUSTOM_FEATURE_VALUE,
    customResourceType: feature ? "" : resourceType,
    customAction: feature ? "" : action,
    customMethod: "",
    customPath: "",
    coveredRequestValues: feature ? getRequestValues(feature.requests) : [],
    allowedRoles,
    selectedMemberIds: [],
    manualUserIds: "",
    manualEmails: "",
    allowResourceOwner: false,
    subjectAttributeKey: "",
    subjectAttributeValue: "",
    resourceAttributeKey: "",
    resourceAttributeValue: "",
    contextAttributeKey: "",
    contextAttributeValue: "",
  };
};

const parseListInput = (value: string) =>
  value
    .split(/[\n,]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const getMemberDisplayName = (member: OrganizationMemberDto) =>
  member.user.name?.trim() || member.user.email;

const shortenIdentifier = (value: string) =>
  value.length > 12 ? `${value.slice(0, 8)}...${value.slice(-4)}` : value;

const getBuilderTarget = (builder: PolicyBuilderFormState) => {
  const feature = getFeatureByValue(builder.featureValue);

  if (!feature) {
    const customRequest =
      builder.customMethod.trim() && builder.customPath.trim()
        ? [
            {
              method: builder.customMethod.trim().toUpperCase(),
              path: builder.customPath.trim(),
            },
          ]
        : [];

    return {
      label: builder.customResourceType.trim() || "custom resource",
      resourceType: builder.customResourceType.trim(),
      action: builder.customAction.trim(),
      requests: customRequest,
      knownRequestCount: 0,
    };
  }

  const selectedRequestValues = new Set(builder.coveredRequestValues);
  const requests = feature.requests.filter((request) =>
    selectedRequestValues.has(getRequestOptionValue(request)),
  );

  return {
    label: feature.label.toLowerCase(),
    resourceType: feature.resourceType,
    action: feature.action,
    requests,
    knownRequestCount: feature.requests.length,
  };
};

const buildGuidedInputFromBuilder = ({
  builder,
  members,
  name,
}: {
  builder: PolicyBuilderFormState;
  members: OrganizationMemberDto[];
  name: string;
}): GuidedPolicyInput => {
  const target = getBuilderTarget(builder);
  const selectedMemberIds = new Set(builder.selectedMemberIds);
  const selectedMembers = members
    .filter((member) => selectedMemberIds.has(member.user.id))
    .map((member) => ({
      id: member.user.id,
      label: getMemberDisplayName(member),
      email: member.user.email,
    }));
  const manualUsers = parseListInput(builder.manualUserIds).map((id) => ({
    id,
    label: id,
  }));
  const conditions = [
    {
      scope: "subject" as const,
      key: builder.subjectAttributeKey,
      value: builder.subjectAttributeValue,
    },
    {
      scope: "resource" as const,
      key: builder.resourceAttributeKey,
      value: builder.resourceAttributeValue,
    },
    {
      scope: "context" as const,
      key: builder.contextAttributeKey,
      value: builder.contextAttributeValue,
    },
  ].filter((condition) => condition.key.trim() && condition.value.trim());

  return {
    name,
    target: {
      label: target.label,
      resourceType: target.resourceType,
      action: target.action,
      requests: target.requests,
    },
    allowedRoles: builder.allowedRoles,
    allowedUsers: [...selectedMembers, ...manualUsers],
    allowedEmails: parseListInput(builder.manualEmails),
    allowResourceOwner: builder.allowResourceOwner,
    conditions,
  };
};

const canSaveGuidedPolicy = (
  builder: PolicyBuilderFormState,
  generated: GuidedPolicyBuildResult,
) => {
  const target = getBuilderTarget(builder);

  return (
    Boolean(target.resourceType && target.action) &&
    generated.hasAllowRules &&
    (target.knownRequestCount === 0 || target.requests.length > 0)
  );
};

const isBaselineTarget = (resourceType: string, action: string) =>
  ACCESS_TARGET_OPTIONS.some(
    (target) =>
      target.resourceType === resourceType && target.action === action,
  );

const DEMO_ORGANIZATION_ID = "0faef1a3-1a0f-4cf6-96a0-a9382c006f17";
const DEMO_USER_ID = "4d94bf8f-b3d9-49d2-a737-932b40db673a";
const DEMO_POLICY_A_ID = "45f96164-1e34-4282-a344-bf75216e010a";
const DEMO_POLICY_A_VERSION_ID = "45f96164-1e34-4282-a344-bf75216e010b";
const DEMO_POLICY_B_ID = "6f7a5c91-9b26-4872-92fd-4adf2c95a6a1";
const DEMO_POLICY_B_VERSION_ID = "96c67232-aedc-42bb-9dbe-61075c91f1b2";
const DEMO_CLIENT_ID = "c8a9286e-c493-4a62-8905-0c17bd1afc80";

const policyTemplate = buildGuidedPolicyRego(
  buildGuidedInputFromBuilder({
    builder: createBuilderStateForTarget(),
    members: [],
    name: "Audit log readers",
  }),
).regoSource;

const versionTemplate = buildGuidedPolicyRego(
  buildGuidedInputFromBuilder({
    builder: createBuilderStateForTarget({
      allowedRoles: ["owner", "admin", "member"],
    }),
    members: [],
    name: "Audit log readers",
  }),
).regoSource;

const panelClassName =
  "rounded-xl border border-border bg-card/88 shadow-sm shadow-foreground/5";
const panelHeaderClassName =
  "flex flex-col gap-2 border-b border-border px-4 py-4 sm:flex-row sm:items-start sm:justify-between";
const panelBodyClassName = "flex flex-col gap-4 p-4";
const eyebrowClassName =
  "text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground";
const titleClassName = "text-lg font-semibold tracking-tight text-foreground";
const copyClassName = "text-sm leading-6 text-muted-foreground";
const metricClassName =
  "rounded-xl border border-border bg-background/70 p-4 transition-colors hover:bg-muted/35";
const metricLabelClassName =
  "text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground";
const metricValueClassName =
  "mt-2 text-3xl font-semibold tracking-tight text-foreground";

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The request could not be completed";

const canManageAccessControl = (role: AuthRole | null | undefined) =>
  role === "owner" || role === "admin";

const getOrganizationId = (viewer: CurrentUserDto) =>
  viewer.organization?.id ?? DEMO_ORGANIZATION_ID;

const toIso = (offsetMinutes = 0) =>
  new Date(Date.now() + offsetMinutes * 60_000).toISOString();

const createDemoPolicies = (organizationId: string): PolicyDto[] => [
  {
    id: DEMO_POLICY_A_ID,
    organizationId,
    name: "Audit log readers",
    description: "Protects organization audit activity from routine members.",
    resourceType: "gatekeeper.audit_logs",
    action: "read",
    activeVersionId: DEMO_POLICY_A_VERSION_ID,
    createdBy: DEMO_USER_ID,
    createdAt: toIso(-180),
    updatedAt: toIso(-20),
  },
  {
    id: DEMO_POLICY_B_ID,
    organizationId,
    name: "Webhook operators",
    description: "Limits webhook endpoint changes to elevated operators.",
    resourceType: "gatekeeper.webhooks",
    action: "manage",
    activeVersionId: DEMO_POLICY_B_VERSION_ID,
    createdBy: DEMO_USER_ID,
    createdAt: toIso(-1440),
    updatedAt: toIso(-80),
  },
];

const createDemoPolicyDetails = (
  organizationId: string,
): Record<string, PolicyDetailDto> => {
  const [auditPolicy, webhookPolicy] = createDemoPolicies(organizationId);

  if (!auditPolicy || !webhookPolicy) {
    return {};
  }

  return {
    [auditPolicy.id]: {
      policy: auditPolicy,
      versions: [
        {
          id: DEMO_POLICY_A_VERSION_ID,
          policyId: auditPolicy.id,
          version: 2,
          status: "published",
          packageName: "gatekeeper.policies.audit_readers",
          regoSource: policyTemplate,
          tests: [],
          validationError: null,
          publishedAt: toIso(-20),
          createdBy: DEMO_USER_ID,
          createdAt: toIso(-60),
          updatedAt: toIso(-20),
        },
        {
          id: "d30e8c77-e6a5-4652-bb8f-e634d6f7a52a",
          policyId: auditPolicy.id,
          version: 1,
          status: "archived",
          packageName: "gatekeeper.policies.audit_readers",
          regoSource:
            'package gatekeeper.policies.audit_readers\nimport rego.v1\nallow if input.subject.role == "owner"\nreason := "Owners only"\n',
          tests: [],
          validationError: null,
          publishedAt: toIso(-140),
          createdBy: DEMO_USER_ID,
          createdAt: toIso(-180),
          updatedAt: toIso(-140),
        },
      ],
    },
    [webhookPolicy.id]: {
      policy: webhookPolicy,
      versions: [
        {
          id: DEMO_POLICY_B_VERSION_ID,
          policyId: webhookPolicy.id,
          version: 1,
          status: "published",
          packageName: "gatekeeper.policies.webhook_operators",
          regoSource:
            'package gatekeeper.policies.webhook_operators\nimport rego.v1\nallow if input.subject.role == "owner"\nallow if input.subject.role == "admin"\nreason := "Owners and admins can manage webhook endpoints" if allow\n',
          tests: [],
          validationError: null,
          publishedAt: toIso(-80),
          createdBy: DEMO_USER_ID,
          createdAt: toIso(-120),
          updatedAt: toIso(-80),
        },
      ],
    },
  };
};

const createDemoClients = (organizationId: string): AccessClientDto[] => [
  {
    id: DEMO_CLIENT_ID,
    organizationId,
    name: "payments-api-prod",
    tokenPrefix: "gk_live_93f2f1",
    lastUsedAt: toIso(-7),
    revokedAt: null,
    createdBy: DEMO_USER_ID,
    createdAt: toIso(-320),
    updatedAt: toIso(-7),
  },
];

const getPolicyStatusVariant = (
  status: PolicyVersionDto["status"] | "unpublished",
): "default" | "secondary" | "outline" | "destructive" => {
  if (status === "published") return "default";
  if (status === "failed") return "destructive";
  if (status === "draft") return "secondary";
  return "outline";
};

const getActiveVersion = (
  policy: PolicyDto,
  versions: PolicyVersionDto[] | undefined,
) =>
  versions?.find((version) => version.id === policy.activeVersionId) ??
  versions?.find((version) => version.status === "published") ??
  null;

const parseJsonRecord = (label: string, value: string) => {
  try {
    const parsed = JSON.parse(value || "{}") as unknown;

    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
      throw new Error(`${label} must be a JSON object`);
    }

    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${label} is not valid JSON`);
    }

    throw error;
  }
};

const formatDateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString() : "Never";

const createInitialDecisionForm = (
  viewer: CurrentUserDto,
  policy?: PolicyDto,
): DecisionForm => {
  const target =
    policy && getTargetForPolicySelection(policy.resourceType, policy.action);

  return {
    subjectId: viewer.user.id,
    subjectRole: viewer.role ?? "member",
    subjectEmail: viewer.user.email,
    subjectAttributes: JSON.stringify(
      {
        department: "security",
        clearance: "high",
      },
      null,
      2,
    ),
    resourceType:
      policy?.resourceType ?? target?.resourceType ?? "gatekeeper.audit_logs",
    resourceId: viewer.organization?.id ?? DEMO_ORGANIZATION_ID,
    resourceOwnerId: "",
    resourceAttributes: JSON.stringify(
      {
        sensitivity: "restricted",
        environment: "production",
      },
      null,
      2,
    ),
    action: policy?.action ?? target?.action ?? "read",
    method: target?.method ?? "GET",
    path: target?.path ?? "/api/v1/audit-logs",
    contextAttributes: "{}",
  };
};

function StatusPill({
  status,
  children,
}: {
  status: "up" | "degraded" | "down" | "demo";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-7 items-center gap-2 rounded-full border px-3 text-xs font-semibold",
        status === "up" &&
          "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-200",
        status === "degraded" &&
          "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-200",
        status === "down" &&
          "border-destructive/25 bg-destructive/10 text-destructive",
        status === "demo" && "border-border bg-muted text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          status === "up" && "bg-teal-500",
          status === "degraded" && "bg-amber-500",
          status === "down" && "bg-destructive",
          status === "demo" && "bg-muted-foreground",
        )}
      />
      {children}
    </span>
  );
}

function PanelTitle({
  eyebrow,
  title,
  copy,
  action,
}: {
  eyebrow?: string;
  title: string;
  copy: string;
  action?: ReactNode;
}) {
  return (
    <div className={panelHeaderClassName}>
      <div className="min-w-0">
        {eyebrow ? <p className={eyebrowClassName}>{eyebrow}</p> : null}
        <h2 className={titleClassName}>{title}</h2>
        <p className={copyClassName}>{copy}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

function ForbiddenState({ viewer }: { viewer: CurrentUserDto }) {
  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-6 border-b border-border pb-6 pt-3 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.35fr)] lg:items-end">
        <div>
          <p className={eyebrowClassName}>Access Control</p>
          <h1 className="mt-2 max-w-5xl text-4xl font-semibold leading-none tracking-tight text-foreground md:text-6xl">
            Policy administration is restricted
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground">
            {viewer.organization?.name ?? "This workspace"} requires owner or
            admin access for policy authoring, service clients, and OPA decision
            evaluation.
          </p>
        </div>
        <div className={metricClassName}>
          <p className={metricLabelClassName}>Current role</p>
          <p className={metricValueClassName}>{viewer.role ?? "none"}</p>
        </div>
      </section>

      <Alert>
        <ShieldCheckIcon />
        <AlertTitle>RBAC is still enforced</AlertTitle>
        <AlertDescription>
          Member users can view their workspace directory, while policy and
          service-client administration stays limited to elevated operators.
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function AccessControlWorkspace({ viewer }: { viewer: CurrentUserDto }) {
  const queryClient = useQueryClient();
  const organizationId = getOrganizationId(viewer);
  const hasPrivilegedAccess = canManageAccessControl(viewer.role);
  const healthQuery = useHealthQuery();
  const policiesQuery = usePoliciesQuery(hasPrivilegedAccess);
  const clientsQuery = useAccessClientsQuery(hasPrivilegedAccess);
  const usersWorkspaceQuery = useUsersWorkspaceQuery(hasPrivilegedAccess);
  const [activeTab, setActiveTab] = useState<AccessTab>("registry");
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | undefined>(
    undefined,
  );
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isCreatePolicyOpen, setIsCreatePolicyOpen] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] =
    useState<AccessDecisionResultDto | null>(null);
  const [decisionSource, setDecisionSource] = useState<DecisionSource>(null);
  const [policyForm, setPolicyForm] = useState<CreatePolicyInput>({
    name: "Audit log readers",
    description: "Allow owners and security admins to read audit activity.",
    resourceType: "gatekeeper.audit_logs",
    action: "read",
    regoSource: policyTemplate,
    tests: [],
  });
  const [versionSource, setVersionSource] = useState(versionTemplate);
  const [clientName, setClientName] = useState("orders-api-prod");
  const [decisionForm, setDecisionForm] = useState(() =>
    createInitialDecisionForm(viewer),
  );

  const livePolicies = useMemo(
    () => policiesQuery.data?.items ?? [],
    [policiesQuery.data?.items],
  );
  const useDemoPolicies =
    hasPrivilegedAccess &&
    !policiesQuery.isPending &&
    (policiesQuery.isError || livePolicies.length === 0);
  const demoPolicyDetails = useMemo(
    () => createDemoPolicyDetails(organizationId),
    [organizationId],
  );
  const policies = useMemo(
    () => (useDemoPolicies ? createDemoPolicies(organizationId) : livePolicies),
    [livePolicies, organizationId, useDemoPolicies],
  );

  const liveClients = useMemo(
    () => clientsQuery.data?.items ?? [],
    [clientsQuery.data?.items],
  );
  const members = useMemo(
    () => usersWorkspaceQuery.data?.members ?? [],
    [usersWorkspaceQuery.data?.members],
  );
  const useDemoClients =
    hasPrivilegedAccess &&
    !clientsQuery.isPending &&
    (clientsQuery.isError || liveClients.length === 0);
  const clients = useMemo(
    () => (useDemoClients ? createDemoClients(organizationId) : liveClients),
    [liveClients, organizationId, useDemoClients],
  );

  const selectedPolicy =
    policies.find((policy) => policy.id === selectedPolicyId) ?? policies[0];

  const policyDetailQuery = usePolicyDetailQuery(
    selectedPolicy?.id,
    hasPrivilegedAccess && Boolean(selectedPolicy?.id) && !useDemoPolicies,
  );
  const selectedPolicyDetail = selectedPolicy
    ? useDemoPolicies
      ? demoPolicyDetails[selectedPolicy.id]
      : policyDetailQuery.data
    : undefined;
  const activeVersion = selectedPolicyDetail
    ? getActiveVersion(
        selectedPolicyDetail.policy,
        selectedPolicyDetail.versions,
      )
    : null;
  const filteredPolicies = policies.filter((policy) => {
    const needle = search.trim().toLowerCase();

    if (!needle) {
      return true;
    }

    return [
      policy.name,
      policy.description ?? "",
      policy.resourceType,
      policy.action,
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
  const publishedCount = policies.filter((policy) =>
    selectedPolicyDetail?.policy.id === policy.id
      ? Boolean(activeVersion)
      : Boolean(policy.activeVersionId),
  ).length;
  const opaStatus = healthQuery.data?.checks.opa.status ?? "degraded";
  const isDemoMode = useDemoPolicies || useDemoClients;

  useEffect(() => {
    if (!selectedPolicyId && policies[0]) {
      setSelectedPolicyId(policies[0].id);
    }

    if (
      selectedPolicyId &&
      policies.length > 0 &&
      !policies.some((policy) => policy.id === selectedPolicyId)
    ) {
      setSelectedPolicyId(policies[0]?.id);
    }
  }, [policies, selectedPolicyId]);

  useEffect(() => {
    if (!selectedPolicy) {
      return;
    }

    setDecisionForm((current) => ({
      ...current,
      resourceType: selectedPolicy.resourceType,
      action: selectedPolicy.action,
      method:
        getTargetForPolicySelection(
          selectedPolicy.resourceType,
          selectedPolicy.action,
        )?.method ?? current.method,
      path:
        getTargetForPolicySelection(
          selectedPolicy.resourceType,
          selectedPolicy.action,
        )?.path ?? current.path,
    }));
  }, [selectedPolicy]);

  useEffect(() => {
    if (activeVersion?.regoSource) {
      setVersionSource(activeVersion.regoSource);
    }
  }, [activeVersion?.regoSource]);

  const invalidateAccessControl = async (policyId?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.accessControl.policies,
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.accessControl.clients,
      }),
      policyId
        ? queryClient.invalidateQueries({
            queryKey: queryKeys.accessControl.policy(policyId),
          })
        : Promise.resolve(),
      queryClient.invalidateQueries({ queryKey: queryKeys.health }),
    ]);
  };

  const createPolicyMutation = useMutation({
    mutationFn: apiClient.createPolicy,
    onSuccess: async (detail) => {
      setNotice(`Policy "${detail.policy.name}" was created.`);
      setActionError(null);
      setSelectedPolicyId(detail.policy.id);
      setIsCreatePolicyOpen(false);
      setActiveTab("versions");
      await invalidateAccessControl(detail.policy.id);
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const createVersionMutation = useMutation({
    mutationFn: ({
      policyId,
      regoSource,
    }: {
      policyId: string;
      regoSource: string;
    }) => apiClient.createPolicyVersion(policyId, { regoSource, tests: [] }),
    onSuccess: async (version) => {
      setNotice(`Draft version ${version.version} was created.`);
      setActionError(null);
      await invalidateAccessControl(version.policyId);
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const publishVersionMutation = useMutation({
    mutationFn: ({
      policyId,
      versionId,
    }: {
      policyId: string;
      versionId: string;
    }) => apiClient.publishPolicyVersion(policyId, versionId),
    onSuccess: async (result) => {
      setNotice(
        `Version ${result.version.version} published. Bundle ${result.bundle.bundleVersion} is ready for OPA.`,
      );
      setActionError(null);
      await invalidateAccessControl(result.policy.id);
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: apiClient.rollbackPolicy,
    onSuccess: async (result) => {
      setNotice(`Rolled back to version ${result.version.version}.`);
      setActionError(null);
      await invalidateAccessControl(result.policy.id);
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const createClientMutation = useMutation({
    mutationFn: apiClient.createAccessClient,
    onSuccess: async (result) => {
      setCreatedToken(result.token);
      setNotice(`Service client "${result.client.name}" was created.`);
      setActionError(null);
      setClientName("orders-api-prod");
      await invalidateAccessControl();
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const revokeClientMutation = useMutation({
    mutationFn: apiClient.revokeAccessClient,
    onSuccess: async () => {
      setNotice("Service client was revoked.");
      setActionError(null);
      await invalidateAccessControl();
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const evaluateDecisionMutation = useMutation({
    mutationFn: apiClient.evaluateDecision,
    onSuccess: (result) => {
      setDecisionResult(result);
      setDecisionSource("live");
      setNotice(
        result.allowed
          ? "Decision allowed by OPA."
          : "Decision denied by policy.",
      );
      setActionError(null);
    },
    onError: (error) => {
      if (isDemoMode || error instanceof ApiClientError) {
        const simulated = createDemoDecisionResult(
          decisionForm,
          selectedPolicy,
        );
        setDecisionResult(simulated);
        setDecisionSource("demo");
        setNotice(
          "Showing a labeled demo decision because live OPA is unavailable.",
        );
        setActionError(null);
        return;
      }

      setActionError(getErrorMessage(error));
    },
  });

  const handleCreatePolicy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    setActionError(null);
    createPolicyMutation.mutate(policyForm);
  };

  const handleCreateVersion = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!selectedPolicy) {
      return;
    }

    setNotice(null);
    setActionError(null);
    createVersionMutation.mutate({
      policyId: selectedPolicy.id,
      regoSource: versionSource,
    });
  };

  const handleCreateClient = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    setActionError(null);
    setCreatedToken(null);
    createClientMutation.mutate({ name: clientName });
  };

  const handleEvaluateDecision = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    setActionError(null);

    try {
      const input = buildDecisionInput(decisionForm, organizationId);
      evaluateDecisionMutation.mutate(input);
    } catch (error) {
      setActionError(getErrorMessage(error));
    }
  };

  if (!hasPrivilegedAccess) {
    return <ForbiddenState viewer={viewer} />;
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-6">
        <section className="grid gap-6 border-b border-border pb-6 pt-3 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,0.38fr)] lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className={eyebrowClassName}>Gatekeeper Access Control</p>
              {isDemoMode ? (
                <StatusPill status="demo">Demo fallback active</StatusPill>
              ) : null}
              <StatusPill status={opaStatus}>
                OPA {healthQuery.data?.checks.opa.detail ?? "checking"}
              </StatusPill>
            </div>
            <h1 className="mt-2 max-w-5xl text-4xl font-semibold leading-none tracking-tight text-foreground md:text-6xl">
              Policy control plane
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground">
              Author raw Rego policies, publish OPA bundles, issue service
              clients, and test authorization decisions from one production
              operator surface.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div className={metricClassName}>
              <p className={metricLabelClassName}>Workspace</p>
              <p className="mt-2 truncate text-xl font-semibold text-foreground">
                {viewer.organization?.name ?? "No workspace"}
              </p>
            </div>
            <div className={metricClassName}>
              <p className={metricLabelClassName}>Operator role</p>
              <p className={metricValueClassName}>{viewer.role}</p>
            </div>
          </div>
        </section>

        <section className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))]">
          <div className={metricClassName}>
            <p className={metricLabelClassName}>Policies</p>
            <p className={metricValueClassName}>
              {policiesQuery.isPending ? "..." : policies.length}
            </p>
          </div>
          <div className={metricClassName}>
            <p className={metricLabelClassName}>Published</p>
            <p className={metricValueClassName}>
              {policiesQuery.isPending ? "..." : publishedCount}
            </p>
          </div>
          <div className={metricClassName}>
            <p className={metricLabelClassName}>Service clients</p>
            <p className={metricValueClassName}>
              {clientsQuery.isPending ? "..." : clients.length}
            </p>
          </div>
          <div className={metricClassName}>
            <p className={metricLabelClassName}>Last decision</p>
            <p className={metricValueClassName}>
              {decisionResult
                ? decisionResult.allowed
                  ? "Allow"
                  : "Deny"
                : "Ready"}
            </p>
          </div>
        </section>

        {isDemoMode ? (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Demo data is filling the empty console</AlertTitle>
            <AlertDescription>
              Lists are labeled fallback data until live policies or service
              clients exist. Create, publish, revoke, and decision-test actions
              still call the real API.
            </AlertDescription>
          </Alert>
        ) : null}

        {notice ? (
          <Alert>
            <CheckCircle2Icon />
            <AlertTitle>Console updated</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {actionError ? (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>Action failed</AlertTitle>
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        ) : null}

        <Tabs
          value={activeTab}
          onValueChange={(value: string | null) => {
            if (value) {
              setActiveTab(value as AccessTab);
            }
          }}
          className="gap-4"
        >
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-border bg-card/80 p-1 group-data-horizontal/tabs:h-auto sm:grid-cols-4">
            <TabsTrigger className="h-9 min-w-0 px-2" value="registry">
              Policy Registry
            </TabsTrigger>
            <TabsTrigger className="h-9 min-w-0 px-2" value="versions">
              Policy Detail
            </TabsTrigger>
            <TabsTrigger className="h-9 min-w-0 px-2" value="lab">
              Decision Lab
            </TabsTrigger>
            <TabsTrigger className="h-9 min-w-0 px-2" value="clients">
              Service Clients
            </TabsTrigger>
          </TabsList>

          <TabsContent value="registry">
            <section className={panelClassName}>
              <PanelTitle
                eyebrow="Policies"
                title="Policy Registry"
                copy="One active policy per organization, resource type, and action."
                action={
                  <Button
                    onClick={() => {
                      setIsCreatePolicyOpen((open) => !open);
                    }}
                  >
                    <PlusIcon data-icon="inline-start" />
                    New policy
                  </Button>
                }
              />
              <div className={panelBodyClassName}>
                {isCreatePolicyOpen ? (
                  <PolicyCreateForm
                    existingPolicies={livePolicies}
                    form={policyForm}
                    isPending={createPolicyMutation.isPending}
                    members={members}
                    membersError={usersWorkspaceQuery.isError}
                    membersLoading={usersWorkspaceQuery.isPending}
                    onChange={setPolicyForm}
                    onOpenExistingPolicy={(policyId) => {
                      setSelectedPolicyId(policyId);
                      setIsCreatePolicyOpen(false);
                      setActiveTab("versions");
                    }}
                    onSubmit={handleCreatePolicy}
                  />
                ) : null}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Input
                    className="max-w-md"
                    placeholder="Search by name, resource, or action"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                    }}
                  />
                  <Badge variant="outline">
                    {useDemoPolicies ? "Demo policy set" : "Live policies"}
                  </Badge>
                </div>

                {policiesQuery.isPending ? (
                  <div className="grid gap-2">
                    {Array.from({ length: 4 }).map((_, index) => (
                      <Skeleton key={index} className="h-16 w-full" />
                    ))}
                  </div>
                ) : filteredPolicies.length === 0 ? (
                  <Empty className="border border-border">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <ShieldCheckIcon />
                      </EmptyMedia>
                      <EmptyTitle>No policies match this search</EmptyTitle>
                      <EmptyDescription>
                        Clear the filter or create a new policy for the target
                        resource and action.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <>
                    <div className="grid gap-3 md:hidden">
                      {filteredPolicies.map((policy) => {
                        const selected = policy.id === selectedPolicy?.id;
                        const detail =
                          policy.id === selectedPolicyDetail?.policy.id
                            ? selectedPolicyDetail
                            : useDemoPolicies
                              ? demoPolicyDetails[policy.id]
                              : undefined;
                        const version = detail
                          ? getActiveVersion(policy, detail.versions)
                          : null;

                        return (
                          <button
                            key={policy.id}
                            className={cn(
                              "flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background/70 p-3 text-left transition-colors hover:bg-muted/40",
                              selected && "bg-muted/65",
                            )}
                            type="button"
                            onClick={() => {
                              setSelectedPolicyId(policy.id);
                              setActiveTab("versions");
                            }}
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-foreground">
                                {policy.name}
                              </p>
                              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                                {policy.description ?? "No description"}
                              </p>
                            </div>
                            <code className="w-fit max-w-full break-all rounded-md bg-muted px-2 py-1 text-xs">
                              {policy.resourceType}/{policy.action}
                            </code>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Badge
                                variant={getPolicyStatusVariant(
                                  version?.status ?? "unpublished",
                                )}
                              >
                                {version?.status ?? "unpublished"}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {formatDateTime(policy.updatedAt)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="hidden overflow-x-auto md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Policy</TableHead>
                            <TableHead>Target</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Updated</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredPolicies.map((policy) => {
                            const selected = policy.id === selectedPolicy?.id;
                            const detail =
                              policy.id === selectedPolicyDetail?.policy.id
                                ? selectedPolicyDetail
                                : useDemoPolicies
                                  ? demoPolicyDetails[policy.id]
                                  : undefined;
                            const version = detail
                              ? getActiveVersion(policy, detail.versions)
                              : null;

                            return (
                              <TableRow
                                key={policy.id}
                                className={cn(
                                  "cursor-pointer",
                                  selected && "bg-muted/65",
                                )}
                                onClick={() => {
                                  setSelectedPolicyId(policy.id);
                                  setActiveTab("versions");
                                }}
                              >
                                <TableCell className="min-w-64">
                                  <div className="flex flex-col gap-1">
                                    <span className="font-medium text-foreground">
                                      {policy.name}
                                    </span>
                                    <span className="max-w-xl truncate text-muted-foreground">
                                      {policy.description ?? "No description"}
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <code className="rounded-md bg-muted px-2 py-1 text-xs">
                                    {policy.resourceType}/{policy.action}
                                  </code>
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    variant={getPolicyStatusVariant(
                                      version?.status ?? "unpublished",
                                    )}
                                  >
                                    {version?.status ?? "unpublished"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                  {formatDateTime(policy.updatedAt)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </div>
            </section>
          </TabsContent>

          <TabsContent value="versions">
            <PolicyDetailPanel
              activeVersion={activeVersion}
              detail={selectedPolicyDetail}
              isDemo={useDemoPolicies}
              isLoading={
                Boolean(selectedPolicy) &&
                !useDemoPolicies &&
                policyDetailQuery.isPending
              }
              isPublishPending={publishVersionMutation.isPending}
              isRollbackPending={rollbackMutation.isPending}
              isVersionPending={createVersionMutation.isPending}
              members={members}
              membersError={usersWorkspaceQuery.isError}
              membersLoading={usersWorkspaceQuery.isPending}
              versionSource={versionSource}
              onPublish={(policyId, versionId) => {
                setNotice(null);
                setActionError(null);
                publishVersionMutation.mutate({ policyId, versionId });
              }}
              onRollback={(policyId) => {
                setNotice(null);
                setActionError(null);
                rollbackMutation.mutate(policyId);
              }}
              onVersionSourceChange={setVersionSource}
              onVersionSubmit={handleCreateVersion}
            />
          </TabsContent>

          <TabsContent value="lab">
            <DecisionLab
              decisionForm={decisionForm}
              decisionResult={decisionResult}
              decisionSource={decisionSource}
              isPending={evaluateDecisionMutation.isPending}
              members={members}
              onChange={setDecisionForm}
              onSubmit={handleEvaluateDecision}
            />
          </TabsContent>

          <TabsContent value="clients">
            <ServiceClientsPanel
              clients={clients}
              createdToken={createdToken}
              isCreatePending={createClientMutation.isPending}
              isDemo={useDemoClients}
              isLoading={clientsQuery.isPending}
              isRevokePending={revokeClientMutation.isPending}
              name={clientName}
              onCopyToken={() => {
                if (createdToken) {
                  void navigator.clipboard?.writeText(createdToken);
                  setNotice("Token copied to clipboard.");
                }
              }}
              onNameChange={setClientName}
              onRevoke={(clientId) => {
                setNotice(null);
                setActionError(null);
                revokeClientMutation.mutate(clientId);
              }}
              onSubmit={handleCreateClient}
            />
          </TabsContent>
        </Tabs>
      </div>
    </TooltipProvider>
  );
}

function PolicyCreateForm({
  existingPolicies,
  form,
  isPending,
  members,
  membersError,
  membersLoading,
  onChange,
  onOpenExistingPolicy,
  onSubmit,
}: {
  existingPolicies: PolicyDto[];
  form: CreatePolicyInput;
  isPending: boolean;
  members: OrganizationMemberDto[];
  membersError: boolean;
  membersLoading: boolean;
  onChange: (form: CreatePolicyInput) => void;
  onOpenExistingPolicy: (policyId: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [mode, setMode] = useState<PolicyComposerMode>("guided");
  const [builder, setBuilder] = useState<PolicyBuilderFormState>(() =>
    createBuilderStateForTarget({
      resourceType: form.resourceType,
      action: form.action,
    }),
  );
  const guidedInput = useMemo(
    () =>
      buildGuidedInputFromBuilder({
        builder,
        members,
        name: form.name,
      }),
    [builder, form.name, members],
  );
  const guidedPolicy = useMemo(
    () => buildGuidedPolicyRego(guidedInput),
    [guidedInput],
  );
  const guidedTarget = useMemo(() => getBuilderTarget(builder), [builder]);
  const resourceSelectValue = getResourceSelectValue(form.resourceType);
  const actionOptions = getActionOptionsForResource(form.resourceType);
  const actionSelectValue = getActionSelectValue(
    form.resourceType,
    form.action,
  );
  const effectiveTarget =
    mode === "guided"
      ? guidedTarget
      : {
          resourceType: form.resourceType,
          action: form.action,
        };
  const duplicatePolicy = existingPolicies.find(
    (policy) =>
      policy.resourceType === effectiveTarget.resourceType &&
      policy.action === effectiveTarget.action,
  );
  const guidedCanSave = canSaveGuidedPolicy(builder, guidedPolicy);
  const submitDisabled =
    isPending ||
    Boolean(duplicatePolicy) ||
    (mode === "guided" && !guidedCanSave);

  useEffect(() => {
    if (mode !== "guided") {
      return;
    }

    if (
      form.resourceType === guidedTarget.resourceType &&
      form.action === guidedTarget.action &&
      form.regoSource === guidedPolicy.regoSource
    ) {
      return;
    }

    onChange({
      ...form,
      resourceType: guidedTarget.resourceType,
      action: guidedTarget.action,
      regoSource: guidedPolicy.regoSource,
    });
  }, [
    form,
    guidedPolicy.regoSource,
    guidedTarget.action,
    guidedTarget.resourceType,
    mode,
    onChange,
  ]);

  return (
    <form
      className="grid gap-4 rounded-xl border border-border bg-background/65 p-4"
      onSubmit={(event) => {
        if (submitDisabled) {
          event.preventDefault();
          return;
        }

        onSubmit(event);
      }}
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(22rem,0.45fr)]">
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="policy-name">Name</FieldLabel>
              <Input
                id="policy-name"
                value={form.name}
                onChange={(event) =>
                  onChange({ ...form, name: event.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="policy-description">Description</FieldLabel>
              <Input
                id="policy-description"
                value={form.description ?? ""}
                onChange={(event) =>
                  onChange({ ...form, description: event.target.value })
                }
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-3">
            <div>
              <p className={titleClassName}>Authoring mode</p>
              <p className={copyClassName}>
                Generate safe Rego from selections, or edit the module directly.
              </p>
            </div>
            <ToggleGroup
              value={[mode]}
              onValueChange={(values) => {
                const nextMode = values.at(-1);

                if (nextMode === "guided" || nextMode === "advanced") {
                  setMode(nextMode);
                }
              }}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="guided">
                <WandSparklesIcon data-icon="inline-start" />
                Guided
              </ToggleGroupItem>
              <ToggleGroupItem value="advanced">
                <Code2Icon data-icon="inline-start" />
                Raw Rego
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          {mode === "guided" ? (
            <GuidedPolicyComposer
              builder={builder}
              generatedPolicy={guidedPolicy}
              idPrefix="create-policy"
              isTargetLocked={false}
              members={members}
              membersError={membersError}
              membersLoading={membersLoading}
              onBuilderChange={setBuilder}
            />
          ) : (
            <AdvancedPolicyFields
              actionOptions={actionOptions}
              actionSelectValue={actionSelectValue}
              form={form}
              resourceSelectValue={resourceSelectValue}
              onChange={onChange}
            />
          )}
        </div>

        <PolicyComposerPreview
          duplicatePolicy={duplicatePolicy}
          generatedPolicy={guidedPolicy}
          isBaselineTarget={isBaselineTarget(
            effectiveTarget.resourceType,
            effectiveTarget.action,
          )}
          mode={mode}
          regoSource={form.regoSource}
          targetAction={effectiveTarget.action}
          targetResourceType={effectiveTarget.resourceType}
          onOpenExistingPolicy={onOpenExistingPolicy}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="submit" disabled={submitDisabled}>
          {isPending ? <Spinner data-icon="inline-start" /> : null}
          Create policy
        </Button>
      </div>
    </form>
  );
}

function AdvancedPolicyFields({
  actionOptions,
  actionSelectValue,
  form,
  resourceSelectValue,
  onChange,
}: {
  actionOptions: { label: string; value: string }[];
  actionSelectValue: string;
  form: CreatePolicyInput;
  resourceSelectValue: string;
  onChange: (form: CreatePolicyInput) => void;
}) {
  return (
    <div className="grid gap-4 rounded-xl border border-border bg-background/70 p-4">
      <div>
        <p className={titleClassName}>Raw Rego policy</p>
        <p className={copyClassName}>
          Keep the package under gatekeeper.policies and expose an allow rule.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="policy-resource">Resource type</FieldLabel>
          <Select
            value={resourceSelectValue}
            onValueChange={(value: string | null) => {
              if (!value) {
                return;
              }

              if (value === CUSTOM_SELECT_VALUE) {
                onChange({ ...form, resourceType: "", action: "" });
                return;
              }

              const target = getTargetForPolicySelection(value);
              onChange({
                ...form,
                resourceType: value,
                action: target?.action ?? form.action,
              });
            }}
          >
            <SelectTrigger id="policy-resource">
              <SelectValue placeholder="Select resource" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {RESOURCE_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM_SELECT_VALUE}>Custom</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          {resourceSelectValue === CUSTOM_SELECT_VALUE ? (
            <Input
              aria-label="Custom resource type"
              placeholder="gatekeeper.custom_resource"
              value={form.resourceType}
              onChange={(event) =>
                onChange({ ...form, resourceType: event.target.value })
              }
            />
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor="policy-action">Action</FieldLabel>
          <Select
            value={actionSelectValue}
            onValueChange={(value: string | null) => {
              if (!value) {
                return;
              }

              if (value === CUSTOM_SELECT_VALUE) {
                onChange({ ...form, action: "" });
                return;
              }

              onChange({ ...form, action: value });
            }}
          >
            <SelectTrigger id="policy-action">
              <SelectValue placeholder="Select action" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {actionOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM_SELECT_VALUE}>Custom</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          {actionSelectValue === CUSTOM_SELECT_VALUE ? (
            <Input
              aria-label="Custom action"
              placeholder="approve"
              value={form.action}
              onChange={(event) =>
                onChange({ ...form, action: event.target.value })
              }
            />
          ) : null}
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="policy-rego">Initial Rego module</FieldLabel>
        <Textarea
          id="policy-rego"
          className="min-h-72 font-mono text-xs leading-5"
          value={form.regoSource}
          onChange={(event) =>
            onChange({ ...form, regoSource: event.target.value })
          }
        />
      </Field>
    </div>
  );
}

function GuidedPolicyComposer({
  builder,
  generatedPolicy,
  idPrefix,
  isTargetLocked,
  members,
  membersError,
  membersLoading,
  onBuilderChange,
}: {
  builder: PolicyBuilderFormState;
  generatedPolicy: GuidedPolicyBuildResult;
  idPrefix: string;
  isTargetLocked: boolean;
  members: OrganizationMemberDto[];
  membersError: boolean;
  membersLoading: boolean;
  onBuilderChange: (builder: PolicyBuilderFormState) => void;
}) {
  const [memberSearch, setMemberSearch] = useState("");
  const feature = getFeatureByValue(builder.featureValue);
  const target = getBuilderTarget(builder);
  const selectedMemberIds = new Set(builder.selectedMemberIds);
  const selectedMembers = members.filter((member) =>
    selectedMemberIds.has(member.user.id),
  );
  const filteredMembers = members.filter((member) => {
    const needle = memberSearch.trim().toLowerCase();

    if (!needle) {
      return true;
    }

    return [
      getMemberDisplayName(member),
      member.user.email,
      member.role,
      member.user.id,
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const updateBuilder = (patch: Partial<PolicyBuilderFormState>) => {
    onBuilderChange({ ...builder, ...patch });
  };
  const toggleRole = (role: AuthRole, checked: boolean) => {
    updateBuilder({
      allowedRoles: checked
        ? [...builder.allowedRoles, role].filter(
            (candidate, index, roles) => roles.indexOf(candidate) === index,
          )
        : builder.allowedRoles.filter((candidate) => candidate !== role),
    });
  };
  const toggleMember = (memberId: string, checked: boolean) => {
    updateBuilder({
      selectedMemberIds: checked
        ? [...builder.selectedMemberIds, memberId].filter(
            (candidate, index, ids) => ids.indexOf(candidate) === index,
          )
        : builder.selectedMemberIds.filter(
            (candidate) => candidate !== memberId,
          ),
    });
  };
  const updateFeature = (value: string) => {
    const selectedFeature = getFeatureByValue(value);

    onBuilderChange({
      ...builder,
      featureValue: value,
      customResourceType: selectedFeature ? "" : builder.customResourceType,
      customAction: selectedFeature ? "" : builder.customAction,
      coveredRequestValues: selectedFeature
        ? getRequestValues(selectedFeature.requests)
        : [],
    });
  };
  const toggleCoveredRequest = (
    request: GuidedPolicyRequestScope,
    checked: boolean,
  ) => {
    const requestValue = getRequestOptionValue(request);

    updateBuilder({
      coveredRequestValues: checked
        ? [...builder.coveredRequestValues, requestValue].filter(
            (candidate, index, values) => values.indexOf(candidate) === index,
          )
        : builder.coveredRequestValues.filter(
            (candidate) => candidate !== requestValue,
          ),
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card/70">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
        <div>
          <p className={titleClassName}>Guided allow-list builder</p>
          <p className={copyClassName}>
            Gatekeeper denies by default until one selected allow rule matches.
          </p>
        </div>
        <Badge variant={generatedPolicy.hasAllowRules ? "default" : "outline"}>
          Default deny
        </Badge>
      </div>

      <div className="grid gap-4 p-4 2xl:grid-cols-[minmax(22rem,0.82fr)_minmax(24rem,1fr)]">
        <FieldGroup className="gap-4">
          <div className="grid gap-4 rounded-xl border border-border bg-background/60 p-4">
            <div className="flex items-start gap-3">
              <LockKeyholeIcon className="mt-0.5 text-muted-foreground" />
              <div>
                <p className={titleClassName}>Protected feature</p>
                <p className={copyClassName}>
                  The policy is matched by resource type and action.
                </p>
              </div>
            </div>

            {isTargetLocked ? (
              <div className="grid gap-2">
                <code className="break-all rounded-lg bg-muted px-3 py-2 text-xs">
                  {target.resourceType}/{target.action}
                </code>
                <p className="text-xs leading-5 text-muted-foreground">
                  Version drafts inherit the selected policy target.
                </p>
              </div>
            ) : (
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-feature`}>Feature</FieldLabel>
                <Select
                  value={builder.featureValue}
                  onValueChange={(value: string | null) => {
                    if (value) {
                      updateFeature(value);
                    }
                  }}
                >
                  <SelectTrigger id={`${idPrefix}-feature`}>
                    <SelectValue placeholder="Select feature" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {POLICY_FEATURE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_FEATURE_VALUE}>
                        Custom
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}

            {builder.featureValue === CUSTOM_FEATURE_VALUE ? (
              <div className="grid gap-4">
                {!isTargetLocked ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor={`${idPrefix}-custom-resource`}>
                        Resource type
                      </FieldLabel>
                      <Input
                        id={`${idPrefix}-custom-resource`}
                        placeholder="gatekeeper.custom_resource"
                        value={builder.customResourceType}
                        onChange={(event) =>
                          updateBuilder({
                            customResourceType: event.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${idPrefix}-custom-action`}>
                        Action
                      </FieldLabel>
                      <Input
                        id={`${idPrefix}-custom-action`}
                        placeholder="approve"
                        value={builder.customAction}
                        onChange={(event) =>
                          updateBuilder({ customAction: event.target.value })
                        }
                      />
                    </Field>
                  </div>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <Field>
                    <FieldLabel htmlFor={`${idPrefix}-custom-method`}>
                      Method
                    </FieldLabel>
                    <Input
                      id={`${idPrefix}-custom-method`}
                      placeholder="GET"
                      value={builder.customMethod}
                      onChange={(event) =>
                        updateBuilder({ customMethod: event.target.value })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${idPrefix}-custom-path`}>
                      Path
                    </FieldLabel>
                    <Input
                      id={`${idPrefix}-custom-path`}
                      placeholder="/api/v1/custom"
                      value={builder.customPath}
                      onChange={(event) =>
                        updateBuilder({ customPath: event.target.value })
                      }
                    />
                  </Field>
                </div>
              </div>
            ) : null}

            {feature?.requests.length ? (
              <Field>
                <FieldLabel>Path coverage</FieldLabel>
                <FieldDescription>
                  {feature.value === "webhooks-manage"
                    ? "Webhook management shares one policy across list, create, and revoke routes."
                    : "The generated Rego checks this request path before allowing access."}
                </FieldDescription>
                <div className="grid gap-2">
                  {feature.requests.map((request) => {
                    const requestValue = getRequestOptionValue(request);

                    return (
                      <label
                        key={requestValue}
                        className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-background/80 px-3 py-2 text-sm transition-colors hover:bg-muted/40"
                      >
                        <Checkbox
                          checked={builder.coveredRequestValues.includes(
                            requestValue,
                          )}
                          onCheckedChange={(checked) =>
                            toggleCoveredRequest(request, checked)
                          }
                        />
                        <code className="min-w-0 break-all text-xs">
                          {requestValue}
                        </code>
                      </label>
                    );
                  })}
                </div>
              </Field>
            ) : null}

            {target.knownRequestCount > 0 && target.requests.length === 0 ? (
              <Alert variant="destructive">
                <AlertTriangleIcon />
                <AlertTitle>No request path selected</AlertTitle>
                <AlertDescription>
                  Choose at least one covered path before saving this guided
                  policy.
                </AlertDescription>
              </Alert>
            ) : null}
          </div>

          <div className="grid gap-4 rounded-xl border border-border bg-background/60 p-4">
            <div className="flex items-start gap-3">
              <UsersIcon className="mt-0.5 text-muted-foreground" />
              <div>
                <p className={titleClassName}>Allowed subjects</p>
                <p className={copyClassName}>
                  Pick roles, named users, emails, or resource ownership.
                </p>
              </div>
            </div>

            <Field>
              <FieldLabel>Roles</FieldLabel>
              <div className="grid gap-2 sm:grid-cols-3">
                {ACTIVE_ROLES.map((role) => (
                  <label
                    key={role}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-background/80 px-3 py-2 text-sm capitalize transition-colors hover:bg-muted/40"
                  >
                    <Checkbox
                      checked={builder.allowedRoles.includes(role)}
                      onCheckedChange={(checked) => toggleRole(role, checked)}
                    />
                    {role}
                  </label>
                ))}
              </div>
            </Field>

            <Field>
              <FieldLabel htmlFor={`${idPrefix}-member-search`}>
                Organization members
              </FieldLabel>
              <FieldDescription>
                Member selections generate subject id rules. Use Emails below
                for email-based access.
              </FieldDescription>
              <Input
                id={`${idPrefix}-member-search`}
                placeholder="Search by name, email, role, or id"
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
              />
              <div className="max-h-56 overflow-auto rounded-xl border border-border bg-background/80">
                {membersLoading ? (
                  <div className="grid gap-2 p-3">
                    {Array.from({ length: 3 }).map((_, index) => (
                      <Skeleton key={index} className="h-12 w-full" />
                    ))}
                  </div>
                ) : membersError ? (
                  <div className="p-3 text-sm leading-6 text-muted-foreground">
                    Member picker is unavailable. Manual user IDs and emails
                    still work.
                  </div>
                ) : filteredMembers.length === 0 ? (
                  <div className="p-3 text-sm leading-6 text-muted-foreground">
                    No members match this search.
                  </div>
                ) : (
                  <div className="grid gap-1 p-1.5">
                    {filteredMembers.map((member) => (
                      <label
                        key={member.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-muted/45"
                      >
                        <Checkbox
                          checked={builder.selectedMemberIds.includes(
                            member.user.id,
                          )}
                          onCheckedChange={(checked) =>
                            toggleMember(member.user.id, checked)
                          }
                        />
                        <UserRoundIcon className="text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-foreground">
                            {getMemberDisplayName(member)}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {member.user.email}
                          </span>
                          <span className="block truncate font-mono text-[11px] text-muted-foreground">
                            subject id {shortenIdentifier(member.user.id)}
                          </span>
                        </span>
                        <Badge variant="outline">{member.role}</Badge>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </Field>

            {selectedMembers.length > 0 ? (
              <Alert>
                <UserRoundIcon />
                <AlertTitle>Decision Lab must match subject id</AlertTitle>
                <AlertDescription>
                  <span className="flex flex-col gap-2">
                    <span>
                      Changing only email or role will still deny a selected
                      member rule.
                    </span>
                    {selectedMembers.map((member) => (
                      <code
                        key={member.user.id}
                        className="break-all rounded-lg bg-muted px-3 py-2 text-xs"
                      >
                        {getMemberDisplayName(member)} | {member.user.email} |
                        subject id {member.user.id}
                      </code>
                    ))}
                  </span>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-manual-users`}>
                  User IDs
                </FieldLabel>
                <FieldDescription>
                  Paste one per line or comma-separated.
                </FieldDescription>
                <Textarea
                  id={`${idPrefix}-manual-users`}
                  className="min-h-24 font-mono text-xs leading-5"
                  value={builder.manualUserIds}
                  onChange={(event) =>
                    updateBuilder({ manualUserIds: event.target.value })
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-manual-emails`}>
                  Emails
                </FieldLabel>
                <FieldDescription>
                  Emails are normalized to lowercase.
                </FieldDescription>
                <Textarea
                  id={`${idPrefix}-manual-emails`}
                  className="min-h-24 font-mono text-xs leading-5"
                  value={builder.manualEmails}
                  onChange={(event) =>
                    updateBuilder({ manualEmails: event.target.value })
                  }
                />
              </Field>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/80 px-3 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Allow resource owner
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  Matches when subject id equals resource owner id.
                </p>
              </div>
              <Switch
                checked={builder.allowResourceOwner}
                onCheckedChange={(checked) =>
                  updateBuilder({ allowResourceOwner: checked })
                }
              />
            </div>
          </div>
        </FieldGroup>

        <div className="grid gap-4 rounded-xl border border-border bg-background/60 p-4">
          <div className="flex items-start gap-3">
            <Code2Icon className="mt-0.5 text-muted-foreground" />
            <div>
              <p className={titleClassName}>Optional constraints</p>
              <p className={copyClassName}>
                Attribute checks are best for Decision API and service-client
                requests unless route enrichment supplies these fields.
              </p>
            </div>
          </div>

          <PolicyConditionFields
            idPrefix={idPrefix}
            builder={builder}
            onChange={updateBuilder}
          />

          <div className="rounded-xl border border-border bg-background/80 p-4">
            <p className={metricLabelClassName}>Policy sentence</p>
            <p className="mt-2 text-sm leading-6 text-foreground">
              {generatedPolicy.summary}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PolicyConditionFields({
  builder,
  idPrefix,
  onChange,
}: {
  builder: PolicyBuilderFormState;
  idPrefix: string;
  onChange: (patch: Partial<PolicyBuilderFormState>) => void;
}) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-subject-attribute-key`}>
            Subject attribute
          </FieldLabel>
          <Input
            id={`${idPrefix}-subject-attribute-key`}
            placeholder="department"
            value={builder.subjectAttributeKey}
            onChange={(event) =>
              onChange({ subjectAttributeKey: event.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-subject-attribute-value`}>
            Required value
          </FieldLabel>
          <Input
            id={`${idPrefix}-subject-attribute-value`}
            placeholder="security"
            value={builder.subjectAttributeValue}
            onChange={(event) =>
              onChange({ subjectAttributeValue: event.target.value })
            }
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-resource-attribute-key`}>
            Resource attribute
          </FieldLabel>
          <Input
            id={`${idPrefix}-resource-attribute-key`}
            placeholder="environment"
            value={builder.resourceAttributeKey}
            onChange={(event) =>
              onChange({ resourceAttributeKey: event.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-resource-attribute-value`}>
            Required value
          </FieldLabel>
          <Input
            id={`${idPrefix}-resource-attribute-value`}
            placeholder="production"
            value={builder.resourceAttributeValue}
            onChange={(event) =>
              onChange({ resourceAttributeValue: event.target.value })
            }
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-context-attribute-key`}>
            Context attribute
          </FieldLabel>
          <Input
            id={`${idPrefix}-context-attribute-key`}
            placeholder="risk"
            value={builder.contextAttributeKey}
            onChange={(event) =>
              onChange({ contextAttributeKey: event.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-context-attribute-value`}>
            Required value
          </FieldLabel>
          <Input
            id={`${idPrefix}-context-attribute-value`}
            placeholder="low"
            value={builder.contextAttributeValue}
            onChange={(event) =>
              onChange({ contextAttributeValue: event.target.value })
            }
          />
        </Field>
      </div>
    </div>
  );
}

function PolicyComposerPreview({
  duplicatePolicy,
  generatedPolicy,
  isBaselineTarget,
  mode,
  regoSource,
  targetAction,
  targetResourceType,
  onOpenExistingPolicy,
}: {
  duplicatePolicy?: PolicyDto | undefined;
  generatedPolicy: GuidedPolicyBuildResult;
  isBaselineTarget: boolean;
  mode: PolicyComposerMode;
  regoSource: string;
  targetAction: string;
  targetResourceType: string;
  onOpenExistingPolicy?: (policyId: string) => void;
}) {
  const source = mode === "guided" ? generatedPolicy.regoSource : regoSource;

  return (
    <aside className="flex flex-col gap-3 rounded-xl border border-border bg-card/75 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={titleClassName}>Live Rego preview</p>
          <p className={copyClassName}>
            This is the exact policy source sent to the API.
          </p>
        </div>
        <Badge variant="outline">
          {mode === "guided" ? "generated" : "raw"}
        </Badge>
      </div>

      <div className="grid gap-2">
        <code className="break-all rounded-lg bg-muted px-3 py-2 text-xs">
          {targetResourceType || "resource"}/{targetAction || "action"}
        </code>
        {mode === "guided" ? (
          <code className="break-all rounded-lg bg-muted px-3 py-2 text-xs">
            {generatedPolicy.packageName}
          </code>
        ) : null}
      </div>

      {duplicatePolicy ? (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>Policy already exists</AlertTitle>
          <AlertDescription>
            <span className="flex flex-col gap-3">
              <span>
                {duplicatePolicy.name} already owns this resource and action.
                Open it and create a new version instead.
              </span>
              {onOpenExistingPolicy ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-fit"
                  onClick={() => onOpenExistingPolicy(duplicatePolicy.id)}
                >
                  Open existing policy
                </Button>
              ) : null}
            </span>
          </AlertDescription>
        </Alert>
      ) : isBaselineTarget ? (
        <Alert>
          <AlertTriangleIcon />
          <AlertTitle>Publishing replaces baseline behavior</AlertTitle>
          <AlertDescription>
            Once published, this policy becomes the source of truth for this
            resource and action instead of the built-in RBAC baseline.
          </AlertDescription>
        </Alert>
      ) : null}

      {mode === "guided" && !generatedPolicy.hasAllowRules ? (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>No allow subject selected</AlertTitle>
          <AlertDescription>
            Choose at least one role, member, email, user id, or resource owner
            before saving.
          </AlertDescription>
        </Alert>
      ) : null}

      <pre className="max-h-[38rem] overflow-auto rounded-lg border border-border bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100">
        {source}
      </pre>
    </aside>
  );
}

function PolicyDetailPanel({
  activeVersion,
  detail,
  isDemo,
  isLoading,
  isPublishPending,
  isRollbackPending,
  isVersionPending,
  members,
  membersError,
  membersLoading,
  versionSource,
  onPublish,
  onRollback,
  onVersionSourceChange,
  onVersionSubmit,
}: {
  activeVersion: PolicyVersionDto | null;
  detail: PolicyDetailDto | undefined;
  isDemo: boolean;
  isLoading: boolean;
  isPublishPending: boolean;
  isRollbackPending: boolean;
  isVersionPending: boolean;
  members: OrganizationMemberDto[];
  membersError: boolean;
  membersLoading: boolean;
  versionSource: string;
  onPublish: (policyId: string, versionId: string) => void;
  onRollback: (policyId: string) => void;
  onVersionSourceChange: (value: string) => void;
  onVersionSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [versionMode, setVersionMode] = useState<PolicyComposerMode>("guided");
  const [draftBuilder, setDraftBuilder] = useState<PolicyBuilderFormState>(() =>
    createBuilderStateForTarget(),
  );
  const detailPolicyId = detail?.policy.id;
  const detailPolicyName = detail?.policy.name;
  const detailPolicyResourceType = detail?.policy.resourceType;
  const detailPolicyAction = detail?.policy.action;
  const hasDetail = Boolean(detail);
  const draftGuidedInput = useMemo(
    () =>
      buildGuidedInputFromBuilder({
        builder: draftBuilder,
        members,
        name: detailPolicyName ?? "Policy draft",
      }),
    [detailPolicyName, draftBuilder, members],
  );
  const draftGuidedPolicy = useMemo(
    () => buildGuidedPolicyRego(draftGuidedInput),
    [draftGuidedInput],
  );
  const draftTarget = useMemo(
    () => getBuilderTarget(draftBuilder),
    [draftBuilder],
  );
  const draftCanSave = canSaveGuidedPolicy(draftBuilder, draftGuidedPolicy);
  const draftSubmitDisabled =
    isDemo || isVersionPending || (versionMode === "guided" && !draftCanSave);

  useEffect(() => {
    if (!detailPolicyResourceType || !detailPolicyAction) {
      return;
    }

    setVersionMode("guided");
    setDraftBuilder(
      createBuilderStateForTarget({
        resourceType: detailPolicyResourceType,
        action: detailPolicyAction,
      }),
    );
  }, [detailPolicyAction, detailPolicyId, detailPolicyResourceType]);

  useEffect(() => {
    if (versionMode !== "guided" || !hasDetail) {
      return;
    }

    if (versionSource === draftGuidedPolicy.regoSource) {
      return;
    }

    onVersionSourceChange(draftGuidedPolicy.regoSource);
  }, [
    draftGuidedPolicy.regoSource,
    hasDetail,
    onVersionSourceChange,
    versionMode,
    versionSource,
  ]);

  if (isLoading) {
    return (
      <section className={panelClassName}>
        <PanelTitle
          title="Policy Detail"
          copy="Loading the selected policy and versions."
        />
        <div className={panelBodyClassName}>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </section>
    );
  }

  if (!detail) {
    return (
      <section className={panelClassName}>
        <PanelTitle
          title="Policy Detail"
          copy="Select a policy from the registry to inspect versions."
        />
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldCheckIcon />
            </EmptyMedia>
            <EmptyTitle>No policy selected</EmptyTitle>
            <EmptyDescription>
              Choose a policy to view Rego source, version history, and bundle
              publishing actions.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </section>
    );
  }

  return (
    <section className={panelClassName}>
      <PanelTitle
        eyebrow="Selected policy"
        title={detail.policy.name}
        copy={`${detail.policy.resourceType} / ${detail.policy.action}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={isDemo || isRollbackPending}
              onClick={() => onRollback(detail.policy.id)}
            >
              {isRollbackPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <RotateCcwIcon data-icon="inline-start" />
              )}
              Rollback
            </Button>
          </div>
        }
      />
      <div className={panelBodyClassName}>
        {isDemo ? (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Version actions need live data</AlertTitle>
            <AlertDescription>
              Demo Rego is inspectable, but publishing and rollback are disabled
              until this policy exists in the backend.
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.82fr)_minmax(22rem,0.38fr)]">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/65 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className={metricLabelClassName}>Active Rego</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {activeVersion
                    ? `${activeVersion.packageName} · v${activeVersion.version}`
                    : "No published version"}
                </p>
              </div>
              <Badge
                variant={getPolicyStatusVariant(
                  activeVersion?.status ?? "unpublished",
                )}
              >
                {activeVersion?.status ?? "unpublished"}
              </Badge>
            </div>
            <pre className="max-h-[34rem] overflow-auto rounded-lg border border-border bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100">
              {activeVersion?.regoSource ?? "No active Rego source yet."}
            </pre>
          </div>

          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-border bg-background/65">
              <div className="border-b border-border p-4">
                <p className={titleClassName}>Version history</p>
                <p className={copyClassName}>
                  Drafts become active when published into the OPA bundle.
                </p>
              </div>
              <div className="flex flex-col">
                {detail.versions.map((version) => (
                  <div
                    key={version.id}
                    className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        Version {version.version}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatDateTime(version.publishedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={getPolicyStatusVariant(version.status)}>
                        {version.status}
                      </Badge>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              variant="secondary"
                              size="icon-sm"
                              disabled={
                                isDemo ||
                                version.status === "published" ||
                                isPublishPending
                              }
                              onClick={() =>
                                onPublish(version.policyId, version.id)
                              }
                            />
                          }
                        >
                          {isPublishPending ? <Spinner /> : <UploadCloudIcon />}
                          <span className="sr-only">Publish version</span>
                        </TooltipTrigger>
                        <TooltipContent>Publish this draft</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <form
          className="overflow-hidden rounded-xl border border-border bg-background/65"
          onSubmit={(event) => {
            if (draftSubmitDisabled) {
              event.preventDefault();
              return;
            }

            onVersionSubmit(event);
          }}
        >
          <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <p className={titleClassName}>Create draft version</p>
              <p className={copyClassName}>
                Build a guided allow-list or edit the active Rego source.
              </p>
            </div>
            <ToggleGroup
              value={[versionMode]}
              onValueChange={(values) => {
                const nextMode = values.at(-1);

                if (nextMode === "guided" || nextMode === "advanced") {
                  setVersionMode(nextMode);
                }
              }}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="guided">
                <WandSparklesIcon data-icon="inline-start" />
                Guided
              </ToggleGroupItem>
              <ToggleGroupItem value="advanced">
                <Code2Icon data-icon="inline-start" />
                Raw Rego
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          {versionMode === "guided" ? (
            <div className="grid gap-4 p-4 2xl:grid-cols-[minmax(0,1fr)_minmax(26rem,0.42fr)]">
              <GuidedPolicyComposer
                builder={draftBuilder}
                generatedPolicy={draftGuidedPolicy}
                idPrefix="draft-policy"
                isTargetLocked
                members={members}
                membersError={membersError}
                membersLoading={membersLoading}
                onBuilderChange={(nextBuilder) =>
                  setDraftBuilder({
                    ...nextBuilder,
                    customResourceType: draftTarget.resourceType,
                    customAction: draftTarget.action,
                  })
                }
              />
              <PolicyComposerPreview
                generatedPolicy={draftGuidedPolicy}
                isBaselineTarget={isBaselineTarget(
                  draftTarget.resourceType,
                  draftTarget.action,
                )}
                mode={versionMode}
                regoSource={versionSource}
                targetAction={draftTarget.action}
                targetResourceType={draftTarget.resourceType}
              />
            </div>
          ) : (
            <div className="p-4">
              <Field>
                <FieldLabel htmlFor="new-version-rego">
                  Raw Rego source
                </FieldLabel>
                <FieldDescription>
                  Save as a draft, then publish it into the OPA bundle.
                </FieldDescription>
                <Textarea
                  id="new-version-rego"
                  className="min-h-72 font-mono text-xs leading-5"
                  value={versionSource}
                  onChange={(event) =>
                    onVersionSourceChange(event.target.value)
                  }
                />
              </Field>
            </div>
          )}

          <div className="flex justify-end border-t border-border p-4">
            <Button type="submit" disabled={draftSubmitDisabled}>
              {isVersionPending ? <Spinner data-icon="inline-start" /> : null}
              Save draft
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}

function DecisionLab({
  decisionForm,
  decisionResult,
  decisionSource,
  isPending,
  members,
  onChange,
  onSubmit,
}: {
  decisionForm: DecisionForm;
  decisionResult: AccessDecisionResultDto | null;
  decisionSource: DecisionSource;
  isPending: boolean;
  members: OrganizationMemberDto[];
  onChange: (form: DecisionForm) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const resourceSelectValue = getResourceSelectValue(decisionForm.resourceType);
  const actionOptions = getActionOptionsForResource(decisionForm.resourceType);
  const actionSelectValue = getActionSelectValue(
    decisionForm.resourceType,
    decisionForm.action,
  );
  const requestSelectValue = getRequestSelectValue(
    decisionForm.method,
    decisionForm.path,
  );
  const membersBySubjectId = useMemo(() => {
    const memberMap = new Map<string, OrganizationMemberDto>();

    for (const member of members) {
      memberMap.set(member.user.id, member);
    }

    return memberMap;
  }, [members]);
  const membersByEmail = useMemo(() => {
    const memberMap = new Map<string, OrganizationMemberDto>();

    for (const member of members) {
      const email = member.user.email.trim().toLowerCase();

      if (email && !memberMap.has(email)) {
        memberMap.set(email, member);
      }
    }

    return memberMap;
  }, [members]);
  const resolvedSubjectMember =
    membersBySubjectId.get(decisionForm.subjectId.trim()) ??
    membersByEmail.get(decisionForm.subjectEmail.trim().toLowerCase()) ??
    null;
  const syncSubjectIdFromEmail = (email: string) => {
    const member = membersByEmail.get(email.trim().toLowerCase());

    onChange({
      ...decisionForm,
      subjectEmail: member?.user.email ?? email,
      subjectId: member?.user.id ?? "",
    });
  };
  const syncSubjectEmailFromId = (subjectId: string) => {
    const member = membersBySubjectId.get(subjectId.trim());

    onChange({
      ...decisionForm,
      subjectId,
      subjectEmail: member?.user.email ?? "",
    });
  };

  return (
    <section className={panelClassName}>
      <PanelTitle
        eyebrow="OPA decision input"
        title="Decision Lab"
        copy="Normalize subject, resource, action, and context before calling the decision API."
        action={
          decisionResult ? (
            <Badge variant={decisionResult.allowed ? "default" : "destructive"}>
              {decisionResult.allowed ? "Allowed" : "Denied"}
            </Badge>
          ) : null
        }
      />
      <div className={panelBodyClassName}>
        <form className="grid gap-4 xl:grid-cols-2" onSubmit={onSubmit}>
          <FieldGroup className="gap-4 rounded-xl border border-border bg-background/65 p-4">
            <div>
              <p className={titleClassName}>Subject</p>
              <p className={copyClassName}>
                Who is trying to perform the action. Known member email and id
                values stay in sync.
              </p>
            </div>
            <Field>
              <FieldLabel htmlFor="subject-id">Subject id</FieldLabel>
              <Input
                id="subject-id"
                value={decisionForm.subjectId}
                onChange={(event) => syncSubjectEmailFromId(event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="subject-role">Role</FieldLabel>
                <Select
                  value={decisionForm.subjectRole}
                  onValueChange={(value: string | null) => {
                    if (value) {
                      onChange({
                        ...decisionForm,
                        subjectRole: value as DecisionForm["subjectRole"],
                      });
                    }
                  }}
                >
                  <SelectTrigger id="subject-role">
                    <SelectValue placeholder="Select role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {ACTIVE_ROLES.map((role) => (
                        <SelectItem key={role} value={role}>
                          {role}
                        </SelectItem>
                      ))}
                      <SelectItem value="null">No role</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="subject-email">Email</FieldLabel>
                <Input
                  id="subject-email"
                  type="email"
                  value={decisionForm.subjectEmail}
                  onChange={(event) =>
                    syncSubjectIdFromEmail(event.target.value)
                  }
                />
              </Field>
            </div>
            {resolvedSubjectMember ? (
              <Alert>
                <UserRoundIcon />
                <AlertTitle>Matched workspace member</AlertTitle>
                <AlertDescription>
                  <span className="flex flex-col gap-1">
                    <span>
                      {getMemberDisplayName(resolvedSubjectMember)} |{" "}
                      {resolvedSubjectMember.user.email}
                    </span>
                    <code className="break-all rounded-lg bg-muted px-3 py-2 text-xs">
                      subject id {resolvedSubjectMember.user.id}
                    </code>
                  </span>
                </AlertDescription>
              </Alert>
            ) : null}
            <Field>
              <FieldLabel htmlFor="subject-attributes">
                Subject attributes
              </FieldLabel>
              <Textarea
                id="subject-attributes"
                className="min-h-36 font-mono text-xs leading-5"
                value={decisionForm.subjectAttributes}
                onChange={(event) =>
                  onChange({
                    ...decisionForm,
                    subjectAttributes: event.target.value,
                  })
                }
              />
            </Field>
          </FieldGroup>

          <FieldGroup className="gap-4 rounded-xl border border-border bg-background/65 p-4">
            <div>
              <p className={titleClassName}>Resource</p>
              <p className={copyClassName}>What is being accessed and how.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="resource-type">Resource type</FieldLabel>
                <Select
                  value={resourceSelectValue}
                  onValueChange={(value: string | null) => {
                    if (!value) {
                      return;
                    }

                    if (value === CUSTOM_SELECT_VALUE) {
                      onChange({
                        ...decisionForm,
                        resourceType: "",
                        action: "",
                      });
                      return;
                    }

                    const target = getTargetForPolicySelection(value);
                    onChange({
                      ...decisionForm,
                      resourceType: value,
                      action: target?.action ?? decisionForm.action,
                      method: target?.method ?? decisionForm.method,
                      path: target?.path ?? decisionForm.path,
                    });
                  }}
                >
                  <SelectTrigger id="resource-type">
                    <SelectValue placeholder="Select resource" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {RESOURCE_TYPE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_SELECT_VALUE}>
                        Custom
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {resourceSelectValue === CUSTOM_SELECT_VALUE ? (
                  <Input
                    aria-label="Custom decision resource type"
                    placeholder="gatekeeper.custom_resource"
                    value={decisionForm.resourceType}
                    onChange={(event) =>
                      onChange({
                        ...decisionForm,
                        resourceType: event.target.value,
                      })
                    }
                  />
                ) : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="decision-action">Action</FieldLabel>
                <Select
                  value={actionSelectValue}
                  onValueChange={(value: string | null) => {
                    if (!value) {
                      return;
                    }

                    if (value === CUSTOM_SELECT_VALUE) {
                      onChange({ ...decisionForm, action: "" });
                      return;
                    }

                    const target = getTargetForPolicySelection(
                      decisionForm.resourceType,
                      value,
                    );
                    onChange({
                      ...decisionForm,
                      action: value,
                      method: target?.method ?? decisionForm.method,
                      path: target?.path ?? decisionForm.path,
                    });
                  }}
                >
                  <SelectTrigger id="decision-action">
                    <SelectValue placeholder="Select action" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {actionOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_SELECT_VALUE}>
                        Custom
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {actionSelectValue === CUSTOM_SELECT_VALUE ? (
                  <Input
                    aria-label="Custom decision action"
                    placeholder="approve"
                    value={decisionForm.action}
                    onChange={(event) =>
                      onChange({
                        ...decisionForm,
                        action: event.target.value,
                      })
                    }
                  />
                ) : null}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="resource-id">Resource id</FieldLabel>
                <Input
                  id="resource-id"
                  value={decisionForm.resourceId}
                  onChange={(event) =>
                    onChange({
                      ...decisionForm,
                      resourceId: event.target.value,
                    })
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="resource-owner">Owner id</FieldLabel>
                <Input
                  id="resource-owner"
                  placeholder="optional"
                  value={decisionForm.resourceOwnerId}
                  onChange={(event) =>
                    onChange({
                      ...decisionForm,
                      resourceOwnerId: event.target.value,
                    })
                  }
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="resource-attributes">
                Resource attributes
              </FieldLabel>
              <Textarea
                id="resource-attributes"
                className="min-h-36 font-mono text-xs leading-5"
                value={decisionForm.resourceAttributes}
                onChange={(event) =>
                  onChange({
                    ...decisionForm,
                    resourceAttributes: event.target.value,
                  })
                }
              />
            </Field>
          </FieldGroup>

          <div className="xl:col-span-2">
            <div className="grid gap-4 rounded-xl border border-border bg-background/65 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <FieldGroup className="gap-4">
                <div>
                  <p className={titleClassName}>Context</p>
                  <p className={copyClassName}>
                    Request metadata that OPA can inspect.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="context-method">Method</FieldLabel>
                    <Input
                      id="context-method"
                      value={decisionForm.method}
                      onChange={(event) =>
                        onChange({
                          ...decisionForm,
                          method: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="context-path">Path</FieldLabel>
                    <Select
                      value={requestSelectValue}
                      onValueChange={(value: string | null) => {
                        if (!value) {
                          return;
                        }

                        if (value === CUSTOM_SELECT_VALUE) {
                          onChange({ ...decisionForm, path: "" });
                          return;
                        }

                        const target = ACCESS_TARGET_OPTIONS.find(
                          (option) => getRequestOptionValue(option) === value,
                        );

                        if (!target) {
                          return;
                        }

                        onChange({
                          ...decisionForm,
                          resourceType: target.resourceType,
                          action: target.action,
                          method: target.method,
                          path: target.path,
                        });
                      }}
                    >
                      <SelectTrigger id="context-path">
                        <SelectValue placeholder="Select path" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {ACCESS_TARGET_OPTIONS.map((option) => (
                            <SelectItem
                              key={getRequestOptionValue(option)}
                              value={getRequestOptionValue(option)}
                            >
                              {option.method} {option.path}
                            </SelectItem>
                          ))}
                          <SelectItem value={CUSTOM_SELECT_VALUE}>
                            Custom
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    {requestSelectValue === CUSTOM_SELECT_VALUE ? (
                      <Input
                        aria-label="Custom request path"
                        placeholder="/api/v1/custom"
                        value={decisionForm.path}
                        onChange={(event) =>
                          onChange({
                            ...decisionForm,
                            path: event.target.value,
                          })
                        }
                      />
                    ) : null}
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="context-attributes">
                    Context attributes
                  </FieldLabel>
                  <Textarea
                    id="context-attributes"
                    className="min-h-32 font-mono text-xs leading-5"
                    value={decisionForm.contextAttributes}
                    onChange={(event) =>
                      onChange({
                        ...decisionForm,
                        contextAttributes: event.target.value,
                      })
                    }
                  />
                </Field>
                <Button type="submit" disabled={isPending}>
                  {isPending ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <PlayIcon data-icon="inline-start" />
                  )}
                  Run decision
                </Button>
              </FieldGroup>

              <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className={titleClassName}>Result</p>
                    <p className={copyClassName}>
                      {decisionSource === "demo"
                        ? "Labeled simulation for presentation continuity."
                        : "Returned by the Gatekeeper decision API."}
                    </p>
                  </div>
                  {decisionSource ? (
                    <Badge variant="outline">
                      {decisionSource === "demo" ? "Demo result" : "Live API"}
                    </Badge>
                  ) : null}
                </div>

                {decisionResult ? (
                  <div className="grid gap-3">
                    <div
                      className={cn(
                        "rounded-xl border p-4",
                        decisionResult.allowed
                          ? "border-teal-500/25 bg-teal-500/10"
                          : "border-destructive/25 bg-destructive/10",
                      )}
                    >
                      <p className="text-sm font-semibold text-foreground">
                        {decisionResult.allowed ? "Allowed" : "Denied"}
                      </p>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {decisionResult.reason}
                      </p>
                    </div>
                    <dl className="grid gap-2 text-sm">
                      <DecisionDatum
                        label="Decision id"
                        value={decisionResult.decisionId}
                      />
                      <DecisionDatum
                        label="Policy"
                        value={decisionResult.policyId ?? "baseline/none"}
                      />
                      <DecisionDatum
                        label="Latency"
                        value={`${decisionResult.opaLatencyMs}ms`}
                      />
                      <DecisionDatum
                        label="Evaluated"
                        value={formatDateTime(decisionResult.evaluatedAt)}
                      />
                    </dl>
                  </div>
                ) : (
                  <Empty className="border border-border">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <PlayIcon />
                      </EmptyMedia>
                      <EmptyTitle>No decision yet</EmptyTitle>
                      <EmptyDescription>
                        Run the normalized request through OPA to see the
                        decision payload.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </div>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}

function ServiceClientsPanel({
  clients,
  createdToken,
  isCreatePending,
  isDemo,
  isLoading,
  isRevokePending,
  name,
  onCopyToken,
  onNameChange,
  onRevoke,
  onSubmit,
}: {
  clients: AccessClientDto[];
  createdToken: string | null;
  isCreatePending: boolean;
  isDemo: boolean;
  isLoading: boolean;
  isRevokePending: boolean;
  name: string;
  onCopyToken: () => void;
  onNameChange: (value: string) => void;
  onRevoke: (clientId: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className={panelClassName}>
      <PanelTitle
        eyebrow="API authentication"
        title="Service Clients"
        copy="Issue hashed bearer tokens for backend services that call the decision API."
      />
      <div className={panelBodyClassName}>
        <form
          className="grid gap-4 rounded-xl border border-border bg-background/65 p-4 md:grid-cols-[minmax(0,1fr)_auto]"
          onSubmit={onSubmit}
        >
          <Field>
            <FieldLabel htmlFor="client-name">Client name</FieldLabel>
            <FieldDescription>
              Plaintext tokens are shown once after creation.
            </FieldDescription>
            <Input
              id="client-name"
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </Field>
          <div className="flex items-end">
            <Button type="submit" disabled={isCreatePending}>
              {isCreatePending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <KeyRoundIcon data-icon="inline-start" />
              )}
              Create client
            </Button>
          </div>
        </form>

        {createdToken ? (
          <Alert>
            <KeyRoundIcon />
            <AlertTitle>Copy this token now</AlertTitle>
            <AlertDescription>
              <span className="mt-2 flex flex-col gap-2">
                <code className="break-all rounded-lg bg-muted px-3 py-2 text-xs">
                  {createdToken}
                </code>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-fit"
                  onClick={onCopyToken}
                >
                  <CopyIcon data-icon="inline-start" />
                  Copy token
                </Button>
              </span>
            </AlertDescription>
          </Alert>
        ) : null}

        {isDemo ? (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Demo client is illustrative</AlertTitle>
            <AlertDescription>
              The listed fallback client is not persisted. Create a real client
              to receive a usable token.
            </AlertDescription>
          </Alert>
        ) : null}

        {isLoading ? (
          <div className="grid gap-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        ) : clients.length === 0 ? (
          <Empty className="border border-border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRoundIcon />
              </EmptyMedia>
              <EmptyTitle>No service clients</EmptyTitle>
              <EmptyDescription>
                Create one for backend services that need to evaluate access
                decisions.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Token prefix</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((client) => (
                <TableRow key={client.id}>
                  <TableCell className="font-medium">{client.name}</TableCell>
                  <TableCell>
                    <code className="rounded-md bg-muted px-2 py-1 text-xs">
                      {client.tokenPrefix}
                    </code>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDateTime(client.lastUsedAt)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={client.revokedAt ? "destructive" : "default"}
                    >
                      {client.revokedAt ? "revoked" : "active"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={
                        isDemo || isRevokePending || Boolean(client.revokedAt)
                      }
                      onClick={() => onRevoke(client.id)}
                    >
                      {isRevokePending ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <Trash2Icon data-icon="inline-start" />
                      )}
                      Revoke
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </section>
  );
}

function DecisionDatum({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 rounded-lg border border-border bg-background/70 p-3">
      <dt className={metricLabelClassName}>{label}</dt>
      <dd className="break-all font-mono text-xs text-foreground">{value}</dd>
    </div>
  );
}

const buildDecisionInput = (
  form: DecisionForm,
  organizationId: string,
): AccessDecisionInput => ({
  organizationId,
  subject: {
    id: form.subjectId.trim() || null,
    role: form.subjectRole === "null" ? null : form.subjectRole,
    email: form.subjectEmail.trim() || null,
    attributes: parseJsonRecord("Subject attributes", form.subjectAttributes),
  },
  resource: {
    type: form.resourceType.trim(),
    id: form.resourceId.trim() || null,
    ownerId: form.resourceOwnerId.trim() || null,
    attributes: parseJsonRecord("Resource attributes", form.resourceAttributes),
  },
  action: form.action.trim(),
  context: {
    requestId: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ipAddress: "127.0.0.1",
    userAgent: "gatekeeper-demo-console",
    method: form.method.trim() || null,
    path: form.path.trim() || null,
    attributes: parseJsonRecord("Context attributes", form.contextAttributes),
  },
});

const createDemoDecisionResult = (
  form: DecisionForm,
  policy: PolicyDto | undefined,
): AccessDecisionResultDto => {
  const subjectAttributes = parseJsonRecord(
    "Subject attributes",
    form.subjectAttributes,
  );
  const allowed =
    form.subjectRole === "owner" ||
    (form.subjectRole === "admin" &&
      (subjectAttributes.department === "security" ||
        subjectAttributes.clearance === "high"));

  return {
    allowed,
    reason: allowed
      ? "Demo policy allowed this request for an elevated security operator"
      : "Demo policy denied this request because the subject lacks elevated security attributes",
    decisionId: crypto.randomUUID(),
    policyId: policy?.id ?? null,
    policyVersionId: policy?.activeVersionId ?? null,
    evaluatedAt: new Date().toISOString(),
    opaLatencyMs: 2.4,
  };
};
