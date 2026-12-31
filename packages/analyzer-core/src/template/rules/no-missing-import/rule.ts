import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {isCallExpression, isDecorator} from 'typescript/ast';
import {defineRule} from '../../rule-engine/context.js';
import {nodeAt} from '../../semantics/nodes.js';
import {reachability} from '../../semantics/reachability.js';

export const rule = defineRule({
  id: 'no-missing-import',
  defaults: 'off',
  strict: 'warn',

  create(context, report) {
    let graph: ReturnType<typeof reachability> | undefined;
    return {
      async element({document, element}) {
        const {tagName: tag, tagRange: range} = element;
        if (element.namespace === 'svg') {
          return;
        }

        const record = context.targets.component(tag);
        if (
          !range ||
          context.targets.conflict(tag) ||
          (!record && !tag.includes('-'))
        ) {
          return;
        }

        const paths = new Set<string>();
        let localSite: number | undefined;

        const dependencies = tag.includes('-')
          ? await context.checks.dependencies()
          : undefined;
        const external = dependencies?.tags.get(tag) ?? [];
        for (const registration of record?.registrations ?? []) {
          if (registration.tagName !== tag || registration.scope !== 'global') {
            continue;
          }

          const source = await readProgramSource(
            context.checks.program,
            registration.fileName
          );

          if (!source || source.isDeclarationFile) {
            continue;
          }

          const node = nodeAt(source, registration.range);
          if (node && (isCallExpression(node) || isDecorator(node))) {
            if (localSite !== undefined && localSite !== node.pos) return;
            localSite = node.pos;
            paths.add(source.fileName);
          }
        }

        const registrations = external.filter(
          (item) => item.kind === 'registration'
        );
        if (registrations.length > 1) return;
        const externalOnly = !paths.size;
        for (const candidate of registrations) paths.add(candidate.site);
        const [target] = paths;
        if (paths.size !== 1) {
          return;
        }

        const source = await context.checks.source();
        if (!source || target === source.fileName) {
          return;
        }

        graph ??= reachability(context.checks, source, dependencies);
        const {visited, incomplete} = await graph;
        if (visited.has(target)) {
          return;
        }

        if (
          incomplete ||
          (externalOnly &&
            (registrations.length !== 1 ||
              new Set(external.map((item) => item.root)).size !== 1 ||
              external.some(
                (item) => !item.complete || item.kind === 'conditional'
              )))
        ) {
          context.incomplete(
            'import-path-unavailable',
            `Cannot verify the registration path for <${tag}>.`,
            range
          );
        } else {
          report({
            document,
            range,
            message: `No static import path to the registration of <${tag}>.`,
          });
        }
      },
    };
  },
});
