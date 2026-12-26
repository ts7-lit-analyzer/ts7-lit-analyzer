import {markup, testRule} from '../../../../test/rule-fixture.js';

testRule('no-unknown-attribute', {
  valid: [
    markup('<svg viewBox="0 0 1 1"><circle cx="1" stroke-width="2"/></svg>'),
    markup('<input ?readonly=${true}>'),
    markup('<input required>'),
    markup('<time DATETIME=${"2026-01-01"}></time>'),
    markup('<ins dateTime="2026-01-01"></ins>'),
    markup('<source srcset=${"image.jpg 1x"}>'),
    markup('<form accept-charset="UTF-8"></form>'),
    markup('<body onafterprint="done()"></body>'),
    markup('<div onclick="select()"></div>'),
    markup('<input data-custom="abc">'),
    markup('<div aria-label="text"></div>'),
  ],
  invalid: [
    {
      code: markup('<script [|text|]=${"inline"}></script>'),
      message: "Unknown attribute 'text' on <script>.",
    },
    {
      code: markup('<div [|datetime|]="now"></div>'),
      message: "Unknown attribute 'datetime' on <div>.",
    },
    {
      code: markup('<img [|naturalWidth|]="120">'),
      message: "Unknown attribute 'naturalWidth' on <img>.",
    },
    {
      code: markup('<textarea [|value|]="text"></textarea>'),
      message: "Unknown attribute 'value' on <textarea>.",
    },
    {
      code: markup('<div [|onafterprint|]="done()"></div>'),
      message: "Unknown attribute 'onafterprint' on <div>.",
    },
    {
      code: markup('<svg><path [|cx|]="1"/></svg>'),
      message: "Unknown attribute 'cx' on <path>.",
    },
    {
      code: markup('<svg [|viewbox|]="0 0 1 1"></svg>'),
      message: "Unknown attribute 'viewbox' on <svg>.",
    },
    {
      code: markup('<input ?[|missing|]=${true}>'),
      message: "Unknown attribute 'missing' on <input>.",
    },
    {
      code: markup('<input [|foo|]="">'),
      message: "Unknown attribute 'foo' on <input>.",
    },
  ],
});
