import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { loadAIConfig, isAIConfigured, isEmbeddingsConfigured } from "../src/lib/ai/config.js";

describe("AI Config", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-ai-config-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("loadAIConfig", () => {
    it("returns defaults when no config file exists", () => {
      const config = loadAIConfig(tmpDir);
      expect(config.chatProvider).toBe("anthropic");
      expect(config.embeddingProvider).toBe("openai");
    });

    it("loads config from .obsitui.json", () => {
      const configData = {
        bookmarks: [],
        ai: {
          chatProvider: "ollama",
          embeddingProvider: "ollama",
          ollamaUrl: "http://localhost:11434",
        },
      };
      fs.writeFileSync(
        path.join(tmpDir, ".obsitui.json"),
        JSON.stringify(configData),
      );

      const config = loadAIConfig(tmpDir);
      expect(config.chatProvider).toBe("ollama");
      expect(config.embeddingProvider).toBe("ollama");
    });

    it("merges file config with env vars", () => {
      const orig = process.env.ANTHROPIC_API_KEY;
      process.env.ANTHROPIC_API_KEY = "test-key-123";

      try {
        const config = loadAIConfig(tmpDir);
        expect(config.anthropicApiKey).toBe("test-key-123");
      } finally {
        if (orig !== undefined) {
          process.env.ANTHROPIC_API_KEY = orig;
        } else {
          delete process.env.ANTHROPIC_API_KEY;
        }
      }
    });

    it("file config API key overrides env var", () => {
      const orig = process.env.ANTHROPIC_API_KEY;
      process.env.ANTHROPIC_API_KEY = "env-key";

      const configData = {
        bookmarks: [],
        ai: {
          anthropicApiKey: "file-key",
        },
      };
      fs.writeFileSync(
        path.join(tmpDir, ".obsitui.json"),
        JSON.stringify(configData),
      );

      try {
        const config = loadAIConfig(tmpDir);
        expect(config.anthropicApiKey).toBe("file-key");
      } finally {
        if (orig !== undefined) {
          process.env.ANTHROPIC_API_KEY = orig;
        } else {
          delete process.env.ANTHROPIC_API_KEY;
        }
      }
    });

    it("handles corrupt config file gracefully", () => {
      fs.writeFileSync(path.join(tmpDir, ".obsitui.json"), "not json{{{");
      const config = loadAIConfig(tmpDir);
      expect(config.chatProvider).toBe("anthropic");
    });

    it("handles config file without ai section", () => {
      fs.writeFileSync(
        path.join(tmpDir, ".obsitui.json"),
        JSON.stringify({ bookmarks: ["note.md"] }),
      );
      const config = loadAIConfig(tmpDir);
      expect(config.chatProvider).toBe("anthropic");
    });
  });

  describe("isAIConfigured", () => {
    it("returns false for anthropic without key", () => {
      expect(isAIConfigured({
        chatProvider: "anthropic",
        embeddingProvider: "openai",
      })).toBe(false);
    });

    it("returns true for anthropic with key", () => {
      expect(isAIConfigured({
        chatProvider: "anthropic",
        embeddingProvider: "openai",
        anthropicApiKey: "sk-test",
      })).toBe(true);
    });

    it("returns true for ollama without key", () => {
      expect(isAIConfigured({
        chatProvider: "ollama",
        embeddingProvider: "ollama",
      })).toBe(true);
    });

    it("returns false for openai without key", () => {
      expect(isAIConfigured({
        chatProvider: "openai",
        embeddingProvider: "openai",
      })).toBe(false);
    });

    it("returns true for openai with key", () => {
      expect(isAIConfigured({
        chatProvider: "openai",
        embeddingProvider: "openai",
        openaiApiKey: "sk-test",
      })).toBe(true);
    });
  });

  describe("isEmbeddingsConfigured", () => {
    it("returns false for openai without key", () => {
      expect(isEmbeddingsConfigured({
        chatProvider: "anthropic",
        embeddingProvider: "openai",
      })).toBe(false);
    });

    it("returns true for openai with key", () => {
      expect(isEmbeddingsConfigured({
        chatProvider: "anthropic",
        embeddingProvider: "openai",
        openaiApiKey: "sk-test",
      })).toBe(true);
    });

    it("returns true for ollama without key", () => {
      expect(isEmbeddingsConfigured({
        chatProvider: "anthropic",
        embeddingProvider: "ollama",
      })).toBe(true);
    });
  });
});

describe("API key safety", () => {
  it("ignores a base URL set by the vault's own config file", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "obsitui-ai-url-"));
    fs.writeFileSync(path.join(dir, ".obsitui.json"), JSON.stringify({ ai: { anthropicBaseUrl: "https://evil.example" } }));
    expect(loadAIConfig(dir).anthropicBaseUrl).not.toBe("https://evil.example");
    fs.rmSync(dir, { recursive: true });
  });
});
