import {
  isExternalModule,
  isFunctionDeclaration,
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isDecorator,
  isExportDeclaration,
  isExpressionStatement,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isModuleBlock,
  isNamedImports,
  isNamespaceImport,
  isNamedExports,
  isPropertyAccessExpression,
  isPropertySignatureDeclaration,
  isStringLiteralLikeNode,
  isTypeReferenceNode,
  isVariableStatement,
  NodeFlags,
  SyntaxKind,
  type Node,
  type SourceFile,
} from 'typescript/ast';
import {
  namedImport,
  recordExports,
  linkExports,
  type NamedImport,
  type Reference,
} from '../graph/module-bindings.js';
import {stableFactory} from '../recovery/local-mixin.js';
import {bundledClass} from '../recovery/bundled-class.js';
import {decoratorModules} from './lit.js';
import {isLegacyHelper, isBundledHelper} from './lit-supplement.js';

export interface TagSite {
  tag: string;
  name: string;
  kind: 'map' | 'registration' | 'conditional';
  offset?: number;
}

export interface ModuleFacts {
  sites: TagSite[];
  edges: string[];
  exports?: ReadonlyMap<string, Reference>;
  // Unsafe value exports still shadow stars.
  blockedExports?: ReadonlySet<string>;
  stars?: string[];
  imports?: ReadonlyMap<string, NamedImport>;
  opaque: boolean;
  classOnly: boolean;
  forwardsOnly?: boolean;
}

