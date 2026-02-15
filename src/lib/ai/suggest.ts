/**
 * AI-powered suggestions: tags, links, daily note auto-fill.
 */

import type { AIProviderConfig, ChatMessage } from "./provider.js";
import { chat } from "./provider.js";
import type { VaultNote } from "../vault.js";
import { loadNote, flattenNotes } from "../vault.js";
import type { VaultFolder } from "../vault.js";

// ─── Tag Suggestions ───

const TAG_SYSTEM_PROMPT = `You suggest tags for a note based on its content and existing tags in the vault.

Rules:
- Suggest 2-5 relevant tags
- Use existing tags from the vault when they fit (prefer consistency)
- Use lowercase, kebab-case (e.g., "machine-learning", not "Machine Learning")
- Return ONLY a JSON array of tag strings, nothing else
- Example: ["architecture", "design-patterns", "backend"]`;

export async function suggestTags(
  config: AIProviderConfig,
  noteName: string,
  noteContent: string,
  existingTags: string[],
): Promise<string[]> {
  const truncated = noteContent.slice(0, 4000);
  const tagSample = existingTags.slice(0, 50).join(", ");

  const response = await chat(
    config,
    [{
      role: "user",
      content: `Note: "${noteName}"\n\nContent:\n${truncated}\n\nExisting vault tags: ${tagSample || "none yet"}\n\nSuggest tags:`,
    }],
    TAG_SYSTEM_PROMPT,
  );

  try {
    const tags = JSON.parse(response.content);
    if (Array.isArray(tags)) {
      return tags.filter((t): t is string => typeof t === "string");
    }
  } catch {
    // Try to extract tags from non-JSON response
    const matches = response.content.match(/#?([\w-]+)/g);
    if (matches) {
      return matches.map((m) => m.replace(/^#/, "")).slice(0, 5);
    }
  }

  return [];
}

// ─── Link Suggestions ───

const LINK_SYSTEM_PROMPT = `You identify notes that should be linked from the current note but aren't.

Rules:
- Analyze the note content and find concepts that match other notes in the vault
- Only suggest links to notes that actually exist in the provided list
- Return ONLY a JSON array of objects: [{"target": "Note Name", "reason": "brief reason"}]
- Limit to 5 most relevant suggestions
- Don't suggest notes that are already linked`;

export interface LinkSuggestion {
  target: string;
  reason: string;
}

export async function suggestLinks(
  config: AIProviderConfig,
  noteName: string,
  noteContent: string,
  existingLinks: string[],
  allNoteNames: string[],
): Promise<LinkSuggestion[]> {
  const truncated = noteContent.slice(0, 4000);
  const noteNamesSample = allNoteNames
    .filter((n) => n !== noteName && !existingLinks.includes(n))
    .slice(0, 100)
    .join(", ");

  if (!noteNamesSample) return [];

  const response = await chat(
    config,
    [{
      role: "user",
      content: `Current note: "${noteName}"\nExisting links: ${existingLinks.join(", ") || "none"}\n\nContent:\n${truncated}\n\nAvailable notes to link to: ${noteNamesSample}\n\nSuggest links:`,
    }],
    LINK_SYSTEM_PROMPT,
  );

  try {
    const suggestions = JSON.parse(response.content);
    if (Array.isArray(suggestions)) {
      return suggestions
        .filter((s): s is LinkSuggestion =>
          typeof s === "object" && typeof s.target === "string" && typeof s.reason === "string",
        )
        .filter((s) => allNoteNames.includes(s.target))
        .slice(0, 5);
    }
  } catch {
    // Non-parseable response
  }

  return [];
}

// ─── Daily Note Auto-Fill ───

const DAILY_SYSTEM_PROMPT = `You help create a daily note by analyzing yesterday's activity.

Rules:
- List any unfinished tasks (checkboxes that are unchecked: "- [ ]")
- Summarize what was worked on in 2-3 bullet points
- Suggest focus areas for today based on recent activity
- Use markdown formatting
- Be concise — this is a quick-start section, not an essay`;

export async function generateDailyContent(
  config: AIProviderConfig,
  yesterdayNote: VaultNote | null,
  recentNotes: VaultNote[],
): Promise<string> {
  const parts: string[] = [];

  if (yesterdayNote) {
    const loaded = yesterdayNote.content ? yesterdayNote : loadNote(yesterdayNote);
    if (loaded.content) {
      parts.push(`Yesterday's note (${yesterdayNote.name}):\n${loaded.content.slice(0, 3000)}`);
    }
  }

  if (recentNotes.length > 0) {
    const recentSummary = recentNotes
      .slice(0, 5)
      .map((n) => {
        const loaded = n.content ? n : loadNote(n);
        return `- ${n.name}: ${(loaded.content ?? "").slice(0, 200)}`;
      })
      .join("\n");
    parts.push(`Recently modified notes:\n${recentSummary}`);
  }

  if (parts.length === 0) {
    return ""; // Nothing to auto-fill from
  }

  const response = await chat(
    config,
    [{
      role: "user",
      content: `Based on the following context, generate content for today's daily note:\n\n${parts.join("\n\n")}`,
    }],
    DAILY_SYSTEM_PROMPT,
  );

  return response.content;
}

// ─── Generate Note from Prompt ───

const GENERATE_SYSTEM_PROMPT = `You generate well-structured markdown notes for an Obsidian vault.

Rules:
- Use proper markdown formatting (headings, lists, bold, etc.)
- Include a YAML frontmatter block with appropriate tags
- Structure the content logically
- Include [[wiki-links]] to related concepts where appropriate
- Be thorough but not verbose
- Match the style of the provided context notes if any`;

export async function generateNote(
  config: AIProviderConfig,
  prompt: string,
  contextNotes: VaultNote[],
): Promise<string> {
  let context = "";
  if (contextNotes.length > 0) {
    context = "\n\nHere are some existing notes for style reference:\n" +
      contextNotes.slice(0, 3).map((n) => {
        const loaded = n.content ? n : loadNote(n);
        return `--- ${n.name} ---\n${(loaded.content ?? "").slice(0, 1000)}`;
      }).join("\n\n");
  }

  const response = await chat(
    config,
    [{
      role: "user",
      content: `Generate a note based on this description: ${prompt}${context}`,
    }],
    GENERATE_SYSTEM_PROMPT,
  );

  return response.content;
}
