import {html, render} from 'lit';
import {map} from 'lit/directives/map.js';
import {cache} from 'lit/directives/cache.js';
import {keyed} from 'lit/directives/keyed.js';
import {until} from 'lit/directives/until.js';

const root = document.querySelector('main');
const view = (text) => html`<b>${text}</b>`;
const select = () => root.querySelector('b');
const results = {};

render(
  map([2, 4], (x, i) => view(x + i)),
  root
);
results.map = Array.from(root.querySelectorAll('b'), (n) => n.textContent);
render(map(undefined, view), root);
results.empty = root.textContent;

render(cache(view('first')), root);
const old = select();
render(cache(html`<span>second</span>`), root);
results.cachedAway = !root.contains(old);
render(cache(view('third')), root);
results.cachedBack = select() === old && old.textContent === 'third';

render(keyed(1, view('stable')), root);
const previous = select();
render(keyed(1, view('still')), root);
results.kept = select() === previous;
render(keyed(2, view('changed')), root);
results.replaced = select() !== previous && root.textContent === 'changed';

const first = Promise.withResolvers();
const second = Promise.withResolvers();
render(until(first.promise, second.promise, 'Loading'), root);
results.labels = [root.textContent];
second.resolve(view('Fallback'));
await second.promise;
await Promise.resolve();
results.labels.push(root.textContent);
first.resolve(view('First'));
await first.promise;
await Promise.resolve();
results.labels.push(root.textContent);

const stale = Promise.withResolvers();
render(until(stale.promise, 'Loading'), root);
render(until('New'), root);
stale.resolve(view('Obsolete'));
await stale.promise;
await Promise.resolve();
results.labels.push(root.textContent);

console.log({versions: globalThis.litHtmlVersions, results});
