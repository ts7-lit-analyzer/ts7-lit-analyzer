# Spec Delta

## ADDED Requirements

### Requirement: Pass-local verification for sibling installed files

During a single synchronous validation pass over previously observed ordinary installed files, discovery SHALL share repeated directory verification for supported, previously trusted exact canonical disk paths within their package boundary and without host access callbacks. Every file still needs its own current revision and access decision. A directory result MUST NOT authorize reuse across an asynchronous gap, separate validation passes or sessions.

#### Scenario: An edit with unchanged installed siblings

- **WHEN** an owned session updates a template or verifies installed metadata for multiple eligible files under the same package directories
- **THEN** its validation avoids repeating full canonical path resolution for every ordinary sibling
- **AND** unchanged inputs preserve existing resolution, registration and implementation reuse without transferring or parsing additional sources

#### Scenario: Adjacent checks before lazy publication

- **WHEN** a lazy update is ready to verify retained metadata and installed declarations together without an intervening operation
- **THEN** it may validate those siblings in a single synchronous pass, preserving the independent outcome of each check
- **AND** changed metadata still invalidates affected records, and changed declarations or failed closing verification prevent publication
- **AND** earlier validation, intervening result construction and callbacks cannot supply a directory proof to this pass

#### Scenario: Redirected or unavailable evidence

- **WHEN** a file or directory becomes a link, a root is redirected, access changes, a file is replaced, deleted, restored or becomes unreadable, or a disk observation cannot be verified
- **THEN** the ordinary trust, access, canonical identity, revision and uncertainty rules still apply
- **AND** an identical body, size or timestamp alone cannot authorize reuse, and no content from an unverified target can become metadata

#### Scenario: A directory is redirected while siblings are being checked

- **WHEN** a checked directory or ancestor is replaced by a link to the original files while a synchronous validation batch is in progress and the redirect remains through its closing check
- **THEN** a closing directory verification or equivalent proof must detect the changed physical route even if the leaf inode and contents did not change
- **AND** failure cannot publish stale results or replace valid observations, and a retry can succeed after restoration

#### Scenario: Independent observations

- **WHEN** a changed installation, host access callback or overlay affects an update, including during preparation or after a cancelled attempt
- **THEN** no shared directory result bypasses the relevant access decision or revision recheck
- **AND** new reads, identity-only checks, negative observations, overlays, saved manifest stamps and unsupported paths retain their existing inspection behavior
- **AND** eager and lazy results agree with fresh analyses and a supplied program remains under its owner's authority
