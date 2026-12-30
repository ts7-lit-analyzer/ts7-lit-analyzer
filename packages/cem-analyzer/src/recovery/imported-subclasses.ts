import {
  SymbolFlags,
  type Program,
  type Checker,
  type Type,
} from 'typescript/async';
import {
  isAssignmentOperator,
  isBinaryExpression,
  isCallExpression,
  isConstructorDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isIntersectionTypeNode,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPrivateIdentifier,
  isSetAccessorDeclaration,
  isTypeQueryNode,
  isTypeReferenceNode,
  SyntaxKind,
  type ClassDeclaration,
  type Expression,
  type FunctionDeclaration,
  type FunctionTypeNode,
  type IntersectionTypeNode,
  type TypeNode,
  type Node,
  type SourceFile,
} from 'typescript/ast';
import {mapInBatches} from '../batches.js';
import {
  getInstanceType,
  isStatic,
  type ClassLikeDeclaration,
} from '../strategies/abstract.js';
import {
  classReplacements,
  identityMember,
  literalKey,
  installedClassName,
  staticMember,
} from './bundled-class.js';
import {factorySurface, publicField, surface} from './returned-class.js';
import {
  forwardsArguments,
  initializedField,
  stableFactory,
} from './local-mixin.js';
import type {ModuleSyntax} from './syntax.js';

export interface ImportedSubclass {
  signature: FunctionDeclaration | FunctionTypeNode;
  owner?: ClassDeclaration;
  decorated?: ReadonlySet<string>;
}

function shadowsInternals(cls: ClassLikeDeclaration) {
  function assigns(node: Node): boolean {
    if (
      isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind)
    ) {
      const access = staticMember(node.left);
      if (
        access?.receiver.kind === SyntaxKind.ThisKeyword &&
        access.key === 'attachInternals'
      )
        return true;
    }
    return !!node.forEachChild(assigns);
  }
  return cls.members.some((m) => {
    if (isConstructorDeclaration(m)) return assigns(m);
    if (
      !(
        isPropertyDeclaration(m) ||
        isMethodDeclaration(m) ||
        isGetAccessorDeclaration(m) ||
        isSetAccessorDeclaration(m)
      ) ||
      isPrivateIdentifier(m.name) ||
      isStatic(m)
    )
      return false;
    const name = literalKey(m.name);
    return name === 'attachInternals' || name === undefined;
  });
}

const ordinary = new WeakMap<
  SourceFile,
  ReturnType<typeof classReplacements>
>();
const watched = new WeakMap<SourceFile, ReturnType<typeof classReplacements>>();
function prototypeWrites(file: SourceFile, platformCall: boolean) {
  const cache = platformCall ? watched : ordinary;
  let writes = cache.get(file);
  if (!writes) {
    writes = classReplacements(
      file,
      platformCall ? 'attachInternals' : undefined
    );
    cache.set(file, writes);
  }
  return writes;
}

export interface ImportedBase {
  platformCall: boolean;
  requiresSkippedBarrel: boolean;
}

export function stableBase(
  info: ModuleSyntax | undefined,
  name: string,
  proof: ImportedBase
) {
  const cls = info?.classes.get(name);
  return (
    !!info &&
    !!cls &&
    stableFactory(info.file, name) &&
    !prototypeWrites(info.file, proof.platformCall).has(name) &&
    (!proof.platformCall || !shadowsInternals(cls))
  );
}

/** Compatible ambient declarations may repeat the platform method.
 * No declaration in an overriding class can replace its DOM identity. */
async function platformMethod(
  checker: Checker,
  program: Program,
  instance: Type
) {
  const method = await instance.getProperty('attachInternals');
  if (!method) return false;
  let platform = false;
  for (const {path} of method.declarations) {
    if ((await program.getSourceFileMetadataByPath(path))?.isDefaultLibrary) {
      platform = true;
      break;
    }
  }
  if (!platform) return false;
  if (method.declarations.length === 1) return true;
  const signatures = await (
    await checker.getTypeOfSymbol(method)
  ).getCallSignatures();
  if (
    !signatures.length ||
    signatures.some(
      (s) => s.parameters.length || s.thisParameter || s.typeParameters?.length
    )
  )
    return false;
  const results = await mapInBatches(signatures, 16, (s) => s.getReturnType());
  return results.every((t) => !t.isErrorType() && t.id === results[0].id);
}

