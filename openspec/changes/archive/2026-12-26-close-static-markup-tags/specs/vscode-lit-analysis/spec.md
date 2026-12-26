# Spec Delta

## ADDED Requirements

### Requirement: Native auto-insert for static Lit tags

VS Code SHALL use Native Preview's supported auto-insert response path to close a verified static tag on a single typed `>` in the active supported file. It SHALL preserve a nonempty native response and the user's tag-closing preferences. Without a current eligible response it MUST leave the text and caret alone. Explicit closing-name completion SHALL remain independently available.

#### Scenario: One insertion with the caret inside

- **WHEN** a user types `>` to finish an eligible opening tag with tag closing enabled
- **THEN** the editor inserts one matching close with the cursor between the tags and later typing appears there
- **AND** completing `</` can insert the nearest supported closing name using the ordinary completion provider without inserting a second delimiter

#### Scenario: Declined or obsolete insertion

- **WHEN** tag closing is disabled, another provider or JSX supplied an answer, the trigger was a paste of multiple characters, replacement, undo, redo or a multiple-caret edit, or work is deferred by save policy
- **THEN** the extension adds no automatic close and does not change others' answers or trigger settings
- **WHEN** the caret moves, the editor switches, the document changes or reopens, or a contributing revision or connection is replaced before the response is ready
- **THEN** the pending Lit response cannot insert late text or disturb further typing

#### Scenario: Two insertions share a position

- **WHEN** a real Native Preview response is delayed, the user deletes the greater-than sign and types it again at the same position in the same file
- **THEN** the old request contributes no insertion and cannot consume the newer request's eligibility
- **AND** releasing both responses produces exactly one matching close from the current request with the caret inside

#### Scenario: Availability and coexistence

- **WHEN** the installed extension runs with a compatible Native Preview connection and a selected supported SDK
- **THEN** actual tag insertion works inside Lit markup while ordinary TS comparisons, JSX, strings, CSS and unrelated templates receive no Lit edit
- **AND** missing middleware, unsupported SDK or unavailability leaves other supported features and existing diagnostics unchanged
- **AND** repeated initialization does not duplicate responses or apply an old answer after a restart
