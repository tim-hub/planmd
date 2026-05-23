---
planmd-version: "1.0"
---

# planmd

## Phase 1: Parser
Created: 2026-05-23

| ID  | Title            | Description                                                                                                           | DoD                                                                                                                          | Status | U | I | Dep | Blocks | Commit |
|-----|------------------|-----------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------|--------|---|---|-----|--------|--------|
| 1.1 | Implement parser | src/parser.ts: line-by-line state machine (root→phase→table-head→table). Parses frontmatter version, doc title, phase headings (id+title+created), table columns by name (case-insensitive, order-independent), task rows. Phase color = `phase-${id%8}`. | pnpm test passes all tests in tests/parser.test.ts: frontmatter, title, phase id/title/created, task all-fields, dep/blocks parsing, column-order independence, multi-phase, empty urgency/importance. | todo | 1 | 1 |     | 2.1    |        |

## Phase 2: Validator
Created: 2026-05-23

| ID  | Title               | Description                                                                                                                                                                                                                           | DoD                                                                                                                                                                       | Status | U | I | Dep | Blocks | Commit |
|-----|---------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------|--------|---|---|-----|--------|--------|
| 2.1 | Implement validator | src/validator.ts: PlanDocument → ValidationResult. Errors: unknown status, U/I out of range, dep/blocks ref missing, circular dep (DFS), duplicate ID, required column missing. Warnings: done without SHA, in-progress with incomplete dep, no version, empty phase, asymmetric dep/blocks. | pnpm test passes all tests in tests/validator.test.ts: one test per error type (6 tests), one test per warning type (5 tests), one clean-pass test. | todo | 1 | 1 | 1.1 | 3.1    |        |

## Phase 3: Renderer
Created: 2026-05-23

| ID  | Title               | Description                                                                                                                                                                                                                                                                           | DoD                                                                                                                                                                                       | Status | U | I | Dep | Blocks | Commit |
|-----|---------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|--------|---|---|-----|--------|--------|
| 3.1 | Implement renderer  | src/renderer.ts: PlanDocument → single self-contained HTML string. All CSS+JS inlined. Kanban board: Todo/In Progress/Done/Archive columns. Cards: ID (mono), Title (bold), 2-line description excerpt, U/I badges, 2×2 Eisenhower matrix, dep chip, SHA chip. Click card → modal with full description + DoD. Phase color palette (phase-0..7). Filter dropdowns: phase, status, U, I. Task data embedded as JSON blob in script tag. | pnpm test passes tests/renderer.test.ts: output contains DOCTYPE, all 4 column IDs, task IDs present, filter selects present. Running planmd build on a fixture file produces plans.html that opens in browser. | todo | 1 | 1 | 2.1 | 4.1    |        |

## Phase 4: CLI
Created: 2026-05-23

| ID  | Title          | Description                                                                                                                                                                                                                            | DoD                                                                                                                                                           | Status | U | I | Dep | Blocks | Commit |
|-----|----------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------|--------|---|---|-----|--------|--------|
| 4.1 | Implement CLI  | src/cli.ts: parses argv for `build [input] [-o output]` and `validate [input]`. Default input = Plans.md, default output = plans.html. Prints `ERROR  taskId  message` and `WARN   taskId  message` to stderr. Summary line to stdout. Exits 1 on errors. | `pnpm build && node dist/cli.js build Plans.md` exits 0 and writes plans.html. `node dist/cli.js validate Plans.md` exits 0. Injecting an invalid status into Plans.md causes exit 1 with ERROR line. | todo | 1 | 1 | 3.1 | 5.1    |        |

## Phase 5: Publish
Created: 2026-05-23

| ID  | Title            | Description                                                                                                                          | DoD                                                                                                         | Status | U | I | Dep | Blocks | Commit |
|-----|------------------|--------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------|--------|---|---|-----|--------|--------|
| 5.1 | npm publish setup | .github/workflows/publish.yml: on tag v*.*.*, runs pnpm install && pnpm test && pnpm build && npm publish --access public. README updated with install + quickstart. | Workflow file present. `npm pack --dry-run` lists dist/cli.js, dist/parser.js, dist/validator.js, dist/renderer.js, dist/types.js. README install section complete. | todo | 2 | 2 | 4.1 |        |        |
