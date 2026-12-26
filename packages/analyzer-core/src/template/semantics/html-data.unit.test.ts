import {expect, test} from 'vitest';
import {builtInHtmlVocabulary, HtmlVocabulary} from './html-data.js';
import {hasSvgAttribute} from './svg-data.js';

test('built-in HTML data preserves scope, casing, reflection and conversion', async () => {
  const html = await builtInHtmlVocabulary();
  const datetime = html.attribute('TIME', 'DATETIME');
  expect(datetime).toMatchObject({
    name: 'datetime',
    kind: 'known',
    propertyName: 'dateTime',
    conversion: 'String',
  });
  expect(datetime?.description).toContain('time and/or date');
  expect(html.attribute('div', 'datetime')).toBeUndefined();
  expect(html.attribute('form', 'accept-charset')?.propertyName).toBe(
    'acceptCharset'
  );
  expect(html.attribute('form', 'acceptcharset')).toBeUndefined();
  expect(html.attribute('img', 'srcset')).toMatchObject({
    name: 'srcset',
    conversion: 'String',
  });
  expect(html.attribute('input', 'readonly')).toMatchObject({
    propertyName: 'readOnly',
    conversion: 'Boolean',
  });
  expect(html.attribute('textarea', 'maxlength')).toMatchObject({
    propertyName: 'maxLength',
    conversion: 'Number',
  });
  expect(html.attribute('input', 'type')?.keywords).toContain('color');
  expect(html.attribute('button', 'type')?.keywords).toEqual(
    new Set(['button', 'reset', 'submit'])
  );
  expect(html.attribute('div', 'class')?.conversion).toBe('String');
  expect(html.tag('time')?.description).toContain('machine-readable');
  expect(html.tag('svg')).toBeUndefined();
});

test('supplements keep global and tag-local attributes distinct', async () => {
  const html = await builtInHtmlVocabulary();
  for (const name of ['autofocus', 'inert', 'popover', 'aria-description']) {
    expect(html.isGlobal(name)).toBe(true);
    expect(html.attributes('x-card')).toContain(html.attribute('x-card', name));
  }

  for (const [tag, name] of [
    ['input', 'capture'],
    ['link', 'disabled'],
    ['form', 'rel'],
    ['details', 'name'],
    ['source', 'width'],
    ['img', 'name'],
    ['video', 'playsinline'],
    ['iframe', 'seamless'],
    ['body', 'onafterprint'],
  ]) {
    expect(html.isGlobal(name)).toBe(false);
    expect(html.attributes(tag)).toContain(html.attribute(tag, name));
    expect(html.attribute('div', name)).toBeUndefined();
  }

  expect(html.attribute('img', 'loading')?.choices).toContain('lazy');
  expect(html.attribute('img', 'loading')?.keywords).toBeUndefined();
  expect(html.attribute('link', 'disabled')?.conversion).toBe('Boolean');
  expect(html.attribute('style', 'disabled')).toBeUndefined();
  expect(html.attribute('body', 'text')?.conversion).toBe('String');
  expect(html.attribute('script', 'text')).toBeUndefined();
  expect(html.attribute('hr', 'noshade')).toMatchObject({
    propertyName: 'noShade',
    conversion: 'Boolean',
  });
  expect(html.attribute('dd', 'nowrap')?.conversion).toBe('String');
  expect(html.attribute('source', 'width')?.conversion).toBe('Number');
  expect(html.attribute('video', 'playsinline')?.propertyName).toBe(
    'playsInline'
  );
});

test('built-in and session vocabularies expose independent event evidence', async () => {
  const html = await builtInHtmlVocabulary();
  expect(html.hasEvent('button', 'click')).toBe(true);
  expect(html.hasEvent('button', 'Click')).toBe(false);
  expect(html.hasEvent('body', 'afterprint')).toBe(true);
  expect(html.hasEvent('button', 'afterprint')).toBe(false);
  expect(html.event('button', 'click')?.description).toContain('button');

  const custom = new HtmlVocabulary([
    {
      tag: 'button',
      events: ['ready'],
      attributes: [{name: 'tone', values: ['dark']}],
    },
    {events: ['custom'], attributes: [{name: 'tenant'}]},
    {tag: 'button', attributes: [{name: 'tone', values: ['light']}]},
  ]);
  expect(custom.hasEvent('button', 'ready')).toBe(true);
  expect(custom.hasEvent('button', 'Ready')).toBe(false);
  expect(custom.hasEvent('div', 'custom')).toBe(true);
  expect(custom.attribute('button', 'tone')?.keywords).toEqual(
    new Set(['dark', 'light'])
  );
  expect(custom.attribute('div', 'tone')).toBeUndefined();
  expect(custom.attribute('div', 'tenant')?.conversion).toBe('String');
});

test('HTML and SVG vocabulary remain separate', async () => {
  const html = await builtInHtmlVocabulary();
  expect(html.attribute('circle', 'cx')).toBeUndefined();
  expect(html.attribute('div', 'data-custom')).toBeUndefined();
  expect(html.attribute('div', 'aria-made-up')).toBeUndefined();
  expect(hasSvgAttribute('circle', 'cx')).toBe(true);
  expect(hasSvgAttribute('circle', 'datetime')).toBe(false);
});

test('built-in attribute lists reuse one global scope for unknown tags', async () => {
  const html = await builtInHtmlVocabulary();
  const global = html.attributes('unknown-one');
  expect(html.attributes('unknown-two')).toBe(global);
  expect(global.some(({name}) => name === 'list')).toBe(false);

  const input = html.attributes('input');
  expect(html.attributes('input')).toBe(input);
  expect(input).not.toBe(global);
  expect(input.some(({name}) => name === 'list')).toBe(true);
});
