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
- [Instalação e desenvolvimento](#instalação-e-desenvolvimento)
- [Segurança por padrão](#segurança-por-padrão)
- [Scripts e empacotamento](#scripts-e-empacotamento)
- [Autor](#autor)

---

## Visão geral

O **CreatingJ Code** integra o chat de IA, contexto seletivo do editor, diffs nativos com aprovação explícita e acompanhamento de tarefas remotas diretamente na barra lateral do seu editor — conectando-se apenas ao `creatingj-backend` (`/api/v1`).

---

## Instalação e desenvolvimento

```bash
npm install
npm run typecheck
npm test
npm run build
```

Para testar no Extension Development Host do VS Code, abra esta pasta no VS Code e pressione `F5` (ou empacote com `npm run package` e instale o `.vsix` gerado).

---

## Segurança por padrão

- **Zero chave de provedor no cliente:** nenhuma API key de IA é solicitada nas configurações ou embutida no `.vsix`.
- **Tokens isolados no `SecretStorage`:** credenciais de sessão ficam exclusivamente no Extension Host e nunca trafegam para a Webview.
- **Webview com CSP estrita e `nonce`:** sem `innerHTML` inseguro para respostas de IA e com proteção anti-XSS.
- **Workspace Trust obrigatório:** nenhuma escrita ou leitura de contexto sensível (`.env`, chaves privadas) ocorre sem autorização explícita.

---

## Scripts e empacotamento

```bash
npm run typecheck
npm test
npm run build
npm run package
```

---

## Autor

Criado por **João Vitor Prestes Grando** ([@jvpgjava](https://github.com/jvpgjava)).
