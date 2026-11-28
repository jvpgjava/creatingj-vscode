import * as vscode from 'vscode';
import { ContextAttachmentItem } from '../views/chat-controller.js';
import { assertContextAllowed, sanitizeAndBoundContext } from './context-guard.js';

export class ContextCollector {
  private getMaxBytes(): number {
    return vscode.workspace.getConfiguration('creatingj').get<number>('maxContextBytes', 65_536);
  }

  collectSelection(): ContextAttachmentItem {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      throw new Error('Nenhum editor aberto para capturar a seleção.');
    }
    const selection = editor.selection;
    if (selection.isEmpty) {
      throw new Error('Selecione um trecho de código no editor primeiro.');
    }

    const relativePath = vscode.workspace.asRelativePath(editor.document.uri, false);
    assertContextAllowed(relativePath, vscode.workspace.isTrusted);

    const rawText = editor.document.getText(selection);
    const bounded = sanitizeAndBoundContext(rawText, this.getMaxBytes());
    const startLine = selection.start.line + 1;
    const endLine = selection.end.line + 1;
    const label = `${relativePath}:L${startLine}-L${endLine}`;

    return {
      id: `sel:${label}`,
      label,
      relativePath,
      bytes: bounded.bytes,
      preview: bounded.content.slice(0, 140),
      content: bounded.content,
    };
  }

  collectActiveFile(): ContextAttachmentItem {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      throw new Error('Nenhum arquivo ativo aberto no editor.');
    }

    const relativePath = vscode.workspace.asRelativePath(editor.document.uri, false);
    assertContextAllowed(relativePath, vscode.workspace.isTrusted);

    const bounded = sanitizeAndBoundContext(editor.document.getText(), this.getMaxBytes());
    return {
      id: `file:${relativePath}`,
      label: relativePath,
      relativePath,
      bytes: bounded.bytes,
      preview: bounded.content.slice(0, 140),
      content: bounded.content,
    };
  }

  collectDiagnostics(): ContextAttachmentItem {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      throw new Error('Abra um arquivo para coletar diagnósticos.');
    }

    const relativePath = vscode.workspace.asRelativePath(editor.document.uri, false);
    assertContextAllowed(relativePath, vscode.workspace.isTrusted);

    const diagnostics = vscode.languages
      .getDiagnostics(editor.document.uri)
      .filter(
        (d) =>
          d.severity === vscode.DiagnosticSeverity.Error ||
          d.severity === vscode.DiagnosticSeverity.Warning,
      );

    if (diagnostics.length === 0) {
      throw new Error(`Nenhum erro ou aviso encontrado em ${relativePath}.`);
    }

    const formatted = diagnostics
      .slice(0, 50)
      .map((d) => {
        const level = d.severity === vscode.DiagnosticSeverity.Error ? 'ERROR' : 'WARNING';
        const line = d.range.start.line + 1;
        const source = d.source ? `[${d.source}] ` : '';
        return `${level} L${line}: ${source}${d.message}`;
      })
      .join('\n');

    const bounded = sanitizeAndBoundContext(formatted, this.getMaxBytes());
    return {
      id: `diag:${relativePath}`,
      label: `Diagnósticos (${diagnostics.length})`,
      relativePath,
      bytes: bounded.bytes,
      preview: bounded.content.slice(0, 140),
      content: bounded.content,
    };
  }
}
