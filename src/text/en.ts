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
    notReady:
      "This is a preview of the screen. Notes can't be saved yet, and text you type is lost when you close the app.",
    titleLabel: "Title",
    titlePlaceholder: "Note title",
    bodyLabel: "Note",
    bodyPlaceholder: "Write your note",
    save: "Save note",
  },
  documents: {
    name: "Documents",
    heading: "Document Reading",
    description: "Read files on this device, without a key or internet.",
    notReady: "This is a preview of the screen. You can't open files yet.",
    formatsHeading: "Planned file types",
    formats: ["Text (.txt)", "Markdown (.md)", "PDF with selectable text"],
    choose: "Choose a file",
    readerLabel: "Document text",
    empty: "No document open.",
  },
} as const;
