import type {
  DiscoveryOperationOptions,
  MemberTypeQuery,
  SemanticReference,
  WebComponentRecord,
} from '@ts7-lit-analyzer/cem-analyzer-ts7';

/** The registry session supplies member queries and checker comparisons. */
export interface SemanticProvider {
  getMemberType(
    componentId: string,
    memberName: string,
    options?: DiscoveryOperationOptions
  ): Promise<MemberTypeQuery | undefined>;
  isAssignable(
    source: SemanticReference,
    target: SemanticReference,
    options?: DiscoveryOperationOptions
  ): Promise<boolean>;
}

/**
 * Delegates type queries and assignability to the provider using opaque
 * snapshot-scoped references. Display text is never an assignability input.
 */
export class RegistrySemantics {
  private readonly provider: SemanticProvider;

  constructor(provider: SemanticProvider) {
    this.provider = provider;
  }

  memberType(
    componentId: string,
    memberName: string,
    options?: DiscoveryOperationOptions
  ): Promise<MemberTypeQuery | undefined> {
    return this.provider.getMemberType(componentId, memberName, options);
  }

  isAssignable(
    source: SemanticReference,
    target: SemanticReference,
    options?: DiscoveryOperationOptions
  ): Promise<boolean> {
    return this.provider.isAssignable(source, target, options);
  }

  /**
   * Checks a source type against a member's collected semantic reference. A
   * member without a collected reference is incomplete, never a successful
   * check, and the member's display text is not consulted.
   */
  async isAssignableToMember(
    source: SemanticReference,
    record: WebComponentRecord,
    memberName: string,
    options?: DiscoveryOperationOptions
  ): Promise<boolean> {
    options?.signal?.throwIfAborted();
    const target = record.members.find(
      (member) => member.memberName === memberName
    )?.type;
    if (!target) {
      throw new Error(
        `Member ${memberName} has no collected semantic type to check against`
      );
    }
    return this.provider.isAssignable(source, target, options);
  }
}
