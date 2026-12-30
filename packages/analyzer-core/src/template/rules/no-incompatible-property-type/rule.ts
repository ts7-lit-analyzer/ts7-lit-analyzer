import {defineRule} from '../../rule-engine/context.js';
import {incompatibleConversion} from '../../semantics/conversion.js';

export const rule = defineRule({
  id: 'no-incompatible-property-type',
  defaults: 'warn',
  strict: 'error',
  requires: ['configurations'],
  create(context, report) {
    return {
      async configuration({record, config, field}) {
        if (!field || !('name' in config.attribute)) {
          return;
        }

        const {name} = field;
        const mode = await context.targets.conversion(config);
        if (!mode) {
          return;
        }

        const id = record.declarationEvidence.id;
        const member = field.accessor
          ? await context.registry.memberWriteType(
              id,
              config.memberName,
              context.options
            )
          : await context.registry.memberType(
              id,
              config.memberName,
              context.options
            );

        if (!member) {
          return;
        }

        const type = await context.checks.member(member.reference);
        if (await incompatibleConversion(type, mode, context.checks.checker)) {
          report({
            range: config.options.find((option) => option.name === 'type')
              ?.range ?? {start: name.getStart(), end: name.end},
            message: `The ${mode} converter does not match '${config.memberName}'.`,
          });
        }
      },
    };
  },
});
