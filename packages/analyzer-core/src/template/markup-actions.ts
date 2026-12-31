import type {SourceRange} from '../contracts.js';
import type {TemplateAnalysisResult} from './analysis.js';
import {projectTemplateEdits, type TemplateEdit} from './edit-projection.js';
import {pairedClosingName} from './paired-tag.js';
import {type LitElementRecord} from './lit-document.js';
import {bindingKey, bindingNames} from './markup-features.js';
import {correctedHead} from './markup-modifiers.js';
import {
  definitionReceivers,
  encodeValue,
  markupPosition,
  type MarkupPosition,
} from './markup-position.js';
import {isMarkupCompletionName} from './markup-prefix.js';
import type {RulePolicy} from './rule-engine/policy.js';
import type {SemanticInput} from './semantics/context.js';
import {validTag} from './semantics/declarations.js';
import {builtInHtmlVocabulary} from './semantics/html-data.js';
import {svgPropertyName} from './semantics/svg-data.js';
import {
  importCandidate,
  registrationImport,
  insertion,
} from './registration-import.js';
import {Targets} from './semantics/targets.js';

export interface MarkupCodeAction {
  readonly registrationRevision?: string;
  readonly title: string;
  readonly source: string;
  readonly range: Readonly<SourceRange>;
  readonly edits: readonly {
    readonly range: Readonly<SourceRange>;
    readonly newText: string;
  }[];
}

interface Correction {
  title: string;
  edits: TemplateEdit[];
}

function oneEdit(a: string[], b: string[]): boolean {
  if (a.length > b.length) {
    return oneEdit(b, a);
  }

  if (b.length - a.length > 1) {
    return false;
  }

  let i = 0;
  while (i < a.length && a[i] === b[i]) {
    i++;
  }

  if (a.length !== b.length) {
    return a.slice(i).join('') === b.slice(i + 1).join('');
  }

  return (
    i < a.length &&
    (a.slice(i + 1).join('') === b.slice(i + 1).join('') ||
      (a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2).join('') === b.slice(i + 2).join('')))
  );
}

function spellings(original: string, html = false) {
  const lower = original.toLowerCase();
  const characters = Array.from(html ? lower : original);
  const close = new Set<string>();
  const casing = new Set<string>();
  function nearby(name: string) {
    return (
      name !== original &&
      (name.toLowerCase() === lower ||
        oneEdit(characters, Array.from(html ? name.toLowerCase() : name)))
    );
  }

  return {
    nearby,
    add(name: string) {
      if (nearby(name)) {
        const choices = name.toLowerCase() === lower ? casing : close;
        choices.add(name);
      }
    },
    unique() {
      const best = casing.size ? casing : close;
      return best.size === 1 ? best.values().next().value : undefined;
    },
  };
}

function replacement(
  range: SourceRange,
  newText: string,
  title: string
): Correction {
  return {title, edits: [{range, newText}]};
}

function pairedTag(
  position: MarkupPosition,
  element: LitElementRecord,
  targets: Targets
): Correction | undefined {
  const {document, start, end, tagName} = position;
  if (targets.svg || !validTag(tagName)) {
    return;
  }

  const closing = pairedClosingName(
    document,
    element,
    document.virtualText.slice(start, end)
  );
  if (!closing) {
    return;
  }

  const choices = spellings(tagName, true);
  for (const component of targets.context.view.components()) {
    for (const registration of component.registrations) {
      const name = registration.tagName;
      if (
        choices.nearby(name) &&
        isMarkupCompletionName(name) &&
        validTag(name) &&
        targets.component(name) === component &&
        component.registrations.filter((r) => r.tagName === name).length === 1
      ) {
        choices.add(name);
      }
    }
  }

  const name = choices.unique();
  if (!name) {
    return;
  }

  return {
    title: `Change both tags to <${name}>`,
    edits: [
      {range: {start, end}, newText: name},
      {range: closing, newText: name},
    ],
  };
}

