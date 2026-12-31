import {basename, dirname} from 'node:path';
import {API, ModuleKind} from 'typescript/async';
import {isExternalModule} from 'typescript/ast';
import {withTemporaryProject} from '../../../tests/project-builder.ts';

const modes = [
  ['NodeNext', 'NodeNext'],
  ['ESNext', 'Bundler'],
  ['Preserve', 'Bundler'],
];

for (const [module, moduleResolution] of modes) {
  await withTemporaryProject(async ({root, write}) => {
    const files = [];
    for (const type of ['module', 'commonjs', 'unspecified']) {
      write(
        type + '/package.json',
        JSON.stringify(type === 'unspecified' ? {} : {type})
      );
      for (const extension of ['ts', 'mts', 'cts']) {
        const file = write(type + '/view.' + extension, 'html`<ui-button>`;');
        files.push(file);
      }
      files.push(
        write(type + '/export.ts', 'export const view = html`<ui-button>`;')
      );
    }
    const config = write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {module, moduleResolution, types: [], noEmit: true},
        files,
      })
    );
    const lib = 'node_modules/ui-kit/';
    write(
      lib + 'package.json',
      JSON.stringify({
        name: 'ui-kit',
        exports: {'.': {import: './esm.d.mts', require: './cjs.d.cts'}},
      })
    );
    for (const entry of ['esm.d.mts', 'cjs.d.cts'])
      write(lib + entry, 'export {}');
    const api = new API({cwd: root, runExternalCode: false});
    try {
      const base = await api.createSnapshot({
        openProjects: [config],
        ensurePrograms: true,
      });
      const project = base.getConfiguredProject(config);
      const resolver = await api.createModuleResolver(
        project.parsedCommandLine.options
      );
      const inputs = new Map();
      for (const file of files) {
        const source = await project.program.getSourceFile(file);
        inputs.set(file, {
          text: source.text,
          external: isExternalModule(source),
          metadata: await project.program.getSourceFileMetadata(file),
        });
      }
      const edited = await base.update({
        fileSystem: {
          kind: 'layer',
          files: Object.fromEntries(
            files.map((file) => [
              file,
              "import 'ui-kit';\n" + inputs.get(file).text,
            ])
          ),
        },
        ensurePrograms: [project.id],
      });
      const program = edited.getProject(project.id).program;
      for (const file of files) {
        const {metadata, external} = inputs.get(file);
        const raw = metadata.impliedNodeFormat;
        const source = await program.getSourceFile(file);
        const specifier = source.statements[0].moduleSpecifier;
        const actual = await program.getModeForUsageLocation(file, specifier);
        const resolved = await program.getResolvedModuleFromModuleSpecifier(
          specifier,
          file
        );
        const resolveEntry = async (mode) => {
          const answer = await resolver.resolveModuleName(
            'ui-kit',
            dirname(file),
            mode,
            {snapshot: base}
          );
          return basename(answer.resolvedModule.resolvedFileName);
        };
        console.log(
          module,
          file.slice(root.length + 1),
          external ? 'module' : 'script',
          isExternalModule(source) ? 'module' : 'script',
          metadata.packageJsonType || '-',
          ModuleKind[raw],
          ModuleKind[actual],
          await resolveEntry(raw),
          await resolveEntry(undefined),
          basename(resolved.resolvedFileName)
        );
      }
      await edited.dispose();
      await resolver.dispose();
      await base.dispose();
    } finally {
      await api.close();
    }
  });
}
