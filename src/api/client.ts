import {
  AgentRunDetailResponse,
  ConversationHistoryResponse,
  ConversationSummaryResponse,
  ConversationsPageResponse,
  CreateAgentRunRequest,
  CurrentUserResponse,
  DevicesResponse,
  GenerationSummaryResponse,
  PkceTokenRequest,
  ProblemDetail,
  ProjectsPageResponse,
  RemoteTaskDetailResponse,
  RemoteTasksResponse,
  SseGenerationEventPayload,
  SystemStatusResponse,
  TokenPairResponse,
} from '../shared/api-v1.js';
import { consumeSseResponse } from './sse.js';

export class CreatingJApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly traceId?: string,
  ) {
    super(message);
    this.name = 'CreatingJApiError';
  }
}

export function validateApiBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new CreatingJApiError(0, 'INVALID_URL', 'URL base da API CreatingJ inválida.');
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopback)) {
    return parsed.toString().replace(/\/+$/, '');
  }

  throw new CreatingJApiError(
    0,
    'INSECURE_TRANSPORT',
    'HTTP sem TLS é permitido apenas em loopback local; use HTTPS para servidores remotos.',
  );
}

export class CreatingJApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl: string, fetchImpl: typeof fetch = fetch) {
    this.baseUrl = validateApiBaseUrl(baseUrl);
    this.fetchImpl = fetchImpl;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  async systemStatus(): Promise<SystemStatusResponse> {
    return this.requestJson<SystemStatusResponse>('GET', '/api/v1/system/status');
  }

  async exchangePkceToken(req: PkceTokenRequest): Promise<TokenPairResponse> {
    return this.requestJson<TokenPairResponse>('POST', '/api/v1/auth/pkce/token', undefined, req);
  }

  async refreshToken(refreshToken: string): Promise<TokenPairResponse> {
    return this.requestJson<TokenPairResponse>('POST', '/api/v1/auth/token/refresh', undefined, {
      refreshToken,
    });
  }

  async logout(accessToken: string): Promise<void> {
    await this.requestVoid('POST', '/api/v1/auth/logout', accessToken);
  }

  async me(accessToken: string): Promise<CurrentUserResponse> {
    return this.requestJson<CurrentUserResponse>('GET', '/api/v1/auth/me', accessToken);
  }

  async listConversations(
    accessToken: string,
    page = 0,
    size = 30,
  ): Promise<ConversationsPageResponse> {
    return this.requestJson<ConversationsPageResponse>(
      'GET',
      `/api/v1/conversations?page=${page}&size=${size}`,
      accessToken,
    );
  }

  async createConversation(
    accessToken: string,
    title: string,
    modelId?: string,
  ): Promise<ConversationSummaryResponse> {
    return this.requestJson<ConversationSummaryResponse>(
      'POST',
      '/api/v1/conversations',
      accessToken,
      modelId ? { title, modelId } : { title },
    );
  }

  async getConversation(
    accessToken: string,
    conversationId: string,
  ): Promise<ConversationHistoryResponse> {
    return this.requestJson<ConversationHistoryResponse>(
      'GET',
      `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
      accessToken,
    );
  }

  async streamMessage(
    accessToken: string,
    conversationId: string,
    content: string,
    onEvent: (event: SseGenerationEventPayload) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.fetchImpl(
      this.url(`/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/stream`),
      {
        method: 'POST',
        redirect: 'manual',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({ content }),
        signal,
      },
    );

    if (!response.ok) {
      throw await this.parseError(response);
    }

    await consumeSseResponse(response, (frame) => {
      if (!frame.data) {
        return;
      }
      try {
        onEvent(JSON.parse(frame.data) as SseGenerationEventPayload);
      } catch {
        // ignore keepalive comments
      }
    });
  }

  async cancelGeneration(
    accessToken: string,
    conversationId: string,
    generationId: string,
  ): Promise<GenerationSummaryResponse> {
    return this.requestJson<GenerationSummaryResponse>(
      'POST',
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/generations/${encodeURIComponent(generationId)}/cancel`,
      accessToken,
    );
  }

