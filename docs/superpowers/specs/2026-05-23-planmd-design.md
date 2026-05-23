# planmd — Design Spec v1.0

**Date**: 2026-05-23  
**Status**: Approved  
**Repo**: new standalone public repo (`planmd`)

---

## Problem

`Plans.md` files are the primary planning artifact for AI-assisted development workflows. In raw markdown they are readable by machines but hard for humans to scan — no status overview, no phase grouping by color, no way to quickly filter by urgency or see what's blocked.

This spec defines a syntax standard and a render engine that solves this without sacrificing machine readability.

---

## Goals

- **Syntax standard** (`planmd-spec v1.0`): a constrained subset of GFM that any tool can implement
- **Render engine**: a CLI (`planmd`) that converts a `.planmd` / `.md` file into a self-contained kanban HTML page
- **Open**: the spec is the primary artifact; the renderer is the reference implementation

---

## Syntax Spec (planmd-spec v1.0)

### File structure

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

### Phase declaration

- `## Phase N: Title` — opens a new phase. `N` is an integer used to infer phase order and assign a stable color slot.
- Optional `Created: YYYY-MM-DD` line below the heading.
- The phase color is assigned by `N mod 8` — the phase number itself, not encounter order. This means colors are stable even when phases are added or removed from the file.

### Task table

Each phase contains one GFM table. Column positions are **order-independent** — the parser detects columns by header name. All column names are case-insensitive.

| Column | Required | Values |
|--------|----------|--------|
| `ID` | yes | String, e.g. `11.3`. Must be unique within the file. |
| `Title` | yes | Short label shown on the card. |
| `Description` | yes | What to build. Shown as excerpt on card, full text in modal. |
| `DoD` | yes | Definition of Done. Shown in modal only. |
| `Status` | yes | `todo` \| `in-progress` \| `done` \| `archive` |
| `U` | no | Urgency: integer 1–4 (1 = critical, 2 = urgent, 3 = normal, 4 = low) |
| `I` | no | Importance: integer 1–4 (1 = critical, 2 = important, 3 = nice-to-have, 4 = backlog) |
| `Dep` | no | Comma-separated task IDs this task depends on. Empty cell = none. |
| `Blocks` | no | Comma-separated task IDs this task blocks. Empty cell = none. |
| `Commit` | no | Git SHA for completed tasks. |

### Status → kanban column mapping

| Status | Column |
|--------|--------|
| `todo` | Todo |
| `in-progress` | In Progress |
| `done` | Done |
| `archive` | Archive |

### Urgency × Importance matrix

Cards with both `U` and `I` set display a 2×2 Eisenhower indicator:

```
          Important    Not Important
Urgent    [U1/I1-2]    [U1/I3-4]
Not Urgent [U2-4/I1-2]  [U2-4/I3-4]
```

### Frontmatter

Optional YAML frontmatter at the top of the file:

```yaml
---
planmd-version: "1.0"
---
```

Missing frontmatter is a warning, not an error.

---

## Data Model

```typescript
interface PlanDocument {
  version?: string       // from planmd-version frontmatter
  title?: string         // from # heading
  phases: Phase[]
}

interface Phase {
  id: number             // parsed from "Phase N:" or encounter order
  title: string
  created?: string       // ISO date string
  color: string          // hex, assigned by Phase.id mod 8
  tasks: Task[]
}

interface Task {
  id: string             // "11.3"
  title: string
  description: string
  dod: string
  status: 'todo' | 'in-progress' | 'done' | 'archive'
  urgency?: 1 | 2 | 3 | 4
  importance?: 1 | 2 | 3 | 4
  dep: string[]
  blocks: string[]
  commit?: string
  phaseId: number        // back-reference to Phase.id
}
```

`PlanDocument` is the public interface. Tools that implement the spec produce or consume this shape.

---

## Architecture

```
Plans.md → Parser → PlanDocument → Validator → Renderer → plans.html
```

Four modules, one data flow:

### parser.ts

Line-by-line state machine:

```
ROOT  → sees "## Phase N:"  → PHASE
PHASE → sees "| ID |" row   → TABLE (detect column positions by name)
TABLE → sees data row        → emit Task
TABLE → sees blank line      → PHASE
PHASE → sees next "##"       → PHASE
```

