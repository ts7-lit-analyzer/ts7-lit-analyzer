## Context

The [compatibility audit](audit.md) examined core, CLI, VS Code, the packed export, inherited profiles, existing tests, accepted requirements and the pinned legacy indexer before implementation. At `0cfb368` both hosts still use Boolean aliases from the effective analyzer entry. A deleted key that silently vanishes from the editor profile can enable checks without warning.

## Goals / Non-Goals

Remove the eight switches, retain the exact ID and level vocabulary, and give both hosts a clear migration failure path. Keep historical fixtures, TypeScript plugin selection and non-rule options intact. Leave code actions, tag rename, editor gestures, the analysis command and indexing to separate #10 changes.

## Decisions

1. Keep rule IDs independent of retired settings. Use the existing built-in definitions or an exhaustively checked ID collection. A caller must not be able to mutate the accepted set through an exported array. Avoid loading heavy analysis code just to validate settings. Preserve the existing `ruleLevel` contract and CLI token normalization.
2. Keep the eight keys only as unsupported names for migration feedback. Validate their presence on the effective analyzer entry before applying levels. Use a single shared source of this error, including for the CLI's strict top-level key check. Do not retain a translation, a map from alias to rule or the old `ruleAliases` export. Reject retired names regardless of value, report the offending key and suggest explicit `rules`. Preserve the editor's tolerance for other unrelated settings and its redaction and recovery behavior. Do not reject another plugin's keys.
3. Ship a local JSON schema contribution for conventional TypeScript and JavaScript project configuration files. Restrict its rules to analyzer entries, including a positive check for the name. Keep other plugins, arbitrary unrelated compiler options and existing host preferences independent. Verify the supported IDs against core and the real packaged schema and ensure no removed option is offered. Runtime validation still governs inherited projects and custom configuration names. Avoid additional production dependencies and remote schemas.
4. Update examples and equivalent saved-before/after CLI and real editor controls. Test installation through public package exports and the VSIX. The public migration table must include all seven checks, retained explicit values and the false-switch case. Do not change any legacy baseline tests to obtain a better result.

## Risks / Trade-offs

Removing `ruleAliases` intentionally breaks hosts importing it. Use the explicit rule ID list. The editor must never show user input from an invalid profile. An overbroad schema could introduce errors in unrelated plugins, so check both named and unrelated entries in one project. Ensure tests exercise settings with and without overrides rather than only testing the shape of the schema.

## Migration Plan

Delete false switches. For a true switch set the listed explicit levels where they are absent. Migrate host imports to `ruleIds`. Verify the CLI and VS Code with the same project and save a repaired profile without reactivating the editor. A rollback to a version accepting aliases also supports the explicit levels.
