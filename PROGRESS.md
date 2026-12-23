# PROGRESS.md: The Logbook

Update after every task. Rules are in `AGENTS.md`; structure is in
`ARCHITECTURE.md`.

**Last updated:** 2026-12-23
**Current phase:** Phase 1 - App Skeleton
**Application code:** frontend skeleton works; Rust compiles in GitHub Actions

## Completed

- [x] Core tech stack definition
- [x] Role assignment
- [x] Constraint mapping
- [x] Cross-platform boundary
- [x] First release scope
- [x] Frontend skeleton: responsive layout for AI Chat, Notes and Documents, with
  Tailwind CSS, shadcn/ui, and light and dark colors. Actions are disabled.

## Current task

1. [ ] **Initialize Tauri 2 + React + Vite.** Approved. Done when the desktop app
   opens and the TypeScript and Rust checks pass.
   - [x] React, Vite, Tailwind CSS and shadcn/ui; TypeScript checks pass
   - [x] Tauri window settings and Rust startup code written
   - [x] Rust placeholders for text, Markdown and PDF reading
   - [x] Rust compiles and passes its checks in GitHub Actions (Linux)
   - [ ] Commit `Cargo.lock`, then add `--locked` to the workflow
   - [ ] Open the desktop app

## Next steps (pending Owner approval)

2. [ ] **Set up the Rust backend skeleton with basic IPC.** Done when the UI
   calls a typed Rust command and shows both its result and an error.
3. [ ] **Initialize the SQLite schema for basic chat history.** Done when a saved
   test chat is still there after an app restart.

## First release (not scheduled)

- [ ] Theme setting and full accessibility check
- [ ] Notes
- [ ] Document Reading in Rust: text, Markdown and basic PDF
- [ ] OpenRouter key settings and free model list
- [ ] AI Chat
- [ ] Opt-in sending of documents to AI, with the consent screen
- [ ] Android build tested on a low-end phone

## Later work

- Python sidecar skeleton (desktop only)
- RLM workflows, complex documents and data analysis (desktop)
- MCP tools, code editor, terminal and web search
- Task reminders and persistent local memory
- Lessons and quizzes

## Known bugs

None found. The desktop and Android apps have not been opened yet.

## Risks

- Full Tauri builds are untested on desktop and Android. Rust is checked on Linux
  only, in GitHub Actions, because the coding environment cannot reach
  `crates.io`.
- Until `Cargo.lock` is committed, crate versions can change between builds.
- Rust PDF text extraction is untested. Quality and app size must be measured
  before a library is chosen, including on non-English documents.
- Secure key storage on Android may need native code and Owner approval.
- Bundling Python increases the desktop download size.
- Free models may change, disappear or have strict limits.
- Some AI providers may keep prompts or use them for training. Some users may be
  minors, so provider terms and data policies need review before AI Chat ships.

## Decisions made by the Owner

| Date | Decision |
| --- | --- |
| 2026-12-23 | RLM means Recursive Language Model |
| 2026-12-23 | The app is for a global audience, not only Class 9 students |
| 2026-12-23 | First release is only AI Chat, Notes and Document Reading |
| 2026-12-23 | Rust handles core document reading on desktop and Android |
| 2026-12-23 | Python is only for advanced desktop workflows |
| 2026-12-23 | Sending documents to AI is opt-in and needs explicit consent |
| 2026-12-23 | No accounts, feeds or posting in the first release |
| 2026-12-23 | OpenRouter is the first AI provider |
| 2026-12-23 | The Python sidecar moves to after the first release |
| 2026-12-23 | Rust is compiled and tested in GitHub Actions |
| 2026-12-23 | Keep `com.quantivelle.ailabs` and the default icon for now |

## Decisions waiting for the Owner

| Decision | Current assumption |
| --- | --- |
| Languages shown to users | Temporary simple English; no translations yet |
| First web search provider | None chosen; not in the first release |
| Isolation for generated code | Feature blocked |
| Final app identifier, before the first public release | `com.quantivelle.ailabs` |
| Custom LEDM-inspired icon | Default Tauri icon for now |

## Change log

| Date | Change |
| --- | --- |
| 2026-12-22 | Created the three project documents |
| 2026-12-23 | Added roles, approval protocol, OpenRouter, RLM and MCP details |
| 2026-12-23 | Added the global audience, first release scope, Rust-first document reading and consent rules |
| 2026-12-23 | Added the frontend skeleton, Tauri settings and Rust placeholders |
| 2026-12-23 | Added the Rust CI workflow; its first run passed |
