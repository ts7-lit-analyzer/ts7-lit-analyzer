import {html} from 'lit';

declare const date: string;
declare const sources: string;

export const examples = html`
  <time datetime=${date}></time>
  <img srcset=${sources} />
  <img src=${'x.jpg'} />
  😀<time datetim=${date}></time>
`;
