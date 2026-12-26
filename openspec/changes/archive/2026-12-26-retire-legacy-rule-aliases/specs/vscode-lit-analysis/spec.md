# Spec Delta

## MODIFIED Requirements

### Requirement: Rule profile from the owning project

The editor SHALL interpret the unique effective `compilerOptions.plugins` entry named `ts7-lit-analyzer` as data. It SHALL use the CLI's strict profile, level normalization, explicit per-rule precedence and explicit template language settings without executing plugin code or requiring any plugin package.

#### Scenario: An inherited profile changes the editor's rule levels

- **WHEN** a configured project inherits a JSONC plugin entry with `strict: true` and an explicit `no-unknown-tag-name: error` override
- **THEN** a verified unknown tag is an error, a strict-only unknown property is a warning, and an event with no declaration remains unchecked unless explicitly enabled
- **AND** the same source and rule configuration produce the same diagnostic IDs, severities and ranges as the CLI without flags

#### Scenario: Plugin arrays replace inherited arrays

- **WHEN** bases provide different plugin arrays, including a package base and unrelated plugins
- **THEN** the last explicit array wins, a base without an array preserves the earlier selection, and a child's own array replaces all bases
- **AND** an empty array, only `ts-lit-plugin`, an absent entry or an inferred project selects the existing defaults independently of TypeScript's `compilerOptions.strict`

#### Scenario: A profile is malformed and repaired

- **WHEN** the effective profile has duplicate analyzer entries, an invalid strict value or a retired rule switch, or an unknown, unsupported or invalid rule override
- **THEN** the editor uses the default profile without partial overrides, identifies the project and problem once in Output and keeps individual editor features available
- **AND** correcting the profile restores the configured behavior without reactivation and permits a later recurrence to be reported
- **AND** the CLI retains its usage failure for invalid configuration

#### Scenario: Settings outside the editor rule profile

- **WHEN** an analyzer entry specifies a valid profile alongside CLI, HTML data, logging, disable or unrelated unknown top-level settings
- **THEN** only the rule profile and template tag lists affect editor analysis, no external HTML data is opened and existing host preferences remain in force
- **AND** the eight retired keys trigger invalid-profile handling even with false values or valid explicit levels
- **AND** an override of `[2]` is an error level including for `no-invalid-css`, while a string `"2"` is invalid
- **AND** configuration feedback never copies raw setting values or source text to Output

#### Scenario: An updated profile changes style interpretation

- **WHEN** a saved configuration moves `theme.sheet` from `cssTemplateTags` to `scssTemplateTags` without editing its consumer
- **THEN** the next accepted view uses SCSS and no older CSS findings survive
- **AND** `"rules": {"no-invalid-css": "off"}` disables CSS findings and an explicit error level restores them
- **AND** an invalid tag list or cross-language overlap triggers configuration feedback and use of the default profile and tag recognition

#### Scenario: Project settings schema

- **WHEN** the installed extension supplies JSON configuration guidance for `ts7-lit-analyzer` entries in `compilerOptions.plugins`
- **THEN** the schema covers the supported rule IDs and scalar and single-element levels, rejects retired keys and never suggests them as supported options
- **AND** unrelated plugins and existing TypeScript settings remain usable, host preferences retain their scope and saved profiles remain authoritative at runtime

#### Scenario: Saved migration in an open project

- **WHEN** a saved analyzer profile containing a retired key becomes current for an open consumer
- **THEN** VS Code reports the problem once in Output without the input value and applies defaults for that project alone, leaving completion and navigation available
- **AND** replacing the key with explicit levels restores current results without reopening the document or restarting the extension, in agreement with the saved-file CLI
