import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'vitest';

import type {CustomElementDeclaration} from 'custom-elements-manifest';

import {
  AnalysisCapability,
  capabilityStatus,
  cemAnalyzerTs7PackageVersion,
  createRegistryView,
  findEvent,
  findMember,
  findProperty,
  findSlot,
  memberDeclaration,
  optionalMetadataCoverage,
  resolveAttribute,
  type DiscoveryResult,
  type MemberConfiguration,
  type MemberOptionEvidence,
  type WebComponentRecord,
} from '@ts7-lit-analyzer/cem-analyzer';

const declaration: CustomElementDeclaration = {
  kind: 'class',
  name: 'MyElement',
  customElement: true,
  tagName: 'my-element',
  members: [
    {
      kind: 'field',
      name: 'count',
      type: {text: 'number'},
    },
  ],
  attributes: [{name: 'count', fieldName: 'count'}],
  events: [{name: 'count-changed', type: {text: 'CustomEvent'}}],
  slots: [{name: ''}, {name: 'content'}],
  cssParts: [{name: 'label'}],
  cssProperties: [{name: '--text-color', syntax: '<color>', default: 'black'}],
  cssStates: [{name: 'checked'}],
};

const component: WebComponentRecord = {
  declaration,
  declarationEvidence: {
    id: '/virtual/my-element.ts#MyElement',
    fileName: '/virtual/my-element.ts',
    range: {start: 0, end: 100},
    exportName: 'MyElement',
  },
  project: {id: 'project-1', currentDirectory: '/virtual'},
  registrations: [
    {
      tagName: 'my-element',
      fileName: '/virtual/my-element.ts',
      range: {start: 101, end: 140},
      scope: 'global',
      strategy: 'vanilla',
    },
  ],
  members: [
    {
      memberName: 'count',
      declaration: {
        id: '/virtual/my-element.ts#MyElement.count',
        fileName: '/virtual/my-element.ts',
        range: {start: 20, end: 40},
      },
      type: {id: 'type-1', projectId: 'project-1', snapshotId: 'snapshot-1'},
    },
  ],
  analysis: {
    complete: AnalysisCapability.all,
    incomplete: 0,
    issues: [],
  },
};

test('exports CEM-composed records with separate semantic evidence', () => {
  const result: DiscoveryResult = {
    project: component.project,
    snapshotId: 'snapshot-1',
    generation: 1,
    components: [component],
    issues: [],
    containsOverlays: false,
    overlayFiles: [],
  };

  assert.equal(
    cemAnalyzerTs7PackageVersion,
    JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ).version
  );
  assert.equal(result.components[0].declaration, declaration);
  assert.equal(result.components[0].declaration.members?.[0].name, 'count');
  assert.notEqual(
    result.components[0].members[0].type,
    result.components[0].declaration.members?.[0]
  );
  assert.deepEqual(result.components[0].declaration.cssProperties, [
    {name: '--text-color', syntax: '<color>', default: 'black'},
  ]);
});

test('configuration evidence round trips independently of checker references', () => {
  const source = '🌐 @property({converter: () => secret()})';
  const option: MemberOptionEvidence = {
    name: 'converter',
    range: {start: source.indexOf('()'), end: source.indexOf('}')},
    value: {kind: 'function'},
  };
  const configuration: MemberConfiguration = {
    memberName: 'count',
    strategy: 'lit',
    origin: 'decorator',
    fileName: component.declarationEvidence.fileName,
    range: {start: source.indexOf('@'), end: source.length},
    attribute: {kind: 'default', name: 'count'},
    options: [option],
  };
  const record: WebComponentRecord = {
    ...component,
    memberConfigurations: [configuration],
  };
  const json = JSON.stringify(record);
  assert.deepEqual(JSON.parse(json), record);
  assert.equal(
    source.slice(option.range.start, option.range.end),
    '() => secret()'
  );
  assert.doesNotMatch(json, /secret|checker|nativeType/);
});

test('encodes capability completeness as mutually exclusive bit masks', () => {
  const analysis: WebComponentRecord['analysis'] = {
    complete: AnalysisCapability.semantics,
    incomplete: AnalysisCapability.attributes,
    issues: [],
  };

  assert.equal(
    analysis.complete & AnalysisCapability.semantics,
    AnalysisCapability.semantics
  );
  assert.equal(
    analysis.incomplete & AnalysisCapability.attributes,
    AnalysisCapability.attributes
  );
  assert.equal(analysis.complete & AnalysisCapability.attributes, 0);
  assert.equal(analysis.complete & AnalysisCapability.registration, 0);
  assert.equal(analysis.incomplete & AnalysisCapability.registration, 0);
});