function attachInternals(value: Expression) {
  return (
    isCallExpression(value) &&
    !value.questionDotToken &&
    !value.arguments.length &&
    isPropertyAccessExpression(value.expression) &&
    !value.expression.questionDotToken &&
    value.expression.expression.kind === SyntaxKind.ThisKeyword &&
    value.expression.name.text === 'attachInternals'
  );
}

/** The returned class must forward construction. Its instance members
 * can shadow a receiver field even when omitted from its declaration. */
function collectNames(owner: ClassDeclaration, names: Set<string>) {
  let constructor = false;
  let platformCall = false;
  for (const member of owner.members) {
    if (isConstructorDeclaration(member)) {
      if (constructor || !member.body || member.parameters.length > 1) return;
      constructor = true;
      const [rest] = member.parameters;
      let input = 'arguments';
      if (rest) {
        if (
          !rest.dotDotDotToken ||
          !isIdentifier(rest.name) ||
          rest.initializer
        )
          return;
        input = rest.name.text;
      }
      const [first, ...statements] = member.body.statements;
      if (!first || !forwardsArguments(first, input)) return;
      for (const statement of statements) {
        const name = initializedField(statement, (value) => {
          platformCall = true;
          return attachInternals(value);
        });
        if (!name || identityMember(name)) return;
        names.add(name);
      }
    } else if (
      isMethodDeclaration(member) ||
      isGetAccessorDeclaration(member) ||
      isSetAccessorDeclaration(member)
    ) {
      const name = literalKey(member.name);
      if (!name || identityMember(name) || member.modifiers?.length) return;
      names.add(name);
    } else return;
  }
  return {platformCall};
}

async function pairedAccessors(
  instance: Type,
  owner: ClassLikeDeclaration,
  name: string
) {
  const symbol = await instance.getProperty(name);
  if (symbol?.declarations.length !== 2) return false;
  const pair = await mapInBatches(symbol.declarations, 2, (d) => d.resolve());
  return (
    pair.every(
      (m) =>
        m &&
        (isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m)) &&
        m.parent === owner &&
        isIdentifier(m.name) &&
        m.name.text === name &&
        !isStatic(m) &&
        !m.modifiers?.some(
          (k) =>
            k.kind === SyntaxKind.PrivateKeyword ||
            k.kind === SyntaxKind.ProtectedKeyword
        )
    ) && pair[0]?.kind !== pair[1]?.kind
  );
}

