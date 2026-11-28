import { HostToWebviewMessage, WebviewToHostMessage } from '../../src/shared/api-v1.js';
import { InlineSegment, parseSafeMarkdown } from '../../src/shared/safe-markdown.js';

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToHostMessage): void;
};

const vscodeApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
const appRoot = document.getElementById('app') as HTMLElement;
const mascotUri = appRoot.dataset['mascot'] ?? '';

let currentState: Extract<HostToWebviewMessage, { type: 'state' }> | null = null;
let activeTab: 'chat' | 'tasks' = 'chat';
let draft = '';

function post(msg: WebviewToHostMessage): void {
  vscodeApi?.postMessage(msg);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function appendInlineSegments(parent: HTMLElement, segments: readonly InlineSegment[]): void {
  for (const seg of segments) {
    if (seg.kind === 'code') {
      parent.appendChild(el('code', 'inline-code', seg.text));
    } else if (seg.kind === 'bold') {
      parent.appendChild(el('strong', undefined, seg.text));
    } else {
      parent.appendChild(document.createTextNode(seg.text));
    }
  }
}

function renderSafeMarkdown(container: HTMLElement, raw: string): void {
  const blocks = parseSafeMarkdown(raw);
  for (const block of blocks) {
    if (block.kind === 'heading') {
      const h = el(block.level === 1 ? 'h3' : block.level === 2 ? 'h4' : 'h5', undefined, block.text);
      container.appendChild(h);
    } else if (block.kind === 'code') {
      const box = el('div', 'code-box');
      const head = el('div', 'code-head');
      head.appendChild(el('span', undefined, block.language));
      const copyBtn = el('button', 'btn', 'Copiar');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', () => post({ type: 'copyCode', code: block.code }));
      head.appendChild(copyBtn);
      box.appendChild(head);

      const pre = el('pre', 'code-pre');
      pre.appendChild(el('code', undefined, block.code));
      box.appendChild(pre);
      container.appendChild(box);
    } else if (block.kind === 'list') {
      const ul = el('ul');
      for (const item of block.items) {
        const li = el('li');
        appendInlineSegments(li, item);
        ul.appendChild(li);
      }
      container.appendChild(ul);
    } else {
      const p = el('p');
      appendInlineSegments(p, block.segments);
      container.appendChild(p);
    }
  }
}

function renderUnauthenticated(): void {
  const hero = el('div', 'hero');
  if (mascotUri) {
    const img = el('img');
    img.src = mascotUri;
    img.alt = 'Mascote CreatingJ';
    img.width = 96;
    img.height = 96;
    hero.appendChild(img);
  }
  hero.appendChild(el('h2', undefined, 'CreatingJ Code'));
  hero.appendChild(el('p', 'tagline', 'Não existe limite para sua imaginação.'));
  hero.appendChild(
    el(
      'p',
      'muted',
      'Conecte sua conta CreatingJ via navegador (PKCE). Nenhuma chave de API precisa ser configurada no editor.',
    ),
  );
  const loginBtn = el('button', 'btn btn-primary', 'Entrar com CreatingJ');
  loginBtn.type = 'button';
  loginBtn.addEventListener('click', () => post({ type: 'login' }));
  hero.appendChild(loginBtn);
  appRoot.appendChild(hero);
}

function renderChatTab(state: Extract<HostToWebviewMessage, { type: 'state' }>): void {
  const convBar = el('div', 'conv-bar');
  const select = el('select');
  const optNew = el('option', undefined, 'Nova conversa');
  optNew.value = '';
  select.appendChild(optNew);
  for (const conv of state.conversations) {
    const opt = el('option', undefined, conv.title);
    opt.value = conv.id;
    if (conv.id === state.activeConversationId) {
      opt.selected = true;
    }
    select.appendChild(opt);
  }
  select.addEventListener('change', () => {
    if (!select.value) {
      post({ type: 'newChat' });
    } else {
      post({ type: 'selectConversation', conversationId: select.value });
    }
  });
  convBar.appendChild(select);

  const newBtn = el('button', 'btn btn-primary', 'Nova');
  newBtn.type = 'button';
  newBtn.addEventListener('click', () => post({ type: 'newChat' }));
  convBar.appendChild(newBtn);
  appRoot.appendChild(convBar);

  const scroll = el('div', 'scroll-area');
  if (state.messages.length === 0 && !state.streamingText) {
    const hero = el('div', 'hero');
    if (mascotUri) {
      const img = el('img');
      img.src = mascotUri;
      img.alt = 'Mascote CreatingJ';
      img.width = 84;
      img.height = 84;
      hero.appendChild(img);
    }
    hero.appendChild(el('h2', undefined, 'Pronto para programar'));
    hero.appendChild(el('p', 'tagline', 'Não existe limite para sua imaginação.'));
    hero.appendChild(
      el(
        'p',
        'muted',
        state.trustedWorkspace
          ? 'Anexe a seleção atual, arquivo ativo ou diagnósticos abaixo.'
          : 'Workspace sem confiança ativa: leitura de arquivos e patches permanecem bloqueados.',
      ),
    );
    scroll.appendChild(hero);
  } else {
    for (const msg of state.messages) {
      const card = el('article', msg.role === 'USER' ? 'msg msg-user' : 'msg');
      card.appendChild(el('div', 'msg-role', msg.role === 'USER' ? 'Você' : 'CreatingJ'));
      if (msg.role === 'USER') {
        card.appendChild(el('p', undefined, msg.content));
      } else {
        renderSafeMarkdown(card, msg.content);
      }
      scroll.appendChild(card);
    }
    if (state.streamingText) {
      const streamingCard = el('article', 'msg');
      streamingCard.appendChild(el('div', 'msg-role', 'CreatingJ • escrevendo...'));
      renderSafeMarkdown(streamingCard, state.streamingText);
      scroll.appendChild(streamingCard);
    }
  }

  if (state.error) {
    scroll.appendChild(el('div', 'alert', state.error));
  }
  appRoot.appendChild(scroll);
  scroll.scrollTop = scroll.scrollHeight;

  if (state.attachments.length > 0) {
    const attRow = el('div', 'attachments');
    for (const att of state.attachments) {
      const chip = el('span', 'chip');
      chip.appendChild(el('span', undefined, `${att.label} (${att.bytes} B)`));
      const rm = el('button', undefined, 'x');
      rm.type = 'button';
      rm.setAttribute('aria-label', `Remover ${att.label}`);
      rm.addEventListener('click', () => post({ type: 'removeAttachment', id: att.id }));
      chip.appendChild(rm);
      attRow.appendChild(chip);
    }
    appRoot.appendChild(attRow);
  }

  const composer = el('div', 'composer');
  const ctxRow = el('div', 'ctx-row');
  const addSel = el('button', 'btn', '+ Seleção');
  addSel.type = 'button';
  addSel.addEventListener('click', () => post({ type: 'attachSelection' }));
  const addFile = el('button', 'btn', '+ Arquivo');
  addFile.type = 'button';
  addFile.addEventListener('click', () => post({ type: 'attachActiveFile' }));
  const addDiag = el('button', 'btn', '+ Diagnósticos');
  addDiag.type = 'button';
  addDiag.addEventListener('click', () => post({ type: 'attachDiagnostics' }));
  ctxRow.append(addSel, addFile, addDiag);
  composer.appendChild(ctxRow);

  const textarea = el('textarea');
  textarea.rows = 3;
  textarea.placeholder = 'Pergunte sobre o código... (Enter envia, Shift+Enter quebra linha)';
  textarea.value = draft;
  const busy = state.streamState === 'sending' || state.streamState === 'streaming';
  textarea.disabled = busy;
  textarea.addEventListener('input', () => {
    draft = textarea.value;
  });
  textarea.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      submitDraft();
    }
  });
  composer.appendChild(textarea);

  const sendRow = el('div', 'send-row');
  sendRow.appendChild(
    el(
      'span',
      'muted',
      busy ? 'Transmitindo resposta...' : state.streamState === 'cancelled' ? 'Cancelado' : '',
    ),
  );
  if (busy) {
    const stopBtn = el('button', 'btn btn-danger', 'Parar');
    stopBtn.type = 'button';
    stopBtn.addEventListener('click', () => post({ type: 'stopGeneration' }));
    sendRow.appendChild(stopBtn);
  } else {
    const sendBtn = el('button', 'btn btn-primary', 'Enviar');
    sendBtn.type = 'button';
    sendBtn.addEventListener('click', submitDraft);
    sendRow.appendChild(sendBtn);
  }
  composer.appendChild(sendRow);
  appRoot.appendChild(composer);
}