test('represents filesystem and overlay provenance without overlay content', () => {
  const filesystemResult: DiscoveryResult = {
    project: component.project,
    snapshotId: 'snapshot-1',
    generation: 1,
    components: [],
    issues: [],
    containsOverlays: false,
    overlayFiles: [],
  };
  const overlayResult: DiscoveryResult = {
    ...filesystemResult,
    snapshotId: 'snapshot-2',
    containsOverlays: true,
    overlayFiles: ['/virtual/my-element.ts'],
  };

  assert.equal(filesystemResult.containsOverlays, false);
  assert.equal(overlayResult.containsOverlays, true);
  assert.deepEqual(overlayResult.overlayFiles, ['/virtual/my-element.ts']);
  assert.equal(JSON.stringify(overlayResult).includes('count = 1'), false);
});

test('standalone views retain ordered membership and evidence independently of the input containers', () => {
  const site = component.registrations[0];
  const issue = {code: 'duplicate', message: 'Competing declarations'};
  const other: WebComponentRecord = {
    ...component,
    declaration: {...declaration, name: 'Other', slots: []},
    declarationEvidence: {...component.declarationEvidence, id: 'Other'},
    registrations: [site, {...site, tagName: 'x-alternate'}],
    analysis: {
      complete: AnalysisCapability.slots,
      incomplete: AnalysisCapability.events,
      issues: [issue],
    },
  };

  const observedImporters = ['main.ts'];
  const project = {...component.project};
  const result: DiscoveryResult = {
    project,
    snapshotId: 'snapshot-2',
    generation: 3,
    components: [component, other],
    issues: [issue],
    containsOverlays: true,
    overlayFiles: ['changed.ts'],
    observedImporters,
    moduleResolutionFallbackCount: 0,
  };

  const view = createRegistryView(result);
  result.components.reverse();
  result.project = {...project, id: 'later'};
  result.snapshotId = 'snapshot-3';
  result.generation++;
  result.overlayFiles.length = 0;
  result.issues.length = 0;
  observedImporters.push('later.ts');
  result.components = [];
  result.issues = [];
  result.overlayFiles = [];

  assert.ok(Object.isFrozen(view));
  assert.ok(Object.isFrozen(view.components()));
  assert.ok(Object.isFrozen(view.issues));
  assert.ok(Object.isFrozen(view.overlayFiles));
  assert.ok(Object.isFrozen(view.observedImporters));
  assert.equal(Object.isFrozen(component), false);
  assert.equal(view.project, project);
  assert.equal(Object.isFrozen(project), false);
  assert.equal(view.snapshotId, 'snapshot-2');
  assert.equal(view.generation, 3);
  assert.equal(view.containsOverlays, true);
  assert.deepEqual(view.overlayFiles, ['changed.ts']);
  assert.deepEqual(view.observedImporters, ['main.ts']);
  assert.equal(view.moduleResolutionFallbackCount, 0);
  assert.deepEqual(view.issues, [issue]);
  assert.deepEqual(view.components(), [component, other]);
  assert.equal(view.byTagName('my-element'), component);
  assert.equal(view.byTagName('x-alternate'), other);
  assert.equal(view.byDeclarationId('Other'), other);
  assert.equal(view.byTagName('missing'), undefined);
  assert.equal(view.byDeclarationId('missing'), undefined);
  assert.equal(view.byDeclarationId('Other')?.registrations[0], site);
  assert.equal(
    memberDeclaration(component, 'count'),
    component.members[0].declaration
  );
  assert.equal(findMember(component, 'count'), declaration.members?.[0]);
  assert.equal(
    resolveAttribute(component, 'count')?.property,
    findProperty(component, 'count')
  );
  assert.equal(findEvent(component, 'count-changed'), declaration.events?.[0]);
  assert.equal(findSlot(component, 'content'), declaration.slots?.[1]);
  assert.equal(
    capabilityStatus(other, AnalysisCapability.events),
    'incomplete'
  );
  assert.equal(
    optionalMetadataCoverage(other, AnalysisCapability.events),
    'incomplete'
  );
  assert.equal(
    optionalMetadataCoverage(other, AnalysisCapability.css),
    'not-collected'
  );
  assert.equal(
    optionalMetadataCoverage(other, AnalysisCapability.slots),
    'undocumented'
  );
  assert.equal(
    optionalMetadataCoverage(component, AnalysisCapability.events),
    'documented'
  );
});
