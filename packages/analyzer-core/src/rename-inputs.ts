import {dirname, isAbsolute, resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {
  NodeFlags,
  isStringLiteralLikeNode,
  type SourceFile,
} from 'typescript/ast';
import {
  ModuleKind,
  type API,
  type Program,
  type RawCompilerOptions,
} from 'typescript/async';
import {
  countWork,
  readProgramSource,
  suppliedSourceNames,
} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';
import {mapFiles} from './settle-all.js';

type NativeResolver = Awaited<ReturnType<API<true>['createModuleResolver']>>;

/** Lazy discovery reports missing imports only for its active scope. For
 * explicit edits, check the program's dependency list for every local input. */
async function completeInputs(
  program: Program,
  source: SourceFile,
  membership: ReadonlySet<string>,
  assertCurrent: () => void,
  resolver?: NativeResolver
) {
  const {fileName} = source;
  const includes = (path: string) =>
    membership.has(program.getCanonicalFileName(path));
  for (const reference of source.referencedFiles) {
    if (!includes(resolve(dirname(fileName), reference.fileName))) {
      return false;
    }
  }

  for (const reference of source.typeReferenceDirectives) {
    assertCurrent();
    const target =
      await program.getResolvedTypeReferenceDirectiveFromTypeReferenceDirective(
        reference,
        fileName
      );
    // Native module resolution cannot verify a fresh relative type directive.
    if (
      !target?.resolvedFileName ||
      !includes(target.resolvedFileName) ||
      reference.fileName.startsWith('.') ||
      isAbsolute(reference.fileName)
    ) {
      return false;
    }
  }

  for (const node of source.imports) {
    assertCurrent();
    if (!isStringLiteralLikeNode(node)) {
      return false;
    }

    const accepted = await program.getResolvedModuleFromModuleSpecifier(
      node,
      fileName
    );
    if (!accepted || !includes(accepted.resolvedFileName)) {
      return false;
    }

    if (resolver) {
      const mode = await program.getModeForUsageLocation(fileName, node);
      if (
        mode !== ModuleKind.None &&
        mode !== ModuleKind.CommonJS &&
        mode !== ModuleKind.ESNext
      ) {
        return false;
      }

      assertCurrent();
      countWork('resolutionChecks');
      const fresh = await resolver.resolveModuleName(
        node.text,
        dirname(fileName),
        mode
      );
      if (!isDeepStrictEqual(accepted, fresh.resolvedModule)) {
        return false;
      }
    }
  }

  return true;
}

/** Both planning and final route verification operate on the complete
 * program, never on a new set of discovery roots. */
export async function inspectRenameInputs<T extends object | string>(
  program: Program,
  assertCurrent: () => void,
  inspect: (file: SourceFile) => Promise<T | undefined>,
  resolver?: NativeResolver
) {
  const sources = await suppliedSourceNames(program);
  const local = sources
    .filter((file) => !/(?:^|[\\/])node_modules[\\/]/i.test(file))
    .sort();
  const membership = new Set(
    sources.map((file) => program.getCanonicalFileName(file))
  );
  const files = await mapFiles(local, async (name) => {
    assertCurrent();
    const metadata = await program.getSourceFileMetadata(name);
    if (metadata?.isDefaultLibrary) {
      return null;
    }

    if (!metadata || metadata.isFromExternalLibrary) {
      return;
    }

    const file = await readProgramSource(program, name);
    if (
      !file ||
      file.fileName !== name ||
      file.contentMapper ||
      file.canonicalSourceFileName ||
      file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError ||
      !(await completeInputs(
        program,
        file,
        membership,
        assertCurrent,
        resolver
      ))
    ) {
      return;
    }

    assertCurrent();
    return inspect(file);
  });

  assertCurrent();
  return files.includes(undefined)
    ? undefined
    : files.filter((file) => file != null);
}

/** A fresh native lookup on the existing client can veto a route. Neither
 * file selection nor edit facts come from this second observation. */
export async function currentRoutes(
  client: API<true>,
  program: Program,
  assertCurrent: () => void
) {
  assertCurrent();
  const options = program.getProject().parsedCommandLine.options;
  const resolver = await client.createModuleResolver(
    options as RawCompilerOptions
  );
  try {
    return !!(await inspectRenameInputs(
      program,
      assertCurrent,
      async (file) => file.fileName,
      resolver
    ));
  } finally {
    await resolver.dispose();
  }
}
