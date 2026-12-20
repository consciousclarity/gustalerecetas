# Gustale — instructions for AI agents (Antigravity, Codex, and others)

Read **`CLAUDE.md`** first: it holds the project's conventions, environment, shared-state
rules and conflict avoidance, and they apply to every agent, not only Claude.
For long-running autonomous sessions (pipelining independent PRs instead of waiting
on human gates per item, context hygiene, and batch digests), also read
**`docs/HERMES-AUTONOMOUS-WORKFLOW.md`**.

## Design is fixed, and it lives in `docs/design/`

Before you change anything that shows on gustale.com, read, in order:

1. `docs/design/DESIGN.md` — principles, the authority order, lanes, definition of done
2. `docs/design/DISH-PAGE.md` — the dish page, section by section, with every empty state
3. `docs/design/PAGES.md` — every other page
4. `docs/design/SABI.md` — Sabi the swallow, the guide: what Sabi may and may never say
5. `docs/design/COMPONENTS.md` — the building blocks
6. `docs/design/tokens.json` — the only colours, fonts, sizes and spaces allowed

Rules that every agent follows:

- **One template per page type.** A dish never gets its own CSS, layout or component;
  dishes differ only through their data. New dishes inherit the design automatically.
- **Tokens only.** No raw hex, px font size or font family in a component.
- **Fixed order, variable depth.** Sections never move or disappear; an empty section
  shows its one-line empty state.
- **Lanes.** Content work (bundles, captures, receipts, content migrations, recipes data)
  never edits `apps/web/src/styles/`, the layout components or `docs/design/`. If content
  needs a design change, write the request in the PR body instead.
- **Done** means a parity table against `docs/design/` and screenshots at 390 px and
  1440 px, plus `pnpm a11y:gate`.
- Changing the design is a separate PR to `docs/design/`, approved by Alejandro.