  async listProjects(accessToken: string): Promise<ProjectsPageResponse> {
    return this.requestJson<ProjectsPageResponse>('GET', '/api/v1/projects?page=0&size=50', accessToken);
  }

  async createAgentRun(
    accessToken: string,
    projectId: string,
    req: CreateAgentRunRequest,
  ): Promise<AgentRunDetailResponse> {
    return this.requestJson<AgentRunDetailResponse>(
      'POST',
      `/api/v1/projects/${encodeURIComponent(projectId)}/agent/runs`,
      accessToken,
      req,
    );
  }

  async decideAgentProposal(
    accessToken: string,
    projectId: string,
    runId: string,
    proposalId: string,
    action: 'APPROVE' | 'REJECT',
  ): Promise<unknown> {
    return this.requestJson(
      'POST',
      `/api/v1/projects/${encodeURIComponent(projectId)}/agent/runs/${encodeURIComponent(runId)}/proposals/${encodeURIComponent(proposalId)}/decision`,
      accessToken,
      { action },
    );
  }

  async listDevices(accessToken: string): Promise<DevicesResponse> {
    return this.requestJson<DevicesResponse>('GET', '/api/v1/devices', accessToken);
  }

  async listTasks(accessToken: string, limit = 25): Promise<RemoteTasksResponse> {
    return this.requestJson<RemoteTasksResponse>('GET', `/api/v1/tasks?limit=${limit}`, accessToken);
  }

  async getTaskDetail(accessToken: string, taskId: string): Promise<RemoteTaskDetailResponse> {
    return this.requestJson<RemoteTaskDetailResponse>(
      'GET',
      `/api/v1/tasks/${encodeURIComponent(taskId)}`,
      accessToken,
    );
  }

  async decideTaskApproval(
    accessToken: string,
    taskId: string,
    approvalId: string,
    action: 'APPROVE' | 'REJECT',
  ): Promise<unknown> {
    return this.requestJson(
      'POST',
      `/api/v1/tasks/${encodeURIComponent(taskId)}/approvals/${encodeURIComponent(approvalId)}/decision`,
      accessToken,
      { action },
    );
  }

  private async requestJson<T>(
    method: string,
    path: string,
    accessToken?: string,
    body?: unknown,
  ): Promise<T> {
    const response = await this.send(method, path, accessToken, body);
    return (await response.json()) as T;
  }

  private async requestVoid(method: string, path: string, accessToken?: string): Promise<void> {
    await this.send(method, path, accessToken);
  }

  private async send(
    method: string,
    path: string,
    accessToken?: string,
    body?: unknown,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    try {
      response = await this.fetchImpl(this.url(path), {
        method,
        redirect: 'manual',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new CreatingJApiError(
        0,
        'NETWORK_UNREACHABLE',
        'Não foi possível conectar ao servidor CreatingJ.',
      );
    }

    if (!response.ok) {
      throw await this.parseError(response);
    }
    return response;
  }

  private async parseError(response: Response): Promise<CreatingJApiError> {
    let body: ProblemDetail | undefined;
    try {
      body = (await response.json()) as ProblemDetail;
    } catch {
      body = undefined;
    }

    const props = body?.properties ?? {};
    const code =
      body?.errorCode ??
      (typeof props['errorCode'] === 'string' ? props['errorCode'] : undefined) ??
      `HTTP_${response.status}`;
    const traceId =
      body?.traceId ?? (typeof props['traceId'] === 'string' ? props['traceId'] : undefined);
    const detail =
      body?.detail ??
      body?.title ??
      (response.status === 401
        ? 'Sessão expirada ou não autenticado.'
        : response.status === 403
          ? 'Acesso negado.'
          : response.status === 429
            ? 'Limite de requisições atingido.'
            : `Erro HTTP ${response.status}`);

    return new CreatingJApiError(response.status, code, detail, traceId);
  }
}
