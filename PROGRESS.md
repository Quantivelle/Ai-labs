# PROGRESS.md: The Logbook

Project status. Update it after every task. Rules are in `AGENTS.md`; the
structure is in `ARCHITECTURE.md`.

**Last updated:** 2026-12-22
**Phase:** Project initialization. No application code yet.

## Completed features

None.

Documentation completed: `AGENTS.md`, `ARCHITECTURE.md`, `PROGRESS.md`.

## Current tasks

Not started. They wait for the owner's instruction.

1. [ ] Scaffold the app: Tauri 2, React, TypeScript, Vite and Bun. Add a
   `.gitignore`. Done when the desktop app opens and every TypeScript and Rust
   check in `AGENTS.md` passes.
2. [ ] Add base styles: Tailwind, shadcn/ui, design tokens, light and dark
   themes. Done when the first screen works at 320 px wide.
3. [ ] Add SQLite: Rust database module, first migration, typed wrappers. Done
   when a saved setting survives an app restart.
4. [ ] Build the BYOK settings screen. Done when a key can be added, replaced
   and deleted, and never appears in logs, SQLite or the UI after saving.

## Known bugs

None. There is no application code to test yet.

## Risks to check early

- A full Tauri build has not been tested, on desktop or Android. Bun, Vite,
  React, Tailwind, TypeScript and Vitest were tested together without Node.js
  and worked.
- Secure key storage on Android may need native code, which needs the owner's
  approval.
- Bundling Python will increase the desktop download size.

## Decisions waiting for the owner

| Decision | Current assumption |
| --- | --- |
| Is this still the Class 9 online class platform? | Yes, with AI tools added |
| Languages shown to students | Temporary simple English |
| First AI provider | None chosen |
| First web search provider | None chosen |
| Isolation for running generated code | Feature blocked until decided |
| Python features needed on Android | None; desktop only |

## Next steps

1. Owner confirms the project goal and tells the agent to begin.
2. Complete current tasks 1 to 4 in order.
3. Build notes, then lessons, then quizzes. These work without an API key.
4. Add the AI tutor with the first provider.
5. Add the Python engine, MCP, code editor and terminal on desktop.

## Change log

| Date | Change |
| --- | --- |
| 2026-12-22 | Created the three project documents and recorded the technology stack |
