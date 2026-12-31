# Spec Delta

## MODIFIED Requirements

### Requirement: Editor presentation of recovered dependency facts

VS Code SHALL present only confirmed bindings, validated public documentation and current source-labelled dependency tag suggestions. Only initial manifest documentation may show provisional names. It SHALL preserve the original spelling and distinguish a property type from an unverified attribute conversion. It SHALL retain the existing declaration or named-document target when supported. A supplementary implementation MUST NOT replace canonical declaration evidence.

#### Scenario: An inherited alias resolves through a barrel

- **WHEN** a consumer uses `appearance` on a re-exported subclass and a verified mapping identifies `Base.variant`
- **THEN** completion offers the unassigned alias once and hover identifies the attribute and available documentation
- **AND** if only the property type is known, hover identifies it as property information without claiming a proven conversion
- **AND** in the absence of a verified navigation map, F12 selects the declaring identifier in the base declaration and preserves the full target range

#### Scenario: Only explicit attribute documentation survives

- **WHEN** an exact named `@attr` supplies the name and description without a proven member
- **THEN** the ordinary name, documentation and exact named JSDoc target remain available
- **AND** the editor invents neither a field link nor a checker type

#### Scenario: A declaration-only property remains usable

- **WHEN** no artifact establishes the corresponding HTML name
- **THEN** property hover and navigation remain available without a same-name attribute fallback
- **AND** a present declaration map alone does not grant an HTML binding

#### Scenario: An installed rename overrides retained documentation

- **WHEN** a rebuilt dependency exposes `variant-name` for `Base.variant` while the field still documents `appearance` and neither name has an independent match
- **THEN** unassigned completion offers only `variant-name` for that field, its hover uses the current spelling with the declaration description and F12 selects `variant` in the verified mapped base source or falls back to the canonical base declaration
- **AND** the stale name has no component hover, completion or F12 link even when queried first
- **AND** with complete coverage and the unknown-attribute rule enabled, Problems identifies only the stale name for otherwise valid uses

#### Scenario: The same CEM alias has different runtime evidence

- **WHEN** a CEM-only alias `appearance` identifies the public field `variant` and no implementation resolves
- **THEN** the ordinary name, available description and canonical field definition are usable without promising an unknown conversion
- **AND** a resolved but unreadable or unsupported implementation retains these attribute features and reports remaining gaps while property hover and navigation remain available
- **AND** a verified contradictory alias displaces `appearance` and receives the confirmed features instead
- **AND** an independently verified name remains usable when only its converter is unknown, without conversion-dependent suggestions

#### Scenario: An external tag appears while typing

- **WHEN** a recognized opening tag prefix advances from `<` to `<ui-` as the dependency index publishes
- **THEN** automatic and explicit suggestions for the current text can show the external button with its public package source
- **AND** existing automatic suggestion settings and stale response guards remain effective

#### Scenario: An inferred route is labelled before acceptance

- **WHEN** the current suggestion has a unique route inferred from a global tag map
- **THEN** the editor identifies the package and possible inference from types before acceptance, even with missing-import diagnostics disabled, and shows the public specifier when resolved
- **AND** a name with no eligible route remains available without promising an import
- **AND** the primary replacement covers only the tag text and preserves surrounding markup, with a separate import insertion only for an eligible accepted suggestion

## ADDED Requirements

### Requirement: Import after opening-tag completion

The extension SHALL attach a single-use command to eligible opening-tag items at listing. It MUST preserve native insertion, share lazy resolution with preview and apply at most one side-effect import after acceptance. Listing, highlighting, resolving and dismissing suggestions MUST NOT write to the document.

#### Scenario: An accepted suggestion has no ready details

- **WHEN** a user accepts an eligible local or installed tag with diagnostics disabled before details were requested or while they are pending
- **THEN** native completion inserts the tag immediately and the command obtains a current plan even if closing the widget cancels preview
- **AND** one import is added for a valid selection and normal project synchronization enables lazy enrichment

#### Scenario: Preview and execution agree

- **WHEN** the user accepts a resolved suggestion
- **THEN** the command validates the displayed source, evidence and path before importing
- **AND** a changed route, undisclosed inference, replay or caller-supplied edit cannot cause a write

#### Scenario: No import is applicable

- **WHEN** the import already exists, evidence is uncertain or the accepted occurrence becomes invalid
- **THEN** the extension leaves the current document intact
- **AND** closing names, SVG positions, comments, expression holes, attributes and binding suggestions never trigger registration imports

### Requirement: Preserve typing and Undo

The extension SHALL apply the import in its own Undo step, leaving native insertion and intervening user input intact.

#### Scenario: Undo an import

- **WHEN** the user invokes Undo after a ready or delayed import
- **THEN** only the import disappears and the accepted name and any subsequently typed attributes remain

#### Scenario: Undo acceptance while work is pending

- **WHEN** the user undoes acceptance before the command applies its edit
- **THEN** the command cannot add an orphan import or recreate the tag, even after retyping the same name

### Requirement: Apply a missing registration Quick Fix

VS Code SHALL offer a registration import only for a matching, current published Lit missing-import diagnostic with an authorized correction. It MUST show the tag and module, consume the existing action handle once and preserve all other quick fixes.

#### Scenario: Apply and undo the import

- **WHEN** the user invokes the Quick Fix for an already typed tag
- **THEN** the import is added once with the tag and template unchanged
- **AND** a single keyboard Undo restores the original file and normal analysis follows the existing trigger policy

#### Scenario: No automatic correction

- **WHEN** a caller supplies a foreign diagnostic, a stale handle, arbitrary edit arguments or a request for a save-time action
- **THEN** no registration import is applied
