import { CreatingJApiClient } from '../api/client.js';
import { AuthManager } from '../auth/auth-manager.js';
import {
  ContextAttachmentSummary,
  ConversationSummaryResponse,
  HostToWebviewMessage,
  MessageResponse,
  RemoteTaskDetailResponse,
  RemoteTaskSummaryResponse,
} from '../shared/api-v1.js';

export interface ContextAttachmentItem extends ContextAttachmentSummary {
  readonly content: string;
}

export class ChatController {
  private conversations: ConversationSummaryResponse[] = [];
  private activeConversationId: string | undefined;
  private messages: MessageResponse[] = [];
  private streamingText = '';
  private streamState: 'idle' | 'sending' | 'streaming' | 'completed' | 'cancelled' | 'failed' =
    'idle';
  private activeGenerationId: string | undefined;
  private attachments: ContextAttachmentItem[] = [];
  private tasks: RemoteTaskSummaryResponse[] = [];
  private activeTaskDetail: RemoteTaskDetailResponse | null = null;
  private error: string | null = null;
  private abortController: AbortController | null = null;

  constructor(
    private readonly api: CreatingJApiClient,
    private readonly auth: AuthManager,
    private readonly isWorkspaceTrusted: () => boolean,
    private readonly emit: (msg: HostToWebviewMessage) => void,
  ) {}

  buildStateMessage(): HostToWebviewMessage {
    const user = this.auth.currentUser;
    return {
      type: 'state',
      authenticated: this.auth.isAuthenticated,
      userEmail: user?.email,
      userName: user?.displayName,
      trustedWorkspace: this.isWorkspaceTrusted(),
      conversations: this.conversations,
      activeConversationId: this.activeConversationId,
      messages: this.messages,
      streamingText: this.streamingText,
      streamState: this.streamState,
      attachments: this.attachments.map(({ id, label, relativePath, bytes, preview }) => ({
        id,
        label,
        relativePath,
        bytes,
        preview,
      })),
      tasks: this.tasks,
      activeTaskDetail: this.activeTaskDetail,
      error: this.error,
    };
  }