async function occupied(
  position: MarkupPosition,
  head: string,
  targets: Targets
) {
  if (!position.assigned.length) {
    return false;
  }

  const html = targets.svg ? undefined : await builtInHtmlVocabulary();
  function fields(raw: string) {
    if (raw.startsWith('.')) {
      return [raw.slice(1)];
    }

    if (raw.startsWith('@')) {
      return [];
    }

    const name = raw.replace(/^\?/, '');
    if (!html) {
      return [svgPropertyName(name)];
    }

    // A component alias can also reflect an inherited platform property.
    const alias = targets.attributeResolution(position.tagName, name)?.attribute
      .fieldName;
    const native = html.attribute(position.tagName, name);
    const names = alias ? [alias] : [];
    if (native) {
      names.push(native.propertyName ?? native.name);
    }

    return names;
  }

  const key = bindingKey(head);
  // HTML folds attribute tokens even for camel-cased members such as formAction.
  const fieldKey = (name: string) => (targets.svg ? name : name.toLowerCase());
  const destinations = new Set(fields(head).map(fieldKey));
  return position.assigned.some(
    (raw) =>
      bindingKey(raw) === key ||
      raw.toLowerCase() === head.toLowerCase() ||
      (destinations.size > 0 &&
        fields(raw).some((field) => destinations.has(fieldKey(field))))
  );
}

async function bindingSpelling(position: MarkupPosition, targets: Targets) {
  const {name, modifier, tagName} = position;
  const choices = spellings(
    name,
    !targets.svg && (!modifier || modifier === '?')
  );
  const names = new Set<string>();
  const available = (candidate: string) =>
    isMarkupCompletionName(candidate) && choices.nearby(candidate);
  await bindingNames(
    position,
    targets,
    available,
    (_, candidate) => names.add(candidate),
    false
  );
  if (modifier === '@' && !targets.svg) {
    const events = await targets.eventMap();
    for (const event of (await events?.getProperties()) ?? []) {
      if (available(event.name)) {
        names.add(event.name);
      }
    }
  }

  for (const candidate of names) {
    const known =
      modifier === '.'
        ? typeof (await targets.property(tagName, candidate)) !== 'string'
        : modifier === '@'
          ? (await targets.event(tagName, candidate)).kind === 'known'
          : (await targets.attribute(tagName, candidate)).kind === 'known';
    if (known) {
      choices.add(candidate);
    }
  }

  return choices.unique();
}

const nameRules = new Set([
  'no-unknown-property',
  'no-unknown-attribute',
  'no-unknown-event',
]);
const supported = new Set([
  ...nameRules,
  'no-unknown-tag-name',
  'no-missing-import',
  'no-unknown-slot',
  'no-boolean-in-attribute-binding',
  'no-invalid-boolean-binding',
  'no-complex-attribute-binding',
  'no-invalid-directive-binding',
]);