// Error recovery can omit a duplicate declaration from the checker symbol.
function concreteCounts(klass: ClassLikeDeclaration) {
  const counts = new Map<string, number>();
  for (const member of klass.members) {
    if (
      !(
        isMethodDeclaration(member) ||
        isPropertyDeclaration(member) ||
        isGetAccessorDeclaration(member) ||
        isSetAccessorDeclaration(member)
      ) ||
      isStatic(member)
    )
      continue;
    const name = literalKey(member.name);
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

export async function concreteDecorators(
  instance: Type | undefined,
  klass: ClassLikeDeclaration,
  scope?: {
    candidates: ReadonlyMap<string, number>;
    excluded: ReadonlySet<string>;
    overrides: ReadonlySet<string> | undefined;
  }
) {
  if (!instance) return;
  const own = new Set<string>();
  await mapInBatches(klass.members, 64, async (member) => {
    if (
      (!isPropertyDeclaration(member) && !isGetAccessorDeclaration(member)) ||
      !isIdentifier(member.name)
    )
      return;
    const name = member.name.text;
    if (
      scope &&
      (scope.candidates.get(name) !==
        (isGetAccessorDeclaration(member) ? 2 : 1) ||
        (scope.overrides
          ? !scope.overrides.has(name)
          : scope.excluded.has(name)))
    )
      return;
    if (isGetAccessorDeclaration(member)) {
      if (scope && (await pairedAccessors(instance, klass, name)))
        own.add(name);
    } else {
      const field = await publicField(
        instance,
        name,
        klass.getSourceFile().fileName
      );
      if (field?.start === member.getStart()) own.add(name);
    }
  });
  return own.size ? own : undefined;
}

/** Peel each emitted intersection in the position preserved by the
 * outer signature. factorySurface verifies the actual parameter. */
function contributions(
  intersection: IntersectionTypeNode,
  helpers: readonly ImportedSubclass[]
) {
  let left = 0;
  let right = intersection.types.length - 1;
  const parts: TypeNode[] = [];
  for (const {signature} of helpers) {
    const type = signature.type;
    if (!type || !isIntersectionTypeNode(type) || type.types.length !== 2)
      return;
    const [first] = type.types;
    const preservesFirst =
      isTypeReferenceNode(first) &&
      isIdentifier(first.typeName) &&
      first.typeName.text === signature.typeParameters?.[0]?.name.text;
    parts.push(intersection.types[preservesFirst ? right-- : left++]);
  }
  return left === right && isTypeQueryNode(intersection.types[left])
    ? parts
    : undefined;
}

export async function importedDecorators(
  checker: Checker,
  program: Program,
  klass: ClassLikeDeclaration,
  cls: ClassLikeDeclaration,
  base: Type,
  inputName: string,
  intersection: IntersectionTypeNode,
  helpers: readonly ImportedSubclass[]
) {
  const symbol = await base.getSymbol();
  if (!symbol || !(symbol.flags & SymbolFlags.Class)) return;
  const added = contributions(intersection, helpers);
  if (!added) return;
  const excluded = new Set<string>();
  const missing = helpers.some((x) => !x.owner);
  const overrides = missing ? new Set<string>() : undefined;
  const candidates = concreteCounts(klass);
  let platformCall = false;
  // Check inner to outer. The final intersection could incorrectly
  // supply the outer helper with its own missing prerequisite.
  let input = base;
  for (let i = helpers.length - 1; i >= 0; i--) {
    const {signature, owner, decorated} = helpers[i];
    if (!signature.type) return;
    if (owner && !decorated?.size) {
      const plain = new Set<string>();
      const shape = collectNames(owner, plain);
      if (!shape) return;
      platformCall ||= shape.platformCall;
      for (const name of plain) {
        excluded.add(name);
        overrides?.delete(name);
      }
    }
    const instance = await factorySurface(checker, signature, input);
    if (
      !instance ||
      (await surface(checker, added[i]))?.id !== instance.id ||
      (await instance.getIndexInfos()).length
    )
      return;
    const members = await instance.getProperties();
    if (overrides) {
      const possible = members.filter(
        ({name}) =>
          candidates.has(name) &&
          !excluded.has(name) &&
          (!owner || decorated?.has(name))
      );
      await mapInBatches(possible, 64, async ({name}) => {
        if (
          await publicField(instance, name, signature.getSourceFile().fileName)
        )
          overrides.add(name);
      });
    }
    for (const {name} of members) {
      if (excluded.has(name)) overrides?.delete(name);
      excluded.add(name);
    }
    if (i) input = await checker.getTypeFromTypeNode(signature.type);
  }
  const name = installedClassName(cls)?.text;
  const writes = prototypeWrites(cls.getSourceFile(), platformCall);
  if (!name || writes.get(name) === null || writes.has(inputName)) return;
  if (
    platformCall &&
    (excluded.has('attachInternals') || shadowsInternals(cls))
  )
    return;
  const instance = await getInstanceType(checker, klass);
  if (
    !instance ||
    (platformCall && !(await platformMethod(checker, program, instance)))
  )
    return;
  const ownDecorators = await concreteDecorators(instance, klass, {
    candidates,
    excluded,
    overrides,
  });
  if (!ownDecorators) return;
  return {
    ownDecorators,
    imported: missing
      ? undefined
      : {platformCall, requiresSkippedBarrel: helpers.length === 1},
  };
}
