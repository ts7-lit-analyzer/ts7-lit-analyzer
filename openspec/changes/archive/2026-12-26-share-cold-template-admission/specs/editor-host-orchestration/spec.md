# Spec Delta

## ADDED Requirements

### Requirement: Host ownership of cold request waiting

Before the first verified result, the editor SHALL use core's lexical hint for position-based startup admission. It SHALL retain the five-second maximum wait, connection, project and document identity checks, first publication, cancellation and save policy. Admission MUST NOT initiate a connection, load dormant models or authorize a result. Warm requests MUST bypass the startup scan and wait.

#### Scenario: Each provider is the first request after restore

- **WHEN** a restored active template receives completion or definition independently before the connection and document association finish
- **THEN** each eligible request can join existing startup work and deliver its own verified result without another editor command
- **AND** the definition targets the verified declaration, unrelated inactive tabs remain unloaded and a subsequent warm request uses current evidence

#### Scenario: Waiting is unsafe or unnecessary

- **WHEN** the position lies in ordinary quoted text or a substitution expression, or the document has deferred save-only changes
- **THEN** the request cannot trigger template analysis or promote deferred work through this check
- **AND** cancellation, edit, closure, replacement or disconnection while waiting prevents a stale response and releases the caller independently of shared work

#### Scenario: No usable SDK arrives

- **WHEN** the SDK remains unavailable after an eligible request joins startup
- **THEN** the host releases the caller at the five-second deadline without returning an answer
- **AND** a later connection or publication cannot revive that request
