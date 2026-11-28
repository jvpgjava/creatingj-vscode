export type UserRole = 'ADMIN' | 'MEMBER' | 'SUPPORT';

export interface ProblemDetail {
  readonly type?: string;
  readonly title?: string;
  readonly status?: number;
  readonly detail?: string;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly properties?: Record<string, unknown>;
}

export interface SystemStatusResponse {
  readonly service: string;
  readonly apiVersion: string;
  readonly status: string;
  readonly timestamp: string;
}

export interface CurrentUserResponse {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly status: string;
  readonly roles: readonly UserRole[];
  readonly sessionId?: string;
  readonly sessionExpiresAt?: string;
}

export interface PkceTokenRequest {
  readonly code: string;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeVerifier: string;
}

export interface TokenPairResponse {
  readonly accessToken: string;
  readonly tokenType: string;
  readonly accessTokenExpiresAt: string;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly UserRole[];
}

export interface ConversationSummaryResponse {
  readonly id: string;
  readonly title: string;
  readonly modelId?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ConversationsPageResponse {
  readonly items: readonly ConversationSummaryResponse[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
}

export interface MessageResponse {
  readonly id: string;
  readonly role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  readonly content: string;
  readonly sequenceNum: number;
  readonly createdAt: string;
}

export interface GenerationSummaryResponse {
  readonly id: string;
  readonly modelId?: string | null;
  readonly status: string;
  readonly promptTokens?: number | null;
  readonly completionTokens?: number | null;
  readonly totalTokens?: number | null;
  readonly errorCode?: string | null;
  readonly createdAt: string;
  readonly completedAt?: string | null;
}

export interface ConversationHistoryResponse {
  readonly conversation: ConversationSummaryResponse;
  readonly messages: readonly MessageResponse[];
  readonly generations: readonly GenerationSummaryResponse[];
}

export interface SseGenerationEventPayload {
  readonly generationId: string;
  readonly status: 'STARTED' | 'DELTA' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  readonly delta?: string | null;
  readonly assistantMessageId?: string | null;
  readonly promptTokens?: number | null;
  readonly completionTokens?: number | null;
  readonly totalTokens?: number | null;
  readonly errorCode?: string | null;
}

export interface ProjectResponse {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectsPageResponse {
  readonly items: readonly ProjectResponse[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
}

export interface WorkspaceFileSnapshotRequest {
  readonly relativePath: string;
  readonly content: string;
}

export interface CreateAgentRunRequest {
  readonly goal: string;
  readonly modelId?: string;
  readonly workspaceFiles: readonly WorkspaceFileSnapshotRequest[];
  readonly includeProjectRag: boolean;
  readonly ragTopK?: number;
}

export interface AgentRunSummaryResponse {
  readonly id: string;
  readonly projectId: string;
  readonly goal: string;
  readonly modelId?: string | null;
  readonly planSummary?: string | null;
  readonly status: string;
  readonly workspaceFileCount: number;
  readonly ragMatchCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentToolProposalResponse {
  readonly id: string;
  readonly stepIndex: number;
  readonly toolName: string;
  readonly targetPath?: string | null;
  readonly commandText?: string | null;
  readonly rationale?: string | null;
  readonly policyDecision: string;
  readonly policyReason?: string | null;
  readonly approvalStatus: string;
  readonly decidedAt?: string | null;
  readonly createdAt: string;
}

export interface AgentRunDetailResponse {
  readonly run: AgentRunSummaryResponse;
  readonly proposals: readonly AgentToolProposalResponse[];
}

export interface DeviceSummaryResponse {
  readonly id: string;
  readonly name: string;
  readonly platform: string;
  readonly status: string;
  readonly online: boolean;
  readonly lastHeartbeatAt?: string | null;
  readonly createdAt: string;
  readonly revokedAt?: string | null;
}

export interface DevicesResponse {
  readonly items: readonly DeviceSummaryResponse[];
}

export interface RemoteTaskSummaryResponse {
  readonly id: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly title: string;
  readonly instruction: string;
  readonly status: string;
  readonly leaseExpiresAt?: string | null;
  readonly resultSummary?: string | null;
  readonly errorCode?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string | null;
}

export interface RemoteTasksResponse {
  readonly items: readonly RemoteTaskSummaryResponse[];
}

export interface TaskEventResponse {
  readonly id: string;
  readonly eventKey: string;
  readonly eventType: string;
  readonly message: string;
  readonly createdAt: string;
}

export interface ToolApprovalResponse {
  readonly id: string;
  readonly taskId: string;
  readonly toolName: string;
  readonly targetPath?: string | null;
  readonly commandText?: string | null;
  readonly diffPreview?: string | null;
  readonly status: string;
  readonly expiresAt: string;
  readonly decidedAt?: string | null;
  readonly createdAt: string;
}

export interface RemoteTaskDetailResponse {
  readonly task: RemoteTaskSummaryResponse;
  readonly events: readonly TaskEventResponse[];
  readonly approvals: readonly ToolApprovalResponse[];
}

export interface ContextAttachmentSummary {
  readonly id: string;
  readonly label: string;
  readonly relativePath: string;
  readonly bytes: number;
  readonly preview: string;
}

export type HostToWebviewMessage =
  | {
      readonly type: 'state';
      readonly authenticated: boolean;
      readonly userEmail?: string;
      readonly userName?: string;
      readonly trustedWorkspace: boolean;
      readonly conversations: readonly ConversationSummaryResponse[];
      readonly activeConversationId?: string;
      readonly messages: readonly MessageResponse[];
      readonly streamingText: string;
      readonly streamState: 'idle' | 'sending' | 'streaming' | 'completed' | 'cancelled' | 'failed';
      readonly attachments: readonly ContextAttachmentSummary[];
      readonly tasks: readonly RemoteTaskSummaryResponse[];
      readonly activeTaskDetail?: RemoteTaskDetailResponse | null;
      readonly error?: string | null;
    }
  | { readonly type: 'info'; readonly text: string };

export type WebviewToHostMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'login' }
  | { readonly type: 'logout' }
  | { readonly type: 'newChat' }
  | { readonly type: 'selectConversation'; readonly conversationId: string }
  | { readonly type: 'sendMessage'; readonly content: string }
  | { readonly type: 'stopGeneration' }
  | { readonly type: 'attachSelection' }
  | { readonly type: 'attachActiveFile' }
  | { readonly type: 'attachDiagnostics' }
  | { readonly type: 'removeAttachment'; readonly id: string }
  | { readonly type: 'refreshTasks' }
  | { readonly type: 'selectTask'; readonly taskId: string }
  | {
      readonly type: 'decideApproval';
      readonly taskId: string;
      readonly approvalId: string;
      readonly action: 'APPROVE' | 'REJECT';
    }
  | { readonly type: 'copyCode'; readonly code: string };
