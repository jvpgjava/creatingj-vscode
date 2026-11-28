import { CreatingJApiClient } from '../api/client.js';
import { AuthManager } from '../auth/auth-manager.js';
import {
  AgentRunDetailResponse,
  AgentToolProposalResponse,
  WorkspaceFileSnapshotRequest,
} from '../shared/api-v1.js';
import { CommandPolicyResult, evaluateCommandPolicy } from '../tools/command-policy.js';
import { isProtectedWritePath } from '../tools/patch-policy.js';

export interface EvaluatedProposal {
  readonly proposal: AgentToolProposalResponse;
  readonly localAllowed: boolean;
  readonly localReason: string;
  readonly commandPolicy?: CommandPolicyResult;
}

export class AgentCoordinator {
  constructor(
    private readonly api: CreatingJApiClient,
    private readonly auth: AuthManager,
  ) {}

  async startAgentRun(
    projectId: string,
    goal: string,
    workspaceFiles: readonly WorkspaceFileSnapshotRequest[],
  ): Promise<AgentRunDetailResponse> {
    return this.auth.withAuthRetry((token) =>
      this.api.createAgentRun(token, projectId, {
        goal,
        workspaceFiles,
        includeProjectRag: true,
        ragTopK: 6,
      }),
    );
  }

  evaluateProposalLocally(
    proposal: AgentToolProposalResponse,
    isTrusted: boolean,
  ): EvaluatedProposal {
    if (proposal.policyDecision.toUpperCase() === 'DENY') {
      return {
        proposal,
        localAllowed: false,
        localReason: proposal.policyReason ?? 'Bloqueado pela política do servidor.',
      };
    }

    if (proposal.toolName === 'WRITE_FILE') {
      if (!isTrusted) {
        return {
          proposal,
          localAllowed: false,
          localReason: 'Workspace sem confiança ativa.',
        };
      }
      if (!proposal.targetPath || isProtectedWritePath(proposal.targetPath)) {
        return {
          proposal,
          localAllowed: false,
          localReason: `Escrita bloqueada em caminho protegido ou ausente: ${proposal.targetPath ?? ''}`,
        };
      }
      return {
        proposal,
        localAllowed: true,
        localReason: `Alteração em ${proposal.targetPath} requer aprovação explícita.`,
      };
    }

    if (proposal.toolName === 'RUN_COMMAND') {
      const result = evaluateCommandPolicy(proposal.commandText ?? '', isTrusted);
      return {
        proposal,
        localAllowed: result.decision !== 'DENY',
        localReason: result.reason,
        commandPolicy: result,
      };
    }

    return {
      proposal,
      localAllowed: true,
      localReason: 'Ferramenta somente leitura autorizada mediante revisão.',
    };
  }

  async submitDecision(
    projectId: string,
    runId: string,
    proposalId: string,
    action: 'APPROVE' | 'REJECT',
  ): Promise<void> {
    await this.auth.withAuthRetry((token) =>
      this.api.decideAgentProposal(token, projectId, runId, proposalId, action),
    );
  }
}
