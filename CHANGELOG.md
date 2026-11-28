# Changelog

Todas as mudanças relevantes da extensão **CreatingJ Code** são registradas neste arquivo.

## [0.1.0] - 2026-11-28

### Adicionado
- Login seguro via navegador com Authorization Code + PKCE (`S256`) e armazenamento exclusivo no `SecretStorage` do editor.
- Barra lateral Webview com CSP estrita (`nonce`), streaming SSE, cancelamento persistido e Markdown seguro anti-XSS.
- Coleta seletiva de contexto (seleção ativa, arquivo aberto e diagnósticos) com respeito ao Workspace Trust e bloqueio de arquivos sensíveis (`.env`, chaves privadas).
- Visualização de diff nativo lado a lado (`vscode.diff`), verificação de conflito por SHA-256 e aplicação segura via `WorkspaceEdit` com `Ctrl+Z`.
- Integração de Agent Runs com política determinística contra comandos destrutivos/exfiltração.
- Sincronização de tarefas remotas e aprovações pendentes do `creatingj-runner`.
