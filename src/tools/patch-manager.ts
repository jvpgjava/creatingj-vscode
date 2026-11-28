import * as vscode from 'vscode';
import {
  PatchProposalRecord,
  createPatchProposal,
  verifyPatchBeforeApply,
} from './patch-policy.js';

export const PATCH_SCHEME = 'creatingj-patch';

export class PatchManager implements vscode.TextDocumentContentProvider, vscode.Disposable {
  private readonly proposals = new Map<string, PatchProposalRecord>();
  private readonly onDidChangeEmitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.onDidChangeEmitter.event;

  provideTextDocumentContent(uri: vscode.Uri): string {
    const proposal = this.proposals.get(uri.query);
    return proposal?.proposedContent ?? '';
  }

  async reviewAndApply(
    document: vscode.TextDocument,
    proposedContent: string,
    output: vscode.OutputChannel,
  ): Promise<boolean> {
    const relativePath = vscode.workspace.asRelativePath(document.uri, false);
    const proposal = createPatchProposal(
      relativePath,
      document.getText(),
      proposedContent,
      vscode.workspace.isTrusted,
    );

    this.proposals.set(proposal.id, proposal);
    const virtualUri = vscode.Uri.parse(
      `${PATCH_SCHEME}:${encodeURIComponent(relativePath)}?${proposal.id}`,
    );

    try {
      await vscode.commands.executeCommand(
        'vscode.diff',
        document.uri,
        virtualUri,
        `CreatingJ Diff: ${relativePath} (${proposal.approvalHash.slice(0, 10)})`,
      );

      const decision = await vscode.window.showInformationMessage(
        `Aplicar alteração proposta em ${relativePath}? (hash ${proposal.approvalHash.slice(0, 10)})`,
        { modal: true },
        'Aplicar alteração',
        'Rejeitar',
      );

      if (decision !== 'Aplicar alteração') {
        output.appendLine(`Patch rejeitado pelo usuário em ${relativePath}.`);
        return false;
      }

      verifyPatchBeforeApply(proposal, document.getText(), vscode.workspace.isTrusted);

      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length),
      );
      const edit = new vscode.WorkspaceEdit();
      edit.replace(document.uri, fullRange, proposal.proposedContent);
      const applied = await vscode.workspace.applyEdit(edit);
      if (applied) {
        output.appendLine(
          `Patch aplicado em ${relativePath} (sha256=${proposal.proposedSha256.slice(0, 12)}).`,
        );
      }
      return applied;
    } finally {
      this.proposals.delete(proposal.id);
    }
  }

  dispose(): void {
    this.proposals.clear();
    this.onDidChangeEmitter.dispose();
  }
}
