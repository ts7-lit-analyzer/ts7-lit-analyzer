# Spec Delta

## ADDED Requirements

### Requirement: Rename a verified custom element in VS Code

The extension SHALL make a verified local tag rename available through Rename Symbol in a supported, synchronized project. It SHALL return a single text-only workspace edit for the complete current plan. It MUST guard the requesting document, every affected input and the owning connection through delivery, refuse unauthorized paths and preserve unrelated native TypeScript operations.

#### Scenario: Rename and undo in the editor

- **WHEN** the user renames a tag from a supported Lit element, registration or verified map key in an open, supported implementation source
- **THEN** the editor selects only the name and receives one edit containing the registration, matching global type-map keys and full set of supported opening and closing usages
- **AND** applying the batch updates open and closed files, preserves unrelated unsaved content, permits one undo and gives matching current navigation and diagnostics after each eligible analysis

#### Scenario: A rename cannot be completed

- **WHEN** a claimed Lit rename has an invalid replacement, a stale, missing, read-only or unauthorized participant, a cancelled request or otherwise incomplete evidence
- **THEN** the extension cannot publish a partial workspace edit, write to disk or silently fall back to a subset of its claimed edits
- **AND** a later independent request can succeed after recovery

#### Scenario: A declaration-only augmentation contributes a target

- **WHEN** an authored local declaration file contains a matching global tag-map key and the rename starts in a supported implementation source
- **THEN** the complete batch includes the exact key without admitting the declaration file for editor analysis
- **AND** requests originating in a declaration file, or on an unrelated key of a local interface, remain outside the Lit provider

#### Scenario: Other symbols remain available

- **WHEN** a user renames an ordinary TypeScript symbol or requests a rename on an unsupported markup property or attribute
- **THEN** native symbol rename remains available with its original locations and the Lit provider contributes no general member rename
- **AND** no extra provider rewrites unrelated strings, declarations or expressions
