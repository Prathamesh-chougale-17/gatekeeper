export const queryKeys = {
  accessControl: {
    clients: ["access-control", "clients"] as const,
    policy: (policyId: string) =>
      ["access-control", "policies", policyId] as const,
    policies: ["access-control", "policies"] as const,
  },
  health: ["health"] as const,
  invitations: {
    preview: (invitationId: string) =>
      ["invitations", invitationId, "preview"] as const,
  },
  me: ["me"] as const,
  onboarding: ["onboarding"] as const,
  users: {
    audit: (limit: number) => ["users", "audit", limit] as const,
    workspace: ["users", "workspace"] as const,
  },
};
