import * as vscode from 'vscode';
import { redactSecrets } from './diagnostics/redactor.js';
import { buildWebviewCsp, createNonce } from './views/csp.js';

class FoundationViewProvider implements vscode.WebviewViewProvider {
  constructor(private readonly extensionUri: vscode.Uri) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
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
    body { margin: 0; padding: 16px; font-family: var(--vscode-font-family); color: var(--vscode-foreground); }
    .hero { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; }
    .tagline { color: var(--vscode-textLink-foreground); font-weight: 600; margin: 0; }
  </style>
</head>
<body>
  <main id="app" class="hero" data-mascot="${mascotUri.toString()}">
    <img src="${mascotUri.toString()}" alt="Mascote CreatingJ" width="96" height="96" />
    <h2>CreatingJ Code</h2>
    <p class="tagline">Não existe limite para sua imaginação.</p>
  </main>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('CreatingJ');
  output.appendLine(redactSecrets('CreatingJ Code ativado (F0 foundation).'));

  const provider = new FoundationViewProvider(context.extensionUri);
  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider('creatingj.chatView', provider),
    vscode.commands.registerCommand('creatingj.login', () => {
      void vscode.window.showInformationMessage('CreatingJ: fluxo PKCE será ativado na Fase F1.');
    }),
    vscode.commands.registerCommand('creatingj.logout', () => {
      void vscode.window.showInformationMessage('CreatingJ: logout será ativado na Fase F1.');
    }),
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
}

export function deactivate(): void {
  // cleanup handled via subscriptions
}
