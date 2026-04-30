"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import type {
  AccessClientListDto,
  AuditLogListDto,
  CurrentUserDto,
  HealthDto,
  InvitationPreviewDto,
  OnboardingStateDto,
  PolicyDetailDto,
  PolicyListDto,
  UsersWorkspaceDto,
} from "@acme/shared";

import { apiClient } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

export const useHealthQuery = (): UseQueryResult<HealthDto> =>
  useQuery({
    queryKey: queryKeys.health,
    queryFn: apiClient.getHealth,
    retry: false,
  });

export const useCurrentUserQuery = (): UseQueryResult<CurrentUserDto> =>
  useQuery({
    queryKey: queryKeys.me,
    queryFn: apiClient.getMe,
  });

export const useOnboardingQuery = (): UseQueryResult<OnboardingStateDto> =>
  useQuery({
    queryKey: queryKeys.onboarding,
    queryFn: apiClient.getOnboardingState,
  });

export const useInvitationPreviewQuery = (
  invitationId: string | undefined,
): UseQueryResult<InvitationPreviewDto> =>
  useQuery({
    queryKey: queryKeys.invitations.preview(invitationId ?? "missing"),
    queryFn: () => apiClient.getInvitationPreview(invitationId!),
    enabled: Boolean(invitationId),
    retry: false,
  });

export const useUsersWorkspaceQuery = (
  enabled = true,
): UseQueryResult<UsersWorkspaceDto> =>
  useQuery({
    queryKey: queryKeys.users.workspace,
    queryFn: apiClient.getUsersWorkspace,
    enabled,
  });

export const useAuditLogsQuery = (
  limit = 25,
  enabled = true,
): UseQueryResult<AuditLogListDto> =>
  useQuery({
    queryKey: queryKeys.users.audit(limit),
    queryFn: () => apiClient.getAuditLogs(limit),
    enabled,
  });

export const usePoliciesQuery = (
  enabled = true,
): UseQueryResult<PolicyListDto> =>
  useQuery({
    queryKey: queryKeys.accessControl.policies,
    queryFn: apiClient.getPolicies,
    enabled,
  });

export const usePolicyDetailQuery = (
  policyId: string | undefined,
  enabled = true,
): UseQueryResult<PolicyDetailDto> =>
  useQuery({
    queryKey: queryKeys.accessControl.policy(policyId ?? "missing"),
    queryFn: () => apiClient.getPolicy(policyId!),
    enabled: Boolean(policyId) && enabled,
  });

export const useAccessClientsQuery = (
  enabled = true,
): UseQueryResult<AccessClientListDto> =>
  useQuery({
    queryKey: queryKeys.accessControl.clients,
    queryFn: apiClient.getAccessClients,
    enabled,
  });