function renderTasksTab(state: Extract<HostToWebviewMessage, { type: 'state' }>): void {
  const bar = el('div', 'conv-bar');
  const refreshBtn = el('button', 'btn btn-primary', 'Atualizar tarefas');
  refreshBtn.type = 'button';
  refreshBtn.addEventListener('click', () => post({ type: 'refreshTasks' }));
  bar.appendChild(refreshBtn);
  appRoot.appendChild(bar);

  const scroll = el('div', 'scroll-area');
  if (state.tasks.length === 0) {
    scroll.appendChild(
      el('p', 'muted', 'Nenhuma tarefa remota encontrada para esta conta.'),
    );
  } else {
    for (const task of state.tasks) {
      const card = el('article', 'task-card');
      const head = el('div', 'task-head');
      head.appendChild(el('strong', undefined, task.title));
      head.appendChild(el('span', 'badge', task.status));
      card.appendChild(head);
      card.appendChild(el('div', 'muted', task.instruction));
      const openBtn = el('button', 'btn', 'Ver detalhes e aprovações');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => post({ type: 'selectTask', taskId: task.id }));
      card.appendChild(openBtn);
      scroll.appendChild(card);
    }
  }

  if (state.activeTaskDetail) {
    const detail = state.activeTaskDetail;
    const panel = el('section', 'task-card');
    panel.appendChild(el('strong', undefined, `Tarefa: ${detail.task.title} (${detail.task.status})`));
    for (const ap of detail.approvals) {
      const apCard = el('div', 'task-card');
      apCard.appendChild(el('strong', undefined, `${ap.toolName} (${ap.status})`));
      if (ap.commandText) {
        const pre = el('pre', 'code-pre');
        pre.appendChild(el('code', undefined, ap.commandText));
        apCard.appendChild(pre);
      }
      if (ap.diffPreview) {
        const pre = el('pre', 'code-pre');
        pre.appendChild(el('code', undefined, ap.diffPreview));
        apCard.appendChild(pre);
      }
      if (ap.status === 'PENDING') {
        const row = el('div', 'ctx-row');
        const approve = el('button', 'btn btn-primary', 'Aprovar');
        approve.type = 'button';
        approve.addEventListener('click', () =>
          post({ type: 'decideApproval', taskId: detail.task.id, approvalId: ap.id, action: 'APPROVE' }),
        );
        const reject = el('button', 'btn btn-danger', 'Rejeitar');
        reject.type = 'button';
        reject.addEventListener('click', () =>
          post({ type: 'decideApproval', taskId: detail.task.id, approvalId: ap.id, action: 'REJECT' }),
        );
        row.append(approve, reject);
        apCard.appendChild(row);
      }
      panel.appendChild(apCard);
    }
    scroll.appendChild(panel);
  }

  appRoot.appendChild(scroll);
}

