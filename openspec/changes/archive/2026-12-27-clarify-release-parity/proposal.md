# Proposal

## Why

`docs/parity.md` contains extensive evidence, but it mixes user guidance, historical studies and release assessment details. Readers need a faster way to understand what changed, which differences are intentional, what to expect from TS7 and what remains unsupported. Some roadmap references and package names have also become outdated.

## What Changes

- Audit every rule and feature statement in `docs/parity.md` against current accepted requirements, implementation evidence and follow-up issues. Correct stale names, statuses and links without changing historical research records.
- Restructure the guide around user outcomes: what works, intentional improvements and differences, behavior that may require code or configuration changes, current limits and capabilities that can be relied on. Keep an explicit non-full-parity statement.
- Present significant intentional differences in a consistent human-friendly form: example inputs, legacy and TS7 behavior, semantic reason, practical consequence, recommended action and a short TL;DR. Cover nullable mixed attributes and other high-impact differences in plain language.
- Move detailed research narration and reproduction machinery into supporting appendices or links while preserving the rule matrix, feature matrix, evidence references and historical comparison instructions needed for review.
- Validate documented examples and links through existing current fixtures or focused checks. Keep historical comparisons optional and identify any claim that lacks evidence rather than presenting it as verified.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `parity-reporting`: Adds human-oriented difference explanations, current-status auditing and actionable guidance while preserving traceable evidence and explicit coverage limits.

## Impact

The change affects `docs/parity.md`, directly related guide links and documentation checks. It does not change analyzer behavior or require legacy comparisons for normal validation. Any newly discovered implementation discrepancy will be reported for separate tracking rather than concealed by documentation.
