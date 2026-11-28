import * as vscode from 'vscode';
import { CreatingJApiClient } from './api/client.js';
import { AuthManager } from './auth/auth-manager.js';
import { redactSecrets } from './diagnostics/redactor.js';
import { HostToWebviewMessage, WebviewToHostMessage } from './shared/api-v1.js';
import { buildWebviewCsp, createNonce } from './views/csp.js';

class SidebarViewProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | null = null;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly auth: AuthManager,
    private readonly onMessage: (msg: WebviewToHostMessage) => Promise<void>,
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, 'dist'),
        vscode.Uri.joinPath(this.extensionUri, 'media'),
      ],
    };

    const nonce = createNonce();
    const csp = buildWebviewCsp(webviewView.webview.cspSource, nonce);
    const scriptUri = webviewView.webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js'),
    );
    const mascotUri = webviewView.webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'creatingj-mascot.png'),
    );

    webviewView.webview.html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CreatingJ Code</title>
  <style nonce="${nonce}">
    body { margin: 0; padding: 14px; font-family: var(--vscode-font-family); color: var(--vscode-foreground); }
    .hero { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; }
    .tagline { color: var(--vscode-textLink-foreground); font-weight: 600; margin: 0; font-size: 12px; }
    .btn { padding: 8px 14px; border: none; border-radius: 6px; cursor: pointer; background: var(--vscode-button-background); color: var(--vscode-button-foreground); font-weight: 600; }
    .btn:hover { background: var(--vscode-button-hoverBackground); }
  </style>
</head>
<body>
  <main id="app" class="hero" data-mascot="${mascotUri.toString()}"></main>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;

    webviewView.webview.onDidReceiveMessage((msg: WebviewToHostMessage) => {
      void this.onMessage(msg);
    });

    this.postState();
  }

  postState(): void {
    if (!this.view) {
      return;
    }
    const user = this.auth.currentUser;
    const message: HostToWebviewMessage = {
      type: 'state',
      authenticated: this.auth.isAuthenticated,
      userEmail: user?.email,
      userName: user?.displayName,
      trustedWorkspace: vscode.workspace.isTrusted,
      conversations: [],
      messages: [],
      streamingText: '',
      streamState: 'idle',
      attachments: [],
      tasks: [],
      activeTaskDetail: null,
      error: null,
    };
    void this.view.webview.postMessage(message);
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('CreatingJ');
  const config = vscode.workspace.getConfiguration('creatingj');
  const apiBaseUrl = config.get<string>('apiBaseUrl', 'http://127.0.0.1:8080');
  const webAppUrl = config.get<string>('webAppUrl', 'http://localhost:4200');

  const api = new CreatingJApiClient(apiBaseUrl);
  const auth = new AuthManager(context.secrets, api, webAppUrl);

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  const updateStatusBar = (): void => {
    const user = auth.currentUser;
    if (user) {
      statusBar.text = `$(sparkle) CreatingJ: ${user.email}`;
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
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha na autenticação CreatingJ.';
      output.appendLine(redactSecrets(`Erro no login: ${message}`));
      void vscode.window.showErrorMessage(`CreatingJ: ${message}`);
    }
  };

  const runLogout = async (): Promise<void> => {
    await auth.logout();
    output.appendLine('Sessão encerrada com segurança.');
    void vscode.window.showInformationMessage('CreatingJ: sessão encerrada.');
  };

  const provider = new SidebarViewProvider(context.extensionUri, auth, async (msg) => {
    if (msg.type === 'ready') {
      provider.postState();
    } else if (msg.type === 'login') {
      await runLogin();
    } else if (msg.type === 'logout') {
      await runLogout();
    }
  });

  const unsubscribeAuth = auth.onDidChange(() => {
    updateStatusBar();
    provider.postState();
  });

  context.subscriptions.push(
    output,
    statusBar,
    { dispose: unsubscribeAuth },
    vscode.window.registerWebviewViewProvider('creatingj.chatView', provider),
    vscode.commands.registerCommand('creatingj.login', runLogin),
    vscode.commands.registerCommand('creatingj.logout', runLogout),
    vscode.commands.registerCommand('creatingj.newChat', () => {
      void vscode.commands.executeCommand('creatingj.chatView.focus');
    }),
    vscode.commands.registerCommand('creatingj.explainSelection', () => {
      void vscode.commands.executeCommand('creatingj.chatView.focus');
    }),
    vscode.commands.registerCommand('creatingj.fixDiagnostics', () => {
      void vscode.commands.executeCommand('creatingj.chatView.focus');
    }),
    vscode.commands.registerCommand('creatingj.proposePatch', () => {
      void vscode.commands.executeCommand('creatingj.chatView.focus');
    }),
    vscode.commands.registerCommand('creatingj.openTasks', () => {
      void vscode.commands.executeCommand('creatingj.chatView.focus');
    }),
  );

  updateStatusBar();
  void auth.restoreSession().then(() => {
    updateStatusBar();
    provider.postState();
  });
}

export function deactivate(): void {
  // cleanup handled via subscriptions
}
