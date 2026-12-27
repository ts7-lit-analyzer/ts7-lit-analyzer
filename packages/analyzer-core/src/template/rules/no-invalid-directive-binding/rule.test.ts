import {markup, testRule} from '../../../../test/rule-fixture.js';

const header = `
import {repeat} from 'lit/directives/repeat.js';
import {live} from 'lit/directives/live.js';
import {ref} from 'lit/directives/ref.js';
import {cache} from 'lit/directives/cache.js';
`;

testRule('no-invalid-directive-binding', {
  valid: [
    header + markup('<div>${repeat([], () => 1)}</div>'),
    header + markup('<input .value=${live("ok")}>'),
    header + markup('<div ${ref()}>${cache("ok")}</div>'),
    header + markup('<input .value=${live("a", "b")}>'),
    header + markup('<div>${repeat([])}</div>'),
    markup('<input ${123}>'),
  ],
  invalid: [
    {
      code: header + markup('<div [|title|]=${repeat([], () => 1)}></div>'),
      message: "Invalid placement for the 'repeat' directive.",
    },
    {
      code: header + markup('<input .[|value|]=${cache("ok")}>'),
      message: "Invalid placement for the 'cache' directive.",
    },
    {
      code: header + markup('<div>${[|ref()|]}</div>'),
      message: "Invalid placement for the 'ref' directive.",
    },
  ],
});
