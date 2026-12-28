# Design

## Context

The CLI and VSIX share analyzer-core. The CLI starts its own SDK. Native Preview selects an SDK independently of the bundled extension client. The beta server expects project IDs where the stable client sends handles. The real host reproduced a missing project with this combination.

## Goals / Non-Goals

- Use one 7.1.2 client throughout the analyzer and reproduce results with a 7.1.2 server.
- Preserve semantic version precedence, real project checks, result invalidation and restart recovery.
- Leave legacy comparison fixtures, historical research and external application dependencies unchanged.

## Decisions

1. Keep the existing minimum-version gate before any pipe is requested. Reject prereleases below 7.1.2. Later versions still have to complete the project handshake. An exact runtime pin would unnecessarily prevent compatible upgrades.
2. Pin both workspaces and all existing TypeScript consumers together. A second client for beta would require a separate protocol and snapshot boundary. Use the existing Native Preview bundled SDK as the negative integration case.
3. Limit the approved seven-day release-age exception to the exact SDK and its native 7.1.2 distributions after checking publication dates and integrity. Retain the fourteen-day default and strict checks elsewhere.
4. Compare the discovery fixture against the prior output before refreshing it. Allow only the verified member and attribute permutations and process-local symbol IDs. Keep the ordered equality assertion and check repeatability.

## Risks / Trade-offs

- Beta users must select a newer SDK. Show the detected version, required minimum and selection instructions.
- An SDK can meet the version floor yet fail a project lookup. Keep the existing fail-closed behavior and recovery tests.
- A new checker can affect diagnostics and performance. Compare saved diagnostics and cold and warm runs, and inspect any differences. Roll back both locks, tests and the version gate together if verification fails.

## Verification notes

- The stable SDK changed iteration order in the discovery fixture. Comparing both captures with member and attribute order normalized and the three process-local symbol IDs mapped one-to-one found identical values. The test still checks the full ordered result.
- Native function folds now end on the closing brace. Two native assertions changed. Lit body ranges are unchanged.
- The shared registration test holds Lit notifications while another project commits the new source. Opening that project immediately after creation can leave the native consumer program missing the file through all eight attempts, even when a fresh config parse includes it. A snapshot without a response base exhibited the same mismatch. The host withholds results as required. The test waits for native source text before opening the observer, then verifies that Lit still excludes the file until replay. It checks automatic invalidation, diagnostics and hover without a consumer edit. Recovery from the immediate-open race remains unverified.
- The performance runner rejects a paired comparison because the TypeScript dependency differs. Separate runs verify the workloads without establishing a relative speed verdict.
