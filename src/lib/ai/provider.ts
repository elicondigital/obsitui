/**
 * AI Provider abstraction.
 *
 * Supports:
 *  - Anthropic (Claude) — for chat, generation, summarization
 *  - OpenAI — for embeddings (text-embedding-3-small) and optionally chat
 *  - Ollama — fully local, both chat and embeddings
 *
 * All providers use raw fetch() — no SDK dependencies.
 */

// ─── Types ───

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatResponse {
  content: string;
  /** Token usage if reported by the provider */
  usage?: { input: number; output: number };
}

export interface StreamCallback {
  (chunk: string, done: boolean): void;
}

export interface AIProviderConfig {
  /** Provider for chat/generation: "anthropic" | "openai" | "ollama" */
  chatProvider: "anthropic" | "openai" | "ollama";
  /** Provider for embeddings: "openai" | "ollama" */
  embeddingProvider: "openai" | "ollama";
  /** Anthropic API key */
  anthropicApiKey?: string;
  /** Anthropic model (default: claude-opus-5-6) */
  anthropicModel?: string;
  /** Anthropic API base URL (default: https://api.anthropic.com) */
  anthropicBaseUrl?: string;
  /** OpenAI API key (for embeddings) */
  openaiApiKey?: string;
  /** OpenAI embedding model (default: text-embedding-3-small) */
  openaiEmbeddingModel?: string;
  /** OpenAI chat model (default: gpt-4o-mini) */
  openaiChatModel?: string;
  /** Ollama base URL (default: http://localhost:11434) */
  ollamaUrl?: string;
  /** Ollama chat model (default: llama3.2) */
  ollamaChatModel?: string;
  /** Ollama embedding model (default: nomic-embed-text) */
  ollamaEmbeddingModel?: string;
}

// ─── Defaults ───

const DEFAULTS = {
  anthropicModel: "claude-opus-5-6",
  openaiEmbeddingModel: "text-embedding-3-small",
  openaiChatModel: "gpt-4o-mini",
  ollamaUrl: "http://localhost:11434",
  ollamaChatModel: "llama3.2",
  ollamaEmbeddingModel: "nomic-embed-text",
};

// ─── Chat ───

export async function chat(
  config: AIProviderConfig,
  messages: ChatMessage[],
  systemPrompt?: string,
): Promise<ChatResponse> {
  switch (config.chatProvider) {
    case "anthropic":
      return chatAnthropic(config, messages, systemPrompt);
    case "openai":
      return chatOpenAI(config, messages, systemPrompt);
    case "ollama":
      return chatOllama(config, messages, systemPrompt);
  }
}

/**
 * Stream a chat response. Calls onChunk with each text delta.
 * Returns the full assembled response when complete.
 */
export async function chatStream(
  config: AIProviderConfig,
  messages: ChatMessage[],
  onChunk: StreamCallback,
  systemPrompt?: string,
): Promise<string> {
  switch (config.chatProvider) {
    case "anthropic":
      return streamAnthropic(config, messages, onChunk, systemPrompt);
    case "openai":
      return streamOpenAI(config, messages, onChunk, systemPrompt);
    case "ollama":
      return streamOllama(config, messages, onChunk, systemPrompt);
  }
}

// ─── Embeddings ───

export async function embed(
  config: AIProviderConfig,
  texts: string[],
): Promise<number[][]> {
  switch (config.embeddingProvider) {
    case "openai":
      return embedOpenAI(config, texts);
    case "ollama":
      return embedOllama(config, texts);
  }
}

/** Embedding dimension for the configured provider */
export function embeddingDimension(config: AIProviderConfig): number {
  switch (config.embeddingProvider) {
    case "openai":
      return 1536; // text-embedding-3-small
    case "ollama":
      return 768; // nomic-embed-text
  }
}

// ─── Provider: Anthropic ───

/** Models that can hand a declined request to a fallback model. */
const FALLBACK_MODELS = /^claude-(opus-5(-5|-6)?|sonnet-5-[56]|fable-5-[12])$/;

