# PROGRESS.md: The Logbook

Update after every task. Rules are in `AGENTS.md`; structure is in
`ARCHITECTURE.md`.

**Last updated:** 2026-12-23
**Current phase:** Steps 1-8 are merged into `main` (PR #2, 2026-12-26). Next is step 9 (Local Search): design presented to the Owner, awaiting approval to build. Real-device testing is still pending for AI Chat, Notes, Documents and Advanced
**Application code:** the app starts in an Android emulator; no real device tested yet

## Completed

- [x] Core tech stack definition
- [x] Role assignment
- [x] Constraint mapping
- [x] Cross-platform boundary
- [x] First release scope
- [x] Frontend skeleton: responsive layout for AI Chat, Notes and Documents, with
  Tailwind CSS, shadcn/ui, and light and dark colors.
- [x] Text and Markdown reading (Desktop & Android). Checked by unit tests and
  compile checks, not yet on real devices. PDF is pending.

## Current tasks

1. [ ] **Initialize Tauri 2 + React + Vite.** Approved. Done when the desktop app
   opens and the TypeScript and Rust checks pass.
   - [x] React, Vite, Tailwind CSS and shadcn/ui; TypeScript checks pass
   - [x] Tauri window settings and Rust startup code written
   - [x] Rust placeholders for text, Markdown and PDF reading
   - [x] Rust compiles and passes its checks in GitHub Actions (Linux)
   - [ ] Open the desktop app

2. [ ] **Connect the UI to Rust, starting with text and Markdown files.**
   Approved. Done when a user can open a file and see its text or a clear error.
   - [x] File picker, 5 MB limit and typed command
   - [x] Document screen with error messages and long files shown in parts
   - [x] Unit tests for the Rust reader and the screen
   - [ ] Try it in the real desktop app
   - [x] Android `content://` links, opened read-only from Rust
   - [ ] Try it on a real Android device

3. [x] **SQLite chat history.** A saved test chat is still there after the
   database is closed and reopened.
   - [x] `chats` and `messages` tables, with cascading deletes
   - [x] Commands to create, list and delete chats, and to add and list messages
   - The UI does not use them yet. That comes with AI Chat.

4. [x] **Notes.** A user can write, save, find, edit and delete notes.
   - [x] `notes` table and commands; the edit time updates by itself
   - [x] Search in titles and text with `LIKE`; 50 notes loaded at a time
   - [x] Confirmation before deleting a note or discarding unsaved text,
     including with Android's Back button
   - [x] Notice that notes stay on the device and are lost on uninstall
   - [ ] Try it on a real Android device

5. [ ] **Test APK.** Built by GitHub Actions on every push.
   - [x] Optimized APK for 32-bit and 64-bit phones, about 38 MB
   - [x] Starts in an Android 14 emulator and creates its database
   - [ ] Tried by testers on low-end phones

### About the test APK

**For testing only.** It has a debug signature, so it cannot go on the Play Store,
and testers must allow installs from unknown sources.

- **Get it:** open the latest "Rust CI" run in GitHub Actions while signed in to
  GitHub, then download `ai-labs-test-<commit>.apk` under Artifacts. It is kept
  for 14 days.
- **Uninstall the old test app first.** Each build has a new key, so Android will
  not update one with another. Uninstalling deletes its data.
- **Try:** writing, searching and deleting notes; Back with unsaved text; closing
  and reopening the app; opening `.txt`, `.md` and `.pdf` files; adding and removing an
  OpenRouter key on AI Chat; the free model list online, offline, and on refresh; sending a message with a key and a chosen free model, watching the reply stream in, stopping it, and the error messages; opening, renaming and deleting chats from the chat list; asking AI about an open
document and approving or cancelling the consent dialog; on a desktop, running an
Advanced step-by-step job on a file with a free model, watching the steps, stopping
a run and reading the final answer; layout, speed and dark mode.

## Next phase: AI Chat Integration (needs Owner approval)

Suggested order, one approval at a time:

1. [x] **OpenRouter key settings.** The key is kept in the operating system's
   secure store through Rust (`keyring-core` crates; Android Keystore-backed).
   - [x] Add, replace and remove the key from AI Chat, with confirmation to remove
   - [x] Reusable `InputDialog` with a masked field and show/hide button
   - [x] The UI only ever learns whether a key exists, never the key itself
   - [x] If no secure store is available, memory-only for the session, with a warning
   - [ ] Tried on a real Android device or desktop
2. [x] **Free model list.** Rust fetches OpenRouter's catalog and keeps only
   models listed at $0 in every pricing field; the list is cached in SQLite
   for 24 hours and shown on AI Chat, with no key needed.
   - [x] Strict all-zero filter: paid, tiny-priced and `-1` router entries never appear
   - [x] Saved list with its date; offline refresh keeps showing the saved list
   - [x] Manual refresh button
   - [ ] Tried on a real Android device or desktop
3. [x] **Sending and streaming messages.** The user taps a free model,
   types a message, and the reply streams in from OpenRouter through
   Rust, saved to the chat history here on the device.
   - [x] The key never leaves Rust; sending re-checks the model is on the saved $0 list
   - [x] Recent-history window sized by a conservative character estimate
   - [x] Thinking, streaming, stop and plain-language error states; partial replies kept
   - [x] New chat button; the most recent chat opens on start
   - [ ] Tried on a real Android device or desktop
4. [x] **Chat list and deletion.** A list view inside AI Chat shows every
   saved chat, newest activity first; tapping one opens it.
   - [x] Rename with the shared input dialog; the chat moves to the top
   - [x] Delete asks first, naming the chat; messages go with it
   - [x] 50 chats at a time with "Show more", so long lists stay light
   - [ ] Tried on a real Android device or desktop

## Completed phase: Document Reading (step 6)

1. [x] **Basic PDF reading.** PDFs with selectable text open beside .txt
   and .md files; scanned pages report that no text was found.
   - [x] lopdf parsing with our own page-by-page extractor, capped at every step
   - [x] ToUnicode CMaps, compressed streams, TJ spacing and line breaks
   - [x] Encrypted PDFs and corrupt files get plain-language errors
   - [x] Files without an extension (some Android pickers) sniffed for %PDF-
   - [ ] Tried on a real Android device or desktop

## Completed phase: AI Chat with Document Context (step 7)

1. [x] **Ask AI about a document, with consent.** From Documents, a
   document starts a chat with the document attached on this device.
   The first message asks for consent, showing exactly the text that
   will be sent; cancelling sends nothing and keeps the question typed.
   - [x] Attachment stored per chat in SQLite (migration 0004); it goes with the chat when the chat is deleted
   - [x] Consent once per attachment, fixing the exact shared prefix; truncated to the model's budget with a plain warning when the document is too long
   - [x] Shared text travels as a system line built at send time, never saved as a message; Rust re-checks the budget before saving or sending
   - [ ] Tried on a real Android device or desktop

## Completed phase: Python Sidecar (step 8)

1. [x] **Advanced step-by-step jobs (desktop only).** From Advanced, the
   user asks a question about a file; a local Python helper works through
   small steps on the file's text and gives a final answer, shown live.
   Standard AI Chat keeps working if the helper is missing or fails.
   - [x] Python helper (`sidecar/main.py`, standard library only) talks JSON lines with Rust and asks Rust for every model call, so the API key never enters Python
   - [x] Rust starts the helper only when a job runs, runs one job at a time, and a crash or Stop ends the job cleanly; the next job starts fresh
   - [x] The chosen model must be on the saved $0 list; Rust re-checks the key and price on every call
   - [x] Generated code runs with limited built-ins, a step budget and capped output; runs are not saved
   - [x] Android shows a "Desktop only" notice instead of the job form
   - [x] CI tests the helper and smoke-builds its binary with PyInstaller; bundling into the desktop app comes at packaging time
   - [ ] Tried on a real desktop

## Next phase: Local Search (step 9, needs Owner approval)

1. [ ] **One search across chats, notes and attached documents.** A Search
   screen with one box; results grouped by kind, newest first, each with a
   short excerpt. Searching stays on the device: no network and no key needed.
   - [ ] Rust searches SQLite with the same escaped `LIKE` as Notes: chat titles and messages, note titles and text, attachment file names and text
   - [ ] Tapping a result opens the chat, opens Notes on the note, or opens the chat that owns the document
   - [ ] FTS5 index only later, if `LIKE` proves too slow on low-end phones
   - [x] Design presented to the Owner on 2026-12-26; build starts after approval

## First release (not scheduled)

- [ ] Theme setting and full accessibility check
- [x] Document Reading: basic PDF (lopdf chosen over `pdf-extract`)
- [x] AI Chat: key settings, free model list, streaming messages, chat list
- [x] Opt-in sending of documents to AI, with the consent screen
- [x] Advanced Python sidecar (desktop only): step-by-step document jobs with live steps
- [ ] Local Search across chats, notes and attached documents (step 9)
- [ ] Android build tested on a low-end phone

## Later work

- Stability phase: commit `Cargo.lock` and add `--locked` to the workflow
- Deeper RLM workflows: multi-file jobs, recursive sub-questions and richer data analysis (desktop)
- MCP tools, code editor, terminal and web search
- Task reminders and persistent local memory
- Lessons and quizzes

## Known bugs

- If the file picker itself fails on Android, the plugin reports it as a
  cancellation, so the app cannot show an error.
- An Android app that shares a file without its extension causes an "unsupported
  type" message.
- Text files that are not UTF-8 are rejected with a message.
- Note search ignores upper and lower case only for English letters. This is how
  SQLite's `LIKE` works.
- Unsaved note text is lost if the app is closed or Android stops it.

The desktop app and real phones are untested, so others may exist.

## Risks

- Windows, macOS and real phones are untested. Unit tests run on Linux, and the
  APK is only started in an emulator, in GitHub Actions, because the coding environment cannot reach
  `crates.io`.
- Until `Cargo.lock` is committed, crate versions can change between builds. The
  CI cache does not prevent this.
- Rust PDF text extraction is untested. Quality and app size must be measured
  before a library is chosen, including on non-English documents.
- Secure key storage is not yet tried on a real Android phone or desktop. On
  Linux it needs an unlocked Secret Service (GNOME Keyring or KWallet). If
  Android restores the app's encrypted preferences from a backup onto a new
  phone, the old key cannot be read there and must be entered again.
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
| 2026-12-23 | Use `tauri-plugin-dialog` for the file picker |
| 2026-12-23 | Use `tauri-plugin-fs` from Rust only, for the file the user picked |
| 2026-12-23 | Owner or community testers check the real apps |
| 2026-12-23 | Limit documents to 5 MB for now |
| 2026-12-23 | Store chats with `rusqlite`, unencrypted, with cascading deletes |
| 2026-12-23 | No `settings` table yet |
| 2026-12-23 | Search notes with `LIKE`; tell users notes are lost on uninstall |
| 2026-12-23 | Leave `Cargo.lock` for a later Stability phase |
| 2026-12-23 | Store API keys in the OS secure store through Rust `keyring-core` crates (Android Keystore-backed); memory-only fallback with a warning |
| 2026-12-23 | The Python sidecar never holds the API key: it asks Rust for each model call, and Rust re-checks the free-model list every time |
| 2026-12-23 | Advanced shows a "Desktop only" notice on Android; the sidecar binary is bundled at desktop packaging time and smoke-built in CI until then |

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
| 2026-12-23 | Added text and Markdown reading, from file picker to screen |
| 2026-12-23 | Added Android file reading and an Android compile check in CI |
| 2026-12-23 | Added SQLite chat history and the test APK build |
| 2026-12-23 | Added Notes: storage, search, editing and delete confirmation |
| 2026-12-23 | Added OpenRouter key settings: secure storage, reusable input dialog |
| 2026-12-23 | Added the free model list from OpenRouter's $0 listings, cached in SQLite |
| 2026-12-23 | Added streaming AI Chat through Rust, with stop and plain-language errors |
| 2026-12-23 | Added the chat list: open, rename and delete saved chats |
| 2026-12-23 | Added basic PDF reading (step 6) |
| 2026-12-23 | Added opt-in document sending with consent (step 7) |
| 2026-12-23 | Added the desktop Python sidecar and Advanced screen (step 8) |
| 2026-12-26 | Merged steps 1-8 into main (PR #2) |
| 2026-12-26 | Presented the Local Search design (step 9) for Owner approval |
