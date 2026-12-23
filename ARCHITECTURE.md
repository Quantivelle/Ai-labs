# ARCHITECTURE.md: The Map

How the app is organized and how data moves through it. Rules live in
`AGENTS.md`; current status lives in `PROGRESS.md`.

**Everything below is planned.** The repository contains only documentation so
far. When a part is built, change its status here.

## 1. Overview

An installed Tauri 2 app for desktop and Android. There is no project-owned
server.

```text
+------------------------------------------------------+
| UI and logic: React + TypeScript (Tauri webview)     |
| screens, AI orchestration, provider adapters, MCP    |
+--------------------------+---------------------------+
                           | typed Tauri commands and events
+--------------------------v---------------------------+
| Core: Rust                                           |
| database, key store, network, files, terminal, jobs  |
+------+-------------------+--------------------+------+
       |                   |                    |
    SQLite          Python engine          AI, search and
   (on device)      (desktop only)         MCP services
                    JSON over stdio        (HTTPS)
```

## 2. Folder structure

```text
/
├── AGENTS.md
├── ARCHITECTURE.md
├── PROGRESS.md
├── README.md
├── index.html              # Vite entry file (allowed exception)
├── package.json            # Scripts, run with Bun
├── vite.config.ts
├── tsconfig.json
├── src/                    # TypeScript
│   ├── main.tsx            # App entry point
│   ├── styles.css          # Tailwind import and tokens (allowed exception)
│   ├── components/         # Shared components
│   │   └── ui/             # shadcn/ui components
│   ├── features/           # One folder per feature
│   │   ├── lessons/
│   │   ├── notes/
│   │   ├── quiz/
│   │   ├── tutor/
│   │   └── settings/
│   ├── ai/                 # Orchestrator, adapters, tools, MCP
│   ├── lib/                # Helpers and Rust command wrappers
│   └── text/               # All text shown to users
├── src-tauri/              # Rust
│   ├── src/
│   ├── migrations/         # SQL migrations
│   ├── capabilities/       # Tauri permissions
│   └── tauri.conf.json
└── python/                 # Python engine
    ├── engine/
    └── tests/
```

Create folders only when the first real file needs them.

## 3. Core modules

### TypeScript

| Module | Path | Purpose | Status |
| --- | --- | --- | --- |
| App shell | `src/main.tsx` | Start the app, navigation, theme, error screen | Planned |
| Command wrappers | `src/lib/commands/` | The only place that calls Rust; checks inputs and results | Planned |
| Settings and keys | `src/features/settings/` | Add, replace and delete API keys; preferences | Planned |
| Lessons | `src/features/lessons/` | Show lessons and track progress | Planned |
| Notes | `src/features/notes/` | Create, edit and search notes | Planned |
| Quiz | `src/features/quiz/` | Run quizzes, score them, save results | Planned |
| AI tutor | `src/features/tutor/` | Chat screen for the connected provider | Planned |
| Orchestrator | `src/ai/orchestrator.ts` | Run agent steps, enforce limits, support Stop | Planned |
| Provider adapters | `src/ai/providers/` | One adapter per AI provider, one shared interface | Planned |
| Search adapters | `src/ai/search/` | One adapter per web search provider | Planned |
| Agent tools | `src/ai/tools/` | Tools the AI may request, with user approval | Planned |
| MCP client | `src/ai/mcp/` | Connect to MCP servers | Planned |

### Rust

| Module | Path | Purpose | Status |
| --- | --- | --- | --- |
| Commands | `src-tauri/src/commands/` | Commands the UI may call | Planned |
| Database | `src-tauri/src/db/` | Open SQLite, run migrations and queries | Planned |
| Key store | `src-tauri/src/keys/` | Save, use and delete keys in the secure store | Planned |
| Network | `src-tauri/src/net/` | Attach keys, send requests, stream replies | Planned |
| Files | `src-tauri/src/files/` | Fast file reading, import and export | Planned |
| Jobs | `src-tauri/src/jobs/` | Background work with progress and cancel | Planned |
| Python host | `src-tauri/src/python/` | Start, stop and talk to Python (desktop) | Planned |
| Terminal | `src-tauri/src/terminal/` | Run approved commands (desktop) | Planned |

### Python (desktop only)

| Module | Path | Purpose | Status |
| --- | --- | --- | --- |
| Entry point | `python/engine/main.py` | Read JSON requests, return JSON results | Planned |
| RLM engine | `python/engine/rlm/` | Recursive AI workflows over long content | Planned |
| Documents | `python/engine/documents/` | Extract text and data from documents | Planned |
| Analysis | `python/engine/analysis/` | Data analysis and file generation | Planned |
| Code runner | `python/engine/runner/` | Run generated code | Blocked: isolation design |

## 4. Data flow

### Saving data (example: a note)

1. The student types a note in the UI.
2. TypeScript validates it and calls a wrapper in `src/lib/commands/`.
3. Rust validates it again and writes it to SQLite in a transaction.
4. Rust returns the saved record.
5. The UI updates. If saving fails, it keeps the typed text and shows an error.

SQLite is the source of truth. React state is only a temporary copy.

### Adding an API key

1. The user enters a key in Settings.
2. The UI sends it to Rust once and clears the input.
3. Rust saves it in the operating system's secure store.
4. From then on, the UI is told only whether a key exists.

### Asking the AI tutor

1. The orchestrator builds the request, without a key, through an adapter.
2. Rust checks that the address belongs to that provider, then adds the key.
3. Rust sends the request over HTTPS and streams the reply as Tauri events.
4. The UI shows the reply; Rust saves the finished chat to SQLite.
5. If the AI requests a tool, the app applies the approval rules in `AGENTS.md`
   before running it.

### Running a Python task (desktop)

1. TypeScript asks Rust to start a task.
2. Rust starts the engine if needed and sends a JSON request over stdin.
3. Python returns progress and results as JSON over stdout. Logs go to stderr.
4. If the task needs an AI call, Python asks through the same channel. The
   request follows the AI flow above, so Python never receives a key.
5. Rust validates the result and stops the engine when it is idle.

## 5. API routes

There are **no server routes**. Tauri commands are local calls inside the app,
not web endpoints. Outside requests go from Rust directly to the provider the
user chose, with that user's key.

| Service | Used for | Without it |
| --- | --- | --- |
| AI provider | Tutor and agent features | Lessons, notes and quizzes still work |
| Search provider | Web search | Search is hidden |
| Remote MCP server | Extra tools | Those tools are hidden |

## 6. Data storage

| Data | Location |
| --- | --- |
| Lesson progress, quiz results, notes | SQLite |
| Chat history, reminders, settings | SQLite |
| Search indexes and file metadata | SQLite |
| API keys | Operating system's secure store |
| Imported and generated files | App data folder, with metadata in SQLite |

Proposed first tables: `lessons`, `lesson_progress`, `notes`, `quizzes`,
`quiz_attempts`, `chats`, `messages`, `reminders`, `settings`. The final schema
is defined by the migrations.

## 7. Platform differences

| Feature | Desktop | Android |
| --- | --- | --- |
| Lessons, notes, quizzes | Yes | Yes |
| AI tutor with the user's key | Yes | Yes |
| Python engine | Yes | No: fallback or "Available on desktop" |
| Code editor | Monaco | Plain text area |
| Terminal and local MCP servers | Yes | No |
| Remote MCP servers | Yes | Yes |
