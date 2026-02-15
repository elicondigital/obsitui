import { describe, it, expect } from "vitest";
import { extractHeadings } from "../src/lib/outline.js";

describe("extractHeadings", () => {
  it("extracts headings with correct levels and text", () => {
    const content = `# Title
Some text

## Section One
More text

### Subsection

## Section Two`;

    const headings = extractHeadings(content);
    expect(headings).toEqual([
      { level: 1, text: "Title", lineNumber: 0 },
      { level: 2, text: "Section One", lineNumber: 3 },
      { level: 3, text: "Subsection", lineNumber: 6 },
      { level: 2, text: "Section Two", lineNumber: 8 },
    ]);
  });

  it("returns empty array for content with no headings", () => {
    const content = "Just some text\nwith no headings\nat all.";
    expect(extractHeadings(content)).toEqual([]);
  });

  it("returns empty array for empty content", () => {
    expect(extractHeadings("")).toEqual([]);
  });

  it("ignores headings inside code blocks", () => {
    const content = `# Real Heading

\`\`\`markdown
# Not a heading
## Also not a heading
\`\`\`

## Another Real Heading`;

    const headings = extractHeadings(content);
    expect(headings).toHaveLength(2);
    expect(headings[0]!.text).toBe("Real Heading");
    expect(headings[1]!.text).toBe("Another Real Heading");
  });

  it("strips inline formatting from heading text", () => {
    const content = `# **Bold Title**
## _italic_ and ~~struck~~
### \`code\` heading
#### ==highlighted== text`;

    const headings = extractHeadings(content);
    expect(headings[0]!.text).toBe("Bold Title");
    expect(headings[1]!.text).toBe("italic and struck");
    expect(headings[2]!.text).toBe("code heading");
    expect(headings[3]!.text).toBe("highlighted text");
  });

  it("handles all heading levels 1-6", () => {
    const content = `# H1
## H2
### H3
#### H4
##### H5
###### H6`;

    const headings = extractHeadings(content);
    expect(headings).toHaveLength(6);
    for (let i = 0; i < 6; i++) {
      expect(headings[i]!.level).toBe(i + 1);
      expect(headings[i]!.text).toBe(`H${i + 1}`);
    }
  });

  it("does not treat # without space as heading", () => {
    const content = `#NotAHeading
#Also not
# Real Heading`;

    const headings = extractHeadings(content);
    expect(headings).toHaveLength(1);
    expect(headings[0]!.text).toBe("Real Heading");
  });

  it("tracks correct line numbers with blank lines", () => {
    const content = `

# First

Some text


## Second

`;

    const headings = extractHeadings(content);
    expect(headings[0]!.lineNumber).toBe(2);
    expect(headings[1]!.lineNumber).toBe(7);
  });

  it("handles multiple code blocks correctly", () => {
    const content = `# Before

\`\`\`
# In code 1
\`\`\`

## Between

\`\`\`python
# In code 2
\`\`\`

### After`;

    const headings = extractHeadings(content);
    expect(headings).toHaveLength(3);
    expect(headings.map((h) => h.text)).toEqual(["Before", "Between", "After"]);
  });
});
