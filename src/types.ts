export type Mode =
  | "browse"
  | "view"
  | "search"        // fuzzy finder (Ctrl+P / /)
  | "backlinks"     // backlinks panel
  | "tags"          // tag browser
  | "graph"         // graph view
  | "link-select"   // selecting a [[link]] to follow
  | "command"       // command palette (Ctrl+K)
  | "input"         // text input for file ops
  | "confirm"       // confirm dialog (delete)
  | "bookmarks"     // bookmarks panel
  | "template-pick" // template picker for new notes
  | "ai-chat"       // AI chat panel (RAG)
  | "ai-review"     // review of changes the AI proposed
  | "ai-summary"    // AI note summary
  | "ai-suggestions" // AI tag/link suggestions
  | "kanban"         // kanban board view
  | "edit"           // inline note editing
  | "help"           // shortcut help screen
  | "outline";       // heading outline/TOC panel
