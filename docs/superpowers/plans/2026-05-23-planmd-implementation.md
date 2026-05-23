# planmd Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a TypeScript CLI that parses Plans.md files into a self-contained kanban HTML page.

**Architecture:** `parse(string) → PlanDocument → validate(doc) → ValidationResult → render(doc) → HTML`. Each function is a pure transform; `cli.ts` wires them together and handles I/O. Types live in `types.ts` (already complete).

**Tech Stack:** TypeScript 5.4, Node 18+, Vitest 1.x, no runtime dependencies.

---

### Task 1: Implement parser

**Goal:** `src/parser.ts` converts a raw Plans.md string into a `PlanDocument`.

**Files:**
- Create: `src/parser.ts`
- Create: `tests/parser.test.ts`

**Acceptance Criteria:**
- [ ] Parses `planmd-version` from YAML frontmatter
- [ ] Parses `# Title` as document title
- [ ] Parses `## Phase N: Title` and `Created: YYYY-MM-DD`
- [ ] Detects table columns by header name, case-insensitive, any order
- [ ] Parses all 10 task fields correctly
- [ ] Assigns `color = 'phase-${id % 8}'`
- [ ] Handles multi-phase files
- [ ] All tests in `tests/parser.test.ts` pass

**Verify:** `pnpm test tests/parser.test.ts` → all tests green

**Steps:**

- [ ] **Step 1: Write the failing tests**

Create `tests/parser.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { parse } from '../src/parser.js'

const FIXTURE = `---
planmd-version: "1.0"
---

# My Plans

## Phase 1: Core
Created: 2026-01-15

| ID  | Title  | Description | DoD  | Status      | U | I | Dep | Blocks | Commit  |
|-----|--------|-------------|------|-------------|---|---|-----|--------|---------|
| 1.1 | Task A | Build A     | A ok | done        | 1 | 2 |     | 1.2    | abc1234 |
| 1.2 | Task B | Build B     | B ok | in-progress | 2 | 3 | 1.1 |        |         |

## Phase 2: Next
Created: 2026-02-01

