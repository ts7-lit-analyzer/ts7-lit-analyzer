import {
  ServerSynchronizationError,
  type ServerProjectInputs,
} from '@ts7-lit-analyzer/analyzer-core/server';
import {commands, env, Uri, window} from 'vscode';

export class SynchronizationRetriesExhausted extends ServerSynchronizationError {
  candidateInputs?: ServerProjectInputs;
}

const restart = 'Restart TS Server';
const issue = 'View TypeScript Issue #66082';

const editor = {
  warn: (message: string, ...actions: string[]) =>
    window.showWarningMessage(message, ...actions),
  inform: (message: string) => window.showInformationMessage(message),
  execute: (command: string) => commands.executeCommand(command),
  open: (uri: Uri) => env.openExternal(uri),
};

export async function offerSynchronizationRecovery(
  connectionCurrent: () => boolean,
  ui = editor
): Promise<void> {
  const action = await ui.warn(
    'Lit could not check templates because TypeScript did not synchronize project files. Restarting the TypeScript server affects all projects in this window.',
    restart,
    issue
  );

  if (action === restart) {
    if (!connectionCurrent()) {
      await ui.inform(
        'Lit skipped the restart because the original TypeScript server connection is no longer active. If problems persist, restart the TypeScript server from the Command Palette.'
      );
      return;
    }
    await ui.execute('typescript.native-preview.restart');
  } else if (action === issue) {
    await ui.open(
      Uri.parse('https://github.com/microsoft/TypeScript/issues/66082')
    );
  }
}
