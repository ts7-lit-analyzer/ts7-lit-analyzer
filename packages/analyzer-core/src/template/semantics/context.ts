import type {
  SourceRange,
  DiscoveryOperationOptions,
} from '@ts7-lit-analyzer/cem-analyzer';
import type {ManifestClassDocumentation} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {RegistryView} from '../../registry.js';
import type {RegistrySession} from '../../session.js';
import type {BindingContext} from '../binding-context.js';
import type {HtmlVocabulary} from './html-data.js';
import type {Targets} from './targets.js';
import type {ContextualWrites} from './contextual-writes.js';
import type {ElementOutcomes} from './installed-element.js';

export interface SemanticInput {
  readonly manifestDocumentation?: readonly ManifestClassDocumentation[];
  readonly htmlData?: HtmlVocabulary | undefined;
  readonly view: RegistryView;
  readonly registry: Pick<RegistrySession, 'memberType' | 'memberWriteType'>;
  readonly checks: BindingContext;
  readonly options: DiscoveryOperationOptions | undefined;
}

export interface SemanticBatch {
  readonly contextual: ContextualWrites;
  readonly elementOutcomes: Pick<ElementOutcomes, 'check'>;
}

export interface SemanticContext extends SemanticInput {
  /** Standalone modifier checks have no analysis batch to publish. */
  readonly elementOutcomes?: SemanticBatch['elementOutcomes'];
  readonly targets: Targets;
  incomplete(code: string, message: string, range: SourceRange): void;
}
