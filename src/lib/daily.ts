import * as fs from "node:fs";
import * as path from "node:path";
import type { VaultFolder, VaultNote } from "./vault.js";
import { flattenNotes, loadNote } from "./vault.js";
import { readObsidianConfig } from "./obsidian-config.js";

/**
 * Format a date for daily note file name (YYYY-MM-DD).
 */
export function formatDailyDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Common daily note folder names in Obsidian vaults.
 * Used as fallback if Obsidian config doesn't specify.
 */
const DAILY_FOLDERS = [
  "Daily Notes",
  "daily notes",
  "Daily",
  "daily",
  "Journal",
  "journal",
  "Journals",
  "journals",
  "Days",
];

/**
 * Find the daily notes folder in the vault.
 * First checks Obsidian config, then falls back to common folder names.
 */
export function findDailyFolder(vaultPath: string): string | null {
  // Check Obsidian config first
  const config = readObsidianConfig(vaultPath);
  if (config.dailyNotesFolder) {
    const configPath = path.join(vaultPath, config.dailyNotesFolder);
    if (fs.existsSync(configPath) && fs.statSync(configPath).isDirectory()) {
      return config.dailyNotesFolder;
    }
    // Config folder doesn't exist yet — we'll create it
    return config.dailyNotesFolder;
  }

  // Fallback: check common folder names
  for (const folder of DAILY_FOLDERS) {
    const fullPath = path.join(vaultPath, folder);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
      return folder;
    }
  }
  return null;
}

/**
 * Get or create today's daily note.
 * Returns the loaded VaultNote and whether it was newly created.
 */
export function getOrCreateDailyNote(
  vaultPath: string,
  vault: VaultFolder,
  date: Date = new Date(),
): { note: VaultNote; created: boolean } {
  const dateStr = formatDailyDate(date);
  const allNotes = flattenNotes(vault);

  // Check if daily note already exists
  const existing = allNotes.find((n) => n.name === dateStr);
  if (existing) {
    return { note: loadNote(existing), created: false };
  }

  // Find or create daily folder
  let dailyFolder = findDailyFolder(vaultPath);
  if (!dailyFolder) {
    dailyFolder = "Daily Notes";
  }

  const folderPath = path.join(vaultPath, dailyFolder);
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  // Create the daily note
  const filePath = path.join(vaultPath, dailyFolder, `${dateStr}.md`);
  const dayName = date.toLocaleDateString("en-US", { weekday: "long" });
  const content = `---
date: ${dateStr}
tags: [daily]
---

# ${dayName}, ${date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}

## Tasks

- [ ] 

## Notes

`;

  fs.writeFileSync(filePath, content, "utf-8");

  const note: VaultNote = {
    path: filePath,
    relativePath: path.join(dailyFolder, `${dateStr}.md`),
    name: dateStr,
  };

  return { note: loadNote(note), created: true };
}

/**
 * Navigate to previous/next daily note.
 */
export function getAdjacentDailyNote(
  vault: VaultFolder,
  currentDate: string,
  direction: "prev" | "next",
): VaultNote | null {
  const allNotes = flattenNotes(vault);

  // Find all notes that look like dates (YYYY-MM-DD)
  const dateNotes = allNotes
    .filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const currentIndex = dateNotes.findIndex((n) => n.name === currentDate);
  if (currentIndex === -1) return null;

  const targetIndex = direction === "prev" ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= dateNotes.length) return null;

  return loadNote(dateNotes[targetIndex]!);
}
