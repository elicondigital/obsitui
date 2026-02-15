import * as fs from "node:fs";
import * as path from "node:path";
import { readObsidianConfig } from "./obsidian-config.js";

export interface Template {
  /** Display name (file name without .md) */
  name: string;
  /** Absolute file path */
  path: string;
  /** Relative path from vault root */
  relativePath: string;
}

/**
 * Common template folder names used as fallback if Obsidian config
 * doesn't specify a templates folder.
 */
const TEMPLATE_FOLDERS = [
  "Templates",
  "templates",
  "Template",
  "template",
  "_templates",
];

/**
 * Find the templates folder in the vault.
 * Checks Obsidian config first, then common folder names.
 * Returns null if no templates folder is found.
 */
export function findTemplatesFolder(vaultPath: string): string | null {
  const config = readObsidianConfig(vaultPath);
  if (config.templatesFolder) {
    const configPath = path.join(vaultPath, config.templatesFolder);
    if (fs.existsSync(configPath) && fs.statSync(configPath).isDirectory()) {
      return config.templatesFolder;
    }
  }

  for (const folder of TEMPLATE_FOLDERS) {
    const fullPath = path.join(vaultPath, folder);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
      return folder;
    }
  }

  return null;
}

/**
 * List all templates in the vault's template folder.
 * Returns empty array if no template folder exists.
 */
export function listTemplates(vaultPath: string): Template[] {
  const folder = findTemplatesFolder(vaultPath);
  if (!folder) return [];

  const folderPath = path.join(vaultPath, folder);
  const templates: Template[] = [];

  try {
    const entries = fs.readdirSync(folderPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        templates.push({
          name: path.basename(entry.name, ".md"),
          path: path.join(folderPath, entry.name),
          relativePath: path.join(folder, entry.name),
        });
      }
    }
  } catch {
    // Ignore read errors
  }

  templates.sort((a, b) => a.name.localeCompare(b.name));
  return templates;
}

/**
 * Read a template's content.
 */
export function readTemplate(templatePath: string): string {
  return fs.readFileSync(templatePath, "utf-8");
}

/**
 * Apply basic template variables.
 * Replaces common Obsidian template variables:
 *   {{title}}  - the note's name
 *   {{date}}   - today's date (YYYY-MM-DD)
 *   {{time}}   - current time (HH:MM)
 */
export function applyTemplateVariables(
  content: string,
  noteName: string,
): string {
  const now = new Date();
  const date = now.toISOString().split("T")[0]!;
  const time = now.toTimeString().slice(0, 5);

  return content
    .replace(/\{\{title\}\}/gi, noteName)
    .replace(/\{\{date\}\}/gi, date)
    .replace(/\{\{time\}\}/gi, time);
}
