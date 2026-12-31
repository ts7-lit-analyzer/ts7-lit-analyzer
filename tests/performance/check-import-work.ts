import assert from 'node:assert/strict';
import {registry} from './registry.js';
import {checkImportWork, type TypingWork} from './editor-typing.js';

const typing = registry.find((item) => item.name === 'editor-typing');
assert.ok(typing?.observe);
process.env.LIT_VERIFY_IMPORT_WORK = '1';
const {work} = await typing.observe();
checkImportWork(work as TypingWork);