async function correction(
  source: string,
  position: MarkupPosition,
  root: Targets,
  policy: RulePolicy
): Promise<Correction | undefined> {
  const {document, tagName, startTagStart, modifier, start, end, range} =
    position;
  const element = document.elements.find(
    (item) => item.startTagRange.start === startTagStart
  );
  if (
    !element ||
    document.issues.length ||
    !definitionReceivers(document)(element)
  ) {
    return;
  }

  const targets = root.forNamespace(element.namespace);
  if (source === 'no-unknown-tag-name' && position.kind === 'tag') {
    return pairedTag(position, element, targets);
  }

  const slot = source === 'no-unknown-slot';
  const binding = document.bindings.find((item) => {
    const span = slot ? item.valueRange : item.nameRange;
    return (
      item.elementId === element.elementId &&
      span?.start === range.start &&
      span.end === range.end
    );
  });
  if (!binding || binding.shape === 'unknown' || !binding.strings) {
    return;
  }

  if (
    slot &&
    position.kind === 'value' &&
    position.parent &&
    binding.kind === 'attribute' &&
    binding.name?.toLowerCase() === 'slot' &&
    binding.shape === 'static'
  ) {
    const original = binding.strings[0];
    const parent = document.elements.find(
      (item) => item.elementId === element.parentId
    );
    if (
      !original ||
      !parent ||
      !definitionReceivers(document)(parent) ||
      document.bindings.some(
        (other) =>
          other !== binding &&
          other.elementId === element.elementId &&
          other.kind !== 'event-listener' &&
          other.name?.toLowerCase() === 'slot'
      )
    ) {
      return;
    }

    const choices = spellings(original);
    for (const item of root.component(position.parent)?.declaration.slots ??
      []) {
      if (item.name) {
        choices.add(item.name);
      }
    }

    const name = choices.unique();
    const encoded = name && encodeValue(name, !!position.quote);
    return encoded
      ? replacement({start, end}, encoded, `Change slot to '${name}'`)
      : undefined;
  }

  if (
    position.kind !== 'binding' ||
    binding.name !== position.name ||
    !(await targets.hasReceiver(tagName))
  ) {
    return;
  }

  if (nameRules.has(source)) {
    const name = await bindingSpelling(position, targets);
    if (!name || (await occupied(position, modifier + name, targets))) {
      return;
    }

    return replacement({start, end}, name, `Change to '${modifier}${name}'`);
  }

  const head = await correctedHead(source, document, binding, targets, policy);
  if (!head || (await occupied(position, head, targets))) {
    return;
  }

  const title = `Use '${head}'`;
  if (head === '?' + position.name) {
    return replacement({start, end: start}, '?', title);
  }

  if (modifier === '?' && head === position.name) {
    return replacement({start: start - 1, end: start}, '', title);
  }

  return replacement({start: start - modifier.length, end}, head, title);
}

export async function markupActions(
  result: TemplateAnalysisResult,
  request: SourceRange,
  input: SemanticInput,
  policy: RulePolicy
): Promise<readonly MarkupCodeAction[]> {
  const {start, end} = request;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start > end
  ) {
    return [];
  }

  const findings = result.diagnostics.filter(
    ({source, range}) =>
      supported.has(source) &&
      (start === end
        ? range.start <= start && start <= range.end
        : range.start < end && start < range.end)
  );
  if (!findings.length) {
    return [];
  }

  const file = await input.checks.source();
  if (!file || end > file.text.length) {
    return [];
  }

  const actions: MarkupCodeAction[] = [];
  const root = new Targets(input);
  for (const {source, range} of findings) {
    const position = markupPosition(
      result,
      range.start,
      source === 'no-unknown-slot' ? 'completion' : 'definition'
    );
    if (
      !position ||
      position.range.start !== range.start ||
      position.range.end !== range.end
    ) {
      continue;
    }

    if (source === 'no-missing-import') {
      const {tagName, namespace, kind, document, startTagStart} = position;
      if (
        namespace === 'svg' ||
        kind !== 'tag' ||
        document.virtualText.startsWith('</', startTagStart) ||
        file.text.slice(range.start, range.end) !== tagName
      )
        continue;
      const catalog = await input.checks.dependencies();
      const candidate = catalog && importCandidate(root, catalog, tagName);
      if (!catalog || !candidate) continue;
      const route = await registrationImport(root, tagName, catalog, candidate);
      if (
        !route?.specifier ||
        !route.revision ||
        route.evidence !== 'registration'
      )
        continue;
      const edit = insertion(file, route.specifier, range.start);
      if (edit)
        actions.push({
          source,
          range,
          registrationRevision: route.revision,
          title: `Import '${route.specifier}' to register <${tagName}>`,
          edits: [edit],
        });
      continue;
    }

    const fix = await correction(source, position, root, policy);
    input.checks.assertCurrent();
    if (fix) {
      const projected = projectTemplateEdits(
        position.document,
        fix.edits,
        file.text
      );
      if (projected.ok) {
        actions.push({source, range, title: fix.title, edits: projected.edits});
      }
    }
  }

  return actions;
}
