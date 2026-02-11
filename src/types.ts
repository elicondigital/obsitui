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
  | "confirm";      // confirm dialog (delete)
