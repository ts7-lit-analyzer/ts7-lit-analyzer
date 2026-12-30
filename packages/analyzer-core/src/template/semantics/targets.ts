import {
  isResolvedSetterType,
  readProgramSource,
} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {SymbolFlags, type Type} from 'typescript/async';
import {
  isClassDeclaration,
  isClassExpression,
  isSetAccessorDeclaration,
  SyntaxKind,
} from 'typescript/ast';
import type {
  MemberConfiguration,
  WebComponentRecord,
} from '@ts7-lit-analyzer/cem-analyzer';
import type {Event as ComponentEvent} from 'custom-elements-manifest';
import {AnalysisCapability} from '@ts7-lit-analyzer/cem-analyzer';
import {
  findEvent,
  findProperty,
  optionalMetadataCoverage,
  resolveAttribute,
  capabilityStatus,
  type AttributeResolution,
} from '../../registry.js';
import {
  documentedAttribute,
  type DocumentedText,
} from './documented-attribute.js';
import type {SemanticInput} from './context.js';
import {
  builtInHtmlVocabulary,
  isAriaAttribute,
  withCustomAttribute,
} from './html-data.js';
import {conversion, type Conversion} from './conversion.js';
import {evidence} from './evidence.js';
import {genericField, genericReceiver} from './generic-writes.js';
import {hasSvgAttribute} from './svg-data.js';
import {nodeAt} from './nodes.js';

type PropertyTarget =
  | Type
  | 'unknown-template-component'
  | 'unknown-template-member'
  | 'binding-type-unavailable';

export interface AttributeTarget {
  kind: 'known' | 'missing' | 'unavailable';
  name?: string;
  description?: string;
  choices?: ReadonlySet<string>;
  conversion?: Conversion;
  genericPresence?: true;
  type?: Type;
  documentedText?: DocumentedText;
  acceptsBooleanText?: boolean;
  keywords?: ReadonlySet<string>;
  asciiCaseInsensitive?: boolean;
  config?: MemberConfiguration;
  resolution?: AttributeResolution;
  fieldName?: string;
}

function genericDataAttribute(name: string): AttributeTarget | undefined {
  if (!/^data-.+/.test(name)) {
    return;
  }

  return {kind: 'known', name, conversion: 'String', genericPresence: true};
}

export interface EventTarget {
  kind: 'known' | 'missing' | 'unavailable';
  component?: WebComponentRecord;
  event?: ComponentEvent;
  type?: Type;
  documentation?: string;
}

/** Configuration can describe an internal member without a public declaration. */
export function propertyCandidates(component: WebComponentRecord) {
  const declared = new Set(
    component.members.map((member) => member.memberName)
  );
  return (component.declaration.members ?? []).filter(
    (member) =>
      member.kind === 'field' && !member.readonly && declared.has(member.name)
  );
}

export class Targets {
  readonly context: SemanticInput;
  private readonly globals = new Map<string, Promise<Type | undefined>>();
  private readonly instances = new Map<string, Promise<Type | undefined>>();
  private receivers?: Map<string, Promise<Type | undefined>>;
  private readonly writes = new Map<string, Promise<PropertyTarget>>();
  private readonly attributes = new Map<string, Promise<AttributeTarget>>();
  private readonly events = new Map<string, Promise<EventTarget>>();
  private readonly iterations = new Map<number, Promise<Type[] | undefined>>();

  readonly svg: boolean;
  private svgTargets?: Targets;

  constructor(context: SemanticInput, svg = false) {
    this.context = context;
    this.svg = svg;
  }

  forNamespace(namespace?: 'svg'): Targets {
    if (namespace === 'svg' && !this.svg) {
      return (this.svgTargets ??= new Targets(this.context, true));
    }

    return this;
  }

  elementMap() {
    return this.global(
      this.svg ? 'SVGElementTagNameMap' : 'HTMLElementTagNameMap'
    );
  }

  eventMap() {
    return this.global(this.svg ? 'SVGElementEventMap' : 'HTMLElementEventMap');
  }

  conflict(tag: string) {
    return !this.svg && evidence(this.context.view).conflicts.has(tag);
  }

  component(tag: string) {
    return this.svg || this.conflict(tag)
      ? undefined
      : this.context.view.byTagName(tag);
  }

  event(tag: string, name: string, includePresentation = false) {
    const key = JSON.stringify([tag, name, includePresentation]);
    let pending = this.events.get(key);
    if (!pending) {
      pending = this.lookupEvent(tag, name, includePresentation);
      this.events.set(key, pending);
    }

    return pending;
  }

