<p align="center">
  <img src=".github/assets/creatingj-mascot.png" alt="Mascote CreatingJ" width="220" />
</p>

<h1 align="center">CreatingJ Code — Extensão VS Code</h1>

<p align="center">
  <strong>Não existe limite para sua imaginação.</strong>
</p>

<p align="center">
  Extensão oficial da plataforma <strong>CreatingJ</strong> para VS Code e editores compatíveis com Open VSX (Cursor, Windsurf, VSCodium, Antigravity e Codespaces).
</p>

---

## Sumário

- [Visão geral](#visão-geral)
- [Comandos disponíveis](#comandos-disponíveis)
- [Instalação e desenvolvimento](#instalação-e-desenvolvimento)
- [Segurança por padrão](#segurança-por-padrão)
- [Scripts e empacotamento VSIX](#scripts-e-empacotamento-vsix)
- [Autor](#autor)

---

## Visão geral

O **CreatingJ Code** integra chat de IA com streaming SSE, contexto seletivo do editor, diffs nativos com aprovação explícita, planos de agente e acompanhamento de tarefas remotas diretamente na barra lateral do editor — conectando-se apenas ao `creatingj-backend` (`/api/v1`).

---

## Comandos disponíveis

- `CreatingJ: Entrar` — autentica via navegador com Authorization Code + PKCE (`S256`)
- `CreatingJ: Sair` — revoga sessão no backend e limpa o `SecretStorage`
- `CreatingJ: Novo chat` — inicia nova conversa na barra lateral
- `CreatingJ: Explicar seleção` — envia o trecho selecionado com intervalo de linhas
- `CreatingJ: Corrigir diagnósticos do arquivo` — envia arquivo + erros/avisos reais do editor
- `CreatingJ: Propor patch no arquivo ativo` — abre diff nativo lado a lado (`vscode.diff`) com verificação de conflito SHA-256
- `CreatingJ: Executar plano de agente no projeto` — executa `Agent Run` com revisão e política de segurança por proposta
- `CreatingJ: Abrir tarefas remotas` — sincroniza tarefas e aprovações do `creatingj-runner`

---

## Instalação e desenvolvimento

```bash
npm install
npm run typecheck
npm run build
npm test
```

Para testar no editor, abra esta pasta no VS Code e pressione `F5` (Extension Development Host) ou instale o pacote `.vsix`:

```bash
npm run package
code --install-extension creatingj-code-0.1.0.vsix
```

---

## Segurança por padrão

- **Zero chave de provedor no cliente:** nenhuma API key de IA é solicitada nas configurações ou embutida no `.vsix`.
- **Tokens isolados no `SecretStorage`:** credenciais ficam exclusivamente no Extension Host e nunca trafegam para a Webview.
- **Webview com CSP estrita e `nonce`:** renderização por DOM APIs (`textContent`), sem `innerHTML` nem `eval`.
- **Workspace Trust obrigatório:** leitura de arquivos, patches e comandos de terminal permanecem bloqueados em workspaces sem confiança ativa, além do bloqueio determinístico de `.env`, chaves privadas e comandos destrutivos.

---

## Scripts e empacotamento VSIX

```bash
npm run typecheck
npm test
npm run build
npm run package
```

---

## Autor

Criado por **João Vitor Prestes Grando** ([@jvpgjava](https://github.com/jvpgjava)).
