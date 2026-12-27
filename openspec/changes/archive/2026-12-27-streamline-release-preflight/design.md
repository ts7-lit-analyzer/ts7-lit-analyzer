## Context

A single measurement gives no relative verdict. The functional queues already exercise a clean consumer and the installed VSIX. The npm packages currently ship everything in the build output.

## Decisions

Keep the existing static checks, functional queues and digest verification. Remove the release measurement and report steps. Use package file lists and check the archive against the production sources to catch stale or missing output. Keep local debugging maps separate from distribution. Preserve every library declaration and the CLI root declaration because these packages expose typed entry points.

## Risks

Published stack traces point to JavaScript. Keep maps available in local builds for debugging. A new asset type or a new CLI export requires an explicit packaging change. Finish or cancel an earlier release before merging changes to workflow files.
