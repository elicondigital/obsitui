import matter from "gray-matter";

export interface ParsedNote {
  data: Record<string, unknown>;
  content: string;
  /** Number of raw lines before the body (0 when there is no frontmatter). */
  bodyLine: number;
}

const refuse = {
  parse: (): object => {
    throw new Error("JavaScript frontmatter is not supported");
  },
};

/**
 * Parse a note's frontmatter. Throws on invalid YAML.
 *
 * Always use this instead of calling gray-matter directly: by default it evals
 * `---js` blocks, and caches (and shares) parsed objects between calls.
 */
export function parseFrontmatter(raw: string): ParsedNote {
  const parsed = matter(raw, { engines: { js: refuse, javascript: refuse } });
  const prefix = raw.endsWith(parsed.content)
    ? raw.slice(0, raw.length - parsed.content.length)
    : "";
  return {
    data: parsed.data as Record<string, unknown>,
    content: parsed.content,
    bodyLine: prefix.split("\n").length - 1,
  };
}

const BLOCK = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?=\r?\n|$)/;

function yamlTag(tag: string): string {
  const plain = /^[A-Za-z_][\w/-]*$/.test(tag) && !/^(true|false|null|yes|no|on|off)$/i.test(tag);
  return plain ? tag : JSON.stringify(tag);
}

/**
 * Add a tag by editing only the `tags` entry, so comments, dates and
 * formatting elsewhere in the frontmatter survive. Returns null if present.
 */
export function insertTag(raw: string, tag: string): string | null {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const block = raw.match(BLOCK);
  if (!block) {
    if (raw.startsWith("---") && !/^---+\s*\r?\n/.test(raw)) {
      throw new Error("Unsupported frontmatter format");
    }
    return ["---", `tags: [${yamlTag(tag)}]`, "---", raw].join(eol);
  }

  const { data } = parseFrontmatter(raw);
  const existing = Array.isArray(data.tags)
    ? data.tags.map(String)
    : typeof data.tags === "string"
      ? data.tags.split(",").map((t) => t.trim()).filter(Boolean)
      : [];
  if (existing.includes(tag)) return null;

  const lines = (block[1] ?? "").split(/\r?\n/).filter((l, i, all) => all.length > 1 || l !== "");
  const at = lines.findIndex((l) => /^tags\s*:/.test(l));
  const flow = `tags: [${[...existing, tag].map(yamlTag).join(", ")}]`;

  if (at === -1) {
    lines.push(flow);
  } else {
    const value = lines[at]!.replace(/^tags\s*:/, "").trim();
    let lastItem = at;
    while (/^\s*-\s/.test(lines[lastItem + 1] ?? "")) lastItem++;
    if (lastItem > at) {
      const indent = lines[lastItem]!.match(/^\s*/)![0];
      lines.splice(lastItem + 1, 0, `${indent}- ${yamlTag(tag)}`);
    } else if (value.startsWith("[") && !value.includes("]")) {
      throw new Error("Multi-line tags list: edit the note to add this tag");
    } else if (value.startsWith("[") && existing.length > 0) {
      const close = lines[at]!.lastIndexOf("]");
      lines[at] = `${lines[at]!.slice(0, close).trimEnd()}, ${yamlTag(tag)}${lines[at]!.slice(close)}`;
    } else {
      lines[at] = flow;
    }
  }
  return ["---", ...lines, "---"].join(eol) + raw.slice(block[0].length);
}