/** POST to the Messages API with the configured key and model. */
export async function anthropicRequest(
  config: AIProviderConfig,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Response> {
  const key = config.anthropicApiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("Anthropic API key not configured. Set ANTHROPIC_API_KEY or add to .obsitui.json");

  const model = config.anthropicModel ?? DEFAULTS.anthropicModel;
  const fallback = FALLBACK_MODELS.test(model);
  const baseUrl = (config.anthropicBaseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "");
  return fetch(`${baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      ...(fallback ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
    },
    body: JSON.stringify({ model, ...(fallback ? { fallbacks: "default" } : {}), ...body }),
    signal,
  });
}

/** Turn a failed response into an Error carrying the API's own message. */
export async function anthropicError(res: Response): Promise<Error> {
  const text = await res.text();
  let message = text.slice(0, 200);
  try {
    message = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? message;
  } catch {
    // Not JSON: use the raw text
  }
  return new Error(`Anthropic API error ${res.status}: ${message}`);
}

async function chatAnthropic(
  config: AIProviderConfig,
  messages: ChatMessage[],
  systemPrompt?: string,
): Promise<ChatResponse> {
  const res = await anthropicRequest(config, {
    max_tokens: 16000,
    messages: messages.filter((m) => m.role !== "system"),
    ...(systemPrompt ? { system: systemPrompt } : {}),
  });
  if (!res.ok) throw await anthropicError(res);

  const data = await res.json() as {
    content: Array<{ type: string; text?: string }>;
    usage?: { input_tokens: number; output_tokens: number };
  };

  return {
    // Replies also contain thinking blocks, which have no text
    content: data.content.map((c) => (c.type === "text" ? c.text ?? "" : "")).join(""),
    usage: data.usage
      ? { input: data.usage.input_tokens, output: data.usage.output_tokens }
      : undefined,
  };
}

async function streamAnthropic(
  config: AIProviderConfig,
  messages: ChatMessage[],
  onChunk: StreamCallback,
  systemPrompt?: string,
): Promise<string> {
  const res = await anthropicRequest(config, {
    max_tokens: 16000,
    stream: true,
    messages: messages.filter((m) => m.role !== "system"),
    ...(systemPrompt ? { system: systemPrompt } : {}),
  });
  if (!res.ok) throw await anthropicError(res);

  return parseSSEStream(res, (event, data) => {
    if (event === "content_block_delta") {
      const parsed = JSON.parse(data) as { delta?: { text?: string } };
      if (parsed.delta?.text) {
        return parsed.delta.text;
      }
    }
    return null;
  }, onChunk);
}

// ─── Provider: OpenAI ───

async function chatOpenAI(
  config: AIProviderConfig,
  messages: ChatMessage[],
  systemPrompt?: string,
): Promise<ChatResponse> {
  const key = config.openaiApiKey ?? process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OpenAI API key not configured");

  const model = config.openaiChatModel ?? DEFAULTS.openaiChatModel;
  const allMessages = systemPrompt
    ? [{ role: "system" as const, content: systemPrompt }, ...messages]
    : messages;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages: allMessages,
      max_tokens: 4096,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenAI API error ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = await res.json() as {
    choices: Array<{ message: { content: string } }>;
    usage?: { prompt_tokens: number; completion_tokens: number };
  };

  return {
    content: data.choices[0]?.message.content ?? "",
    usage: data.usage
      ? { input: data.usage.prompt_tokens, output: data.usage.completion_tokens }
      : undefined,
  };
}

async function streamOpenAI(
  config: AIProviderConfig,
  messages: ChatMessage[],
  onChunk: StreamCallback,
  systemPrompt?: string,
): Promise<string> {
  const key = config.openaiApiKey ?? process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OpenAI API key not configured");

  const model = config.openaiChatModel ?? DEFAULTS.openaiChatModel;
  const allMessages = systemPrompt
    ? [{ role: "system" as const, content: systemPrompt }, ...messages]
    : messages;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages: allMessages,
      max_tokens: 4096,
      stream: true,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenAI streaming error ${res.status}: ${text.slice(0, 200)}`);
  }

  return parseSSEStream(res, (_event, data) => {
    if (data === "[DONE]") return null;
    try {
      const parsed = JSON.parse(data) as { choices: Array<{ delta?: { content?: string } }> };
      return parsed.choices[0]?.delta?.content ?? null;
    } catch {
      return null;
    }
  }, onChunk);
}

