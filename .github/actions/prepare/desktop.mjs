import {nativePreview} from '../../../packages/vscode-extension/test/helpers/native-preview.ts';

const {executable} = await nativePreview();
// A failed test-electron download can leave tar waiting on stdin after a
// successful retry. End this one-shot process once the result is flushed.
process.stdout.write(executable + '\n', (error) =>
  process.exit(error ? 1 : undefined)
);
