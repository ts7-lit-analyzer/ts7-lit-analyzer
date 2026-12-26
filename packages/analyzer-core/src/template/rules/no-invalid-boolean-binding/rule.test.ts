import {markup, testRule} from '../../../../test/rule-fixture.js';

testRule('no-invalid-boolean-binding', {
  valid: [
    markup('<div ?data-loading=${true}></div>'),
    markup('<svg><g ?data-loading=${false}></g></svg>'),
    markup('<input ?disabled=${true}>'),
    markup('<input ?required=${false}>'),
    markup('<iframe ?seamless=${true}></iframe>'),
    markup('<input ?disabled=${1}>'),
  ],
  invalid: [
    {
      code: markup('<time ?[|datetime|]=${true}></time>'),
      message: "Boolean binding 'datetime' targets a non-boolean attribute.",
    },
    {
      code: markup('<svg ?[|focusable|]=${false}></svg>'),
      message: "Boolean binding 'focusable' targets a non-boolean attribute.",
    },
    {
      code: markup('<input ?[|type|]=${true}>'),
      message: "Boolean binding 'type' targets a non-boolean attribute.",
    },
    {
      code: markup('<input ?[|type|]=${123}>'),
      message: "Boolean binding 'type' targets a non-boolean attribute.",
    },
    {
      code: markup('<input ?[|value|]=${false}>'),
      message: "Boolean binding 'value' targets a non-boolean attribute.",
    },
  ],
});
