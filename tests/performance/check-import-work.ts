import assert from 'node:assert/strict';
import {registry} from './registry.js';
import {
  checkImportWork,
  type Checkpoint,
  type TypingWork,
} from './editor-typing.js';

const typing = registry.find((item) => item.name === 'editor-typing');
assert.ok(typing?.observe);
process.env.LIT_VERIFY_IMPORT_WORK = '1';
const {work} = await typing.observe();
const checkpoints = work as TypingWork;
console.log(
  'unopened-elements JS parses (navigation totals accumulate from closing through idle)'
);
for (const name of [
  'cold',
  'closeAfterImport',
  'closeAfterImportDefinition',
  'openImportedDefinition',
  'returnToTemplate',
  'returnCompletion',
  'backToImportedTag',
  'importOnly',
  'closeSettled',
]) {
  const block = checkpoints[name] as Checkpoint;
  const {parses, previouslyParsed, duplicateParses} = block.byPackage.added;
  console.log(name, {parses, previouslyParsed, duplicateParses});
}
checkImportWork(checkpoints);
