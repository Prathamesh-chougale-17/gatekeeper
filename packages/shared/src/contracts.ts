import { z } from "zod";

export const AuthRoleSchema = z.enum(["owner", "admin", "member"]);

export const UserDtoSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  image: z.string().url().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const OrganizationSummaryDtoSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  slug: z.string().min(1),
  logo: z.string().url().nullable(),
  createdAt: z.iso.datetime(),
  metadata: z.record(z.string(), z.unknown()).nullable().default({}),
});

export const ActiveOrganizationDtoSchema = OrganizationSummaryDtoSchema;

export const OrganizationMemberDtoSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  role: AuthRoleSchema,
  createdAt: z.iso.datetime(),
  user: UserDtoSchema,
});

export const PendingInvitationDtoSchema = z.object({
  id: z.uuid(),
  email: z.string().email(),
  role: AuthRoleSchema,
  status: z.string(),
  expiresAt: z.iso.datetime(),
  organizationId: z.uuid(),
  inviterId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});

export const AuditEventTypeSchema = z.enum([
  "organization.created",
  "invitation.created",
  "invitation.accepted",
  "policy.created",
  "policy.version.created",
  "policy.version.published",
  "policy.rollback",
  "access-client.created",
  "access-client.revoked",
]);

export const WebhookEventTypeSchema = AuditEventTypeSchema;

export const AuditActorDtoSchema = z.object({
  userId: z.uuid(),
  name: z.string().nullable(),
  email: z.string().email(),
  role: AuthRoleSchema.nullable(),
});

export const AuditLogEntryDtoSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  eventType: AuditEventTypeSchema,
  actor: AuditActorDtoSchema.nullable(),
  targetUserId: z.uuid().nullable(),
  targetEmail: z.string().email().nullable(),
  targetInvitationId: z.uuid().nullable(),
  requestId: z.string().nullable(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable().default({}),
  createdAt: z.iso.datetime(),
});

export const AuditLogListDtoSchema = z.object({
  items: z.array(AuditLogEntryDtoSchema),
});

export const WebhookEndpointDtoSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  url: z.url(),
  eventTypes: z.array(WebhookEventTypeSchema).min(1),
  active: z.boolean(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const WebhookEndpointListDtoSchema = z.object({
  items: z.array(WebhookEndpointDtoSchema),
});

const AttributeRecordSchema = z.record(z.string(), z.unknown()).default({});

export const PolicyVersionStatusSchema = z.enum([
  "draft",
  "published",
  "archived",
  "failed",
]);

export const PolicyDtoSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  name: z.string().min(1),
  description: z.string().nullable(),
  resourceType: z.string().min(1),
  action: z.string().min(1),
  activeVersionId: z.uuid().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const PolicyVersionDtoSchema = z.object({
  id: z.uuid(),
  policyId: z.uuid(),
  version: z.number().int().positive(),
  status: PolicyVersionStatusSchema,
  packageName: z.string().min(1),
  regoSource: z.string().min(1),
  tests: z.array(z.unknown()).default([]),
  validationError: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const PolicyListDtoSchema = z.object({
  items: z.array(PolicyDtoSchema),
});

export const PolicyDetailDtoSchema = z.object({
  policy: PolicyDtoSchema,
  versions: z.array(PolicyVersionDtoSchema),
});

export const CreatePolicyInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  resourceType: z.string().trim().min(1).max(120),
  action: z.string().trim().min(1).max(80),
  regoSource: z.string().trim().min(1),
  tests: z.array(z.unknown()).default([]),
});

export const CreatePolicyVersionInputSchema = z.object({
  regoSource: z.string().trim().min(1),
  tests: z.array(z.unknown()).default([]),
});

export const PublishPolicyVersionResultDtoSchema = z.object({
  policy: PolicyDtoSchema,
  version: PolicyVersionDtoSchema,
  bundle: z.object({
    id: z.uuid(),
    organizationId: z.uuid(),
    bundleVersion: z.number().int().positive(),
    checksum: z.string().min(1),
    etag: z.string().min(1),
    createdAt: z.iso.datetime(),
  }),
});

export const RollbackPolicyResultDtoSchema =
  PublishPolicyVersionResultDtoSchema;

export const AccessClientDtoSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  name: z.string().min(1),
  tokenPrefix: z.string().min(1),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const AccessClientListDtoSchema = z.object({
  items: z.array(AccessClientDtoSchema),
});

export const CreateAccessClientInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export const CreateAccessClientResultDtoSchema = z.object({
  client: AccessClientDtoSchema,
  token: z.string().min(1),
});

export const DeleteAccessClientResultDtoSchema = z.object({
  clientId: z.uuid(),
});

export const DecisionSubjectSchema = z.object({
  id: z.string().min(1).nullable(),
  role: AuthRoleSchema.nullable(),
  email: z.string().email().nullable(),
  attributes: AttributeRecordSchema,
});

export const DecisionResourceSchema = z.object({
  type: z.string().min(1),
  id: z.string().min(1).nullable(),
  ownerId: z.string().min(1).nullable(),
  attributes: AttributeRecordSchema,
});

export const DecisionContextSchema = z.object({
  requestId: z.string().nullable(),
  timestamp: z.iso.datetime(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  method: z.string().nullable(),
  path: z.string().nullable(),
  attributes: AttributeRecordSchema,
});

export const AccessDecisionInputSchema = z.object({
  organizationId: z.uuid(),
  subject: DecisionSubjectSchema,
  resource: DecisionResourceSchema,
  action: z.string().min(1),
  context: DecisionContextSchema,
});

export const AccessDecisionResultDtoSchema = z.object({
  allowed: z.boolean(),
  reason: z.string(),
  decisionId: z.uuid(),
  policyId: z.uuid().nullable(),
  policyVersionId: z.uuid().nullable(),
  evaluatedAt: z.iso.datetime(),
  opaLatencyMs: z.number().nonnegative(),
});

export const CurrentUserDtoSchema = z.object({
  user: UserDtoSchema,
  organization: ActiveOrganizationDtoSchema.nullable(),
  organizations: z.array(OrganizationSummaryDtoSchema),
  role: AuthRoleSchema.nullable(),
});

export const UsersWorkspaceDtoSchema = z.object({
  viewer: CurrentUserDtoSchema,
  members: z.array(OrganizationMemberDtoSchema),
  invitations: z.array(PendingInvitationDtoSchema),
});

export const InvitationPreviewDtoSchema = z.object({
  id: z.uuid(),
  email: z.string().email(),
  role: AuthRoleSchema,
  status: z.string(),
  expiresAt: z.iso.datetime(),
  organizationName: z.string().min(1),
});

export const OnboardingNextStepSchema = z.enum([
  "ready",
  "join-invitation",
  "select-workspace",
  "create-workspace",
]);

export const OnboardingStateDtoSchema = z.object({
  viewer: CurrentUserDtoSchema,
  pendingInvitations: z.array(InvitationPreviewDtoSchema),
  nextStep: OnboardingNextStepSchema,
  canCreateWorkspace: z.boolean(),
});

export const SignInInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  redirectTo: z.string().trim().optional(),
});

