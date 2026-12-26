# Spec Delta

## ADDED Requirements

### Requirement: Bounded embedded file layer

An embedded project owner MAY read a private file layer of its captured final program inside the current lease. It SHALL serialize layer access, keep at most one live child for the project and limit its lifetime to the base and outstanding readers. Layer operations SHALL use the native project and checker of the layer only. They MUST NOT create public references, alter standalone discovery or assign domain meaning to the file text.

#### Scenario: Exact reuse and replacement

- **WHEN** a concurrent or later request specifies the same changed file texts on the same base and project
- **THEN** the existing layer can serve both requests without another native update
- **AND** a different set, different content or replacement base requires retiring the previous layer before deriving a new one directly from the current base

#### Scenario: Lease expiry and release

- **WHEN** a layer reader exits, fails, is cancelled or loses its base
- **THEN** its access expires and no invalid layer is cached
- **AND** replacing the base retires its layer even with unbounded snapshot history, waiting for an active layer reader before releasing the child and releasing the parent only after child cleanup

#### Scenario: Missing child or wrong project

- **WHEN** a native update returns the parent unchanged, fails, or does not yield the requested native project
- **THEN** no parent is disposed as a child and no operation receives an unverified program
- **AND** a distinct unusable child is released exactly once, without affecting independent owners
