/**
 * AI configuration management.
 *
 * Reads AI settings from .obsitui.json in the vault root.
 * Falls back to environment variables for API keys.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { AIProviderConfig } from "./provider.js";

const CONFIG_FILE = ".obsitui.json";

export interface ObsituiFullConfig {
  bookmarks: string[];
  ai?: Partial<AIProviderConfig>;
}

/**
 * Load AI config from .obsitui.json + environment variables.
 */
export function loadAIConfig(vaultPath: string): AIProviderConfig {
  const configPath = path.join(vaultPath, CONFIG_FILE);
  let fileConfig: Partial<AIProviderConfig> = {};

  try {
    if (fs.existsSync(configPath)) {
      const data = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      if (data.ai && typeof data.ai === "object") {
        fileConfig = data.ai;
      }
    }
  } catch {
    // Ignore parse errors
  }

  return {
    chatProvider: fileConfig.chatProvider ?? "anthropic",
    embeddingProvider: fileConfig.embeddingProvider ?? "openai",
    anthropicApiKey: fileConfig.anthropicApiKey ?? process.env.ANTHROPIC_API_KEY,
    anthropicModel: fileConfig.anthropicModel,
    // Environment only: a shared vault must not be able to redirect the API key
    anthropicBaseUrl: process.env.ANTHROPIC_BASE_URL || undefined,
    openaiApiKey: fileConfig.openaiApiKey ?? process.env.OPENAI_API_KEY,
    openaiEmbeddingModel: fileConfig.openaiEmbeddingModel,
    openaiChatModel: fileConfig.openaiChatModel,
    ollamaUrl: fileConfig.ollamaUrl,
    ollamaChatModel: fileConfig.ollamaChatModel,
    ollamaEmbeddingModel: fileConfig.ollamaEmbeddingModel,
  };
}

/**
 * Check if AI is configured (has the necessary API keys).
 */
export function isAIConfigured(config: AIProviderConfig): boolean {
  if (config.chatProvider === "anthropic") {
    return !!config.anthropicApiKey;
  }
  if (config.chatProvider === "openai") {
    return !!config.openaiApiKey;
  }
  // Ollama doesn't need a key
  return true;
}

/**
 * Check if embeddings are configured.
 */
export function isEmbeddingsConfigured(config: AIProviderConfig): boolean {
  if (config.embeddingProvider === "openai") {
    return !!config.openaiApiKey;
  }
  // Ollama doesn't need a key
  return true;
}