| ID  | Title  | Description | DoD  | Status |
|-----|--------|-------------|------|--------|
| 2.1 | Task C | Build C     | C ok | todo   |
`

describe('parse', () => {
  it('parses frontmatter version', () => {
    expect(parse(FIXTURE).version).toBe('1.0')
  })

  it('parses document title', () => {
    expect(parse(FIXTURE).title).toBe('My Plans')
  })

  it('parses phase id and title', () => {
    const doc = parse(FIXTURE)
    expect(doc.phases[0].id).toBe(1)
    expect(doc.phases[0].title).toBe('Core')
  })

  it('parses phase created date', () => {
    expect(parse(FIXTURE).phases[0].created).toBe('2026-01-15')
  })

  it('assigns phase color by id mod 8', () => {
    const doc = parse(FIXTURE)
    expect(doc.phases[0].color).toBe('phase-1')
    expect(doc.phases[1].color).toBe('phase-2')
  })

  it('parses all task fields', () => {
    const task = parse(FIXTURE).phases[0].tasks[0]
    expect(task.id).toBe('1.1')
    expect(task.title).toBe('Task A')
    expect(task.description).toBe('Build A')
    expect(task.dod).toBe('A ok')
    expect(task.status).toBe('done')
    expect(task.urgency).toBe(1)
    expect(task.importance).toBe(2)
    expect(task.blocks).toEqual(['1.2'])
    expect(task.commit).toBe('abc1234')
    expect(task.phaseId).toBe(1)
  })

  it('parses dep references', () => {
    const task = parse(FIXTURE).phases[0].tasks[1]
    expect(task.dep).toEqual(['1.1'])
    expect(task.urgency).toBe(2)
    expect(task.importance).toBe(3)
  })

  it('is column-order independent', () => {
    const input = `## Phase 5: Test\n\n| Status | ID  | DoD  | I | Dep | U | Commit | Blocks | Title  | Description |\n|--------|-----|------|---|-----|---|--------|--------|--------|-------------|\n| todo   | 5.1 | D ok | 3 |     | 2 |        |        | Task Z | Build Z     |\n`
    const task = parse(input).phases[0].tasks[0]
    expect(task.id).toBe('5.1')
    expect(task.title).toBe('Task Z')
    expect(task.status).toBe('todo')
    expect(task.importance).toBe(3)
    expect(task.urgency).toBe(2)
  })

  it('parses multiple phases', () => {
    const doc = parse(FIXTURE)
    expect(doc.phases).toHaveLength(2)
    expect(doc.phases[1].tasks[0].id).toBe('2.1')
    expect(doc.phases[1].tasks[0].phaseId).toBe(2)
  })

  it('returns empty dep/blocks arrays when cells are empty', () => {
    const task = parse(FIXTURE).phases[0].tasks[0]
    expect(task.dep).toEqual([])
  })

  it('returns undefined commit when cell is empty', () => {
    const task = parse(FIXTURE).phases[0].tasks[1]
    expect(task.commit).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd ~/Development/planmd && pnpm test tests/parser.test.ts
```
Expected: `FAIL` — `Cannot find module '../src/parser.js'`

- [ ] **Step 3: Write the implementation**

Create `src/parser.ts`:

```typescript
import type { PlanDocument, Phase, Task, Status } from './types.js'

const PHASE_RE = /^##\s+Phase\s+(\d+):\s*(.+)$/i
const CREATED_RE = /^Created:\s*(\d{4}-\d{2}-\d{2})/i
const TABLE_ROW_RE = /^\|.+\|$/
const TABLE_SEP_RE = /^\|[\s|:-]+\|$/
const FM_DELIM_RE = /^---\s*$/

type State = 'root' | 'fm' | 'phase' | 'table-head' | 'table'

function splitCells(line: string): string[] {
  return line.slice(1, -1).split('|').map(c => c.trim())
}

function colIdx(headers: string[], name: string): number {
  return headers.findIndex(h => h.toLowerCase() === name.toLowerCase())
}

function parseDeps(cell: string): string[] {
  return cell.split(',').map(s => s.trim()).filter(Boolean)
}

function parseLevel(s: string): 1 | 2 | 3 | 4 | undefined {
  const n = parseInt(s, 10)
  return (n >= 1 && n <= 4) ? n as 1 | 2 | 3 | 4 : undefined
}

export function parse(input: string): PlanDocument {
  const lines = input.split('\n')
  const doc: PlanDocument = { phases: [] }
  let state: State = 'root'
  const fmLines: string[] = []
  let phase: Phase | null = null
  let colMap: Record<string, number> = {}

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()

    // Frontmatter
    if (i === 0 && FM_DELIM_RE.test(t)) { state = 'fm'; continue }
    if (state === 'fm') {
      if (FM_DELIM_RE.test(t)) {
        state = 'root'
        const vm = fmLines.join('\n').match(/planmd-version:\s*["']?([^"'\s]+)["']?/)
        if (vm) doc.version = vm[1]
      } else { fmLines.push(t) }
      continue
    }

    // Document title (first # heading)
    if (/^#(?!#)/.test(t) && !doc.title) {
      doc.title = t.replace(/^#+\s*/, '')
      continue
    }

    // Phase heading
    const pm = t.match(PHASE_RE)
    if (pm) {
      const id = parseInt(pm[1], 10)
      phase = { id, title: pm[2].trim(), color: `phase-${id % 8}`, tasks: [] }
      doc.phases.push(phase)
      state = 'phase'
      colMap = {}
      continue
    }

    // Created date
    if (state === 'phase' && phase) {
      const cm = t.match(CREATED_RE)
      if (cm) { phase.created = cm[1]; continue }
    }

    // Table header row (contains an 'id' column)
    if ((state === 'phase' || state === 'table') && TABLE_ROW_RE.test(t) && !TABLE_SEP_RE.test(t)) {
      const cells = splitCells(t)
      if (cells.some(c => c.toLowerCase() === 'id')) {
        colMap = Object.fromEntries(
          ['id', 'title', 'description', 'dod', 'status', 'u', 'i', 'dep', 'blocks', 'commit']
            .map(col => [col, colIdx(cells, col)])
        )
        state = 'table-head'
        continue
      }
    }

    // Table separator row
    if (state === 'table-head' && TABLE_SEP_RE.test(t)) { state = 'table'; continue }

    // Table data rows
    if (state === 'table' && TABLE_ROW_RE.test(t) && !TABLE_SEP_RE.test(t) && phase) {
      const cells = splitCells(t)
      const g = (col: string): string => colMap[col] >= 0 ? (cells[colMap[col]] ?? '').trim() : ''

      const task: Task = {
        id: g('id'),
        title: g('title'),
        description: g('description'),
        dod: g('dod'),
        status: g('status') as Status,
        dep: parseDeps(g('dep')),
        blocks: parseDeps(g('blocks')),
        phaseId: phase.id,
      }
      const u = parseLevel(g('u')); if (u !== undefined) task.urgency = u
      const imp = parseLevel(g('i')); if (imp !== undefined) task.importance = imp
      const commit = g('commit'); if (commit) task.commit = commit
      phase.tasks.push(task)
      continue
    }

    // Blank line exits table
    if (state === 'table' && !t) { state = 'phase'; colMap = {}; continue }
  }

  return doc
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test tests/parser.test.ts
```
Expected: all 10 tests green.

- [ ] **Step 5: Commit**

```bash
git -C ~/Development/planmd add src/parser.ts tests/parser.test.ts
git -C ~/Development/planmd commit -m "feat(parser): line-by-line state machine, string → PlanDocument"
```

---

### Task 2: Implement validator

**Goal:** `src/validator.ts` runs all spec-defined checks over a `PlanDocument`.

**Files:**
- Create: `src/validator.ts`
- Create: `tests/validator.test.ts`

**Acceptance Criteria:**
- [ ] Returns empty errors+warnings for a valid document
- [ ] Errors on unknown status, U/I out of 1–4, missing dep/blocks ref, circular dep, duplicate ID
- [ ] Warns on done-no-SHA, in-progress-incomplete-dep, no-version, empty-phase, asymmetric dep/blocks
- [ ] All tests in `tests/validator.test.ts` pass

**Verify:** `pnpm test tests/validator.test.ts` → all tests green

**Steps:**

- [ ] **Step 1: Write the failing tests**

Create `tests/validator.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { validate } from '../src/validator.js'
import type { PlanDocument, Phase, Task } from '../src/types.js'

function makeDoc(tasks: Partial<Task>[], opts: { version?: string } = {}): PlanDocument {
  const full: Task[] = tasks.map((t, i) => ({
    id: `1.${i + 1}`,
    title: 'T',
    description: 'D',
    dod: 'DoD',
    status: 'todo',
    dep: [],
    blocks: [],
    phaseId: 1,
    ...t,
  }))
  const phase: Phase = { id: 1, title: 'Phase', color: 'phase-1', tasks: full }
  return { version: opts.version ?? '1.0', phases: [phase] }
}

describe('validate', () => {
  it('passes a valid document with no issues', () => {
    const result = validate(makeDoc([{ id: '1.1', status: 'todo' }]))
    expect(result.errors).toHaveLength(0)
    expect(result.warnings).toHaveLength(0)
  })

  it('errors on unknown status', () => {
    const result = validate(makeDoc([{ status: 'wip' as never }]))
    expect(result.errors.some(e => e.message.includes('"wip"'))).toBe(true)
  })

  it('errors on U outside 1–4', () => {
    const result = validate(makeDoc([{ urgency: 5 as never }]))
    expect(result.errors.some(e => e.message.includes('U value'))).toBe(true)
  })

  it('errors on dep referencing missing task', () => {
    const result = validate(makeDoc([{ dep: ['9.9'] }]))
    expect(result.errors.some(e => e.message.includes('"9.9"'))).toBe(true)
  })

  it('errors on circular dependency', () => {
    const doc = makeDoc([
      { id: '1.1', dep: ['1.2'] },
      { id: '1.2', dep: ['1.1'] },
    ])
    expect(validate(doc).errors.some(e => e.message.includes('Circular'))).toBe(true)
  })

  it('errors on duplicate task ID', () => {
    const doc = makeDoc([{ id: '1.1' }, { id: '1.1' }])
    expect(validate(doc).errors.some(e => e.message.includes('Duplicate'))).toBe(true)
  })

  it('warns when done task has no commit SHA', () => {
    const result = validate(makeDoc([{ status: 'done', commit: undefined }]))
    expect(result.warnings.some(w => w.message.includes('Commit SHA'))).toBe(true)
  })

  it('warns when in-progress dep is not done', () => {
    const doc = makeDoc([
      { id: '1.1', status: 'todo' },
      { id: '1.2', status: 'in-progress', dep: ['1.1'] },
    ])
    expect(validate(doc).warnings.some(w => w.message.includes('in-progress'))).toBe(true)
  })

  it('warns when no planmd-version in frontmatter', () => {
    const result = validate(makeDoc([{ status: 'todo' }], { version: undefined }))
    expect(result.warnings.some(w => w.message.includes('planmd-version'))).toBe(true)
  })

  it('warns on empty phase', () => {
    const doc: PlanDocument = {
      version: '1.0',
      phases: [{ id: 1, title: 'Empty', color: 'phase-1', tasks: [] }],
    }
    expect(validate(doc).warnings.some(w => w.message.includes('no tasks'))).toBe(true)
  })

  it('warns on asymmetric dep/blocks', () => {
    const doc = makeDoc([
      { id: '1.1', blocks: ['1.2'] },
      { id: '1.2', dep: [] },
    ])
    expect(validate(doc).warnings.some(w => w.message.includes('does not list'))).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test tests/validator.test.ts
```
Expected: `FAIL` — `Cannot find module '../src/validator.js'`

- [ ] **Step 3: Write the implementation**

Create `src/validator.ts`:

```typescript
import type { PlanDocument, ValidationResult, ValidationIssue } from './types.js'

const VALID_STATUSES = new Set(['todo', 'in-progress', 'done', 'archive'])

export function validate(doc: PlanDocument): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const err = (taskId: string | undefined, message: string) =>
    errors.push({ level: 'error', taskId, message })
  const warn = (taskId: string | undefined, message: string) =>
    warnings.push({ level: 'warning', taskId, message })

  if (!doc.version) warn(undefined, 'No planmd-version in frontmatter')

  // Build full task map (used for ref checks and cycle detection)
  const taskMap = new Map<string, { status: string; dep: string[] }>()

  for (const phase of doc.phases) {
    if (phase.tasks.length === 0) warn(undefined, `Phase ${phase.id} has no tasks`)
    for (const task of phase.tasks) {
      if (taskMap.has(task.id)) {
        err(task.id, `Duplicate task ID "${task.id}" in Phase ${phase.id}`)
      }
      taskMap.set(task.id, { status: task.status, dep: task.dep })
    }
  }

  for (const phase of doc.phases) {
    for (const task of phase.tasks) {
      // Status
      if (!VALID_STATUSES.has(task.status)) {
        err(task.id, `Status "${task.status}" is not valid — use todo|in-progress|done|archive`)
      }

      // Urgency / Importance range
      if (task.urgency !== undefined && (task.urgency < 1 || task.urgency > 4)) {
        err(task.id, `U value "${task.urgency}" must be 1–4`)
      }
      if (task.importance !== undefined && (task.importance < 1 || task.importance > 4)) {
        err(task.id, `I value "${task.importance}" must be 1–4`)
      }

      // Dep/Blocks ref integrity
      for (const depId of task.dep) {
        if (!taskMap.has(depId)) err(task.id, `Dep references unknown task ID "${depId}"`)
      }
      for (const blockId of task.blocks) {
        if (!taskMap.has(blockId)) err(task.id, `Blocks references unknown task ID "${blockId}"`)
      }

      // Warnings
      if (task.status === 'done' && !task.commit) {
        warn(task.id, `Done task has no Commit SHA`)
      }

      if (task.status === 'in-progress') {
        for (const depId of task.dep) {
          const dep = taskMap.get(depId)
          if (dep && dep.status !== 'done') {
            warn(task.id, `Task is in-progress but dep "${depId}" is not done`)
          }
        }
      }

      for (const blockId of task.blocks) {
        const target = taskMap.get(blockId)
        if (target && !target.dep.includes(task.id)) {
          warn(task.id, `${task.id} blocks ${blockId} but ${blockId} does not list ${task.id} as Dep`)
        }
      }
    }
  }

  // Circular dependency detection via iterative DFS
  const visited = new Set<string>()
  const inStack = new Set<string>()

  const dfs = (id: string, path: string[]): void => {
    if (inStack.has(id)) {
      const start = path.indexOf(id)
      err(id, `Circular dependency: ${[...path.slice(start), id].join(' → ')}`)
      return
    }
    if (visited.has(id)) return
    visited.add(id)
    inStack.add(id)
    for (const dep of (taskMap.get(id)?.dep ?? [])) {
      if (taskMap.has(dep)) dfs(dep, [...path, id])
    }
    inStack.delete(id)
  }

  for (const id of taskMap.keys()) {
    if (!visited.has(id)) dfs(id, [])
  }

  return { errors, warnings }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test tests/validator.test.ts
```
Expected: all 11 tests green.

- [ ] **Step 5: Commit**

```bash
git -C ~/Development/planmd add src/validator.ts tests/validator.test.ts
git -C ~/Development/planmd commit -m "feat(validator): all 6 error checks + 5 warning checks per spec"
```

---

### Task 3: Implement renderer

**Goal:** `src/renderer.ts` converts a `PlanDocument` into one self-contained HTML file.

**Files:**
- Create: `src/renderer.ts`
- Create: `tests/renderer.test.ts`
- Create: `tests/fixtures/sample.planmd` (test fixture)

**Acceptance Criteria:**
- [ ] Output starts with `<!DOCTYPE html>`
- [ ] Contains all 4 column container IDs: `cards-todo`, `cards-inprogress`, `cards-done`, `cards-archive`
- [ ] Each task ID appears in the output
- [ ] Filter selects are present (`f-phase`, `f-status`, `f-urgency`, `f-importance`)
- [ ] Task data JSON blob is embedded in a `<script>` tag
- [ ] No external URLs in the output (fully self-contained)

**Verify:** `pnpm test tests/renderer.test.ts` → all tests green

**Steps:**

- [ ] **Step 1: Write the failing tests**

Create `tests/renderer.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { render } from '../src/renderer.js'
import type { PlanDocument } from '../src/types.js'

const doc: PlanDocument = {
  version: '1.0',
  title: 'Test Plans',
  phases: [{
    id: 1,
    title: 'Core',
    color: 'phase-1',
    tasks: [
      { id: '1.1', title: 'Task A', description: 'Build A', dod: 'A done', status: 'todo',
        urgency: 1, importance: 2, dep: [], blocks: ['1.2'], phaseId: 1 },
      { id: '1.2', title: 'Task B', description: 'Build B', dod: 'B done', status: 'done',
        dep: ['1.1'], blocks: [], phaseId: 1, commit: 'abc1234' },
    ],
  }],
}

describe('render', () => {
  it('produces a complete HTML document', () => {
    const html = render(doc)
    expect(html).toMatch(/^<!DOCTYPE html>/i)
    expect(html).toContain('</html>')
  })

  it('contains all four kanban column containers', () => {
    const html = render(doc)
    expect(html).toContain('id="cards-todo"')
    expect(html).toContain('id="cards-inprogress"')
    expect(html).toContain('id="cards-done"')
    expect(html).toContain('id="cards-archive"')
  })

  it('embeds task data as a JSON blob', () => {
    const html = render(doc)
    expect(html).toContain('"1.1"')
    expect(html).toContain('"1.2"')
    expect(html).toContain('abc1234')
  })

  it('contains all four filter selects', () => {
    const html = render(doc)
    expect(html).toContain('id="f-phase"')
    expect(html).toContain('id="f-status"')
    expect(html).toContain('id="f-urgency"')
    expect(html).toContain('id="f-importance"')
  })

  it('has no external URLs', () => {
    const html = render(doc)
    expect(html).not.toMatch(/https?:\/\//)
  })

  it('includes the document title', () => {
    expect(render(doc)).toContain('Test Plans')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test tests/renderer.test.ts
```
Expected: `FAIL` — `Cannot find module '../src/renderer.js'`

- [ ] **Step 3: Write the implementation**

Create `src/renderer.ts`:

```typescript
import type { PlanDocument } from './types.js'

// Phase color palette indexed by phaseId % 8
const PALETTE: Array<{ bg: string; border: string }> = [
  { bg: '#f8fafc', border: '#e2e8f0' },
  { bg: '#eff6ff', border: '#bfdbfe' },
  { bg: '#fdf4ff', border: '#e9d5ff' },
  { bg: '#fff7ed', border: '#fed7aa' },
  { bg: '#fffbeb', border: '#fde68a' },
  { bg: '#f0fdf4', border: '#bbf7d0' },
  { bg: '#fdf2f8', border: '#f9a8d4' },
  { bg: '#f0f9ff', border: '#bae6fd' },
]

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function render(doc: PlanDocument): string {
  const title = esc(doc.title ?? 'Plans')

  const taskData = doc.phases.flatMap(p =>
    p.tasks.map(t => ({ ...t, phaseTitle: p.title }))
  )

  const phaseOptions = doc.phases
    .map(p => `<option value="${p.id}">Phase ${p.id}: ${esc(p.title)}</option>`)
    .join('\n          ')

  // JSON-encode data for embedding — HTML-escape the closing script tag
  const jsonBlob = JSON.stringify({ tasks: taskData, palette: PALETTE })
    .replace(/<\/script>/gi, '<\\/script>')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#1e293b;min-height:100vh}
.hdr{padding:14px 20px;background:#fff;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.hdr h1{font-size:17px;font-weight:700}
.filters{display:flex;gap:7px;flex-wrap:wrap;flex:1}
select{font-size:12px;padding:4px 8px;border:1px solid #e2e8f0;border-radius:6px;background:#fff;cursor:pointer}
.board{display:flex;gap:14px;padding:18px 20px;overflow-x:auto;align-items:flex-start;min-height:calc(100vh - 55px)}
.col{flex:0 0 220px}
.col-hdr{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;padding:0 4px 9px;border-bottom:2px solid #e2e8f0;margin-bottom:10px;display:flex;justify-content:space-between}
.cnt{background:#f1f5f9;color:#94a3b8;border-radius:10px;padding:1px 7px;font-size:11px}
.card{border-radius:8px;padding:10px 12px;margin-bottom:8px;border:1px solid transparent;font-size:12px;cursor:pointer;transition:box-shadow .15s,transform .1s}
.card:hover{box-shadow:0 2px 8px rgba(0,0,0,.1);transform:translateY(-1px)}
.cid{font-size:10px;font-weight:700;font-family:monospace;color:#94a3b8;margin-bottom:2px}
.ctitle{font-weight:700;margin-bottom:5px;line-height:1.3}
.cexcerpt{font-size:11px;color:#64748b;line-height:1.45;margin-bottom:6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.badges{display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin-bottom:5px}
.b{font-size:10px;padding:1px 5px;border-radius:3px;font-weight:600}
.bu1{background:#fee2e2;color:#991b1b}.bu2{background:#ffedd5;color:#9a3412}.bu3{background:#fef9c3;color:#854d0e}.bu4{background:#f1f5f9;color:#64748b}
.bi1{background:#fee2e2;color:#991b1b}.bi2{background:#ecfeff;color:#164e63}.bi3{background:#f0fdf4;color:#166534}.bi4{background:#f1f5f9;color:#64748b}
.mx{display:inline-grid;grid-template-columns:1fr 1fr;gap:2px;width:18px;height:18px;margin-left:auto}
.mc{border-radius:1px;background:#e2e8f0}.mc.on{background:#10b981}
.cmeta{font-size:10px;color:#94a3b8}
.sha{font-family:monospace;font-size:10px;background:#f1f5f9;padding:1px 5px;border-radius:3px;color:#475569}
.ov{display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:100;justify-content:center;align-items:center}
.ov.open{display:flex}
.modal{background:#fff;border-radius:12px;width:510px;max-width:92vw;max-height:82vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.2)}
.mhdr{padding:15px 20px 11px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.mid{font-size:10px;font-weight:700;font-family:monospace;color:#94a3b8;margin-bottom:3px}
.mtitle{font-size:15px;font-weight:700;line-height:1.3}
.mclose{background:none;border:none;cursor:pointer;font-size:22px;color:#94a3b8;padding:0;line-height:1;flex-shrink:0}
.mbody{padding:13px 20px 20px}
.mbadges{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:13px;align-items:center}
.fl{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#94a3b8;margin-bottom:4px;margin-top:13px}
.fv{font-size:13px;color:#1e293b;line-height:1.6}
.dc{display:inline-block;font-size:11px;background:#f1f5f9;border-radius:4px;padding:2px 7px;margin:2px 2px 0 0;color:#475569;font-family:monospace}
.dod{background:#f8fafc;border-radius:6px;padding:11px 13px;font-size:13px;color:#1e293b;line-height:1.6;border-left:3px solid #10b981;margin-top:4px}
</style>
</head>
<body>
<div class="hdr">
  <h1>${title}</h1>
  <div class="filters">
    <select id="f-phase" onchange="applyFilters()">
      <option value="">All phases</option>
      ${phaseOptions}
    </select>
    <select id="f-status" onchange="applyFilters()">
      <option value="">All statuses</option>
      <option value="todo">Todo</option>
      <option value="in-progress">In Progress</option>
      <option value="done">Done</option>
      <option value="archive">Archive</option>
    </select>
    <select id="f-urgency" onchange="applyFilters()">
      <option value="">All urgency</option>
      <option value="1">U1 critical</option>
      <option value="2">U2 urgent</option>
      <option value="3">U3 normal</option>
      <option value="4">U4 low</option>
    </select>
    <select id="f-importance" onchange="applyFilters()">
      <option value="">All importance</option>
      <option value="1">I1 critical</option>
      <option value="2">I2 important</option>
      <option value="3">I3 nice-to-have</option>
      <option value="4">I4 backlog</option>
    </select>
  </div>
</div>
<div class="board">
  <div class="col"><div class="col-hdr">Todo <span class="cnt" id="cnt-todo">0</span></div><div id="cards-todo"></div></div>
  <div class="col"><div class="col-hdr">In Progress <span class="cnt" id="cnt-inprogress">0</span></div><div id="cards-inprogress"></div></div>
  <div class="col"><div class="col-hdr">Done <span class="cnt" id="cnt-done">0</span></div><div id="cards-done"></div></div>
  <div class="col"><div class="col-hdr">Archive <span class="cnt" id="cnt-archive">0</span></div><div id="cards-archive"></div></div>
</div>
<div class="ov" id="overlay" onclick="closeIfBg(event)">
  <div class="modal">
    <div class="mhdr">
      <div><div class="mid" id="m-id"></div><div class="mtitle" id="m-title"></div></div>
      <button class="mclose" onclick="closeModal()">&#x2715;</button>
    </div>
    <div class="mbody" id="m-body"></div>
  </div>
</div>
<script>
var D=${jsonBlob};
var UL={1:'U1 critical',2:'U2 urgent',3:'U3 normal',4:'U4 low'};
var IL={1:'I1 critical',2:'I2 important',3:'I3 nice-to-have',4:'I4 backlog'};
var COLS={todo:'cards-todo','in-progress':'cards-inprogress',done:'cards-done',archive:'cards-archive'};
var CNTS={todo:'cnt-todo','in-progress':'cnt-inprogress',done:'cnt-done',archive:'cnt-archive'};

function txt(el,s){el.textContent=s;return el}
function el(tag,cls){var e=document.createElement(tag);if(cls)e.className=cls;return e}

function buildCards(){
  Object.values(COLS).forEach(function(id){document.getElementById(id).textContent='';});
  D.tasks.forEach(function(t){
    var col=document.getElementById(COLS[t.status]||'cards-todo');
    if(!col)return;
    var p=D.palette[t.phaseId%8]||D.palette[0];
    var card=el('div','card');
    card.style.background=p.bg;
    card.style.borderColor=p.border;
    card.dataset.phase=t.phaseId;
    card.dataset.status=t.status;
    card.dataset.urgency=t.urgency||'';
    card.dataset.importance=t.importance||'';
    txt(el('div','cid'),t.id).appendTo=function(p){p.appendChild(this);return this};
    card.appendChild(txt(el('div','cid'),t.id));
    card.appendChild(txt(el('div','ctitle'),t.title));
    var exc=el('div','cexcerpt');
    txt(exc,(t.description||'').slice(0,120));
    card.appendChild(exc);
    if(t.urgency||t.importance){
      var brow=el('div','badges');
      if(t.urgency){var b=el('span','b bu'+t.urgency);txt(b,UL[t.urgency]);brow.appendChild(b);}
      if(t.importance){var b2=el('span','b bi'+t.importance);txt(b2,IL[t.importance]);brow.appendChild(b2);}
      if(t.urgency&&t.importance){
        var mx=el('div','mx');
        var u=t.urgency<=2,imp=t.importance<=2;
        [[u&&imp,u&&!imp,!u&&imp,!u&&!imp]].flat().forEach(function(on){
          var mc=el('div','mc'+(on?' on':''));mx.appendChild(mc);
        });
        brow.appendChild(mx);
      }
      card.appendChild(brow);
    }
    if(t.dep&&t.dep.length){var m=el('div','cmeta');txt(m,'↳ '+t.dep.join(', '));card.appendChild(m);}
    if(t.commit){var sr=el('div','badges');var s=el('span','sha');txt(s,'✓ '+t.commit);sr.appendChild(s);card.appendChild(sr);}
    card.addEventListener('click',function(){openModal(t.id);});
    col.appendChild(card);
  });
  updateCounts();
}

function updateCounts(){
  var c={todo:0,'in-progress':0,done:0,archive:0};
  document.querySelectorAll('.card:not([hidden])').forEach(function(card){
    var s=card.dataset.status;if(c[s]!==undefined)c[s]++;
  });
  Object.keys(CNTS).forEach(function(s){document.getElementById(CNTS[s]).textContent=c[s];});
}

function applyFilters(){
  var ph=document.getElementById('f-phase').value;
  var st=document.getElementById('f-status').value;
  var ur=document.getElementById('f-urgency').value;
  var im=document.getElementById('f-importance').value;
  document.querySelectorAll('.card').forEach(function(c){
    var show=(!ph||c.dataset.phase===ph)&&(!st||c.dataset.status===st)&&(!ur||c.dataset.urgency===ur)&&(!im||c.dataset.importance===im);
    c.hidden=!show;
  });
  updateCounts();
}

function openModal(taskId){
  var t=D.tasks.find(function(x){return x.id===taskId;});
  if(!t)return;
  txt(document.getElementById('m-id'),t.id);
  txt(document.getElementById('m-title'),t.title);
  var body=document.getElementById('m-body');
  body.textContent='';
  var mbadges=el('div','mbadges');
  if(t.urgency){var b=el('span','b bu'+t.urgency);txt(b,UL[t.urgency]);mbadges.appendChild(b);}
  if(t.importance){var b2=el('span','b bi'+t.importance);txt(b2,IL[t.importance]);mbadges.appendChild(b2);}
  var ph=el('span');ph.style.cssText='font-size:10px;color:#94a3b8;margin-left:4px';
  txt(ph,'Phase '+t.phaseId+(t.commit?' · '+t.commit:''));mbadges.appendChild(ph);
  body.appendChild(mbadges);
  if(t.dep&&t.dep.length){
    var fl=el('div','fl');txt(fl,'Depends on');body.appendChild(fl);
    var fv=el('div','fv');
    t.dep.forEach(function(d){var c=el('span','dc');txt(c,d);fv.appendChild(c);});
    body.appendChild(fv);
  }
  if(t.blocks&&t.blocks.length){
    var fl2=el('div','fl');txt(fl2,'Blocks');body.appendChild(fl2);
    var fv2=el('div','fv');
    t.blocks.forEach(function(d){var c=el('span','dc');txt(c,d);fv2.appendChild(c);});
    body.appendChild(fv2);
  }
  var dl=el('div','fl');txt(dl,'Description');body.appendChild(dl);
  var dv=el('div','fv');txt(dv,t.description||'');body.appendChild(dv);
  var kl=el('div','fl');txt(kl,'Definition of Done');body.appendChild(kl);
  var kv=el('div','dod');txt(kv,t.dod||'');body.appendChild(kv);
  document.getElementById('overlay').classList.add('open');
}

function closeModal(){document.getElementById('overlay').classList.remove('open');}
function closeIfBg(e){if(e.target===document.getElementById('overlay'))closeModal();}
buildCards();
</script>
</body>
</html>`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test tests/renderer.test.ts
```
Expected: all 6 tests green.

- [ ] **Step 5: Commit**

```bash
git -C ~/Development/planmd add src/renderer.ts tests/renderer.test.ts
git -C ~/Development/planmd commit -m "feat(renderer): self-contained kanban HTML with filters and modals"
```

---

### Task 4: Implement CLI

**Goal:** `src/cli.ts` wires parser → validator → renderer behind `planmd build` and `planmd validate`.

**Files:**
- Create: `src/cli.ts`

**Acceptance Criteria:**
- [ ] `planmd build Plans.md` produces `plans.html`, exits 0
- [ ] `planmd build Plans.md -o out.html` writes to `out.html`
- [ ] `planmd validate Plans.md` exits 0 on valid file
- [ ] Errors print as `ERROR  taskId  message` to stderr
- [ ] Warnings print as `WARN   taskId  message` to stderr
- [ ] Exits 1 when there are errors
- [ ] Prints summary line to stdout on success

**Verify:** `pnpm build && node dist/cli.js validate Plans.md` → exits 0

**Steps:**

- [ ] **Step 1: Write `src/cli.ts`**

```typescript
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from './parser.js'
import { validate } from './validator.js'
import { render } from './renderer.js'

function printIssues(issues: Array<{ taskId?: string; message: string }>, level: string): void {
  for (const issue of issues) {
    const id = issue.taskId ? issue.taskId.padEnd(6) : '-     '
    process.stderr.write(`${level}  ${id}  ${issue.message}\n`)
  }
}

function main(): void {
  const args = process.argv.slice(2)
  const cmd = args[0]

  if (cmd !== 'build' && cmd !== 'validate') {
    process.stderr.write('Usage: planmd build [input] [-o output]\n       planmd validate [input]\n')
    process.exit(1)
  }

  // Parse args: find -o flag and input file
  let input = 'Plans.md'
  let output = 'plans.html'
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '-o' && args[i + 1]) { output = args[++i] }
    else if (!args[i].startsWith('-')) { input = args[i] }
  }

  const inputPath = resolve(process.cwd(), input)
  let source: string
  try {
    source = readFileSync(inputPath, 'utf8')
  } catch {
    process.stderr.write(`ERROR  -     Cannot read file "${input}"\n`)
    process.exit(1)
  }

  const doc = parse(source)
  const { errors, warnings } = validate(doc)

  printIssues(errors, 'ERROR')
  printIssues(warnings, 'WARN ')

  if (errors.length > 0) {
    process.stderr.write(`\nBuild failed — ${errors.length} error${errors.length > 1 ? 's' : ''}, ${warnings.length} warning${warnings.length !== 1 ? 's' : ''}.\n`)
    process.exit(1)
  }

  if (cmd === 'validate') {
    if (warnings.length > 0) {
      process.stdout.write(`Valid — ${warnings.length} warning${warnings.length !== 1 ? 's' : ''}.\n`)
    } else {
      process.stdout.write('Valid.\n')
    }
    return
  }

  // build
  const html = render(doc)
  const outputPath = resolve(process.cwd(), output)
  writeFileSync(outputPath, html, 'utf8')

  const taskCount = doc.phases.reduce((n, p) => n + p.tasks.length, 0)
  const warnSuffix = warnings.length > 0 ? ` (${warnings.length} warning${warnings.length !== 1 ? 's' : ''})` : ''
  process.stdout.write(`Built ${output} — ${doc.phases.length} phase${doc.phases.length !== 1 ? 's' : ''}, ${taskCount} task${taskCount !== 1 ? 's' : ''}${warnSuffix}\n`)
}

main()
```

- [ ] **Step 2: Build and smoke test**

```bash
cd ~/Development/planmd && pnpm build && node dist/cli.js validate Plans.md
```
Expected: `Valid.` (exit 0) since Plans.md is valid planmd-spec format.

```bash
node dist/cli.js build Plans.md
```
Expected: `Built plans.html — 5 phases, 5 tasks` (exit 0), `plans.html` created.

- [ ] **Step 3: Verify error exit**

```bash
echo "## Phase 1: Test

| ID | Title | Description | DoD | Status |
|----|-------|-------------|-----|--------|
| 1.1 | T | D | DoD | wip |
" > /tmp/bad.planmd && node dist/cli.js validate /tmp/bad.planmd; echo "exit: $?"
```
Expected: `ERROR  1.1    Status "wip" is not valid — ...` and `exit: 1`.

- [ ] **Step 4: Commit**

```bash
git -C ~/Development/planmd add src/cli.ts
git -C ~/Development/planmd commit -m "feat(cli): planmd build + validate commands"
```

---

### Task 5: npm publish setup

**Goal:** GitHub Actions workflow publishes to npm on tag push; README has quickstart.

**Files:**
- Create: `.github/workflows/publish.yml`
- Modify: `README.md`

**Acceptance Criteria:**
- [ ] `.github/workflows/publish.yml` triggers on `v*.*.*` tag push
- [ ] Workflow runs `pnpm install && pnpm test && pnpm build && npm publish --access public`
- [ ] `npm pack --dry-run` includes `dist/cli.js`, `dist/parser.js`, `dist/validator.js`, `dist/renderer.js`, `dist/types.js`
- [ ] README has install + build + validate usage section

**Verify:** `npm pack --dry-run 2>&1 | grep dist/` shows all 5 dist files

**Steps:**

- [ ] **Step 1: Add `files` field to package.json**

Edit `package.json` to add:
```json
{
  "files": ["dist", "spec"],
  "main": "./dist/cli.js"
}
```

- [ ] **Step 2: Create the workflow**

Create `.github/workflows/publish.yml`:

```yaml
name: Publish to npm

on:
  push:
    tags:
      - 'v*.*.*'

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 9
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          registry-url: 'https://registry.npmjs.org'
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
      - run: pnpm build
      - run: npm publish --access public
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

- [ ] **Step 3: Update README**

Replace `README.md` content with:

```markdown
# planmd

Turn a `Plans.md` file into a self-contained kanban HTML page.

## Install

```bash
npm install -g planmd
```

## Usage

```bash
# Render Plans.md → plans.html
planmd build

# Specify input/output
planmd build my-plans.md -o board.html

# Validate only (no output)
planmd validate Plans.md
```

## Syntax

See [`spec/planmd-spec-v1.md`](spec/planmd-spec-v1.md) for the open standard.

Quick example:

```markdown
---
planmd-version: "1.0"
---

## Phase 1: Core

| ID  | Title    | Description | DoD     | Status | U | I | Dep | Blocks | Commit |
|-----|----------|-------------|---------|--------|---|---|-----|--------|--------|
| 1.1 | Build it | Build the thing | Tests pass | todo | 1 | 2 | | 1.2 | |
```

## License

MIT
```

- [ ] **Step 4: Verify pack contents**

```bash
cd ~/Development/planmd && pnpm build && npm pack --dry-run 2>&1 | grep -E "dist/|spec/"
```
Expected output includes:
```
dist/cli.js
dist/parser.js
dist/validator.js
dist/renderer.js
dist/types.js
spec/planmd-spec-v1.md
```

- [ ] **Step 5: Commit**

```bash
git -C ~/Development/planmd add .github/workflows/publish.yml README.md package.json
git -C ~/Development/planmd commit -m "chore: npm publish workflow + README quickstart"
```
