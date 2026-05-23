# planmd-spec v1.0

An open syntax standard for structured planning files renderable as kanban boards.

A conforming file is valid GFM. Any markdown renderer shows it as readable content. A planmd-compatible tool additionally renders it as a kanban board.

---

## File structure

```markdown
---
planmd-version: "1.0"
---

# Optional document title

## Phase N: Phase Title
Created: YYYY-MM-DD

| ID | Title | Description | DoD | Status | U | I | Dep | Blocks | Commit |
|----|-------|-------------|-----|--------|---|---|-----|--------|--------|
| N.1 | Short title | What to build | Acceptance criteria | todo | 2 | 3 | | N.2 | |

## Phase N+1: Next Phase Title
...
```

---

## Phase declaration

- A phase begins with a `##` heading matching `## Phase <N>: <Title>` where `N` is a positive integer.
- An optional `Created: YYYY-MM-DD` line may follow the heading.
- Phase color is assigned by `N mod 8` from an 8-slot palette. Stable when phases are added or removed.

---

## Task table

Each phase contains one GFM table. **Column order is not significant** — parsers detect columns by header name (case-insensitive).

| Column | Required | Type | Description |
|--------|----------|------|-------------|
| `ID` | yes | string | Unique task identifier within the file. Recommended format: `N.M`. |
| `Title` | yes | string | Short label. Shown on the kanban card. |
| `Description` | yes | string | What to build. Shown as excerpt on card, full text on expand. |
| `DoD` | yes | string | Definition of Done. Acceptance criteria. Shown on expand only. |
| `Status` | yes | enum | `todo` \| `in-progress` \| `done` \| `archive` |
| `U` | no | int 1–4 | Urgency. 1 = critical, 2 = urgent, 3 = normal, 4 = low. |
| `I` | no | int 1–4 | Importance. 1 = critical, 2 = important, 3 = nice-to-have, 4 = backlog. |
| `Dep` | no | id-list | Comma-separated task IDs this task depends on. |
| `Blocks` | no | id-list | Comma-separated task IDs this task blocks. |
| `Commit` | no | string | Git SHA. Conventionally set when Status is `done`. |

---

## Status → kanban column

| Status | Column |
|--------|--------|
| `todo` | Todo |
| `in-progress` | In Progress |
| `done` | Done |
| `archive` | Archive |

---

## Urgency × Importance matrix

When both `U` and `I` are set, tools may display an Eisenhower 2×2 indicator:

|  | Important (I 1–2) | Not Important (I 3–4) |
|--|-------------------|-----------------------|
| **Urgent (U 1–2)** | Do first | Schedule / delegate |
| **Not Urgent (U 3–4)** | Plan | Drop / backlog |

---

## Validation

Conforming tools SHOULD report the following as errors (blocking):

- Unknown `Status` value
- `U` or `I` value outside 1–4
- `Dep` or `Blocks` references a task `ID` not present in the file
- Circular dependency
- Duplicate task `ID` within the file
- Required column (`ID`, `Title`, `Description`, `DoD`, `Status`) absent from table header

Conforming tools SHOULD report the following as warnings (non-blocking):

- `done` task with no `Commit` value
- `in-progress` task whose `Dep` tasks are not all `done`
- No `planmd-version` in frontmatter
- Phase with no tasks
- `Blocks` field set but not mirrored as `Dep` on the target task

---

## Versioning

The spec version is identified by the `planmd-version` frontmatter key. This document defines version `1.0`.
