# Branch naming

## Format

Branch names follow the same type prefix idea as Conventional Commits:

```text
<type>/<issue-number>-<short-description>
```

When no issue exists, omit the issue number:

```text
<type>/<short-description>
```

The allowed prefixes are exhaustive:

| Prefix     | Primary purpose of the branch                             |
| ---------- | --------------------------------------------------------- |
| `feat`     | Add user-facing functionality.                            |
| `fix`      | Correct a defect.                                         |
| `docs`     | Change documentation or contributor guidance.             |
| `refactor` | Restructure code without changing behavior.               |
| `chore`    | Perform routine maintenance outside the other categories. |
| `release`  | Prepare and publish a release.                            |

## Requirements

- Use lowercase English words in `kebab-case` for the description.
- Include the issue number without `#` whenever an issue exists.
- Always include a concise description that identifies the intended change. An issue number alone does not describe it.
- Choose the prefix from the primary purpose of the branch. Each branch needs one clear purpose.
- Do not invent aliases or additional prefixes such as `feature`, `bugfix`, `wip` or `experiment`.

Valid examples:

```text
feat/10-registration-imports
fix/11-referenced-project-sources
docs/33-export-module-declarations
docs/branch-naming
chore/update-tooling
release/1-0-0-alpha
```

Invalid examples include `feat/10`, `feature/registration-imports`, `perf/reduce-latency`, `docs/Branch_Naming` and `wip`.
