import * as fs from "node:fs";
import * as path from "node:path";

export interface ObsidianConfig {
  /** Daily notes folder path (relative to vault root) */
  dailyNotesFolder: string | null;
  /** Daily notes date format */
  dailyNotesFormat: string | null;
  /** Default location for new notes */
  newFileLocation: string | null;
}

/**
 * Read Obsidian configuration from the .obsidian directory.
 * Returns defaults if config files don't exist.
 */
export function readObsidianConfig(vaultPath: string): ObsidianConfig {
  const config: ObsidianConfig = {
    dailyNotesFolder: null,
    dailyNotesFormat: null,
    newFileLocation: null,
  };

  // Read daily-notes plugin config
  const dailyNotesPath = path.join(vaultPath, ".obsidian", "daily-notes.json");
  try {
    if (fs.existsSync(dailyNotesPath)) {
      const data = JSON.parse(fs.readFileSync(dailyNotesPath, "utf-8"));
      if (data.folder) config.dailyNotesFolder = data.folder;
      if (data.format) config.dailyNotesFormat = data.format;
    }
  } catch {
    // Ignore parse errors
  }

  // Also check community plugin: periodic-notes
  const periodicNotesPath = path.join(
    vaultPath,
    ".obsidian",
    "plugins",
    "periodic-notes",
    "data.json",
  );
  try {
    if (fs.existsSync(periodicNotesPath) && !config.dailyNotesFolder) {
      const data = JSON.parse(fs.readFileSync(periodicNotesPath, "utf-8"));
      if (data?.daily?.folder) config.dailyNotesFolder = data.daily.folder;
      if (data?.daily?.format) config.dailyNotesFormat = data.daily.format;
    }
  } catch {
    // Ignore
  }

  // Read app.json for default new file location
  const appJsonPath = path.join(vaultPath, ".obsidian", "app.json");
  try {
    if (fs.existsSync(appJsonPath)) {
      const data = JSON.parse(fs.readFileSync(appJsonPath, "utf-8"));
      if (data.newFileFolderPath) config.newFileLocation = data.newFileFolderPath;
    }
  } catch {
    // Ignore
  }

  return config;
}
