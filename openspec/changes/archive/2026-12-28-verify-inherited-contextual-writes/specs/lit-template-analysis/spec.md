## ADDED Requirements

### Requirement: Independent proof of an inherited contextual target

Core SHALL verify the concrete receiver and the single effective annotated class field or setter independently in the base and projected programs. Each declaration MUST match its own source file, expected text and mapped UTF-16 span. Within each program the write type MUST match the checker's effective target. A failed proof SHALL retain the ordinary mismatch.

#### Scenario: Separate projected declarations

- **WHEN** preceding literal projections shift a component and its inherited member by different amounts in two files
- **THEN** each range uses only the projection of its own file and both valid writes can recover in the same request layer
- **AND** an unprojected declaration file retains its original coordinates

#### Scenario: Effective member changes

- **WHEN** an edit narrows an inherited field or replaces it with a narrower override
- **THEN** eager and lazy diagnostics match fresh analysis of the current assignment and cannot reuse approval from the previous declaration
- **AND** a different file, text, span or ambiguous declaration at either proof point cannot establish identity

#### Scenario: Unsupported owners

- **WHEN** the concrete receiver or declaring class has type parameters, or the effective member lacks an explicit write annotation
- **THEN** inheritance does not enable contextual recovery for an ordinary mismatch

#### Scenario: Competing declarations

- **WHEN** a constructor intersection exposes an inherited field and a structural signature of the same name, even with identical types, or only a structural signature
- **THEN** contextual checking cannot clear an ordinary mismatch and unavailable evidence remains unavailable
- **AND** a getter paired with the unique setter in the declaring class is permitted