export const AccountSignUpInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  redirectTo: z.string().trim().optional(),
  invitationId: z.uuid().optional(),
});

export const CreateInvitationInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),
  role: AuthRoleSchema.default("member"),
});

export const CreateWebhookEndpointInputSchema = z.object({
  url: z.url(),
  eventTypes: z
    .array(WebhookEventTypeSchema)
    .min(1)
    .transform((value) => Array.from(new Set(value))),
});

export const CreateOrganizationInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Organization slug must be kebab-case",
    ),
});

export const CreateWorkspaceInputSchema = CreateOrganizationInputSchema;

export const CreateOrganizationResultDtoSchema = z.object({
  organizationId: z.uuid(),
});

export const CreateWorkspaceResultDtoSchema = z.object({
  workspaceId: z.uuid(),
});

export const CreateInvitationResultDtoSchema = z.object({
  invitationId: z.uuid(),
});

export const CreateWebhookEndpointResultDtoSchema = z.object({
  endpoint: WebhookEndpointDtoSchema,
  secret: z.string().min(1),
});

export const DeleteWebhookEndpointResultDtoSchema = z.object({
  endpointId: z.uuid(),
});

export const AcceptInvitationResultDtoSchema = z.object({
  invitationId: z.uuid(),
  organizationId: z.uuid(),
});

export const AcceptInvitationInputSchema = z.object({
  invitationId: z.uuid(),
});

export const ForgotPasswordInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),
  redirectTo: z.string().trim().optional(),
});

export const ResetPasswordInputSchema = z.object({
  token: z.string().trim().min(1),
  newPassword: z.string().min(8).max(128),
});

export const HealthCheckSchema = z.object({
  status: z.enum(["up", "degraded", "down"]),
  detail: z.string(),
});

export const HealthDtoSchema = z.object({
  service: z.string(),
  environment: z.string(),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
  checks: z.object({
    api: HealthCheckSchema,
    database: HealthCheckSchema,
    observability: HealthCheckSchema,
    opa: HealthCheckSchema,
  }),
});

