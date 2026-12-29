## MODIFIED Requirements

### Requirement: Isolated product builds across workspace ownership changes

The shared comparison runner SHALL verify the installed graph against the checkout and prepare each endpoint from its own declared product graph, except for a verified shared head SDK when only TypeScript changes. A transfer of a uniquely owned, pinned external runtime leaf between directly connected workspace packages MAY be compared only with proof of identical external resolutions, compiler inputs and workspace links across both endpoints and the installation.

#### Scenario: An installed library changes owner

- **WHEN** a single directly declared external runtime leaf moves between two connected product packages without changing the exact pin, resolved key, integrity or dependency graph
- **THEN** each build exposes that runtime input to its declared owner using the same proven installed package in either comparison direction
- **AND** this holds when the other owner is outside the selected products and when a test helper still uses that library
- **AND** the frozen test tools cannot supply an undeclared package to a product build

#### Scenario: Insufficient evidence for a transfer

- **WHEN** the installed graph is stale, the owner or installed origin is ambiguous, the declaration disagrees with the lock, or outside the verified shared SDK case the requested graph changes a version, integrity, peer, transitive edge, optional dependency, build tool or workspace resolution
- **THEN** the comparison fails with the offending input and no relative verdict
- **AND** a package available only through a test or transitive dependency cannot substitute for a direct runtime input

#### Scenario: Compare a TypeScript upgrade on the head SDK

- **WHEN** the endpoints differ only in aligned exact TypeScript 7 pins, the corresponding native versions and the integrity values of these changed packages
- **THEN** both builds and drivers use the same verified head SDK, with the original workspace owners and source revisions
- **AND** the checkout, installed graph and head must agree exactly
- **AND** an integrity change at an unchanged version, missing native distribution, changed ownership, additional dependency difference or failed build cannot produce a relative verdict
