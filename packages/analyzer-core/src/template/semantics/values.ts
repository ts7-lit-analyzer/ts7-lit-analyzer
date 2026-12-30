import {TypeFlags, type Type} from 'typescript/async';
import {
  isBindingElement,
  isCallExpression,
  isComputedPropertyName,
  isConditionalExpression,
  isIdentifier,
  isObjectBindingPattern,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isStringLiteral,
  isVariableDeclaration,
  SyntaxKind,
  isSpreadElement,
  isParenthesizedExpression,
  type Node,
} from 'typescript/ast';
import {selectDeclaration} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {LitBindingRecord} from '../lit-document.js';
import type {BindingContext} from '../binding-context.js';
import {identity} from './nodes.js';
import {directiveExport, exportedSentinel} from './lit-exports.js';
import {chooseChildren} from './choose.js';
import {storedMap} from './stored-map.js';
import {guardOutcome} from './guard.js';
import {
  conditionalChild,
  referenceAlternative,
  suppliedConditional,
} from './conditional.js';
import {directiveInstance, renderingChildren} from './rendering.js';
import type {SemanticContext} from './context.js';
import {installedElement} from './installed-element.js';

const standalone = {check: installedElement};

export type Outcome =
  | Type
  | 'nothing'
  | 'noChange'
  | 'incomplete'
  | 'opaque'
  | 'blocked'
  | 'handled';
export type CheckDirective = (name: string) => boolean;

export async function outcomes(
  {
    checks,
    elementOutcomes = standalone,
  }: Pick<SemanticContext, 'checks' | 'elementOutcomes'>,
  binding: LitBindingRecord,
  index: number,
  checkDirective: CheckDirective
): Promise<Outcome[]> {
  const range = binding.expressionRanges[index];
  const node = await checks.expressionNode(range);
  const source = await checks.expression(range);
  if (binding.kind === 'element' && node) {
    const installed = await elementOutcomes.check(checks, node, source);
    if (installed) {
      const {factory, alternative} = installed;
      if (!alternative) {
        return [factory];
      }

      if (typeof alternative === 'string') {
        return [factory, alternative];
      }

      // Classify the original alternative through the ordinary outcome path.
      // An object can itself be a directive, not an ordinary element value.
      const values = await resolve(
        checks,
        binding,
        checkDirective,
        alternative,
        undefined,
        new Set()
      );

      if (values.length === 1 && values[0] === alternative) {
        return [factory, alternative];
      }
    }
  }

  // Only a direct write has this contract. Recursive outcomes can come
  // from directive arguments or callbacks with lost contextual types.
  if (
    source &&
    source.flags & TypeFlags.Unknown &&
    binding.kind === 'property' &&
    binding.shape === 'expression-only' &&
    binding.expressionRanges.length === 1 &&
    node &&
    (await explicitUnknown(checks, node))
  ) {
    return [source];
  }
  return resolve(checks, binding, checkDirective, source, node, new Set());
}

async function explicitUnknown(checks: BindingContext, node: Node) {
  while (isParenthesizedExpression(node)) node = node.expression;
  if (!isIdentifier(node) && !isPropertyAccessExpression(node)) return false;

  const reference = await identity(
    checks.checker,
    isIdentifier(node) ? node : node.name
  );
  if (reference?.symbol.declarations.length !== 1) return false;
  const {declaration} = reference;
  if (!isBindingElement(declaration)) {
    return (
      (isVariableDeclaration(declaration) ||
        isParameterDeclaration(declaration) ||
        isPropertyDeclaration(declaration) ||
        isPropertySignatureDeclaration(declaration)) &&
      declaration.type?.kind === SyntaxKind.UnknownKeyword
    );
  }

  const pattern = declaration.parent;
  let name = declaration.propertyName ?? declaration.name;
  if (name && isComputedPropertyName(name)) {
    if (!isStringLiteral(name.expression)) return false;
    name = name.expression;
  }

  if (
    !name ||
    (!isIdentifier(name) && !isStringLiteral(name)) ||
    declaration.dotDotDotToken ||
    declaration.initializer ||
    !isObjectBindingPattern(pattern) ||
    !isVariableDeclaration(pattern.parent) ||
    !pattern.parent.initializer
  )
    return false;

  const {initializer, type} = pattern.parent;
  const {checker} = checks;
  if (
    type &&
    !(await unknownField(await checker.getTypeFromTypeNode(type), name.text))
  )
    return false;
  return unknownField(await checker.getTypeAtLocation(initializer), name.text);
}

