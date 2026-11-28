import * as vscode from 'vscode';
import { AgentCoordinator } from './agent/agent-coordinator.js';
import { CreatingJApiClient } from './api/client.js';
import { AuthManager } from './auth/auth-manager.js';
import { ContextCollector } from './context/context-collector.js';
import { redactSecrets } from './diagnostics/redactor.js';
import { RemoteTasksController } from './remote/remote-tasks-controller.js';
import { PATCH_SCHEME, PatchManager } from './tools/patch-manager.js';
import { extractFirstCodeBlock } from './tools/patch-policy.js';
import { ChatController } from './views/chat-controller.js';
import { SidebarViewProvider } from './views/sidebar-provider.js';

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('CreatingJ');
  const config = vscode.workspace.getConfiguration('creatingj');
  const apiBaseUrl = config.get<string>('apiBaseUrl', 'http://127.0.0.1:8080');
  const webAppUrl = config.get<string>('webAppUrl', 'http://localhost:4200');

  const api = new CreatingJApiClient(apiBaseUrl);
  const auth = new AuthManager(context.secrets, api, webAppUrl);
  const contextCollector = new ContextCollector();
  const patchManager = new PatchManager();
  const agentCoordinator = new AgentCoordinator(api, auth);

  let sidebar!: SidebarViewProvider;
  const chat = new ChatController(
    api,
    auth,
    () => vscode.workspace.isTrusted,
    (msg) => sidebar.postMessage(msg),
  );
  const remoteTasks = new RemoteTasksController(api, auth, chat);

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  const updateStatusBar = (): void => {
    const user = auth.currentUser;
    if (user) {
      statusBar.text = `$(comment-discussion) CreatingJ: ${user.email}`;
      statusBar.tooltip = 'Conectado à plataforma CreatingJ';
      statusBar.command = 'creatingj.newChat';
    } else {
      statusBar.text = '$(sign-in) CreatingJ: Entrar';
      statusBar.tooltip = 'Clique para autenticar via PKCE no navegador';
      statusBar.command = 'creatingj.login';
    }
    statusBar.show();
  };

  const runLogin = async (): Promise<void> => {
    try {
      const user = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'CreatingJ: aguardando autorização PKCE no navegador...',
          cancellable: false,
        },
        () => auth.loginWithBrowser((url) => vscode.env.openExternal(vscode.Uri.parse(url))),
      );
      output.appendLine(redactSecrets(`Autenticado como ${user.email}.`));
      void vscode.window.showInformationMessage(`CreatingJ: conectado como ${user.email}.`);
      await Promise.all([chat.loadConversations(), remoteTasks.refreshTasks()]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha na autenticação CreatingJ.';
      output.appendLine(redactSecrets(`Erro no login: ${message}`));
      void vscode.window.showErrorMessage(`CreatingJ: ${message}`);
    }
  };

  const runLogout = async (): Promise<void> => {
    await auth.logout();
    chat.resetOnLogout();
    output.appendLine('Sessão encerrada com segurança.');
    void vscode.window.showInformationMessage('CreatingJ: sessão encerrada.');
  };

  sidebar = new SidebarViewProvider(context.extensionUri, async (msg) => {
    switch (msg.type) {
      case 'ready':
        chat.publishState();
        if (auth.isAuthenticated) {
          await Promise.all([chat.loadConversations(), remoteTasks.refreshTasks()]);
        }
        break;
      case 'login':
        await runLogin();
        break;
      case 'logout':
        await runLogout();
        break;
      case 'newChat':
        chat.newChat();
        break;
      case 'selectConversation':
        await chat.selectConversation(msg.conversationId);
        break;
      case 'sendMessage':
        await chat.sendMessage(msg.content);
        break;
      case 'stopGeneration':
        chat.stopGeneration(true);
        break;
      case 'attachSelection':
        try {
          chat.addAttachment(contextCollector.collectSelection());
        } catch (err) {
          chat.setError(err instanceof Error ? err.message : 'Erro ao anexar seleção.');
        }
        break;
      case 'attachActiveFile':
        try {
          chat.addAttachment(contextCollector.collectActiveFile());
        } catch (err) {
          chat.setError(err instanceof Error ? err.message : 'Erro ao anexar arquivo ativo.');
        }
        break;
      case 'attachDiagnostics':
        try {
          chat.addAttachment(contextCollector.collectDiagnostics());
        } catch (err) {
          chat.setError(err instanceof Error ? err.message : 'Erro ao anexar diagnósticos.');
        }
        break;
      case 'removeAttachment':
        chat.removeAttachment(msg.id);
        break;
      case 'refreshTasks':
        await remoteTasks.refreshTasks();
        break;
      case 'selectTask':
        await remoteTasks.selectTask(msg.taskId);
        break;
      case 'decideApproval':
        await remoteTasks.decideApproval(msg.taskId, msg.approvalId, msg.action);
        break;
      case 'copyCode':
        await vscode.env.clipboard.writeText(msg.code);
        void vscode.window.showInformationMessage('Código copiado para a área de transferência.');
        break;
      default:
        break;
    }
  });

  const unsubscribeAuth = auth.onDidChange((user) => {
    updateStatusBar();
    if (!user) {
      chat.resetOnLogout();
    } else {
      chat.publishState();
    }
  });

  context.subscriptions.push(
    output,
    statusBar,
    patchManager,
    vscode.workspace.registerTextDocumentContentProvider(PATCH_SCHEME, patchManager),
    { dispose: unsubscribeAuth },
    vscode.window.registerWebviewViewProvider('creatingj.chatView', sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('creatingj.login', runLogin),
    vscode.commands.registerCommand('creatingj.logout', runLogout),
    vscode.commands.registerCommand('creatingj.newChat', async () => {
      await vscode.commands.executeCommand('creatingj.chatView.focus');
      chat.newChat();
    }),
    vscode.commands.registerCommand('creatingj.explainSelection', async () => {
      try {
        const attachment = contextCollector.collectSelection();
        chat.addAttachment(attachment);
        await vscode.commands.executeCommand('creatingj.chatView.focus');
        await chat.sendMessage(
          'Explique o trecho selecionado, sua responsabilidade, possíveis edge cases e sugestões de melhoria.',
        );
      } catch (err) {
        void vscode.window.showWarningMessage(
          err instanceof Error ? err.message : 'Não foi possível capturar a seleção.',
        );
      }
    }),
    vscode.commands.registerCommand('creatingj.fixDiagnostics', async () => {
      try {
        const fileAtt = contextCollector.collectActiveFile();
        const diagAtt = contextCollector.collectDiagnostics();
        chat.addAttachment(fileAtt);
        chat.addAttachment(diagAtt);
        await vscode.commands.executeCommand('creatingj.chatView.focus');
        await chat.sendMessage(
          'Analise os diagnósticos anexados deste arquivo e proponha a correção mínima e segura.',
        );
      } catch (err) {
        void vscode.window.showWarningMessage(
          err instanceof Error ? err.message : 'Não foi possível coletar os diagnósticos.',
        );
      }
    }),
    vscode.commands.registerCommand('creatingj.proposePatch', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showWarningMessage('Abra um arquivo para revisar um patch.');
        return;
      }
      const lastReply = chat.getLastAssistantMessage();
      const proposed = lastReply ? extractFirstCodeBlock(lastReply) : null;
      if (!proposed) {
        void vscode.window.showInformationMessage(
          'Nenhum bloco de código encontrado na última resposta do CreatingJ para propor patch.',
        );
        return;
      }
      try {
        const applied = await patchManager.reviewAndApply(editor.document, proposed, output);
        if (applied) {
          void vscode.window.showInformationMessage('Patch aplicado (Ctrl+Z disponível para desfazer).');
        }
      } catch (err) {
        void vscode.window.showErrorMessage(
          err instanceof Error ? err.message : 'Falha ao revisar/aplicar patch.',
        );
      }
    }),
    vscode.commands.registerCommand('creatingj.runAgent', async () => {
      if (!auth.isAuthenticated) {
        void vscode.window.showWarningMessage('Faça login no CreatingJ antes de executar o agente.');
        return;
      }
      try {
        const projectsPage = await auth.withAuthRetry((token) => api.listProjects(token));
        if (projectsPage.items.length === 0) {
          void vscode.window.showInformationMessage('Crie um projeto no CreatingJ primeiro.');
          return;
        }
        const picked = await vscode.window.showQuickPick(
          projectsPage.items.map((p) => ({ label: p.name, description: p.slug, id: p.id })),
          { placeHolder: 'Selecione o projeto CreatingJ para a execução do agente' },
        );
        if (!picked) {
          return;
        }
        const goal = await vscode.window.showInputBox({
          prompt: 'Qual objetivo técnico o agente deve planejar?',
          placeHolder: 'Ex.: Revisar validações de entrada e sugerir testes',
        });
        if (!goal?.trim()) {
          return;
        }

        const snapshots = [];
        try {
          const active = contextCollector.collectActiveFile();
          snapshots.push({ relativePath: active.relativePath, content: active.content });
        } catch {
          // optional active file context
        }

        const detail = await agentCoordinator.startAgentRun(picked.id, goal.trim(), snapshots);
        output.appendLine(
          redactSecrets(`Agent Run ${detail.run.id} (${detail.run.status}): ${detail.proposals.length} propostas.`),
        );
        for (const prop of detail.proposals) {
          const evaluated = agentCoordinator.evaluateProposalLocally(
            prop,
            vscode.workspace.isTrusted,
          );
          if (!evaluated.localAllowed) {
            output.appendLine(redactSecrets(`Proposta #${prop.stepIndex} negada localmente: ${evaluated.localReason}`));
            await agentCoordinator.submitDecision(picked.id, detail.run.id, prop.id, 'REJECT');
            continue;
          }
          const choice = await vscode.window.showInformationMessage(
            `Proposta #${prop.stepIndex} [${prop.toolName}]: ${prop.commandText ?? prop.targetPath ?? prop.rationale ?? ''}`,
            { modal: true },
            'Aprovar',
            'Rejeitar',
          );
          const action = choice === 'Aprovar' ? 'APPROVE' : 'REJECT';
          await agentCoordinator.submitDecision(picked.id, detail.run.id, prop.id, action);
          if (action === 'APPROVE' && prop.toolName === 'RUN_COMMAND' && prop.commandText) {
            const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
            const term = vscode.window.createTerminal({ name: 'CreatingJ Agent', cwd });
            term.show();
            term.sendText(prop.commandText, true);
          }
        }
        void vscode.window.showInformationMessage(
          `CreatingJ Agent concluído (${detail.proposals.length} propostas revisadas).`,
        );
      } catch (err) {
        void vscode.window.showErrorMessage(
          err instanceof Error ? err.message : 'Falha na execução do agente.',
        );
      }
    }),
    vscode.commands.registerCommand('creatingj.openTasks', async () => {
      await vscode.commands.executeCommand('creatingj.chatView.focus');
      await remoteTasks.refreshTasks();
    }),
  );

  updateStatusBar();
  void auth.restoreSession().then(async (user) => {
    updateStatusBar();
    if (user) {
      await Promise.all([chat.loadConversations(), remoteTasks.refreshTasks()]);
    } else {
      chat.publishState();
    }
  });
}

export function deactivate(): void {
  // cleanup handled via subscriptions
}
