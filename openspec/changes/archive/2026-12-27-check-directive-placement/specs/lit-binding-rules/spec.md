## MODIFIED Requirements

### Requirement: Lit values and directive placement

Canonical Lit values SHALL be identified by declaration provenance across imports, aliases, re-exports, constraints and unions. The core SHALL apply part-specific outcomes without executing directives. Only a proven placement violation of an actual directive SHALL yield `no-invalid-directive-binding`. Ordinary incompatible element values SHALL yield `no-incompatible-type-binding`. Unknown results SHALL remain incomplete even for a directive with a familiar name.

#### Scenario: Sentinel outcomes by part

- **WHEN** canonical `noChange` is the only expression of a part
- **THEN** no new write or listener is checked, and in a mixed value a retained segment is never invented
- **AND** `nothing` clears child content, removes an ordinary or boolean attribute, removes a listener and writes `undefined` for a property
- **AND** the property write fails exactly when the current checker rejects `undefined`, including under the project's nullability settings

#### Scenario: Known alternatives survive a sentinel

- **WHEN** a numeric property receives `number | typeof noChange` or `string | typeof noChange`
- **THEN** the first is accepted and the second produces one incompatible write
- **AND** adding an opaque directive branch retains its own incomplete evidence without hiding a proven bad alternative or comparing the wrapper itself

#### Scenario: Attribute directives

- **WHEN** canonical `classMap` and `styleMap` are the sole interpolation of their respective ordinary `class` and `style` attributes, including allowed static text
- **THEN** placement succeeds, while a wrong name, property modifier or additional interpolation fails
- **AND** `live` accepts only a single expression in an attribute, property or boolean part and passes its value through the corresponding binding check

#### Scenario: Conditional and child directives

- **WHEN** `ifDefined` wraps a nullable attribute value
- **THEN** nullish alternatives follow `nothing` and present values remain checkable
- **AND** outside an attribute the same helper follows the pinned Lit return semantics
- **AND** canonical `repeat` and `unsafeHTML` in child position pass placement but the same directives in an attribute fail

#### Scenario: Element and user directives

- **WHEN** an element position contains canonical `ref`, a plain number or an opaque user directive
- **THEN** `ref` is valid, the number produces only `no-incompatible-type-binding` on the expression and the opaque directive reports incomplete behavior
- **AND** a user directive with a provable effective result is checked against its receiving part, while unknown updates, cycles and unmodeled built-ins never imply compatibility

#### Scenario: Independent overrides for element values and directive placement

- **WHEN** one element position contains `${42}` and another contains a canonical child-only `${repeat(items, renderItem)}`
- **THEN** with both checks enabled the number gets only `no-incompatible-type-binding` and the misplaced directive gets only `no-invalid-directive-binding`
- **AND** disabling the type rule leaves only the directive finding, while disabling the directive rule instead leaves only the number finding
- **AND** disabling both yields neither finding

#### Scenario: Valid placement with an incompatible value

- **WHEN** an input's string property receives `.value=${live(42)}` through canonical `live` in a single expression
- **THEN** the incompatible number yields only `no-incompatible-type-binding` even if the directive rule is off
- **AND** disabling the type rule leaves no placement finding

#### Scenario: Content semantics

- **WHEN** child positions contain text, a number, a template result, an iterable of renderable values, null or a DOM node
- **THEN** these values are supported without a blanket unsupported-child issue
- **AND** a proven element-only directive in content fails placement and a value with uncertain rendering is incomplete
- **AND** markup inside style regions never receives HTML child rules

#### Scenario: Call signatures belong to TypeScript

- **WHEN** a template contains a correctly placed `ref()`, `repeat([1])`, `live("a", "b")` or `unsafeHTML(42)`
- **THEN** the analyzer MUST NOT report a call signature, argument count or argument type error
- **AND** an independently proven placement error remains reportable regardless of argument types

#### Scenario: Exported directives through namespaces

- **WHEN** a module re-exports a Lit directive namespace and the consumer uses it through a second namespace, or calls a definite Lit export with optional call syntax
- **THEN** the placement and receiving-part checks preserve their original ranges and rule overrides
- **AND** an object borrowing the same namespace type and a copied declaration without package evidence cannot trigger built-in placement

#### Scenario: Cache requires a child

- **WHEN** canonical `cache` is used in an attribute, property or element position
- **THEN** the placement rule reports the original binding even through an import alias
- **AND** disabling it yields no substitute finding for the same placement
- **AND** `asyncReplace` in an attribute and unrelated functions named `cache` do not violate this restriction

### Requirement: Child helper evidence preserves rule ownership

Core SHALL apply existing child renderability, directive placement and incompatible-value checks to proven child outcomes of built-in rendering helpers. It SHALL preserve the original part's UTF-16 range and keep independent findings and uncertain alternatives visible. Resolving a helper MUST NOT turn an unproven placement or an opaque value into a type violation.

#### Scenario: Helper results and independent errors

- **WHEN** the four renderable examples appear beside a valid array and an incompatible numeric write to an input's string property
- **THEN** the property retains one `no-incompatible-type-binding` on its original name and the supported children contribute no issue
- **AND** disabling the type rule leaves no substitute diagnostic

#### Scenario: Nested evidence preserves precedence

- **WHEN** a verified helper passes an element-only directive into a child or a separate binding receives an incompatible value
- **THEN** the responsible rule owns its finding on the original child or binding range, with placement taking precedence for the same invalid directive
- **AND** disabling the responsible rule cannot relabel its error, and an independent uncertain alternative cannot erase a proven failure
- **AND** a nested directive argument rejected by TypeScript alone does not produce a Lit diagnostic

#### Scenario: A changed helper input loses then recovers evidence

- **WHEN** the original direct calls are checked and a callback, wrapped value or fulfillment changes from a proven child to an unknown value and back
- **THEN** the current coverage appears and clears on the correct original range in the editor and analyzer
- **AND** for equivalent saved files the CLI reports the same coverage count and applies the configured incomplete exit policy
