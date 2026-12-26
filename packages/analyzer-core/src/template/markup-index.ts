import type {SourceRange} from '../contracts.js';
import type {LitTemplateDocument} from './lit-document.js';
import {
  nameDefinition,
  type MarkupDefinition,
  type MarkupName,
} from './markup-definition.js';
import {definitionReceivers} from './markup-position.js';
import type {SemanticInput} from './semantics/context.js';
import {Targets} from './semantics/targets.js';
import {mapSourcePosition} from './source-map.js';

type Immutable<T> = {readonly [K in keyof T]: Immutable<T[K]>};

/** One occurrence with the same canonical targets as point navigation. */
export type MarkupIndexEntry = Immutable<MarkupName & MarkupDefinition>;

export interface MarkupIndexResult {
  readonly fileName: string;
  readonly projectId: string;
  readonly snapshotId: string;
  readonly generation: number;
  readonly entries: readonly MarkupIndexEntry[];
}

function exactName(
  document: LitTemplateDocument,
  range: SourceRange | undefined
): range is SourceRange {
  if (!range || range.start >= range.end) {
    return false;
  }

  const mapping = mapSourcePosition(document.mappings, range.start)?.mapping;
  return mapping?.kind === 'exact' && range.end <= mapping.sourceRange.end;
}

export function markupNames(documents: readonly LitTemplateDocument[]) {
  // Recovery can emit a binding record per interpolation in a single value.
  const names = new Map<number, MarkupName>();
  for (const document of documents) {
    if (
      document.hasStaticValueUncertainty ||
      document.issues.some((issue) => issue.code === 'cooked-text-unavailable')
    ) {
      continue;
    }

    const confirmed = definitionReceivers(document);
    const owners = new Set<string>();
    for (const element of document.elements) {
      if (!confirmed(element)) {
        continue;
      }

      const {elementId, tagName, namespace, tagRange} = element;
      owners.add(elementId);
      if (exactName(document, tagRange)) {
        names.set(tagRange.start, {
          kind: 'tag',
          tagName,
          name: tagName,
          namespace: namespace ?? 'html',
          originRange: tagRange,
        });
      }
    }

    for (const binding of document.bindings) {
      const {kind, shape, elementTagName, name, namespace, nameRange} = binding;
      if (
        kind !== 'child' &&
        kind !== 'element' &&
        shape !== 'unknown' &&
        binding.elementId &&
        owners.has(binding.elementId) &&
        elementTagName &&
        name &&
        exactName(document, nameRange)
      ) {
        names.set(nameRange.start, {
          kind,
          tagName: elementTagName,
          name,
          namespace: namespace ?? 'html',
          originRange: nameRange,
        });
      }
    }
  }

  // Nested templates interleave with their outer document's elements.
  return [...names.values()].sort(
    (a, b) => a.originRange.start - b.originRange.start
  );
}

export async function indexMarkup(
  fileName: string,
  names: readonly MarkupName[],
  input: SemanticInput
): Promise<MarkupIndexResult> {
  const targets = new Targets(input);
  const entries: MarkupIndexEntry[] = [];
  for (const name of names) {
    const definition = await nameDefinition(name, targets);
    input.checks.assertCurrent();
    if (definition) {
      entries.push({...name, ...definition});
    }
  }

  const {project, snapshotId, generation} = input.view;
  return {fileName, projectId: project.id, snapshotId, generation, entries};
}
