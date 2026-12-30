# Spec Delta

## MODIFIED Requirements

### Requirement: External source synchronization on server refresh

The core SHALL check host-supplied external input expectations on the same canonical program used for discovery and queries. A mismatch or missing required proof SHALL prevent successor commit and remain distinguishable from connection failure. The server SHALL retain ownership of its buffers.

#### Scenario: A changed dependency reaches the server late

- **WHEN** an external input has new text but the first candidate still has its old text despite matching consumer versions
- **THEN** the candidate is released without publication and the previous committed state is unchanged
- **AND** a later matching candidate can commit using the complete current set of tracked and external expectations

#### Scenario: A former contributor is removed

- **WHEN** the caller reports deletion of a contributing source and an older candidate still includes the deleted source
- **THEN** the candidate cannot satisfy the deletion expectation
- **AND** a synchronized candidate can reflect its verified absence or a newly resolved replacement without requiring the deleted source to remain a member

#### Scenario: Membership changes legitimately

- **WHEN** a configuration change removes a former input or resolution moves to a different source
- **THEN** the current configuration, membership and resolution determine which sources must match
- **AND** the absence of an unrelated file does not prevent acceptance and an unexplained missing required contributor cannot pass validation

#### Scenario: The source disappears before its membership is updated

- **WHEN** the host requires a file to be absent and the candidate no longer supplies its text but its configured roots or program source list still contain the path under that program's file identity rules
- **THEN** core rejects the candidate with the existing source synchronization error before discovery and preserves the last committed state
- **AND** ordinary bounded retries can acquire a candidate where both lists and the program agree on the removal without opening, reconstructing or writing the deleted source

#### Scenario: Membership converges or a different input is removed

- **WHEN** the candidate no longer names or supplies any of the paths required to be absent
- **THEN** deletion alone does not block the successor, including a replacement with a distinct path
- **AND** the existing checks for required text, cancellation, project identity and unresolved evidence still apply without another membership request or configuration parse for deletions