  private async lookupEvent(
    tag: string,
    name: string,
    includePresentation: boolean
  ): Promise<EventTarget> {
    const custom = !this.svg && this.context.htmlData?.hasEvent(tag, name);
    const component = this.component(tag);
    if (component) {
      const event = findEvent(component, name);
      const dispatched = component.eventDispatches?.some(
        (dispatch) => dispatch.name === name
      );
      if (event || dispatched) {
        return {
          kind: 'known',
          component,
          ...(event && {event}),
          ...(event?.description && {documentation: event.description}),
        };
      }
    }

    if (custom && !includePresentation) return {kind: 'known'};
    if (!component) {
      const instance = await this.instance(tag);
      if ((!instance || instance.isErrorType()) && !custom) {
        return {kind: 'unavailable'};
      }
    }

    const events = await this.eventMap();
    const member = events && (await events.getProperty(name));
    if (member) {
      if (!includePresentation) return {kind: 'known'};

      const type = await this.context.checks.checker.getTypeOfPropertyOfType(
        events,
        name
      );
      const documentation = this.svg
        ? undefined
        : (await builtInHtmlVocabulary()).event(tag, name)?.description;
      return {
        kind: 'known',
        ...(type && !type.isErrorType() && {type}),
        ...(documentation && {documentation}),
      };
    }

    if (custom) return {kind: 'known'};
    if (
      (component &&
        optionalMetadataCoverage(component, AnalysisCapability.events) !==
          'documented') ||
      !events
    ) {
      return {kind: 'unavailable'};
    }

    return {kind: 'missing'};
  }

  global(name: string) {
    let pending = this.globals.get(name);
    if (!pending) {
      const {checker} = this.context.checks;
      pending = checker
        .resolveName(name, SymbolFlags.Type)
        .then((symbol) =>
          symbol ? checker.getDeclaredTypeOfSymbol(symbol) : undefined
        );

      this.globals.set(name, pending);
    }

    return pending;
  }

  iterationValues(type: Type) {
    let pending = this.iterations.get(type.id);
    if (!pending) {
      pending = this.lookupIterationValues(type);
      this.iterations.set(type.id, pending);
    }

    return pending;
  }

  private async lookupIterationValues(type: Type) {
    const iterable = await this.global('Iterable');
    if (!iterable) return;
    // String property lookup escapes symbol keys. Compare the unique key from
    // this program's Iterable declaration with the instantiated member instead.
    const key = (await iterable.getProperties()).find((member) =>
      member.escapedName.startsWith('__@iterator@')
    )?.escapedName;

    if (!key) return;
    const method = (await type.getProperties()).find(
      (member) => member.escapedName === key
    );

    if (!method || method.flags & SymbolFlags.Optional) return;

    const {checker} = this.context.checks;
    const iterator = await callResult(await checker.getTypeOfSymbol(method));
    if (!iterator) return;
    const next = await checker.getTypeOfPropertyOfType(iterator, 'next');
    const result = next && (await callResult(next));
    if (!result) return;

    const values: Type[] = [];
    for (const part of result.isUnionType()
      ? await result.getTypes()
      : [result]) {
      // The completion value of a generator never reaches the child part.
      const done = await checker.getTypeOfPropertyOfType(part, 'done');
      if (done?.isBooleanLiteralType() && done.value) continue;
      const value = await checker.getTypeOfPropertyOfType(part, 'value');
      if (!value) return;
      values.push(value);
    }

    return values;
  }

  instance(tag: string) {
    let pending = this.instances.get(tag);
    if (!pending) {
      pending = this.lookup(tag);
      this.instances.set(tag, pending);
    }

    return pending;
  }

  async hasReceiver(tag: string) {
    if (this.component(tag)) {
      return true;
    }

    const instance = await this.instance(tag);
    return !!instance && !instance.isErrorType();
  }

  private async lookup(tag: string) {
    if (this.conflict(tag)) return;
    const {checker, program} = this.context.checks;
    const component = this.component(tag);
    if (component) {
      const evidence = component.declarationEvidence;
      const source = await readProgramSource(program, evidence.fileName);
      const node = source && nodeAt(source, evidence.range);
      if (!node || !(isClassDeclaration(node) || isClassExpression(node)))
        return;
      return checker.getDeclaredTypeOfSymbol(
        await checker.getSymbolOfDeclaration(node)
      );
    }

    const map = await this.elementMap();
    return map ? checker.getTypeOfPropertyOfType(map, tag) : undefined;
  }

  private receiver(tag: string) {
    const receivers = (this.receivers ??= new Map());
    let receiver = receivers.get(tag);
    if (!receiver) {
      receiver = genericReceiver(this, tag);
      receivers.set(tag, receiver);
    }

    return receiver;
  }

  property(tag: string, name: string) {
    const key = JSON.stringify([tag, name]);
    let pending = this.writes.get(key);
    if (!pending) {
      pending = this.lookupWrite(tag, name);
      this.writes.set(key, pending);
    }

    return pending;
  }

