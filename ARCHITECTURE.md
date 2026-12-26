# ARCHITECTURE.md: The Map

How the app is organized and how data moves. Rules live in `AGENTS.md`; status
lives in `PROGRESS.md`.

Items marked "Later" are not part of the first release. Everything not listed
here is still planned:

| Part | Path | Status |
| --- | --- | --- |
| App shell and navigation | `src/App.tsx`, `src/components/` | Built |
| Chat screen | `src/features/chat/` | API key settings, free models, sending and chat list built |
| Notes | `src/features/notes/`, `src-tauri/src/db/notes.rs` | Built |
| Document screen | `src/features/documents/` | Built for text, Markdown and basic PDF; can start a document chat |
| Rust command wrapper | `src/lib/commands/` | Built |
| `open_document` command | `src-tauri/src/commands/` | Built; not tried on real devices |
| Tauri window and startup | `src-tauri/` | Starts in an Android emulator; desktop not opened yet |
| Database | `src-tauri/src/db/`, `src-tauri/migrations/` | Notes in use; chats not connected to the UI |
| API keys | `src-tauri/src/keys.rs`, `src/lib/commands/keys.ts` | Built; not tried on real devices |
| Free models | `src-tauri/src/models.rs`, `src/lib/commands/models.ts` | Built; not tried on real devices |
| Chat sending | `src-tauri/src/chat.rs`, `src/lib/commands/chat.ts` | Built; not tried on real devices |
| Chat list | `src/features/chat/ChatListView.tsx`, `src-tauri/src/db/chats.rs` | Built; not tried on real devices |
| Checks and test APK on every push | `.github/workflows/rust-ci.yml` | Built |
| Document reading | `src-tauri/src/documents/` | Text, Markdown and basic PDF (lopdf) built |

## 1. Overview

```text
+------------------------------------------------------+
| Frontend: React + TypeScript in a Tauri 2 window     |
| screens, AI orchestration, adapters, MCP client      |
+--------------------------+---------------------------+
                           | typed commands and events
+--------------------------v---------------------------+
| Core: Rust (desktop and Android)                     |
| files, document reading, jobs, database, keys,       |
| network, terminal (desktop only)                     |
+------+-------------------+--------------------+------+
       |                   |                    |
    SQLite          Python sidecar         OpenRouter and
   (on device)      (desktop only,         MCP services
                    advanced work)         (HTTPS)
```

There is no project-owned server and there are no server routes. The first release
has no accounts, feeds or posting. Tauri commands are local calls inside the app.

## 2. Release scope

| Feature | Release |
| --- | --- |
| AI Chat, with OpenRouter and the user's key | First |
| Notes | First |
| Document Reading: text, Markdown and basic PDF | First |
| Opt-in sending of a document to AI | First |
| Python sidecar: basic step-by-step document jobs (desktop only) | Built (step 8) |
| Local Search across chats, notes and attached documents | Step 9 (planned) |
| Deeper RLM workflows, complex documents and data analysis (desktop) | Later |
| MCP tools, code editor, terminal, web search | Later |
| Task reminders and persistent local memory | Later |
| Lessons and quizzes | Later |

Settings needed by first-release features, such as API keys, are included.

## 3. Cross-platform boundary

Core features never depend on Python. If a layer is unavailable, the app uses
the next suitable one or explains what is missing.

| Task | Desktop | Android |
| --- | --- | --- |
| Read text, Markdown and basic PDF text | Rust | Rust |
| Notes and local search | Rust + SQLite | Rust + SQLite |
| AI chat and reasoning | OpenRouter | OpenRouter |
| Scanned or complex documents | AI with consent; Python later | AI with consent |
| RLM workflows | Python + OpenRouter | Direct AI request, with a notice that RLM needs desktop |
| Complex data analysis (later) | Python | "Available on desktop" |
| Code editor (later) | Monaco | Plain text area |
| Terminal and local MCP servers (later) | Yes | No |
| Remote MCP servers (later) | Yes | Yes |

Without a key or internet, notes, local document reading and local search still
work.

**Basic PDF** means a PDF that contains selectable text. Reading order may be
imperfect in columns and tables. Scanned PDFs have no text to extract, so the app
says so and may offer the opt-in AI path. Extraction uses lopdf with our own
page-by-page, size-capped extractor (`pdf.rs`): the 5 MB file limit applies before
parsing, and encrypted or text-less PDFs get their own plain-language errors.

## 4. Folder structure