async function unknownField(object: Type, name: string) {
  if (object.isErrorType()) return false;
  const field = await object.getProperty(name);
  if (field?.declarations.length !== 1) return false;
  const declaration = await field.declarations[0].resolve();
  return (
    !!declaration &&
    (isPropertyDeclaration(declaration) ||
      isPropertySignatureDeclaration(declaration) ||
      isParameterPropertyDeclaration(declaration, declaration.parent)) &&
    declaration.type?.kind === SyntaxKind.UnknownKeyword
  );
}

async function resolve(
  checks: BindingContext,
  binding: LitBindingRecord,
  checkDirective: CheckDirective,
  type: Type | undefined,
  node: Node | undefined,
  seen: Set<number>,
  options?: {
    splitNullish?: boolean;
    fromHelper?: 'when' | 'rendering' | 'guard';
  }
): Promise<Outcome[]> {
  while (node && isParenthesizedExpression(node)) {
    node = node.expression;
  }

  if (
    binding.kind === 'element' &&
    node &&
    isConditionalExpression(node) &&
    type
  ) {
    const alternative = await referenceAlternative(checks, node, type);
    if (alternative) {
      const values = await resolve(
        checks,
        binding,
        checkDirective,
        alternative,
        undefined,
        seen,
        options
      );
      return [checkDirective('ref') ? 'blocked' : 'handled', ...values];
    }
  }

  if (node && isCallExpression(node)) {
    const symbol = await directiveExport(checks, node);
    if (symbol) {
      const {name} = symbol;
      const args = node.arguments;
      const rendering =
        binding.kind === 'child' &&
        ['map', 'repeat', 'cache', 'keyed', 'until'].includes(name);

      if (checkDirective(name)) {
        return ['blocked'];
      }
      if (args.some(isSpreadElement)) {
        return ['opaque'];
      }

      if (name === 'guard' && type) {
        const value = await guardOutcome(checks, node, symbol, type);
        if (!value) return [type.isErrorType() ? 'incomplete' : 'opaque'];
        return resolve(
          checks,
          binding,
          checkDirective,
          value.type,
          value.node,
          seen,
          {...options, fromHelper: 'guard'}
        );
      }

      const choosing = binding.kind === 'child' && name === 'choose';
      if ((rendering || choosing) && type) {
        const children = choosing
          ? await chooseChildren(checks, node, symbol)
          : await renderingChildren(checks, node, symbol, type);
        if (children) {
          const values: Outcome[] = [];
          for (const child of children) {
            values.push(
              ...(await resolve(
                checks,
                binding,
                checkDirective,
                child.type,
                child.node,
                seen,
                {fromHelper: 'rendering'}
              ))
            );
          }

          return values;
        }
      }

      if (
        binding.kind === 'child' &&
        type &&
        name === 'when' &&
        args.length === 3
      ) {
        const remaining = await suppliedConditional(
          checks,
          node,
          symbol,
          type,
          checkDirective
        );
        if (remaining) {
          const values: Outcome[] = [];
          for (const part of remaining) {
            values.push(
              ...(await resolve(
                checks,
                binding,
                checkDirective,
                part,
                undefined,
                seen,
                options
              ))
            );
          }
          return values;
        }
      }

      if (
        binding.kind === 'child' &&
        type &&
        type.flags & TypeFlags.Unknown &&
        name === 'when'
      ) {
        const branch = await conditionalChild(checks, node, symbol);
        if (!branch) {
          return ['incomplete'];
        }

        const omitted = await checks.checker.getUndefinedType();
        if (branch === 'omitted') {
          return [omitted];
        }

        const values = await resolve(
          checks,
          binding,
          checkDirective,
          branch.type,
          branch.node,
          seen,
          {fromHelper: 'when'}
        );
        return [...values, omitted];
      }

      if (name === 'live' || name === 'ifDefined') {
        const arg = args[0];
        if (!arg) {
          return name === 'ifDefined' ? ['nothing'] : ['handled'];
        }

        const values = await resolve(
          checks,
          binding,
          checkDirective,
          await checks.checker.getTypeAtLocation(arg),
          arg,
          seen,
          name === 'ifDefined' ? {...options, splitNullish: true} : options
        );

        return name === 'ifDefined'
          ? values.map((value) =>
              typeof value !== 'string' &&
              value.flags & (TypeFlags.Null | TypeFlags.Undefined)
                ? 'nothing'
                : value
            )
          : values;
      }

      if (name === 'classMap' || name === 'styleMap') {
        return [await checks.checker.getStringType()];
      }

      if (
        name === 'unsafeHTML' ||
        name === 'unsafeSVG' ||
        name === 'unsafeMathML' ||
        name === 'ref' ||
        name === 'templateContent' ||
        name === 'asyncAppend'
      ) {
        return ['handled'];
      }
    }
  }

  if (
    !type ||
    type.isErrorType() ||
    type.flags & TypeFlags.Unknown ||
    (options?.fromHelper === 'guard' &&
      (type.flags & (TypeFlags.ESSymbol | TypeFlags.Any) ||
        (type.flags & TypeFlags.Object && (await type.getProperty('then'))))) ||
    ((options?.fromHelper === 'rendering' || options?.fromHelper === 'guard') &&
      type.flags &
        (TypeFlags.Void |
          TypeFlags.Conditional |
          TypeFlags.IndexedAccess |
          TypeFlags.NonPrimitive)) ||
    seen.has(type.id)
  ) {
    return ['incomplete'];
  }

  const path = new Set(seen).add(type.id);
  if (
    type.isUnionType() ||
    type.isIntersectionType() ||
    type.isTypeParameter()
  ) {
    const parts = type.isTypeParameter()
      ? [await type.getConstraint()]
      : await type.getTypes();
    const values: Outcome[] = [];
    let unchanged = true;

    for (const part of parts) {
      const branch = await resolve(
        checks,
        binding,
        checkDirective,
        part,
        undefined,
        path,
        options
      );

      if (branch.length !== 1 || branch[0] !== part) {
        unchanged = false;
      }

      values.push(...branch);
    }
    // Preserve generic correlations only when no branch changed its runtime value.
    if (type.isIntersectionType()) {
      return unchanged ? [type] : ['incomplete'];
    }

    if (binding.kind === 'property' && !options?.splitNullish && unchanged) {
      return [type];
    }

    return values;
  }

  if (!(type.flags & (TypeFlags.Object | TypeFlags.UniqueESSymbol))) {
    return [type];
  }

  const symbol = await type.getSymbol();
  if (
    !symbol ||
    !['nothing', 'noChange', 'DirectiveResult'].includes(symbol.name)
  ) {
    return [type];
  }

  const declaration = await selectDeclaration(symbol);
  const file = declaration?.getSourceFile().fileName.replaceAll('\\', '/');
  if (!file?.includes('/node_modules/lit-html/')) {
    return [type];
  }

  if (
    (symbol.name === 'nothing' || symbol.name === 'noChange') &&
    /\/(?:lit-html|index)\.d\.ts$/.test(file)
  ) {
    if (
      options?.fromHelper === 'guard' &&
      !(await exportedSentinel(checks, symbol))
    )
      return [type];
    return [symbol.name];
  }

  if (symbol.name !== 'DirectiveResult' || !file.endsWith('/directive.d.ts')) {
    return [type];
  }

  if (node && isIdentifier(node)) {
    const map = await storedMap(checks, node, type);
    if (map)
      return [
        checkDirective(map) ? 'blocked' : await checks.checker.getStringType(),
      ];
  }

  const output = await effectiveOutput(checks, type);
  return output
    ? resolve(checks, binding, checkDirective, output, undefined, path, options)
    : ['opaque'];
}

