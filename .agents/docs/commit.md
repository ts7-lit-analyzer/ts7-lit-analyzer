# Commit requirements

## Authorization and scope

- Do not commit, push, publish, or change external services unless requested.
- Preserve unrelated work and keep each commit focused on the requested change.

## Worktrees

- Keep all linked worktrees inside the primary checkout's `.worktrees/` directory. External directories and symlinks are prohibited.
- Follow the [branch naming rules](./branch-naming.md) when creating a branch.
- Use a dedicated branch and worktree for each isolated task.
- Preserve unrelated changes and uncommitted work.
- Remove a worktree only after its changes have been safely transferred or the user has explicitly authorized discarding them.

## Conventional Commits

Every commit message must follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):

```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

- Use a lowercase type such as `feat`, `fix`, `build`, `chore`, `ci`, `docs`, `refactor`, `perf`, `style`, or `test`.
- Use a concise imperative description without a trailing period.
- Add a scope when it clarifies the affected package or subsystem.
- Use `feat` for new functionality and `fix` for bug fixes. Use the type that describes the primary change.
- Explain motivation, behavior changes, and relevant issue links in the body when the subject is insufficient.
- Mark breaking changes with `!` after the type or scope and include a `BREAKING CHANGE:` footer describing the change.
- Keep each commit focused on one logical change. Do not mix unrelated cleanup with features or fixes.

Examples:

```text
feat(analyzer): diagnose incompatible property bindings
fix(cli): report incomplete analysis with a nonzero exit code
docs: document Oxlint differences from Lit ESLint
```
