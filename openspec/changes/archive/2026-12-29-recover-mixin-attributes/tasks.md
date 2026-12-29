# Tasks

## 1. Establish identity

- [x] 1.1 Reproduce #96 with a source factory and a real emitted declaration and JS package. Record the discovery baseline before runtime edits.
- [x] 1.2 Verify the single supplied base, factory export, returned subclass and effective public declaration using the captured checker. Cover mismatches, missing JS and declarations alone. Verify declaration references after supplementary disposal and unchanged consumer roots.

## 2. Recover mappings

- [x] 2.1 Reuse source Lit metadata and verified compiled decorators for the returned class, preserving current declaration types and provenance.
- [x] 2.2 Resolve explicit aliases, disabled fields, nested or conflicting contributions and derived overrides per component. Test local and inherited completion order, separate writer and field identities, independent owners, same-name local classes, two nested aliases, shadowing, lookup order and installed overrides with a missing factory implementation.
- [x] 2.3 Track successful and failed inputs. Compare eager and lazy views after source edits, JS-only rebuilds, removal, restoration and augmentation against fresh results. Check reuse on unrelated edits.

## 3. Validate

- [x] 3.1 Add a shared editor regression and check core and CLI agreement on file, rule, severity, message and original name range. In source and installed forms expect no diagnostic or incomplete issue for valid text, `no-complex-attribute-binding` on an object attribute and unchanged `no-incompatible-type-binding` on the direct property.
- [x] 3.2 Run discovery, integration, workspace and OpenSpec checks. Compare paired workloads and review the implementation against both deltas.

The shared inventory ran in core and the built CLI. Live editor agreement remains unverified because desktop launches were excluded.
