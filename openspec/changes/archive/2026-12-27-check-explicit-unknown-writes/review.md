# Review

The specification review requested explicit examples for a named field and a destructured field from a typed record. The scenarios now cover both, distinguish a container alias from an alias of unknown itself and preserve the incomplete outcome of an unknown argument to a directive.

Implementation review found a missed annotated binding pattern and an imported reference. Both failed in eager and lazy regression tests before the fix. The final implementation resolves the imported value through the captured checker and requires matching field evidence on an explicit pattern annotation and its initializer. The new tests passed and follow-up review found no remaining blocker.

The built CLI tests verify the standalone property and child cases under both rule profiles and both incomplete exit policies. Core tests cover rule levels, setters, narrowing, error types, directive placement and snapshot replacement. The proof deliberately excludes indirect copies, defaults and arbitrary helper results. Editor diagnostics use the same core rule.