export type UserDto = z.infer<typeof UserDtoSchema>;
export type AuthRole = z.infer<typeof AuthRoleSchema>;
export type OrganizationSummaryDto = z.infer<
  typeof OrganizationSummaryDtoSchema
>;
export type ActiveOrganizationDto = z.infer<typeof ActiveOrganizationDtoSchema>;
export type OrganizationMemberDto = z.infer<typeof OrganizationMemberDtoSchema>;
export type PendingInvitationDto = z.infer<typeof PendingInvitationDtoSchema>;
export type AuditEventType = z.infer<typeof AuditEventTypeSchema>;
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;
export type AuditActorDto = z.infer<typeof AuditActorDtoSchema>;
export type AuditLogEntryDto = z.infer<typeof AuditLogEntryDtoSchema>;
export type AuditLogListDto = z.infer<typeof AuditLogListDtoSchema>;
export type WebhookEndpointDto = z.infer<typeof WebhookEndpointDtoSchema>;
export type WebhookEndpointListDto = z.infer<
  typeof WebhookEndpointListDtoSchema
>;
export type PolicyVersionStatus = z.infer<typeof PolicyVersionStatusSchema>;
export type PolicyDto = z.infer<typeof PolicyDtoSchema>;
export type PolicyVersionDto = z.infer<typeof PolicyVersionDtoSchema>;
export type PolicyListDto = z.infer<typeof PolicyListDtoSchema>;
export type PolicyDetailDto = z.infer<typeof PolicyDetailDtoSchema>;
export type CreatePolicyInput = z.infer<typeof CreatePolicyInputSchema>;
export type CreatePolicyVersionInput = z.infer<
  typeof CreatePolicyVersionInputSchema
>;
export type PublishPolicyVersionResultDto = z.infer<
  typeof PublishPolicyVersionResultDtoSchema
>;
export type RollbackPolicyResultDto = z.infer<
  typeof RollbackPolicyResultDtoSchema
>;
export type AccessClientDto = z.infer<typeof AccessClientDtoSchema>;
export type AccessClientListDto = z.infer<typeof AccessClientListDtoSchema>;
export type CreateAccessClientInput = z.infer<
  typeof CreateAccessClientInputSchema
>;
export type CreateAccessClientResultDto = z.infer<
  typeof CreateAccessClientResultDtoSchema
>;
export type DeleteAccessClientResultDto = z.infer<
  typeof DeleteAccessClientResultDtoSchema
>;
export type DecisionSubject = z.infer<typeof DecisionSubjectSchema>;
export type DecisionResource = z.infer<typeof DecisionResourceSchema>;
export type DecisionContext = z.infer<typeof DecisionContextSchema>;
export type AccessDecisionInput = z.infer<typeof AccessDecisionInputSchema>;
export type AccessDecisionResultDto = z.infer<
  typeof AccessDecisionResultDtoSchema
>;
export type CurrentUserDto = z.infer<typeof CurrentUserDtoSchema>;
export type UsersWorkspaceDto = z.infer<typeof UsersWorkspaceDtoSchema>;
export type InvitationPreviewDto = z.infer<typeof InvitationPreviewDtoSchema>;
export type OnboardingNextStep = z.infer<typeof OnboardingNextStepSchema>;
export type OnboardingStateDto = z.infer<typeof OnboardingStateDtoSchema>;
export type SignInInput = z.infer<typeof SignInInputSchema>;
export type AccountSignUpInput = z.infer<typeof AccountSignUpInputSchema>;
export type CreateInvitationInput = z.infer<typeof CreateInvitationInputSchema>;
export type CreateWebhookEndpointInput = z.infer<
  typeof CreateWebhookEndpointInputSchema
>;
export type CreateOrganizationInput = z.infer<
  typeof CreateOrganizationInputSchema
>;
export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceInputSchema>;
export type CreateOrganizationResultDto = z.infer<
  typeof CreateOrganizationResultDtoSchema
>;
export type CreateWorkspaceResultDto = z.infer<
  typeof CreateWorkspaceResultDtoSchema
>;
export type CreateInvitationResultDto = z.infer<
  typeof CreateInvitationResultDtoSchema
>;
export type CreateWebhookEndpointResultDto = z.infer<
  typeof CreateWebhookEndpointResultDtoSchema
>;
export type DeleteWebhookEndpointResultDto = z.infer<
  typeof DeleteWebhookEndpointResultDtoSchema
>;
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInputSchema>;
export type AcceptInvitationResultDto = z.infer<
  typeof AcceptInvitationResultDtoSchema
>;
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>;
export type HealthDto = z.infer<typeof HealthDtoSchema>;