  /** Presentation may fall back to a read. Binding checks use property() only. */
  async propertyForHover(tag: string, name: string) {
    const {checks, registry, options} = this.context;
    const {checker} = checks;
    const component = this.component(tag);
    const field = component && findProperty(component, name);
    if (component && !field) {
      return;
    }

    const write = field?.readonly
      ? 'readonly'
      : await this.writeEvidence(tag, name, 'property');
    if (write && write !== 'readonly') {
      return {
        type: write.type,
        text: write.text ?? (await checker.typeToString(write.type)),
        readonly: false,
      };
    }

    const readonly = write === 'readonly';
    if (component && field) {
      const read = await registry.memberType(
        component.declarationEvidence.id,
        name,
        options
      );
      if (read) {
        return {
          type: await checks.member(read.reference),
          text: read.text,
          readonly,
        };
      }
      return {readonly};
    }

    const instance = await this.instance(tag);
    if (!instance || instance.isErrorType()) {
      return;
    }
    const read = await checker.getTypeOfPropertyOfType(instance, name);
    if (!read || read.isErrorType()) {
      return {readonly};
    }
    return {
      type: read,
      text: await checker.typeToString(read),
      readonly,
    };
  }

  private async lookupWrite(
    tag: string,
    name: string,
    role: 'attribute' | 'property' = 'property'
  ): Promise<PropertyTarget> {
    const target = await this.writeEvidence(tag, name, role);
    if (target && target !== 'readonly') {
      return target.type;
    }
    const instance = await this.instance(tag);
    if (!instance) return 'unknown-template-component';
    if (!instance.isErrorType() && !(await instance.getProperty(name)))
      return 'unknown-template-member';
    return 'binding-type-unavailable';
  }

  private async writeEvidence(
    tag: string,
    name: string,
    role: 'attribute' | 'property'
  ): Promise<{type: Type; text?: string} | 'readonly' | undefined> {
    const component = this.component(tag);
    const {registry, options, checks} = this.context;
    if (component && findProperty(component, name)) {
      const target = await registry.memberWriteType(
        component.declarationEvidence.id,
        name,
        options
      );

      if (!target) {
        return;
      }

      const write = await checks.member(target.reference);
      if (write.isErrorType()) {
        return;
      }

      if (component.hasTypeParameters && role === 'property') {
        const type = await genericField(
          checks.checker,
          await this.receiver(tag),
          name,
          write
        );
        if (!type || type.isErrorType()) {
          return;
        }
        // A mapped field can specialize the type in the declaration.
        if (type !== write) {
          return {type};
        }
      }

      return {type: write, text: target.text};
    }

    const type = await this.instanceWrite(tag, name, role, component);
    if (type === 'readonly') return type;
    if (type && !type.isErrorType()) {
      return {type};
    }
    return;
  }

  private async instanceWrite(
    tag: string,
    name: string,
    role: 'attribute' | 'property',
    component: WebComponentRecord | undefined
  ) {
    const {checks} = this.context;
    const instance = await this.instance(tag);
    if (!instance || instance.isErrorType()) return;
    const {checker} = checks;
    const member = await checker.getPropertyOfType(instance, name);
    if (!member) return;
    if (await checker.isReadonlySymbol(member)) return 'readonly' as const;

    const generic = component
      ? component.hasTypeParameters
      : instance.isTypeReference() && !instance.isClassOrInterface();
    if (!component && !generic && !(member.flags & SymbolFlags.SetAccessor)) {
      return checker.getTypeOfPropertyOfType(instance, name);
    }

    for (const handle of member.declarations) {
      const declaration = await handle.resolve();
      if (!declaration) return;
      if (
        'modifiers' in declaration &&
        Array.isArray(declaration.modifiers) &&
        declaration.modifiers.some(
          (mod) =>
            mod.kind === SyntaxKind.PrivateKeyword ||
            mod.kind === SyntaxKind.ProtectedKeyword
        )
      )
        return;
      if (isSetAccessorDeclaration(declaration)) {
        if (
          generic &&
          (!component || role === 'property') &&
          !(await this.receiver(tag))
        ) {
          return;
        }

        const parameter = declaration.parameters[0];
        if (!parameter) {
          return;
        }

        const type = await checker.getTypeAtLocation(parameter);
        return (await isResolvedSetterType(checker, type)) ? type : undefined;
      }
    }

    if (generic && role === 'property') {
      return genericField(checker, await this.receiver(tag), name);
    }

    return checker.getTypeOfPropertyOfType(instance, name);
  }

  attributeResolution(tag: string, name: string) {
    const component = this.component(tag);
    return (
      component &&
      (resolveAttribute(component, name) ??
        resolveAttribute(component, name.toLowerCase()))
    );
  }

