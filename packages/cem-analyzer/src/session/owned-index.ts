import {isDeepStrictEqual} from 'node:util';
import {mapInBatches} from '../batches.js';
import {lookup} from '../graph/lookup.js';
import {readProgramMetadata, readProgramSource} from '../work.js';
import {independentExpressionEdit} from './implementation-edit.js';
import {suppliedSourceNames} from './project-context.js';
import {ReferenceInputs} from './reference-inputs.js';
import type {SessionState} from './state.js';

/** The SDK can retain syntax across two distinct owned snapshots. Reuse
 * only neutral registration records and leave all types on the successor. */
export async function independentIndex(
  before: SessionState,
  after: SessionState,
  changes: readonly string[]
) {
  const [file] = changes;
  const previous = before.index;
  const old = before.project.program;
  const current = after.project.program;
  if (
    !previous ||
    changes.length > 1 ||
    (file !== undefined && old.id !== current.id) ||
    old === current ||
    (file !== undefined &&
      (previous.hasEvidence(file) ||
        !before.sourceFiles.has(file) ||
        !after.sourceFiles.has(file)))
  )
    return;

  if (file !== undefined) {
    const left = await readProgramSource(old, file);
    const right = await readProgramSource(current, file);
    if (
      !left ||
      !right ||
      left.fileName !== file ||
      right.fileName !== file ||
      left.canonicalSourceFileName !== right.canonicalSourceFileName ||
      left.scriptKind !== right.scriptKind ||
      !independentExpressionEdit(left, right)
    )
      return;
  }
  const graph = before.indexGraph ?? before.graph;
  const next = after.indexGraph ?? after.graph;
  if (
    (file !== undefined && !graph.rootFiles.includes(file)) ||
    !isDeepStrictEqual(graph.rootFiles, next.rootFiles) ||
    !isDeepStrictEqual(graph.modules, next.modules) ||
    (file !== undefined && lookup(graph).incoming.has(file)) ||
    !isDeepStrictEqual(
      await suppliedSourceNames(old),
      await suppliedSourceNames(current)
    )
  )
    return;

  // The snapshot factory shares membership only for an unchanged, closed
  // virtual graph with a single verified edit. Disk inputs still need proof.
  if (before.sourceFiles === after.sourceFiles) return previous;
  // Declarations brought in by a reference directive or type package can
  // consume the export without being represented by an indexed edge.
  const changed = new Set(changes);
  const prior = await ReferenceInputs.collect(old, graph);
  if (prior.affected(changed)) return;
  const references = await ReferenceInputs.collect(current, next);
  if (
    references.affected(changed) ||
    !isDeepStrictEqual(prior.writers, references.writers) ||
    !prior.redirectedTo(references).next().done
  )
    return;

  const retained = await mapInBatches(
    graph.modules,
    128,
    async ({fileName}) => {
      const source = await readProgramSource(old, fileName);
      const metadata = await readProgramMetadata(old, fileName);
      return (
        source?.fileName === fileName &&
        !!metadata &&
        (fileName === file ||
          (file === undefined
            ? source.text === (await readProgramSource(current, fileName))?.text
            : source === (await readProgramSource(current, fileName)))) &&
        isDeepStrictEqual(
          metadata,
          await readProgramMetadata(current, fileName)
        )
      );
    }
  );
  return retained.every(Boolean) ? previous : undefined;
}
