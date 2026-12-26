# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit configuration compatibility

The CLI SHALL normalize analyzer settings for one core session. The default or strict profile applies first, then explicit configured rule levels, then explicit CLI overrides per rule. Absent flags MUST NOT reset configured values. All rule decisions and HTML suppression SHALL remain in the core.

#### Scenario: Per-rule settings and flags

- **WHEN** the project selects `strict: true`, disables `no-unclosed-tag` and enables `no-unknown-event` as an error
- **THEN** `--rules.no-unknown-event warn` changes only that rule and preserves all other settings
- **AND** `--no-strict` selects the default profile while retaining explicit levels, and `--strict` selects the strict profile
- **AND** repeated CLI assignments to the same rule use the last value, with both space and equals syntax
- **AND** a suppressed diagnostic counts toward neither the warning budget nor early termination, while independent issues remain visible

#### Scenario: Migrate legacy levels

- **WHEN** a supported rule receives a canonical level, legacy scalar or one-element configuration array
- **THEN** `off`, false and 0 disable it, `on`, `warn`, `warning`, true and 1 select warning, and `error` and 2 select error
- **AND** CLI scalar spellings have the same meaning, while invalid levels, unknown IDs and extra array parameters fail with status 2

#### Scenario: Migrate legacy aliases

- **WHEN** the effective analyzer entry contains any of the eight retired Boolean rule keys, including a false value, alongside otherwise valid settings or an explicit replacement flag
- **THEN** the CLI identifies the project and obsolete key on stderr, directs the user to `rules`, exits 2 and preserves stdout and any existing report file
- **AND** migrating to explicit levels retains the intended rule decisions and preserves any pre-existing explicit overrides
- **AND** the independent `externalHtmlTagNames` fallback still applies only when `globalTags` is absent, including when that list is explicitly empty

#### Scenario: Select template languages

- **WHEN** `htmlTemplateTags` includes `view` and `cssTemplateTags` includes `theme.sheet`
- **THEN** the respective documents match a directly configured core session, canonical Lit aliases remain recognized and the configured CSS and SCSS documents participate in CSS validation
- **AND** an invalid tag or overlapping language assignment exits 2

#### Scenario: Explicitly unsupported settings

- **WHEN** `securitySystem` is absent or `"off"`
- **THEN** the ordinary TS7 checks apply
- **WHEN** it is `"ClosureSafeTypes"` or another unsupported value
- **THEN** the command exits 2 with the option and unsupported value, without running a replacement type policy
- **AND** requests for import-depth limits, editor formatting or suggestion options and unknown options receive actionable errors rather than silent acceptance

#### Scenario: Analysis disabled

- **WHEN** a valid analyzer entry sets `disable: true`
- **THEN** the CLI explicitly reports disabled analysis on stderr, exits 0 without selection or template checks, and leaves stdout and any report file untouched
- **AND** `--fail-on-incomplete` makes this a policy failure with status 1 and no clean summary
- **AND** invalid arguments and invalid analyzer settings still exit 2

#### Scenario: Configure CSS validation

- **WHEN** the selected analyzer settings set `rules.no-invalid-css` to `"off"`
- **THEN** CSS validation is off until overridden by `--rules.no-invalid-css`
- **AND** the ordinary warning and error exit policies apply to reported CSS findings