```text
/
├── .github/workflows/  # Rust checks on every push
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── biome.json          # lint and format rules
├── components.json     # shadcn/ui settings
├── src/
│   ├── main.tsx        # entry point
│   ├── App.tsx         # layout and screen switching
│   ├── styles.css
│   ├── components/ui/
│   ├── features/       # chat, notes, documents, advanced, settings
│   ├── ai/             # orchestrator, providers; later: tools, mcp, search
│   ├── lib/commands/   # the only code that calls Rust
│   └── text/
├── src-tauri/
│   ├── src/            # commands, db, keys, net, files, documents, jobs
│   │                   # desktop: sidecar manager; later: terminal
│   ├── migrations/
│   ├── capabilities/
│   └── tauri.conf.json
└── sidecar/            # desktop only: Python helper for Advanced jobs
    ├── __init__.py     # package marker for test discovery
    ├── main.py         # RLM loop over JSON-lines IPC
    ├── test_main.py
    └── build.sh        # PyInstaller build for desktop packaging
```

Create folders only when the first real file needs them.

## 5. Layers

### Frontend (TypeScript)

- Shows screens and handles input. It does no heavy processing.
- Uses Tailwind CSS and shadcn/ui.
- Runs the main AI chat and agent loop.
- Shows the consent screen before a document is sent to AI.
- Uses short `transform` and `opacity` animations, which the GPU can usually
  handle. The app must stay fully usable with motion off.
- Later, loads Monaco only when the editor opens, on desktop.

### Core (Rust)

- Runs the same code on desktop and Android, except for desktop-only modules.
- Reads text, Markdown and basic PDFs in the background, with size limits,
  progress and cancel. A damaged file must not crash the app.
- Owns SQLite, the secure key store and requests that carry keys.
- On desktop, starts and stops the Python sidecar (`sidecar.rs`) and answers
  its model requests; later, runs approved terminal commands.

### Advanced layer (Python, desktop only)

- Runs as a **sidecar**: a separate program bundled with the desktop app only
  (bundling happens at packaging time; `sidecar/build.sh` builds it with
  PyInstaller and CI smoke-builds it).
- Handles complex documents, data analysis and file generation.
- Runs basic **RLM (Recursive Language Model)** workflows. These split the work
  into small steps over the document text, call the user's connected model on
  each step and combine the results, within fixed limits on steps, code lines
  and output size. Deeper recursion is later work.
- RLM is a way of using remote models. It is not a local model.
- Starts lazily, only when a job runs; one job at a time. Stop or a crash ends
  the helper and fails the job cleanly; the next job starts a fresh helper.
- The helper (`sidecar/main.py`, Python standard library only) talks to Rust in
  JSON lines and asks Rust for every model call, so it never sees the API key.
- Generated snippets run in a restricted namespace with a line-step budget and
  capped output. Runs are not saved.
- Never receives API keys and never opens SQLite.

## 6. Storage

| Data | Location |
| --- | --- |
| Chat history, notes, settings | SQLite |
| Search indexes and document metadata | SQLite |
| Cached model list and AI replies | SQLite |
| Task reminders and persistent local memory (later) | SQLite |
| API keys | Operating system's secure store |
| Imported and generated files | App data folder |

- **Schema:** `chats`, `messages`, `notes`, `model_cache` (one row: the saved free-model list as JSON plus its fetch time) and `document_attachments` (one per chat: file name, full text and the consented shared prefix). Deleting a chat deletes its messages and its attachment.
  Times are whole numbers: milliseconds since 1970, UTC.
- **Search** uses `LIKE`, which needs no extra index or memory: notes today,
  and (step 9, planned) chat titles and messages plus document attachments
  behind one Search screen. Consider FTS5 only if search becomes slow on
  low-end phones. Later features add tables through new migrations.
- **Location:** `database/ai-labs.db` in the app data folder. On Android it is
  `no_backup/ai-labs.db`, so Android leaves it out of cloud backups.
- **Advanced runs are not saved.** Sidecar questions and file text exist only
  in memory for the run; only the live steps and the final answer are shown.
- **Not encrypted.** On desktop, other users of the same computer cannot open the
  folder, but anyone with full access to the device can read it.
- **Limits:** titles up to 200 characters and messages up to 1 MB. Lists are
  loaded 50 at a time.
- If the database cannot open, only the features that need it fail.
- **Local memory** (later) holds facts and preferences the AI may reuse. Users
  can view, edit, delete and turn it off. The app must say when it is sent to the
  AI provider.

## 7. AI connectivity

**First provider:** OpenRouter, behind a shared adapter interface so others can
be added later.

**Free model list**

1. Rust fetches the current model list from OpenRouter.
2. Rust keeps only models listed at $0 in **every** pricing field OpenRouter returns, prompt and completion included; anything else (a tiny price, a missing price, a `-1` dynamic router) is dropped. No API key is needed to view the list, and nothing is sent.
3. The list is cached with its fetch time and refreshed when old.
4. If fetching fails, the app shows the cached list and its age.

