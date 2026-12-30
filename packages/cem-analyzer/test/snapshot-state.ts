import type {DiscoverySession} from '../dist/index.js';
import type {DiscoverySnapshot} from '../dist/session/snapshot-factory.js';

/** Inspect an already collected session without opening a new read or changing its scope. */
export function snapshotState(session: DiscoverySession): DiscoverySnapshot {
  return (session as unknown as {state: DiscoverySnapshot}).state;
}
