## MODIFIED Requirements

### Requirement: Auditable TS7 comparison inputs and navigation work

A comparison SHALL identify proven changes to workspace ownership and the selected reference contracts when applicable. It MUST preserve both endpoint identities, the common workload and all measured work in a form that the independent verifier can replay.

#### Scenario: Inspect comparable revisions

- **WHEN** an accepted pair includes an ownership transfer or versioned CLI expectations
- **THEN** the evidence distinguishes each endpoint, the affected library and owners where applicable, and the identifier and origin of each selected CLI expectation
- **AND** no comparison invokes the optional historical analyzer automatically or changes the CI selection, sample counts, correctness requirements or performance decision policy

#### Scenario: Replay declaration work on the original verifier

- **WHEN** a navigation workload observes canonical declaration reads and bytes during cold, first and repeated requests
- **THEN** each checkpoint retains its own counts and signed differences alongside map and source work
- **AND** the original verifier can reconstruct the work differences and detect a missing, incorrect or extra delta independently of the measuring revision

#### Scenario: Explain the scope of a shared SDK measurement

- **WHEN** a comparison builds two revisions with different declared TypeScript pins on the head SDK
- **THEN** JSON and readable reports identify both declared versions and the effective SDK
- **AND** the readable report explains that the comparison measures code changes and excludes the effect of upgrading TypeScript
