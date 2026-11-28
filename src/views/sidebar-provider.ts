import * as vscode from 'vscode';
import { HostToWebviewMessage, WebviewToHostMessage } from '../shared/api-v1.js';
import { buildWebviewCsp, createNonce } from './csp.js';

export class SidebarViewProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | null = null;

  constructor(
    private readonly extensionUri: vscode.Uri,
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

    webviewView.webview.html = this.renderHtml(csp, nonce, scriptUri.toString(), mascotUri.toString());

    webviewView.webview.onDidReceiveMessage((msg: WebviewToHostMessage) => {
      void this.onMessage(msg);
    });
  }

  postMessage(message: HostToWebviewMessage): void {
    if (this.view) {
      void this.view.webview.postMessage(message);
    }
  }

  private renderHtml(csp: string, nonce: string, scriptUri: string, mascotUri: string): string {
    return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CreatingJ Code</title>
  <style nonce="${nonce}">
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; height: 100%;
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
    }
    #app { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
    .topbar {
      display: flex; align-items: center; gap: 6px; padding: 8px 10px;
      border-bottom: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background);
    }
    .brand-mini { display: flex; align-items: center; gap: 6px; font-weight: 700; flex: 1; min-width: 0; }
    .brand-mini span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tabs {
      display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 6px 10px;
      border-bottom: 1px solid var(--vscode-panel-border);
    }
    .tab-btn {
      border: 1px solid var(--vscode-panel-border); background: transparent;
      color: var(--vscode-descriptionForeground); border-radius: 6px;
      padding: 5px 8px; cursor: pointer; font-weight: 600; font-size: 11px;
    }
    .tab-btn.active {
      background: var(--vscode-button-background); color: var(--vscode-button-foreground);
      border-color: transparent;
    }
    .conv-bar {
      display: flex; gap: 6px; padding: 6px 10px;
      border-bottom: 1px solid var(--vscode-panel-border);
    }
    select, textarea {
      width: 100%; background: var(--vscode-input-background); color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
      border-radius: 6px; padding: 6px 8px; font: inherit;
    }
    select:focus, textarea:focus { outline: 1px solid var(--vscode-focusBorder); }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      border: 1px solid var(--vscode-panel-border); border-radius: 6px;
      background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground);
      padding: 5px 9px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap;
    }
    .btn:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground); }
    .btn-primary {
      background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: transparent;
    }
    .btn-primary:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
    .btn-danger {
      background: transparent; border-color: var(--vscode-errorForeground); color: var(--vscode-errorForeground);
    }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .scroll-area {
      flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 10px;
    }
    .hero {
      margin: auto; text-align: center; display: flex; flex-direction: column;
      align-items: center; gap: 8px; padding: 20px 12px;
    }
    .hero h2 { margin: 4px 0 0; font-size: 15px; }
    .tagline { color: var(--vscode-textLink-foreground); font-weight: 600; font-size: 12px; margin: 0; }
    .muted { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .msg {
      padding: 9px 10px; border-radius: 8px; border: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background); word-break: break-word;
    }
    .msg-user { border-color: var(--vscode-textLink-foreground); }
    .msg-role {
      font-size: 10px; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.05em; color: var(--vscode-descriptionForeground); margin-bottom: 4px;
    }
    .msg p { margin: 0 0 6px; white-space: pre-wrap; line-height: 1.45; }
    .msg p:last-child { margin-bottom: 0; }
    .msg ul { margin: 4px 0; padding-left: 18px; }
    .inline-code {
      font-family: var(--vscode-editor-font-family, monospace); font-size: 0.9em;
      padding: 1px 4px; border-radius: 4px; background: var(--vscode-textCodeBlock-background);
    }
    .code-box {
      margin: 6px 0; border-radius: 6px; border: 1px solid var(--vscode-panel-border);
      background: var(--vscode-textCodeBlock-background); overflow: hidden;
    }
    .code-head {
      display: flex; justify-content: space-between; align-items: center; padding: 4px 8px;
      border-bottom: 1px solid var(--vscode-panel-border); font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }
    .code-pre {
      margin: 0; padding: 8px; overflow-x: auto; font-size: 12px;
      font-family: var(--vscode-editor-font-family, monospace);
    }
    .alert {
      padding: 8px 10px; border-radius: 6px; border: 1px solid var(--vscode-errorForeground);
      color: var(--vscode-errorForeground); font-size: 12px;
    }
    .attachments {
      display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 10px 0;
    }
    .chip {
      display: inline-flex; align-items: center; gap: 4px; font-size: 11px;
      padding: 2px 7px; border-radius: 999px; border: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background);
    }
    .chip button {
      border: none; background: transparent; color: inherit; cursor: pointer; padding: 0 2px; font-weight: 700;
    }
    .composer {
      border-top: 1px solid var(--vscode-panel-border); padding: 8px 10px;
      display: flex; flex-direction: column; gap: 6px; background: var(--vscode-editor-background);
    }
    .ctx-row { display: flex; gap: 4px; flex-wrap: wrap; }
    .send-row { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .task-card {
      padding: 9px; border-radius: 8px; border: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background); display: flex; flex-direction: column; gap: 6px;
    }
    .task-head { display: flex; justify-content: space-between; gap: 6px; align-items: center; }
    .badge {
      font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 999px;
      border: 1px solid var(--vscode-panel-border);
    }
  </style>
</head>
<body>
  <div id="app" data-mascot="${mascotUri}"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
