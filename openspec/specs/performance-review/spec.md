# performance-review Specification

## Purpose

Give maintainers comparable evidence about performance changes and require an explicit decision before accepting a measured regression.

## Requirements

### Requirement: Performance coverage by trigger

Each pull request selected for full checks SHALL verify observation integrity and compare representative end-to-end workloads plus the shared affected selection. Nightly scheduling SHALL run the full performance suite, stress cases and sustained memory checks for an unverified default-branch revision. Maintainers MUST be able to request the same full run manually. Automated checks MUST exclude historical legacy comparisons.

#### Scenario: Select a pull request workload

- **WHEN** the trusted scope requires full checks
- **THEN** the selection includes full reference applications, saved changes through both hosts and a large workload even if the affected selection is empty
- **AND** shared changes include downstream hosts, unknown impact widens coverage and overlapping selections run once
- **AND** the report explains each selection and omission

#### Scenario: Account for deliberate omissions

- **WHEN** the current base policy selects documentation or OpenSpec checks alone
- **THEN** scope and Static must succeed and the enforced final decision checks their results for the current revision and attempt
- **AND** both functional queues, measurements, assessment, preflight and review must be skipped without a performance verdict or approval

#### Scenario: Avoid repeating a successful full run

- **WHEN** the most recent full attempt on the default branch succeeded on the current SHA
- **THEN** a nightly trigger skips expensive measurements and reports the matching successful run
- **AND** a previous skip, PR check or same-revision calibration cannot establish that success

#### Scenario: Check new or unsuccessfully verified work overnight

- **WHEN** the SHA changed, no prior attempt can be verified or the latest full attempt failed, was cancelled or was incomplete
- **THEN** the nightly run checks that exact revision with the full performance suite, stress and sustained memory workloads
- **AND** an earlier passing attempt cannot hide a later unsuccessful attempt on the same SHA

#### Scenario: Request a full run manually

- **WHEN** a maintainer requests a full run on the default branch
- **THEN** the same complete checks run even if a previous attempt succeeded on this SHA
- **AND** overlapping full runs are serialized and a manual calibration remains separate

#### Scenario: Check cumulative drift

- **WHEN** a scheduled or manually requested full run executes
- **THEN** it verifies the current suite independently of any historical baseline
- **AND** a comparable previous published revision supplies an additional drift comparison when available
- **AND** an absent or incompatible optional baseline has a visible reason and yields no speed claim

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

### Requirement: Deterministic evidence of selective discovery work

Regression checks SHALL compare incremental and fresh results and independently verify the work performed on unaffected inputs. Checks MUST cover validation, publication and the first subsequent enrichment or feature query. A timing improvement or retained index alone SHALL NOT establish selective reuse.

#### Scenario: Only unrelated inputs grow

- **WHEN** a fixed independent import is applied to warmed fixtures with 10, 500 and 1,000 unrelated components under equivalent continuous observation
- **THEN** two previously enriched control records retain identity and no unaffected implementation is reparsed, registration rescanned, class recollected or inherited documentation resolved again
- **AND** unrelated source and metadata queries, artifact checks and framework visits stay within the same explicit work bounds at every size
- **AND** membership enumeration, graph bookkeeping and native compiler work are reported separately from per-file discovery work

#### Scenario: Broad work uses a selective update path

- **WHEN** an update visits every registration through a patch or validates every source while retaining the index
- **THEN** the work report counts the actual visited inputs once per pass regardless of the path taken
- **AND** a controlled regression on an independent edit fails the work assertions even if the benchmark timings pass

#### Scenario: A real editor accepts a registration edit

- **WHEN** a real Extension Development Host applies a registration import immediately followed by a closing delimiter and repeats with an idle barrier
- **THEN** evidence separates the combined action, isolated import, first dependent query and settled delimiter, including component reuse and work by package
- **AND** the resulting text, diagnostics and eligible navigation targets agree with the corresponding fresh state

#### Scenario: A comparison baseline still rebuilds

- **WHEN** a paired comparison includes a base revision that performs excess work but returns correct results
- **THEN** comparable measurements retain the base observations and evaluate the new deterministic work limits separately on the candidate
- **AND** a missing counter cannot count as zero and an intentional broad reconciliation identifies the evidence that prevented reuse
