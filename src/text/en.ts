/** Temporary simple English. The Owner has not chosen the final languages. */
export const text = {
  appName: "AI Labs",
  navLabel: "Main",
  notReady: "Not available yet",
  chat: {
    name: "AI Chat",
    heading: "AI Chat",
    description: "Ask questions using your own AI provider key.",
    empty: "No messages yet.",
    notReady: "This is a preview of the screen. You can't send messages yet.",
    inputLabel: "Message",
    inputPlaceholder: "Type a message",
    send: "Send",
  },
  notes: {
    name: "Notes",
    heading: "Notes",
    description: "Write notes that stay on this device.",
    privacy:
      "Notes are saved only on this device and are not encrypted. If you uninstall the app, they will be lost.",
    create: "New note",
    searchLabel: "Search notes",
    empty: "No notes yet.",
    noMatches: "No notes match your search.",
    loadMore: "Show more notes",
    untitled: "Untitled note",
    edited: (date: string) => `Edited ${date}`,
    back: "Back to notes",
    newHeading: "New note",
    editHeading: "Edit note",
    titleLabel: "Title",
    titlePlaceholder: "Note title",
    bodyLabel: "Note",
    bodyPlaceholder: "Write your note",
    save: "Save note",
    saved: "Saved.",
    unsaved: "Not saved yet.",
    delete: "Delete",
    cancel: "Cancel",
    deleteTitle: "Delete this note?",
    deleteDescription: "It will be deleted for good. You can't undo this.",
    discardTitle: "Discard your changes?",
    discardDescription: "Changes you haven't saved will be lost.",
    discard: "Discard",
    keepEditing: "Keep editing",
    errors: {
      invalid_input:
        "This couldn't be saved. A title can have up to 200 characters and a note up to 1 MB of text.",
      not_found: "This note no longer exists. It may have been deleted.",
      newer_version:
        "Your notes were saved by a newer version of the app. Update the app to open them.",
      unavailable:
        "Your notes can't be reached. Check that the device has free space, then try again.",
      app_required: "Notes only work in the installed app, not in a browser.",
      unknown: "Something went wrong. Try again.",
    },
  },
  documents: {
    name: "Documents",
    heading: "Document Reading",
    description: "Read files on this device, without a key or internet.",
    formatsHeading: "File types, up to 5 MB",
    formats: ["Text (.txt)", "Markdown (.md)", "PDF (coming soon)"],
    filterName: "Text and Markdown",
    choose: "Choose a file",
    opening: "Opening…",
    empty: "No document open.",
    emptyFile: "This file is empty.",
    previous: "Previous",
    next: "Next",
    part: (current: number, total: number) => `Part ${current} of ${total}`,
    errors: {
      too_large: "This file is too large. Choose a file of 5 MB or less.",
      unsupported_format:
        "This file type isn't supported. Choose a .txt or .md file.",
      unsupported_location:
        "This file's location isn't supported. Save a copy on this device, then try again.",
      pdf_not_ready: "PDF reading is coming soon. Choose a .txt or .md file.",
      not_utf8:
        "This file's text format isn't supported. Save it as UTF-8 in a text editor, then try again.",
      read_failed:
        "This file couldn't be read. Check that it still exists and that you can open it, then try again.",
      app_required:
        "Files can only be opened in the installed app, not in a browser.",
      unknown: "Something went wrong. Try opening the file again.",
    },
  },
} as const;
