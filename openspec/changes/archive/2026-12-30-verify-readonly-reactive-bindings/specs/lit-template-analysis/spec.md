# Spec Delta

## ADDED Requirements

### Requirement: Accessor visibility in property completion

Core SHALL use public instance member evidence for writable property suggestions independently of attribute metadata or internal state configuration.

#### Scenario: Public property suggestions and independent names

- **WHEN** a component has a protected state getter, a private reactive accessor, a getter with a private setter and a writable field
- **THEN** both property completion APIs exclude inaccessible and readonly members, preserve the writable field and do not lose an independently proven attribute name
- **AND** a visibility diagnostic retains its own declaration location
