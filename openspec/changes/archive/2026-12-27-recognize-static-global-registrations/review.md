# Review

The specification review identified an existing literal-only range contract for generic registration errors. The revised scenario preserves literal highlighting and marks an identifier at its use in the registration call.

Implementation review found two regressions. A compatible redeclaration of a DOM global could remove its platform identity. An unresolved constructor could borrow a different call's class for the same tag. The implementation retains the DOM declaration as evidence and matches each registration against its owner's file and exact range. Both cases have regression coverage and passed follow-up review.

The built CLI tests cover rule defaults, both profiles, missing and present map entries and exact locations. Discovery tests compare edited and fresh views. Computed names and general constant evaluation remain outside the supported forms.
