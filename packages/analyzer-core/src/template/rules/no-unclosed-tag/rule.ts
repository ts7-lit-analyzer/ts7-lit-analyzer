import {defineRule} from '../../rule-engine/context.js';
import {missingEndTag} from '../../lit-document.js';

export const rule = defineRule({
  id: 'no-unclosed-tag',
  defaults: 'warn',
  strict: 'error',

  create(_, report) {
    return {
      element({document, element}) {
        if (
          element.tagRange &&
          missingEndTag(element) &&
          !document.hasUnfinishedMarkup
        ) {
          report({
            document,
            range: element.tagRange,
            message: `Missing closing tag for <${element.tagName}>.`,
          });
        }
      },
    };
  },
});
