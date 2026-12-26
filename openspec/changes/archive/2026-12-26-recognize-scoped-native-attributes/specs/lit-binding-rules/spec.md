# Spec Delta

## ADDED Requirements

### Requirement: Scoped native attribute recognition

For a resolved HTML receiver, core SHALL recognize applicable tag-specific and global built-in HTML attributes consistently in diagnostics, coverage, completion and hover. Recognition MUST respect HTML attribute casing, keep JavaScript property spelling case-sensitive and distinguish name evidence from conversion and write evidence.

#### Scenario: Native text attributes and a typo

- **WHEN** a caller binds strings to `time[datetime]`, `img[srcset]`, `img[src]` and `time[datetim]` in eager or lazy discovery
- **THEN** only the typo leaves `unknown-template-member` coverage under default and strict profiles
- **AND** the standard strict profile warns on the original `datetim` name and the standard default profile is silent
- **AND** an explicit unknown-attribute rule override enables or suppresses the warning independently of the profile
- **AND** completion and hover offer the documented valid names independently of that rule and provide no matching attribute for the typo

#### Scenario: Attribute versus reflected property

- **WHEN** a time element uses `DATETIME` or `dateTime` as an attribute and uses `.dateTime` or `.datetime` as a property
- **THEN** both attributes use the same text conversion and only the correctly cased reflected property is present in the standard DOM
- **AND** attribute recognition cannot make a property-only DOM name a valid attribute or turn a text attribute into a Boolean presence target

#### Scenario: Receiver and evidence limits

- **WHEN** a name is local to another tag, a component has its own attribute mapping, or HTML and SVG spellings overlap
- **THEN** a name local to another tag supplies no evidence, independent global attributes remain valid, component evidence takes precedence and HTML data does not enter SVG
- **AND** a missing platform receiver remains incomplete where required, while session-local HTML data stays scoped and cannot create checker types