  attribute(tag: string, name: string) {
    const key = JSON.stringify([tag, name]);
    let pending = this.attributes.get(key);
    if (!pending) {
      pending = this.lookupAttribute(tag, name);
      this.attributes.set(key, pending);
    }

    return pending;
  }

  private conversions?: Map<
    MemberConfiguration,
    Promise<Conversion | undefined>
  >;

  // Declarations and consuming bindings share one verified mapping in this read.
  conversion(config: MemberConfiguration) {
    this.conversions ??= new Map();
    let pending = this.conversions.get(config);
    if (!pending) {
      pending = conversion(this.context.checks, config);
      this.conversions.set(config, pending);
    }
    return pending;
  }

  private documented?: Map<string, Promise<AttributeTarget>>;

  async bindingAttribute(tag: string, name: string) {
    const target = await this.attribute(tag, name);
    const resolved = target.resolution;
    if (
      !resolved ||
      target.config ||
      target.conversion ||
      resolved.property ||
      (target.fieldName && target.fieldName !== target.name)
    ) {
      return target;
    }

    const component = this.component(tag);
    const attribute = resolved.attribute.name;
    if (
      !component ||
      findProperty(component, attribute) ||
      component.memberConfigurations?.some(
        (item) => item.memberName === attribute
      ) ||
      component.bindingEvidence?.some(
        (item) =>
          item.memberName === attribute ||
          (item.memberName && item.name === attribute)
      )
    ) {
      return target;
    }

    const key = JSON.stringify([
      component.declarationEvidence.id,
      resolved.attribute.name,
    ]);
    this.documented ??= new Map();
    let pending = this.documented.get(key);
    if (!pending) {
      pending = documentedAttribute(
        this.context.checks,
        component,
        target,
        resolved.attribute.name
      );
      this.documented.set(key, pending);
    }

    return pending;
  }

  private async lookupAttribute(
    tag: string,
    name: string
  ): Promise<AttributeTarget> {
    if (this.svg) {
      if (!(await this.hasReceiver(tag))) {
        return {kind: 'unavailable'};
      }

      if (hasSvgAttribute(tag, name) || isAriaAttribute(name)) {
        return {
          kind: 'known',
          conversion: 'String',
          acceptsBooleanText: name.startsWith('aria-'),
        };
      }

      return genericDataAttribute(name) ?? {kind: 'missing'};
    }

    if (this.conflict(tag)) return {kind: 'unavailable'};
    const component = this.component(tag);
    if (component) {
      const resolved = this.attributeResolution(tag, name);
      const field = resolved?.attribute.fieldName;
      if (resolved) {
        const target: AttributeTarget = {
          kind: 'known',
          name: resolved.attribute.name,
          resolution: resolved,
          ...(field && {fieldName: field}),
        };
        const config = component.memberConfigurations?.find(
          (item) => item.memberName === field
        );

        if (!field || !config) return target;
        if (
          !('name' in config.attribute) ||
          config.attribute.name !== resolved.attribute.name
        ) {
          return {...target, config};
        }

        const mode = await this.conversion(config);
        if (!mode) return {...target, config};
        const type = component.hasTypeParameters
          ? await this.lookupWrite(tag, field, 'attribute')
          : await this.property(tag, field);
        return {
          ...target,
          config,
          conversion: mode,
          ...(typeof type === 'string' ? {} : {type}),
        };
      }
    }

    name = name.toLowerCase();
    const custom = this.context.htmlData?.attribute(tag, name);
    const data = genericDataAttribute(name);
    if (data) {
      return custom ?? data;
    }

    const html = await builtInHtmlVocabulary();
    const native = html.attribute(tag, name);
    if (native && html.isGlobal(name)) {
      return withCustomAttribute(native, custom);
    }

    if (component) {
      if (
        custom &&
        !component.memberConfigurations?.some(
          (item) =>
            item.memberName.toLowerCase() === name &&
            (item.attribute.kind === 'disabled' ||
              item.attribute.kind === 'explicit' ||
              item.attribute.kind === 'unresolved')
        )
      ) {
        return custom;
      }

      if (
        capabilityStatus(component, AnalysisCapability.attributes) !==
          'complete' ||
        component.memberConfigurations?.some(
          (item) => item.attribute.kind === 'unresolved'
        )
      )
        return {kind: 'unavailable'};
      return {kind: 'missing'};
    }

    if (!(await this.hasReceiver(tag))) {
      return custom ?? {kind: 'unavailable'};
    }

    return native
      ? withCustomAttribute(native, custom)
      : (custom ?? {kind: 'missing'});
  }
}
async function callResult(method: Type) {
  const calls = await method.getCallSignatures();
  if (calls.length !== 1) return;
  return calls[0].getReturnType();
}
