/** Temporary simple English. The Owner has not chosen the final languages. */
export const text = {
  appName: "AI Labs",
  navLabel: "Main",
  notReady: "Not available yet",
  chat: {
    name: "AI Chat",
    heading: "AI Chat",
    description: "Ask questions using your own AI provider key.",
    empty: "No messages yet. Write a message below to start.",
    conversation: "Conversation",
    newChat: "New chat",
    allChats: "All chats",
    backToConversation: "Back to conversation",
    currentlyOpen: "Open",
    cancel: "Cancel",
    retry: "Try again",
    chatsLoading: "Loading your chats…",
    chatsEmpty: "No chats yet. Send a message and it will appear here.",
    chatsLoadFailed: "Your chats couldn't be loaded.",
    showMoreChats: "Show more chats",
    openChat: (title: string) => `Open chat ${title}`,
    renameChat: (title: string) => `Rename ${title}`,
    deleteChat: (title: string) => `Delete ${title}`,
    renameTitle: "Rename chat",
    renameDescription: "Give this chat a new name.",
    renameLabel: "Chat title",
    renameSave: "Save name",
    renameInvalid: "Give the chat a name of up to 200 characters.",
    renameFailed: "The name couldn't be saved. Try again.",
    deleteChatTitle: "Delete this chat?",
    deleteChatDescription: (title: string) =>
      `"${title}" and all its messages will be permanently deleted from this device. This cannot be undone.`,
    deleteChatConfirm: "Delete chat",
    deleteFailed: "The chat couldn't be deleted. Try again.",
    inputLabel: "Message",
    inputPlaceholder: "Type a message",
    send: "Send",
    document: {
      attached: (name: string) => `Document attached: ${name}`,
      characters: (count: number) => `${count.toLocaleString()} characters`,
      notSentYet: "Not sent yet",
      shared: "Shared with the model",
      remove: "Remove document",
      removeTitle: "Remove this document?",
      removeDescription: (name: string) =>
        `"${name}" will no longer be sent with your messages. Text already sent can't be taken back.`,
      removeFailed: "The document couldn't be removed. Try again.",
      shareTitle: "Share this document with the model?",
      shareDescription: (name: string) =>
        `Only the text shown below from "${name}" will be sent to OpenRouter with your message.`,
      shareAll: (total: number) =>
        `All ${total.toLocaleString()} characters will be sent.`,
      sharePart: (sent: number, total: number) =>
        `Only the first ${sent.toLocaleString()} of ${total.toLocaleString()} characters will be sent.`,
      shareWarnings: [
        "Once sent, the text leaves this device and can't be taken back.",
        "It is sent with your OpenRouter key. If the model's free limit is reached, the message may fail or your key's credits may be charged.",
      ],
      previewLabel: "Text that will be sent",
      previousPart: "Previous part",
      nextPart: "Next part",
      part: (current: number, total: number) => `Part ${current} of ${total}`,
      shareConfirm: "Send with my message",
      shareFailed: "The document couldn't be shared. Try again.",
      tooLongForDocument:
        "This document plus your message is too long for this model. Shorten the message, pick a model with a larger context, or remove the document.",
    },
    stop: "Stop",
    thinking: "Thinking…",
    replying: "Replying…",
    you: "You",
    assistant: "Assistant",
    needKey: "Add your OpenRouter key above to send messages.",
    chooseModel: "Choose a free model above to send a message.",
    loadFailed: "Your saved messages couldn't be loaded.",
    errors: {
      no_key: "Add your OpenRouter key above to send messages.",
      invalid_key: "OpenRouter didn't accept the key. Check it and try again.",
      insufficient_credits:
        "This key has no credits for that model. Pick another free model or check the key at OpenRouter.",
      model_unavailable:
        "That model is no longer available. Pick another free model above.",
      model_not_free:
        "That model is not listed as $0 by OpenRouter. Pick a free model above.",
      rate_limited:
        "OpenRouter is rate-limiting that model. Wait a moment, then try again.",
      offline: "Couldn't reach OpenRouter. Check the connection and try again.",
      server_error: "OpenRouter had a server error. Try again in a moment.",
      bad_response: "OpenRouter sent an unexpected reply. Try again.",
      too_long:
        "That message is too long for this model. Shorten it or pick a model with more tokens.",
      busy: "A reply is already being written.",
      invalid_input: "Write a message first.",
      not_found: "That chat couldn't be found.",
      unavailable: "Something went wrong. Try again.",
      app_required:
        "Sending messages only works in the installed app, not in a browser.",
      unknown: "Something went wrong. Try again.",
    },
    apiKey: {
      heading: "OpenRouter API key",
      notSet:
        "Add your OpenRouter key to use AI Chat. It is saved only on this device.",
      saved: "An OpenRouter key is saved on this device.",
      sessionOnly:
        "Secure storage is not available on this device. The key is kept only in memory and must be entered again when the app closes.",
      checking: "Checking for a saved key…",
      add: "Add API key",
      replace: "Replace key",
      remove: "Remove key",
      addTitle: "Add your OpenRouter key",
      replaceTitle: "Replace your OpenRouter key",
      description:
        "Paste the key from your OpenRouter account. It is sent to the app once and saved in your device's secure storage.",
      inputLabel: "OpenRouter API key",
      placeholder: "sk-or-v1-…",
      show: "Show key",
      hide: "Hide key",
      save: "Save key",
      cancel: "Cancel",
      removeTitle: "Remove the API key?",
      removeDescription:
        "AI Chat will stop working until you add a key again. The key at OpenRouter itself is not changed.",
      errors: {
        invalid_input:
          "That does not look like an API key. Paste the full key, without spaces.",
        unavailable:
          "The key couldn't be saved. Check that the device has free space, then try again.",
        app_required:
          "API keys only work in the installed app, not in a browser.",
        unknown: "Something went wrong. Try again.",
      },
    },
    freeModels: {
      heading: "Free models",
      description:
        "Models listed as $0 by OpenRouter. The limits set by OpenRouter still apply. Tap a model to use it for sending.",
      loading: "Checking for a saved model list…",
      noneYet: "No model list yet. Refresh to load it.",
      count: (count: number) =>
        `${count} ${count === 1 ? "model" : "models"} listed as $0.`,
      updated: (date: string) => `Updated ${date}.`,
      stale: "This list may be out of date.",
      updateFailed: "Couldn't update the list. Showing the saved list.",
      tokens: (count: number) => `${count.toLocaleString()} tokens`,
      selected: "Selected",
      showMore: "Show more models",
      refresh: "Refresh list",
      refreshing: "Updating…",
      errors: {
        unavailable:
          "The model list couldn't be loaded. Check the connection, then try Refresh.",
        app_required:
          "The model list only works in the installed app, not in a browser.",
        unknown: "Something went wrong. Try Refresh again.",
      },
    },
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
    formats: ["Text (.txt)", "Markdown (.md)", "PDF (.pdf)"],
    filterName: "Text, Markdown and PDF",
    choose: "Choose a file",
    opening: "Opening…",
    askAi: "Ask AI about this document",
    asking: "Opening chat…",
    askFailed: "The document couldn't be attached to a chat. Try again.",
    empty: "No document open.",
    emptyFile: "This file is empty.",
    previous: "Previous",
    next: "Next",
    part: (current: number, total: number) => `Part ${current} of ${total}`,
    errors: {
      too_large: "This file is too large. Choose a file of 5 MB or less.",
      unsupported_format:
        "This file type isn't supported. Choose a .txt, .md or .pdf file.",
      unsupported_location:
        "This file's location isn't supported. Save a copy on this device, then try again.",
      encrypted_pdf:
        "This PDF is password-protected. Remove the password in your PDF app, then try again.",
      no_text_found:
        "No selectable text was found in this PDF. It may be scanned pages or pictures. Reading those isn't built yet.",
      not_utf8:
        "This file's text format isn't supported. Save it as UTF-8 in a text editor, then try again.",
      read_failed:
        "This file couldn't be read. Check that it still exists and that you can open it, then try again.",
      app_required:
        "Files can only be opened in the installed app, not in a browser.",
      unknown: "Something went wrong. Try opening the file again.",
    },
  },
  advanced: {
    name: "Advanced",
    heading: "Advanced",
    description:
      "Bigger questions, worked through step by step with a Python helper on this computer.",
    checking: "Checking for the Python helper…",
    desktopOnlyTitle: "Desktop only",
    desktopOnly:
      "These step-by-step tools run a Python helper on a computer (Windows, Mac or Linux), so they are not available on a phone. AI Chat still works here as usual.",
    unavailableTitle: "Python helper not found",
    unavailable:
      "The built-in Python helper could not be found on this computer. Ordinary AI Chat still works; reinstalling the app should restore the helper.",
    questionLabel: "Your question",
    questionPlaceholder: "Ask something that needs several steps…",
    attachFile: "Attach a file (optional)",
    attaching: "Opening…",
    attached: (name: string) => `Attached: ${name}`,
    removeFile: "Remove",
    run: "Run step by step",
    running: "Working…",
    stop: "Stop",
    stepsHeading: "Steps",
    step: (number: number) => `Step ${number}`,
    finalAnswer: "Answer",
    stopped: "Stopped.",
    needKey: "Add your OpenRouter key in AI Chat to use this.",
    chooseModel: "Choose a free model above to run.",
    somethingWrong: "Something went wrong. Try again.",
    errors: {
      desktop_only:
        "These tools only run on a computer (Windows, Mac or Linux).",
      busy: "A run is already in progress. Stop it first.",
      invalid_input: "Write a question first.",
      no_key: "Add your OpenRouter key in AI Chat to use this.",
      invalid_key:
        "OpenRouter didn't accept the key. Check it in AI Chat and try again.",
      insufficient_credits:
        "This key has no credits for that model. Pick another free model or check the key at OpenRouter.",
      model_unavailable:
        "That model is no longer available. Pick another free model above.",
      model_not_free:
        "That model is not listed as $0 by OpenRouter. Pick a free model above.",
      rate_limited:
        "OpenRouter is rate-limiting that model. Wait a moment, then try again.",
      offline: "Couldn't reach OpenRouter. Check the connection and try again.",
      server_error: "OpenRouter had a server error. Try again in a moment.",
      bad_response: "OpenRouter sent an unexpected reply. Try again.",
      too_long: "That question is too long. Shorten it and try again.",
      unavailable: "Something went wrong. Try again.",
      app_required:
        "These tools only work in the installed app, not in a browser.",
      sidecar_unavailable:
        "The Python helper could not be found on this computer. Reinstalling the app should restore it.",
      sidecar_failed:
        "The Python helper stopped unexpectedly. Try again; ordinary AI Chat still works.",
      too_many_steps:
        "The helper ran out of steps without reaching an answer. Try a narrower question.",
      cancelled: "Stopped.",
      unknown: "Something went wrong. Try again.",
    },
  },
} as const;
