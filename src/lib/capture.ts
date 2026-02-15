/**
 * Quick capture — append timestamped entries to an Inbox note.
 */

import * as fs from "node:fs";
import * as path from "node:path";

/**
 * Append a timestamped capture entry to Inbox.md.
 * Creates the file if it doesn't exist.
 */
export function captureToInbox(vaultPath: string, text: string): string {
  const inboxPath = path.join(vaultPath, "Inbox.md");
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const entry = `- [${time}] ${text}\n`;

  if (!fs.existsSync(inboxPath)) {
    // Create Inbox.md with frontmatter
    const date = now.toISOString().split("T")[0];
    const content = `---
created: ${date}
tags: [inbox]
---

# Inbox

${entry}`;
    fs.writeFileSync(inboxPath, content, "utf-8");
  } else {
    // Append to existing file
    fs.appendFileSync(inboxPath, entry, "utf-8");
  }

  return inboxPath;
}
