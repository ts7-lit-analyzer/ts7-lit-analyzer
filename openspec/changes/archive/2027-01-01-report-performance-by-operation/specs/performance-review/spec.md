# Spec Delta

## MODIFIED Requirements

### Requirement: Comparable automated evidence

Each required scenario comparison SHALL use the exact event base and head commits, one driver, SDK, fixture and isolated measuring runner with alternating serial trials. CI SHALL preserve the shared runner's measurements and classifications in a readable summary and downloadable machine-readable evidence.

#### Scenario: Measure independent PR scenarios in parallel

- **WHEN** a pull request requires performance measurements
- **THEN** at most six standard runners cover the complete selection exactly once
- **AND** one runner executes both revisions, all alternating pairs, work observations and any confirmation for a given scenario
- **AND** in reporting and enforcement modes each scenario runs six alternating pairs and repeats once on the same runner if any paired median or memory decision is non-stable
- **AND** local comparisons and calibration retain automatic confirmation by default
- **AND** a failing group leaves other groups running and each group retains its available evidence

#### Scenario: Verify a combined decision

- **WHEN** all measurement groups succeed
- **THEN** the base verifier reconstructs the expected groups and binds one comparison ID to all their plans and reports in deterministic order
- **AND** missing, duplicated, stale, unexpected or incompatible evidence prevents success and approval
- **AND** observations from different runners remain separate and any unresolved scenario blocks approval

#### Scenario: Reproduce a comparison

- **WHEN** a reviewer inspects the run
- **THEN** the evidence includes both commit IDs, tool and runner versions, workload identity and size, selection reasons, sample counts, attempts, work counters and a local reproduction command
- **AND** it distinguishes medians, dispersion, paired absolute and relative changes, applicable pooled p95 values and their deltas
- **AND** applicable resource measurements, provider wait and execution are distinct and missing values stay unavailable

#### Scenario: Summarize the comparison on the pull request

- **WHEN** a current comparison has complete evidence
- **THEN** one bounded comment identifies both revisions, the pair count per series and links to the run and full evidence
- **AND** an emoji-free table counts stable, improved, regressed and inconclusive timing operations by Core, CLI and VS Code with a timing total and separate memory metric counts
- **AND** each scenario and operation key contributes once across all series, even when other operations in that scenario have different verdicts
- **AND** confirmed regressions, repeated unresolved median slowdowns and confirmed improvements appear first in that order
- **AND** a repeated unresolved slowdown requires an upward median change crossing both filters in each series but failing dispersion or pair agreement checks
- **AND** one collapsed section explains the verdicts and contains other uncertainty and diagnostic deviations, with a reason for every inconclusive result
- **AND** no operation appears twice, omitted rows are disclosed and summary counts remain complete

#### Scenario: Combine measurements for display

- **WHEN** a verified operation has one or two compatible series
- **THEN** its row shows the absolute base and PR medians of session medians with units and the median of the original paired percentage changes
- **AND** it shows each endpoint's nearest-rank p95 from all its raw observations, the signed p95 change and available pair support
- **AND** the legend distinguishes paired changes from changes between displayed medians and identifies p95 as diagnostic
- **AND** memory rows show both medians in MiB and paired memory changes, unavailable values and undefined percentages stay unavailable
- **AND** displayed aggregates never determine verdicts and the artifact preserves each series, its pair and observation counts, support, deltas and decision reasons

#### Scenario: Mixed outcomes in a single scenario

- **WHEN** two series confirm a faster import while another operation in the same scenario remains noisy
- **THEN** the summary counts one improvement and one inconclusive operation and shows the improvement above the details
- **AND** the unresolved operation remains subject to the existing review policy

#### Scenario: Surface a repeated increase below the timing filter

- **WHEN** an otherwise stable operation's paired median rises at least 30% but stays below the minimum time delta, with a slowdown in at least five of the six pairs
- **THEN** the same collapsed section shows both medians with their units, the absolute time difference, relative change and slower pair count separately from ordinary signals
- **AND** this observation cannot change any verdict, trigger confirmation, duplicate a flagged operation or block a PR

#### Scenario: Fail an unsupported comparison

- **WHEN** an endpoint is missing, dependencies are incompatible or a required workload produces incomplete evidence
- **THEN** the report identifies the affected input, any lockfile differences and the reason
- **AND** the required comparison fails without a performance verdict or an approval option