Column positions are detected from the header row by name match. Column order in the source file does not matter.

### validator.ts

Runs over `PlanDocument` after parsing. Returns `{ errors, warnings }`.

**Errors** (block build, exit 1):

| Check | Message |
|-------|---------|
| Unknown status value | `Status "wip" is not valid — use todo\|in-progress\|done\|archive` |
| U or I outside 1–4 | `U value "5" must be 1–4` |
| Dep/Blocks references missing task ID | `Dep references unknown task ID "11.99"` |
| Circular dependency | `Circular dependency: 11.1 → 11.3 → 11.1` |
| Duplicate task ID | `Duplicate task ID "11.2" in Phase 11` |
| Required column missing | `Phase 11 table missing required column "Status"` — applies to all 5 required columns: `ID`, `Title`, `Description`, `DoD`, `Status` |

**Warnings** (print but allow build, exit 0):

| Check | Message |
|-------|---------|
| Done task without commit SHA | `Done task has no Commit SHA` |
| In-progress task with incomplete deps | `Task is in-progress but dep "11.2" is not done` |
| No planmd-version frontmatter | `No planmd-version in frontmatter` |
| Phase with no tasks | `Phase 10 has no tasks` |
| Asymmetric dep/blocks graph | `11.3 blocks 11.4 but 11.4 does not list 11.3 as Dep` |

### renderer.ts

Takes a `PlanDocument`, returns a single HTML string with all CSS and JS inlined. No external dependencies. The renderer only runs if the validator returns zero errors.

The embedded JS handles:
- Filter bar (by phase, status, urgency, importance)
- Card click → modal showing full Description and DoD
- Eisenhower matrix overlay toggle
- Phase color palette (8 slots, assigned by `Phase.id mod 8`)

All task data is embedded as a JSON blob in a `<script>` tag. The output file is fully static.

### cli.ts

```bash
# Build — parse, validate, render
planmd build [input]           # default input: Plans.md
planmd build [input] -o out.html

# Validate only — no output written
planmd validate [input]
```

Exit codes: `0` = success (warnings OK), `1` = one or more errors.

---

## CLI Output Format

```
$ planmd build Plans.md

ERROR  11.3  Dep references unknown task ID "11.99"
ERROR  10.2  Status "wip" is not valid — use todo|in-progress|done|archive
WARN   9.4   Done task has no Commit SHA
WARN   -     No planmd-version in frontmatter

Build failed — 2 errors, 2 warnings.

$ planmd build Plans.md   # after fixing errors

WARN   9.4   Done task has no Commit SHA
Built plans.html — 3 phases, 28 tasks (2 warnings)
```

---

## Rendered View — Card Design

**Card (preview):**
- `ID` — monospace, muted
- `Title` — bold
- `Description` — 2-line truncated excerpt
- Urgency + Importance badges (omitted if not set)
- 2×2 Eisenhower matrix indicator
- Dep chip (`↳ N.M`)
- Commit SHA chip on done cards

**Modal (on click):**
- `ID` — small monospace header
- `Title` — large bold
- Badges + Phase label
- Dep / Blocks chips
- Full Description
- DoD in a highlighted box

---

## Repo Layout

```
planmd/
  src/
    parser.ts      # string → PlanDocument
    validator.ts   # PlanDocument → { errors, warnings }
    renderer.ts    # PlanDocument → HTML string
    types.ts       # shared interfaces
    cli.ts         # thin entry point
  spec/
    planmd-spec-v1.md   # the open standard (canonical)
  tests/
    parser.test.ts
    validator.test.ts
    renderer.test.ts
  package.json
  README.md
```

---

## Migration from current Plans.md

The current `Plans.md` uses: `| Task | Description | DoD | Depends | Status |`

Migration steps:
1. Rename `Task` → `ID`, `Depends` → `Dep`
2. Add empty `Title`, `U`, `I`, `Blocks`, `Commit` columns
3. Normalize status values: `cc:done [sha]` → `done`, move SHA to `Commit` column
4. Add `planmd-version: "1.0"` frontmatter

Most of this is a mechanical find-and-replace pass.

---

## Non-Goals

- Watch mode / dev server (static output only in v1)
- Editable UI (readonly view only)
- Auth or sharing infrastructure
- VSCode / Zed plugin (future — builds on this spec)
