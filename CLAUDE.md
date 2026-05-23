# planmd

A CLI tool and open syntax standard for rendering `Plans.md` files into self-contained kanban HTML pages.

## What this project is

`planmd` has two parts:

1. **`planmd-spec`** — an open GFM-compatible syntax standard for structured planning files. Lives in `spec/planmd-spec-v1.md`. Any tool can implement against it.
2. **`planmd` CLI** — the reference implementation: parses a `.planmd` / `.md` file, validates it, and renders a self-contained `plans.html` with a kanban board, clickable cards, phase color-coding, urgency/importance matrix, and filter bar.

## Future integration

This project will be used in **powerball-harness** as a planning artifact renderer — `Plans.md` files written during harness sessions will be renderable via `planmd build` for human review.

## Design spec

Full design spec: `docs/2026-05-23-planmd-design.md`

## Key conventions

- `parser.ts` → `validator.ts` → `renderer.ts` is the one data flow. Keep them independent.
- `PlanDocument` in `types.ts` is the public interface — don't change it without versioning the spec.
- The renderer output must be a single self-contained HTML file. No CDN, no external assets.
- `planmd validate` must exit 1 on any error. Warnings are informational only.