function submitDraft(): void {
  const content = draft.trim();
  if (!content) {
    return;
  }
  draft = '';
  post({ type: 'sendMessage', content });
}

function render(): void {
  appRoot.replaceChildren();
  if (!currentState || !currentState.authenticated) {
    renderUnauthenticated();
    return;
  }

  const topbar = el('header', 'topbar');
  const brand = el('div', 'brand-mini');
  if (mascotUri) {
    const img = el('img');
    img.src = mascotUri;
    img.alt = '';
    img.width = 20;
    img.height = 20;
    brand.appendChild(img);
  }
  brand.appendChild(el('span', undefined, currentState.userEmail ?? 'CreatingJ'));
  topbar.appendChild(brand);

  const logoutBtn = el('button', 'btn', 'Sair');
  logoutBtn.type = 'button';
  logoutBtn.addEventListener('click', () => post({ type: 'logout' }));
  topbar.appendChild(logoutBtn);
  appRoot.appendChild(topbar);

  const tabs = el('nav', 'tabs');
  const chatTab = el('button', activeTab === 'chat' ? 'tab-btn active' : 'tab-btn', 'Chat IA');
  chatTab.type = 'button';
  chatTab.addEventListener('click', () => {
    activeTab = 'chat';
    render();
  });
  const tasksTab = el(
    'button',
    activeTab === 'tasks' ? 'tab-btn active' : 'tab-btn',
    `Tarefas (${currentState.tasks.length})`,
  );
  tasksTab.type = 'button';
  tasksTab.addEventListener('click', () => {
    activeTab = 'tasks';
    post({ type: 'refreshTasks' });
    render();
  });
  tabs.append(chatTab, tasksTab);
  appRoot.appendChild(tabs);

  if (activeTab === 'chat') {
    renderChatTab(currentState);
  } else {
    renderTasksTab(currentState);
  }
}

window.addEventListener('message', (event: MessageEvent<HostToWebviewMessage>) => {
  const msg = event.data;
  if (msg.type === 'state') {
    currentState = msg;
    render();
  }
});

post({ type: 'ready' });