**Sending (built in Part 3).** The user taps a free model and writes a
message. Rust re-checks the model is on the saved $0 list, saves the
message, and streams OpenRouter's reply (SSE) to the screen, coalesced
to about 10 updates a second. The request carries a recent slice of
the saved history, sized with a conservative character estimate
(`chat.rs`). The finished or partial reply is saved as a message.
HTTP statuses map to plain-language failures (`401` invalid key,
`429` rate limited, …); the provider's response text is never shown.
No model is switched automatically in Part 3.

The chat screen's list view (Part 4) pages through saved chats
(50 at a time, newest activity first) with rename and confirmed
deletion; deleting a chat cascades to its messages in SQLite.

Never hard-code the list; free models can change or disappear.

**Routing and caching**

- Choose a free model that fits the task and content length.
- If a model is unavailable, try another free model within a small retry limit.
  A consented document prefix travels as-is; Rust sends less rather than more than the approved text.
- If a rate limit is reached, wait or tell the user. Never bypass limits with
  multiple keys or accounts.
- Never switch to a paid model without the user's approval.
- Reuse a cached reply only for an identical request, and let users clear it.

**Cost position**

"Free and unlimited" is an internal UX goal: routing and caching should make
limits less noticeable. It is not a promise. External limits still apply, and any
API costs are borne by the user's key. The UI must say this plainly.

## 8. Tool connectivity (MCP, later)

The app will use the Model Context Protocol to offer workspace tools to the AI.

| Tool type | Permission |
| --- | --- |
| Search or read files | Only in folders the user has allowed |
| Send file content to the AI | Ask each time, under the consent rules |
| Create, change or delete files | Ask each time and show the change |
| Terminal commands | Ask each time and show the command; desktop only |
| Remote MCP server | Ask before connecting and before sending data |

- Allowing a folder lets tools read it locally. It is not consent to send its
  contents to an AI provider.
- Rust enforces folder limits; the AI's request is never trusted.
- Users can see and withdraw permissions.

## 9. Data flow

**Saving data (example: a note)**

1. The UI validates input and calls Rust.
2. Rust validates it again and writes to SQLite.
3. The saved record returns to the UI. If saving fails, the UI keeps the user's
   text and shows an error.

**Reading a document**

1. The UI calls `open_document`. Rust opens the file picker, so the UI never
   sees a path or link and has no general file access.
2. Rust checks the type and the 5 MB limit before reading, then reads the text in
   the background.
3. Rust returns the file name and text, or an error code such as `too_large`.
4. The UI checks the reply and shows the text in parts of about 20,000
   characters. Markdown is shown as plain source text. Nothing leaves the device.
5. If Rust cannot read the file, the UI explains why. Later, it may offer the
   opt-in AI path.

**Desktop and Android differ only in how the file is opened.** Desktop returns a
path. Android returns a `content://` link to the one chosen file, which Rust opens
read-only through `tauri-plugin-fs`. Rust refuses every other kind of link, and no
capability gives the UI access to that plugin.

**Sending a document to AI (opt-in)**

1. From an open document, the user taps "Ask AI about this document".
   Rust creates a chat titled with the file name and stores the text
   with it (`document_attachments`, migration 0004). Nothing is sent.
2. The chat shows an attachment card ("Not sent yet" / "Shared").
   On the first message, the UI works out how much of the document
   fits the chosen model's budget beside the question.
3. The UI shows the provider, the exact prefix that will be sent
   (paged like the document reader), the character counts, and a
   warning about quota and possible cost. If nothing fits beside the
   question, it says so instead of asking.
4. If the user agrees, Rust stores that exact prefix and, at send
   time, prepends it to the request as a system line that is never
   saved as a message. Rust re-checks that document plus question
   fit the model before saving or sending anything.
5. If the user declines, nothing is sent and no consent is stored.
   Consent is asked once per attachment; removing the document stops
   future sharing.

**Adding a key**

1. The UI sends the key to Rust once and clears the input.
2. Rust checks the key's basic shape and saves it in the operating system's
   secure store (`keyring-core` crates: Android Keystore, macOS Keychain,
   Windows Credential Manager, Linux Secret Service). If no secure store is
   available, Rust keeps the key in memory for that session only.
3. Rust reports only whether a key exists, and whether it is in secure
   storage or memory. The key never goes back to the UI.

**AI chat**

1. TypeScript selects a model and builds the request without a key.
2. Rust checks the destination, adds the key and sends it over HTTPS.
3. Rust streams the reply to the UI and saves the finished chat.

**Python task (desktop)**

1. TypeScript asks Rust to start a task.
2. Rust starts the sidecar if needed and sends JSON over stdin.
3. Python returns JSON over stdout and logs to stderr.
4. If Python needs an AI call, it asks Rust, which adds the key. The user must
   already have agreed to the content being sent.
5. Rust validates the result; Stop, a crash or the end of the job ends the
   helper, and the next job starts a fresh one.
