# Spec Delta

## ADDED Requirements

### Requirement: Source bounds for folding markup bodies

Core SHALL derive exact source UTF-16 boundaries after the opening delimiter and before the matching closing tag of supported explicit HTML, custom and SVG elements in recognized markup. It SHALL keep folds within their template and use the existing template language and source mapping policy. It MUST NOT infer missing delimiters, include virtual marker text or condition eligibility on diagnostic severity.

#### Scenario: Explicit pairs around expressions

- **WHEN** a recognized template contains nested paired elements, an opening tag with interpolated attributes, a multiline expression, astral text and CRLF
- **THEN** each supported body starts immediately after the source opening tag and ends immediately before its matching source closing tag
- **AND** an independently recognized template inside the expression supplies its own source bounds

#### Scenario: No trustworthy body

- **WHEN** a tag is implicit, unpaired, self-closing, void or dynamic, has an uncertain source boundary or participates in ambiguous recovery
- **THEN** the affected pair supplies no fold
- **AND** an independently valid template in the same file can still supply its folds

#### Scenario: Markup language selection

- **WHEN** a configured HTML tag, an SVG template, an inline SVG region and an unrelated tagged string share a source file
- **THEN** the selected markup can supply exact paired bodies even with diagnostic rules disabled
- **AND** unrelated strings, stylesheets and apparent tags in raw text do not supply markup folds
