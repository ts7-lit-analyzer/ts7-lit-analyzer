import type {
  RegistryView,
  WebComponentRecord,
} from '@ts7-lit-analyzer/cem-analyzer-ts7';
import type {ManifestClassDocumentation} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';

export {
  capabilityStatus,
  createRegistryView,
  findEvent,
  findMember,
  findProperty,
  findSlot,
  memberDeclaration,
  optionalMetadataCoverage,
  resolveAttribute,
  superclassReference,
  type AttributeResolution,
  type CapabilityStatus,
  type MetadataCoverage,
  type RegistryView,
} from '@ts7-lit-analyzer/cem-analyzer-ts7';

export type ComponentEntry =
  | {
      readonly source: 'manifest';
      readonly documentation: ManifestClassDocumentation;
    }
  | {readonly source: 'discovery'; readonly component: WebComponentRecord}
  | {
      readonly source: 'mixed';
      readonly component: WebComponentRecord;
      readonly documentation: ManifestClassDocumentation;
    };

/** Publishes the presentation entry for the same project registry without
 * inserting speculative evidence into its semantic view. */
export function componentEntry(
  view: RegistryView | undefined,
  documentation: readonly ManifestClassDocumentation[],
  tag: string
): ComponentEntry | undefined {
  const component = view?.byTagName(tag);
  const candidates = documentation.filter((item) => item.tags.includes(tag));
  if (!view) {
    const [candidate] = candidates;
    if (candidate && candidates.length === 1)
      return {source: 'manifest', documentation: candidate};
    return;
  }
  if (!component) return;
  const evidence = component.declarationEvidence;
  const owner = component.manifestClassEvidence?.find(
    ({declarationId}) => declarationId === evidence.id
  );
  const exact = candidates.filter(
    (item) =>
      (!evidence.package || item.packageRoot === evidence.package.realPath) &&
      (((item.declarationFile === evidence.fileName ||
        item.module === evidence.fileName) &&
        (item.className === evidence.exportName ||
          item.className === component.declaration.name)) ||
        (owner?.module === item.module &&
          owner.className === item.className &&
          owner.packageRoot === item.packageRoot &&
          item.reexports?.some(({module, name}) =>
            component.consumerProvenance?.some(
              (route) => route.module === module && route.exportName === name
            )
          )))
  );
  const [candidate] = exact;
  if (!candidate || exact.length !== 1) return {source: 'discovery', component};

  const fields = component.publicFields && new Set(component.publicFields);
  const attributes = candidate.attributes.filter((fact) => {
    if (!fact.field) return true;
    if (fields && !fields.has(fact.field)) return false;
    if (
      component.bindingEvidence?.some(
        (binding) =>
          binding.source === 'implementation' &&
          binding.memberName === fact.field &&
          (binding.status === 'disabled' ||
            (binding.status === 'confirmed' && binding.name !== fact.name))
      )
    )
      return false;
    if (
      component.memberConfigurations?.some(
        (config) =>
          !config.supplemental &&
          config.owner &&
          config.memberName === fact.field &&
          (config.attribute.kind === 'disabled' ||
            ('name' in config.attribute && config.attribute.name !== fact.name))
      )
    )
      return false;
    return true;
  });
  const properties = fields
    ? candidate.properties.filter(({name}) => fields.has(name))
    : candidate.properties;
  const confirmedOwner = ({
    declaredBy,
  }: ManifestClassDocumentation['events'][number]) => {
    if (!declaredBy) return false;
    if (
      declaredBy.module === candidate.module &&
      declaredBy.className === candidate.className
    )
      return true;
    return component.manifestClassEvidence?.some(
      (base) =>
        base.declarationId !== evidence.id &&
        base.module === declaredBy.module &&
        base.className === declaredBy.className &&
        (!base.packageRoot || base.packageRoot === candidate.packageRoot)
    );
  };
  const events = candidate.events.filter(confirmedOwner);
  const cssProperties = candidate.cssProperties.filter(confirmedOwner);
  return {
    source: 'mixed',
    component,
    documentation: {
      ...candidate,
      attributes,
      properties,
      events,
      cssProperties,
    },
  };
}