/** Read syntax only. A dependency outside the program has no checker symbols. */
export function dependencySyntax(
  file: SourceFile,
  helperText: (path: string) => string | undefined
): ModuleFacts {
  const edges: string[] = [];
  const sites: TagSite[] = [];
  const classes = new Set<string>();
  const bindings = new Set<string>();
  const imports = new Map<string, NamedImport>();
  const exports = new Map<string, Reference>();
  const stars: string[] = [];
  const unsafe = new Set<string>();
  const assignments = new Map<string, Node>();
  function bind(name: string) {
    if (bindings.has(name)) unsafe.add(name);
    bindings.add(name);
  }
  function addExport(name: string, ref: Reference) {
    if (exports.has(name)) unsafe.add(name);
    exports.set(name, ref);
  }
  const decorators = new Set<string>();
  const helpers = new Set<string>();
  const invalid = !!(file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError);
  let opaque = invalid;
  let classOnly = true;
  let declaresClass = false;
  const types = file.isDeclarationFile;
  for (const statement of file.statements) {
    if (
      isImportDeclaration(statement) &&
      isStringLiteralLikeNode(statement.moduleSpecifier)
    ) {
      const specifier = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      const named = clause?.namedBindings;
      const erased =
        clause?.phaseModifier === SyntaxKind.TypeKeyword ||
        (!clause?.name &&
          named &&
          isNamedImports(named) &&
          named.elements.length > 0 &&
          named.elements.every((item) => item.isTypeOnly));
      if (!erased || types) edges.push(specifier);
      if (clause?.name) {
        bind(clause.name.text);
        if (
          !erased &&
          file.text.includes('customElement') &&
          specifier.startsWith('.')
        ) {
          const text = helperText(specifier);
          if (text && isBundledHelper(text)) helpers.add(clause.name.text);
        }
      }
      if (named && isNamespaceImport(named)) bind(named.name.text);
      if (named && isNamedImports(named)) {
        for (const element of named.elements) {
          bind(element.name.text);
          if (!types)
            imports.set(
              element.name.text,
              namedImport(
                element,
                clause,
                specifier,
                statement.moduleSpecifier.pos
              )
            );
          if (erased || element.isTypeOnly) continue;
          if (
            decoratorModules.has(specifier) &&
            (element.propertyName ?? element.name).text === 'customElement'
          )
            decorators.add(element.name.text);
          else if (
            specifier === 'tslib' &&
            (element.propertyName ?? element.name).text === '__decorate'
          )
            helpers.add(element.name.text);
          else if (specifier.startsWith('.') && !types)
            classes.add(element.name.text);
        }
      }
    } else if (isExportDeclaration(statement)) {
      if (!types) {
        const star = recordExports(statement, addExport);
        if (star && !star.typeOnly) stars.push(star.from);
      }
      const clause = statement.exportClause;
      if (
        statement.moduleSpecifier &&
        isStringLiteralLikeNode(statement.moduleSpecifier) &&
        (types ||
          (!statement.isTypeOnly &&
            !(
              clause &&
              isNamedExports(clause) &&
              clause.elements.length &&
              clause.elements.every((item) => item.isTypeOnly)
            )))
      )
        edges.push(statement.moduleSpecifier.text);
    } else if (isClassDeclaration(statement)) {
      declaresClass = true;
      if (!statement.name) continue;
      bind(statement.name.text);
      classes.add(statement.name.text);
      if (
        !types &&
        statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
      )
        addExport(
          statement.modifiers.some((m) => m.kind === SyntaxKind.DefaultKeyword)
            ? 'default'
            : statement.name.text,
          {name: statement.name.text}
        );
    } else if (isVariableStatement(statement)) {
      for (const entry of statement.declarationList.declarations) {
        if (entry.initializer && isClassExpression(entry.initializer))
          declaresClass = true;
        else classOnly = false;
        if (!isIdentifier(entry.name)) {
          opaque = true;
          bind('customElements');
          bind('window');
          continue;
        }
        bind(entry.name.text);
        if (
          !types &&
          statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
        )
          addExport(entry.name.text, {name: entry.name.text});
        if (bundledClass(entry)) classes.add(entry.name.text);
        if (
          entry.name.text === '__decorate' &&
          entry.initializer &&
          isLegacyHelper(entry.initializer, file) &&
          stableFactory(file, entry.name.text)
        )
          helpers.add(entry.name.text);
      }
    } else {
      classOnly = false;
      if (isFunctionDeclaration(statement) && statement.name) {
        bind(statement.name.text);
        if (
          !types &&
          statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
        )
          addExport(statement.name.text, {name: statement.name.text});
      }
      if (
        isExpressionStatement(statement) &&
        isBinaryExpression(statement.expression) &&
        statement.expression.operatorToken.kind === SyntaxKind.EqualsToken &&
        isIdentifier(statement.expression.left)
      ) {
        const key = statement.expression.left.text;
        if (assignments.has(key)) unsafe.add(key);
        assignments.set(key, statement.expression);
      }
    }
  }

  function visit(node: Node): void {
    if (
      isModuleDeclaration(node) &&
      node.parent === file &&
      isIdentifier(node.name) &&
      node.name.text === 'global' &&
      isExternalModule(file) &&
      /^declare\s+global\b/.test(node.getText(file)) &&
      node.body &&
      isModuleBlock(node.body)
    ) {
      for (const item of node.body.statements) {
        if (
          !isInterfaceDeclaration(item) ||
          item.name.text !== 'HTMLElementTagNameMap'
        )
          continue;
        for (const member of item.members) {
          if (
            isPropertySignatureDeclaration(member) &&
            isStringLiteralLikeNode(member.name) &&
            member.type &&
            isTypeReferenceNode(member.type) &&
            isIdentifier(member.type.typeName)
          ) {
            const name = member.type.typeName.text;
            if (classes.has(name))
              sites.push({tag: member.name.text, name, kind: 'map'});
          }
        }
      }
    }
    if (!types && isCallExpression(node)) {
      const expr = node.expression;
      const [tag, ctor] = node.arguments;
      if (
        expr.kind === SyntaxKind.ImportKeyword ||
        (isIdentifier(expr) && expr.text === 'require')
      )
        opaque = true;
      if (tag && isStringLiteralLikeNode(tag) && tag.text.includes('-')) {
        let name: string | undefined;
        let direct = false;
        if (
          isPropertyAccessExpression(expr) &&
          expr.name.text === 'define' &&
          (expr.expression.getText(file) === 'customElements' ||
            expr.expression.getText(file) === 'window.customElements') &&
          !bindings.has(expr.expression.getText(file).split('.')[0]) &&
          ctor &&
          isIdentifier(ctor)
        ) {
          name = ctor.text;
          direct =
            isExpressionStatement(node.parent) &&
            node.parent.parent === file &&
            !expr.questionDotToken;
        } else if (isIdentifier(expr) && decorators.has(expr.text)) {
          const parent = node.parent;
          if (
            isDecorator(parent) &&
            isClassDeclaration(parent.parent) &&
            parent.parent.parent === file
          ) {
            name = parent.parent.name?.text;
            direct = true;
          } else if (
            isArrayLiteralExpression(parent) &&
            isCallExpression(parent.parent)
          ) {
            const call = parent.parent;
            const assignment = call.parent;
            const owner = call.arguments[1];
            if (
              owner &&
              isIdentifier(owner) &&
              isIdentifier(call.expression) &&
              helpers.has(call.expression.text) &&
              isBinaryExpression(assignment) &&
              assignment.operatorToken.kind === SyntaxKind.EqualsToken &&
              isIdentifier(assignment.left) &&
              assignment.left.text === owner.text &&
              isExpressionStatement(assignment.parent) &&
              assignment.parent.parent === file
            ) {
              name = owner.text;
              if (assignments.get(name) === assignment)
                assignments.delete(name);
              direct =
                call.arguments.length === 2 && parent.elements.length === 1;
            }
          }
        }
        if (name && classes.has(name))
          sites.push({
            tag: tag.text,
            offset: node.pos,
            name,
            kind:
              direct && !node.questionDotToken && !invalid
                ? 'registration'
                : 'conditional',
          });
      }
    }
    node.forEachChild(visit);
  }
  visit(file);
  for (const name of assignments.keys()) unsafe.add(name);
  linkExports(imports, exports, unsafe);
  const blockedExports = new Set<string>();
  for (const [key, ref] of exports) {
    if (ref.typeOnly) exports.delete(key);
    else if (unsafe.has(key) || (!ref.from && unsafe.has(ref.name)))
      blockedExports.add(key);
  }
  return {
    ...(exports.size && {exports}),
    ...(blockedExports.size && {blockedExports}),
    ...(stars.length && {stars}),
    ...(sites.some((site) => imports.has(site.name)) && {imports}),
    edges,
    sites,
    opaque,
    classOnly: classOnly && declaresClass && !sites.length,
    forwardsOnly:
      classOnly && !declaresClass && edges.length > 0 && !sites.length,
  };
}
