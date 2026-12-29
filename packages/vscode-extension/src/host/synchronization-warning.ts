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
  execute: (command: string) => commands.executeCommand(command),
  open: (uri: Uri) => env.openExternal(uri),
};

export async function offerSynchronizationRecovery(
  current: () => boolean,
  ui = editor
): Promise<void> {
  const action = await ui.warn(
    'Lit could not check templates because TypeScript did not synchronize project files. Restarting the TypeScript server affects all projects in this window.',
    restart,
    issue
  );

  if (action === restart && current()) {
    await ui.execute('typescript.native-preview.restart');
  } else if (action === issue) {
    await ui.open(
      Uri.parse('https://github.com/microsoft/TypeScript/issues/66082')
    );
  }
}