async function effectiveOutput(checks: BindingContext, type: Type) {
  const instance = await directiveInstance(checks.checker, type);
  if (!instance) {
    return;
  }

  const symbol = await instance.getSymbol();
  const declaration = symbol && (await selectDeclaration(symbol));
  if (
    !declaration ||
    declaration.getSourceFile().fileName.includes('/node_modules/lit-html/')
  ) {
    return;
  }

  if (await instance.getProperty('setValue')) {
    return;
  }

  const update = await instance.getProperty('update');
  const method = update && (await selectDeclaration(update));
  if (!method) {
    return;
  }

  const file = method.getSourceFile().fileName.replaceAll('\\', '/');
  const delegates =
    /\/node_modules\/lit-html\/(?:development\/)?directive\.d\.ts$/.test(file);
  if (!delegates && file.includes('/node_modules/lit-html/')) {
    return;
  }

  const fn = await checks.checker.getTypeOfPropertyOfType(
    instance,
    delegates ? 'render' : 'update'
  );

  const calls = await fn?.getCallSignatures();
  if (calls?.length !== 1) {
    return;
  }

  const result = await calls[0].getReturnType();
  // Error types also carry Any. Let resolve report missing type evidence.
  if (result.isErrorType()) return result;
  if (await result.getProperty('then')) {
    return;
  }

  return result.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)
    ? undefined
    : result;
}