async function embedOpenAI(
  config: AIProviderConfig,
  texts: string[],
): Promise<number[][]> {
  const key = config.openaiApiKey ?? process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OpenAI API key not configured (needed for embeddings)");

  const model = config.openaiEmbeddingModel ?? DEFAULTS.openaiEmbeddingModel;

  // Batch into chunks of 100 (OpenAI limit is 2048)
  const batchSize = 100;
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);

    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ model, input: batch }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OpenAI embedding error ${res.status}: ${text.slice(0, 200)}`);
    }

    const data = await res.json() as {
      data: Array<{ embedding: number[] }>;
    };

    for (const item of data.data) {
      allEmbeddings.push(item.embedding);
    }
  }

  return allEmbeddings;
}

// ─── Provider: Ollama ───

async function chatOllama(
  config: AIProviderConfig,
  messages: ChatMessage[],
  systemPrompt?: string,
): Promise<ChatResponse> {
  const url = config.ollamaUrl ?? DEFAULTS.ollamaUrl;
  const model = config.ollamaChatModel ?? DEFAULTS.ollamaChatModel;

  const allMessages = systemPrompt
    ? [{ role: "system" as const, content: systemPrompt }, ...messages]
    : messages;

  const res = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: allMessages, stream: false }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Ollama error ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = await res.json() as { message: { content: string } };
  return { content: data.message.content };
}

async function streamOllama(
  config: AIProviderConfig,
  messages: ChatMessage[],
  onChunk: StreamCallback,
  systemPrompt?: string,
): Promise<string> {
  const url = config.ollamaUrl ?? DEFAULTS.ollamaUrl;
  const model = config.ollamaChatModel ?? DEFAULTS.ollamaChatModel;

  const allMessages = systemPrompt
    ? [{ role: "system" as const, content: systemPrompt }, ...messages]
    : messages;

  const res = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: allMessages, stream: true }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Ollama streaming error ${res.status}: ${text.slice(0, 200)}`);
  }

  // Ollama uses NDJSON, not SSE
  let full = "";
  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as { message?: { content?: string }; done?: boolean };
        if (parsed.message?.content) {
          full += parsed.message.content;
          onChunk(parsed.message.content, false);
        }
        if (parsed.done) {
          onChunk("", true);
          return full;
        }
      } catch {
        // Skip malformed lines
      }
    }
  }

  onChunk("", true);
  return full;
}

async function embedOllama(
  config: AIProviderConfig,
  texts: string[],
): Promise<number[][]> {
  const url = config.ollamaUrl ?? DEFAULTS.ollamaUrl;
  const model = config.ollamaEmbeddingModel ?? DEFAULTS.ollamaEmbeddingModel;
  const embeddings: number[][] = [];

  // Ollama embeds one at a time
  for (const text of texts) {
    const res = await fetch(`${url}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: text }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Ollama embedding error ${res.status}: ${body.slice(0, 200)}`);
    }

    const data = await res.json() as { embeddings: number[][] };
    if (data.embeddings?.[0]) {
      embeddings.push(data.embeddings[0]);
    }
  }

  return embeddings;
}

// ─── SSE Stream Parser ───

async function parseSSEStream(
  res: Response,
  extractText: (event: string, data: string) => string | null,
  onChunk: StreamCallback,
): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  let currentEvent = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (line.startsWith("event: ")) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        const data = line.slice(6);
        const text = extractText(currentEvent, data);
        if (text) {
          full += text;
          onChunk(text, false);
        }
      }
    }
  }

  onChunk("", true);
  return full;
}
