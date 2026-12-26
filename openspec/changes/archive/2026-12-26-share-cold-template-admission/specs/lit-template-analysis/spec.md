# Spec Delta

## ADDED Requirements

### Requirement: Synchronous template position hint

Core SHALL expose a synchronous lexical hint for a potential template text position using only source text and a UTF-16 offset. The query MUST NOT acquire a compiler, open a project, perform RPCs or resolve tag identity. A positive answer permits waiting for independent evidence and MUST NOT provide a feature or authorize analysis.

#### Scenario: An unfinished or nested template is open

- **WHEN** a caller queries literal text including an unfinished literal, nested template or resumed outer text after a substitution containing braces
- **THEN** the hint admits positions inside that text, including the end of unfinished input and positions following a surrogate pair
- **AND** it distinguishes substitution code, the opening delimiter and the position after a closed literal from the literal text

#### Scenario: Ordinary source text or an unverified tag

- **WHEN** a caller queries ordinary TypeScript code, comments or quoted strings containing backticks, or an offset outside the source
- **THEN** the hint declines these positions
- **AND** template-like text under an unrelated tag may pass the lexical check but still requires canonical evidence before use
