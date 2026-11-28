import { CreatingJApiClient } from '../api/client.js';
import { AuthManager } from '../auth/auth-manager.js';
import { ChatController } from '../views/chat-controller.js';

export class RemoteTasksController {
  constructor(
    private readonly api: CreatingJApiClient,
    private readonly auth: AuthManager,
    private readonly chat: ChatController,
  ) {}

  async refreshTasks(): Promise<void> {
    if (!this.auth.isAuthenticated) {
      this.chat.setTasks([]);
      this.chat.setActiveTaskDetail(null);
      return;
    }

    try {
      const response = await this.auth.withAuthRetry((token) => this.api.listTasks(token, 25));
      this.chat.setTasks(response.items);
      this.chat.setError(null);
    } catch (err) {
      this.chat.setError(
        err instanceof Error ? err.message : 'Falha ao carregar tarefas remotas.',
      );
    }
  }

  async selectTask(taskId: string): Promise<void> {
    if (!this.auth.isAuthenticated) {
      return;
    }

    try {
      const detail = await this.auth.withAuthRetry((token) =>
        this.api.getTaskDetail(token, taskId),
      );
      this.chat.setActiveTaskDetail(detail);
      this.chat.setError(null);
    } catch (err) {
      this.chat.setError(
        err instanceof Error ? err.message : 'Falha ao carregar detalhes da tarefa.',
      );
    }
  }

  async decideApproval(
    taskId: string,
    approvalId: string,
    action: 'APPROVE' | 'REJECT',
  ): Promise<void> {
    if (!this.auth.isAuthenticated) {
      return;
    }

    try {
      await this.auth.withAuthRetry((token) =>
        this.api.decideTaskApproval(token, taskId, approvalId, action),
      );
      await this.refreshTasks();
      await this.selectTask(taskId);
    } catch (err) {
      this.chat.setError(
        err instanceof Error ? err.message : 'Falha ao enviar decisão da aprovação.',
      );
    }
  }
}
