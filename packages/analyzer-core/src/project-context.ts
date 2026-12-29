import type {API} from 'typescript/async';
import type {ProjectContext} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {RegistrySession} from './session.js';

/** Internal association, deliberately absent from the public session interface. */
export const projectContext = Symbol('projectContext');

export type SourceParser = API<boolean>['createSourceFile'];
export const sourceParsers = new WeakMap<RegistrySession, SourceParser>();

export function contextFor(session: RegistrySession): ProjectContext {
  if (!(projectContext in session)) {
    throw new Error('Template analysis requires a core registry session.');
  }

  return (session as RegistrySession & {[projectContext]: ProjectContext})[
    projectContext
  ];
}
