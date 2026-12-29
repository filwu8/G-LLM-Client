/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import type { ApprovalGrantTarget, DelegatedApprovalOrigin, WorkspaceApprovalPrompt } from './types.ts'

export type { DelegatedApprovalOrigin }

export interface DelegatableApprovalRequest {
  purpose: string
  conversationId?: string
  delegation?: DelegatedApprovalOrigin
  allowAlwaysScope?: ApprovalGrantTarget
  allowAlwaysAssistantName?: string
}

export interface DelegatedApprovalOutcome {
  approved: boolean
  remember?: boolean
}

/**
 * Give every approval raised inside a delegated session its own provenance.
 * The parent handler still owns the UI, but can now distinguish a child-session
 * approval from a parent-session one and will never confuse their purposes.
 */
export function scopeDelegatedApprovalHandler<T extends DelegatableApprovalRequest>(
  parentHandler: (request: T, signal?: AbortSignal) => Promise<DelegatedApprovalOutcome>,
  origin: DelegatedApprovalOrigin
): (request: T, signal?: AbortSignal) => Promise<DelegatedApprovalOutcome> {
  return (request, signal) => {
    const labeled = request.purpose.startsWith('[子助手 ')
      ? request.purpose
      : `[子助手 ${origin.assistantName}] ${request.purpose}`
    return parentHandler({
      ...request,
      conversationId: origin.conversationId,
      delegation: origin,
      purpose: labeled,
      // A child session's "always allow" can never default to workspace-wide.
      allowAlwaysScope: 'assistant',
      allowAlwaysAssistantName: origin.assistantName
    } as T, signal)
  }
}

/** Attach child-session provenance to the parent-owned approval card without changing its conversation ownership. */
export function buildDelegationApprovalPrompt(
  prompt: WorkspaceApprovalPrompt,
  approval: DelegatableApprovalRequest
): WorkspaceApprovalPrompt {
  if (!approval.delegation) return prompt
  return {
    ...prompt,
    delegatedConversationId: approval.delegation.conversationId,
    delegatedAssistantName: approval.delegation.assistantName,
    allowAlwaysScope: approval.allowAlwaysScope ?? prompt.allowAlwaysScope ?? 'assistant',
    allowAlwaysAssistantName: approval.allowAlwaysAssistantName ?? prompt.allowAlwaysAssistantName ?? approval.delegation.assistantName
  }
}