### Requirement: Calibrated merge decision

The final performance check SHALL become required for merge after repeated same-revision calibration and validation of the reporting and approval paths. It MUST evaluate every prerequisite and permit exceptions only for confirmed timing or resource regressions.

#### Scenario: Report comparisons before enforcement

- **WHEN** CI runs in the default reporting mode
- **THEN** a human reviews paired median decisions and independent resource decisions with p95 available for investigation
- **AND** timing and memory classifications including unresolved noise are informational and cannot require approval or trigger a merge decision
- **AND** the minimum absolute and percentage changes filter noise in deltas only, with no fixed latency limits for individual revisions
- **AND** incorrect results, missing or invalid observations and infrastructure failures still fail their jobs
- **AND** performance checks never fail because of the magnitude of an individual revision's time, memory or work counters
- **AND** each paired report shows matching work counts and their signed differences for human review, without inferring significance from a single observation
- **AND** an unavailable base verifier is reported explicitly without a verified verdict

#### Scenario: Establish the decision policy

- **WHEN** a new runner class or comparison policy is introduced
- **THEN** repeated same-revision runs on the standard GitHub-hosted Ubuntu runner demonstrate noise and exercise the report before enforcement
- **AND** failures remain visible while enforcement is pending
- **AND** calibration cannot waive incorrect results, authorize a pull request or replace a full scheduled run

#### Scenario: Resolve stable and noisy measurements

- **WHEN** enforcement is enabled and required checks complete with valid evidence
- **THEN** stable or improved results pass automatically
- **AND** noisy evidence receives at most one independent confirmation from the shared runner
- **AND** persistent uncertainty blocks success with a reason for investigation

#### Scenario: Assess early and request review only when eligible

- **WHEN** measurements finish successfully while other checks are pending
- **THEN** assessment can evaluate the evidence immediately
- **AND** requesting review requires a confirmed regression, successful prerequisites and verified environment protection

#### Scenario: Review a measured trade-off

- **WHEN** enforcement is enabled and a confirmed regression is the only remaining obstacle
- **THEN** a designated maintainer can inspect the changed metrics and approve or reject that exact comparison
- **AND** success requires recorded approval, reviewer identity, a rationale and any supplied follow-up link bound to the pull request, both revisions and the measured run
- **AND** missing, rejected, expired or superseded decisions cannot pass

#### Scenario: Invalidate earlier approval

- **WHEN** the head or base changes or the measurements are rerun
- **THEN** the previous decision cannot authorize the new evidence
- **AND** any new confirmed regression requires a fresh decision

#### Scenario: Preserve non-negotiable failures

- **WHEN** a required prerequisite fails, is cancelled or skipped, or either revision violates correctness or evidence requirements
- **THEN** the final check cannot pass even with an approval or faster measurements
- **AND** an explicitly unnecessary review on a clean comparison does not block success

### Requirement: Reviewable p95 support

The performance review SHALL retain pooled p95 deviations for diagnosis. Tail values and support MUST NOT influence timing classification, repetition, approval eligibility or merge decisions.

#### Scenario: Inspect a large pooled change

- **WHEN** a pooled p95 crosses both noise filters in a series or in the combined display
- **THEN** show the change on the operation's single row, flag any deviation hidden by pooling and retain its per-series values in the artifact
- **AND** a tail-only deviation stays in the collapsed details even for a stable operation
- **AND** support counts pairs whose nearest-rank session p95 moves in the displayed direction, with ties only in the denominator
- **AND** fewer than 20 observations per session on either side leave support unavailable with a reason and do not invalidate otherwise complete evidence

#### Scenario: Verify a reported regression

- **WHEN** the trusted verifier replays a report under the median-only policy
- **THEN** it rejects a tail-only regression claim, forged summaries or missing required samples as invalid evidence without issuing a performance verdict or requesting approval
- **AND** a valid diagnostic change cannot overturn a qualified median verdict or resolve another operation's uncertainty

#### Scenario: Preserve the original comparison policy

- **WHEN** a saved report predates the median-only policy
- **THEN** replay retains its original decision rules and identifies the policy
- **AND** the verifier rejects mixed or unsupported policies and incompatible workloads before aggregating evidence