  getLastAssistantMessage(): string | null {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      if (this.messages[i].role === 'ASSISTANT') {
        return this.messages[i].content;
      }
    }
    return null;
  }

  publishState(): void {
    this.emit(this.buildStateMessage());
  }

  resetOnLogout(): void {
    this.stopGeneration(false);
    this.conversations = [];
    this.activeConversationId = undefined;
    this.messages = [];
    this.streamingText = '';
    this.streamState = 'idle';
    this.attachments = [];
    this.tasks = [];
    this.activeTaskDetail = null;
    this.error = null;
    this.publishState();
  }

  addAttachment(item: ContextAttachmentItem): void {
    this.attachments = [...this.attachments.filter((a) => a.id !== item.id), item];
    this.publishState();
  }

  removeAttachment(id: string): void {
    this.attachments = this.attachments.filter((a) => a.id !== id);
    this.publishState();
  }

  setTasks(tasks: readonly RemoteTaskSummaryResponse[]): void {
    this.tasks = [...tasks];
    this.publishState();
  }

  setActiveTaskDetail(detail: RemoteTaskDetailResponse | null): void {
    this.activeTaskDetail = detail;
    this.publishState();
  }

  setError(message: string | null): void {
    this.error = message;
    this.publishState();
  }

  async loadConversations(): Promise<void> {
    if (!this.auth.isAuthenticated) {
      this.publishState();
      return;
    }
    try {
      const page = await this.auth.withAuthRetry((token) => this.api.listConversations(token, 0, 30));
      this.conversations = [...page.items];
      this.error = null;
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Falha ao carregar conversas.';
    }
    this.publishState();
  }

  async selectConversation(conversationId: string): Promise<void> {
    this.stopGeneration(false);
    this.error = null;
    this.streamingText = '';
    this.streamState = 'idle';
    try {
      const history = await this.auth.withAuthRetry((token) =>
        this.api.getConversation(token, conversationId),
      );
      this.activeConversationId = history.conversation.id;
      this.messages = [...history.messages];
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Falha ao abrir conversa.';
    }
    this.publishState();
  }

  newChat(): void {
    this.stopGeneration(false);
    this.activeConversationId = undefined;
    this.messages = [];
    this.streamingText = '';
    this.streamState = 'idle';
    this.error = null;
    this.publishState();
  }

  async sendMessage(rawContent: string): Promise<void> {
    const baseText = rawContent.trim();
    if (!baseText || this.streamState === 'sending' || this.streamState === 'streaming') {
      return;
    }
    if (!this.auth.isAuthenticated) {
      this.error = 'Faça login no CreatingJ antes de enviar mensagens.';
      this.publishState();
      return;
    }

    const payload = this.composePromptWithAttachments(baseText);
    this.attachments = [];
    this.error = null;
    this.streamState = 'sending';
    this.streamingText = '';
    this.activeGenerationId = undefined;
    this.publishState();

    try {
      let convId = this.activeConversationId;
      if (!convId) {
        const title = baseText.length > 60 ? `${baseText.slice(0, 57)}...` : baseText;
        const created = await this.auth.withAuthRetry((token) =>
          this.api.createConversation(token, title),
        );
        convId = created.id;
        this.activeConversationId = convId;
        this.conversations = [created, ...this.conversations];
      }

      this.messages = [
        ...this.messages,
        {
          id: `local-${Date.now()}`,
          role: 'USER',
          content: payload,
          sequenceNum: this.messages.length + 1,
          createdAt: new Date().toISOString(),
        },
      ];
      this.streamState = 'streaming';
      this.publishState();

      this.abortController = new AbortController();
      const signal = this.abortController.signal;

      await this.auth.withAuthRetry((token) =>
        this.api.streamMessage(
          token,
          convId!,
          payload,
          (event) => {
            if (event.generationId) {
              this.activeGenerationId = event.generationId;
            }
            if (event.status === 'DELTA' && event.delta) {
              this.streamingText += event.delta;
              this.publishState();
            } else if (event.status === 'COMPLETED') {
              this.streamState = 'completed';
            } else if (event.status === 'CANCELLED') {
              this.streamState = 'cancelled';
            } else if (event.status === 'FAILED') {
              this.streamState = 'failed';
              this.error = event.errorCode
                ? `Falha na geração (${event.errorCode}).`
                : 'Falha na geração da resposta.';
            }
          },
          signal,
        ),
      );

      this.abortController = null;
      await this.reconcileHistory(convId);
    } catch (err) {
      this.abortController = null;
      if (err instanceof Error && err.name === 'AbortError') {
        this.streamState = 'cancelled';
        if (this.activeConversationId) {
          await this.reconcileHistory(this.activeConversationId);
        } else {
          this.publishState();
        }
        return;
      }
      this.streamState = 'failed';
      this.error = err instanceof Error ? err.message : 'Erro ao transmitir resposta.';
      this.publishState();
    }
  }

  stopGeneration(notifyServer = true): void {
    const convId = this.activeConversationId;
    const genId = this.activeGenerationId;

    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    if (notifyServer && convId && genId && this.auth.isAuthenticated) {
      void this.auth
        .withAuthRetry((token) => this.api.cancelGeneration(token, convId, genId))
        .catch(() => {
          // ignore already finished generation
        });
    }
  }

  private composePromptWithAttachments(prompt: string): string {
    if (this.attachments.length === 0) {
      return prompt;
    }
    const header = this.attachments
      .map((a) => `--- Contexto autorizado: ${a.relativePath} (${a.label}) ---\n${a.content}`)
      .join('\n\n');
    return `${header}\n\nPergunta:\n${prompt}`;
  }

  private async reconcileHistory(conversationId: string): Promise<void> {
    try {
      const history = await this.auth.withAuthRetry((token) =>
        this.api.getConversation(token, conversationId),
      );
      this.messages = [...history.messages];
      this.streamingText = '';
      this.activeGenerationId = undefined;
      if (this.streamState === 'streaming' || this.streamState === 'sending') {
        this.streamState = 'completed';
      }
    } catch {
      // keep existing state on transient error
    }
    this.publishState();
  }
}
