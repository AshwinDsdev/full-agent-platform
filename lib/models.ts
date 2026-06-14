/**
 * @file lib/models.ts
 * @description Central LLM model factory for LifeOS AI.
 *
 * ALL model instantiation lives here. Nodes never construct models directly —
 * they import factory functions from this file.
 *
 * Provider: OpenRouter (OpenAI-compatible API)
 * Primary:  openai/gpt-oss-120b:free
 * Fallback: nvidia/nemotron-3-super-120b-a12b:free
 *
 * Why this pattern?
 * - Single place to swap models, base URLs, or API keys.
 * - Enforces the withStructuredOutput-BEFORE-withFallbacks rule consistently.
 * - Keeps node code clean and focused on logic, not configuration.
 *
 * OpenRouter notes:
 * - Uses the OpenAI-compatible /v1/chat/completions endpoint.
 * - HTTP-Referer and X-Title headers are recommended by OpenRouter for analytics.
 * - Free models have rate limits; the fallback chain handles transient 429s.
 */

import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const OPENROUTER_HEADERS = {
  "HTTP-Referer": "https://lifeos.ai",
  "X-Title": "LifeOS AI",
};

/** Free-tier model IDs on OpenRouter */
export const MODELS = {
  PRIMARY: "openai/gpt-oss-120b:free",
  FALLBACK: "nvidia/nemotron-3-super-120b-a12b:free",
} as const;

// ---------------------------------------------------------------------------
// Base model constructors
// ---------------------------------------------------------------------------

/**
 * Creates the primary OpenRouter model instance.
 * Use for all standard reasoning tasks.
 */
export function createPrimaryModel(temperature = 0): ChatOpenAI {
  return new ChatOpenAI({
    model: MODELS.PRIMARY,
    temperature,
    apiKey: process.env.OPENROUTER_API_KEY,
    configuration: {
      baseURL: OPENROUTER_BASE_URL,
      defaultHeaders: OPENROUTER_HEADERS,
    },
    // OpenRouter free models can be slow, but we want to fail fast to trigger the fallback
    timeout: 15_000,
    maxTokens: 1000, // Circuit breaker against infinite generation loops
  });
}

/**
 * Creates the fallback OpenRouter model instance.
 * Used when the primary model fails or when primaryModelFailed=true in graph state.
 */
export function createFallbackModel(temperature = 0): ChatOpenAI {
  return new ChatOpenAI({
    model: MODELS.FALLBACK,
    temperature,
    apiKey: process.env.OPENROUTER_API_KEY,
    configuration: {
      baseURL: OPENROUTER_BASE_URL,
      defaultHeaders: OPENROUTER_HEADERS,
    },
    timeout: 60_000,
    maxTokens: 1000, // Circuit breaker against infinite generation loops
  });
}

// ---------------------------------------------------------------------------
// Structured-output model factory (main export for nodes)
// ---------------------------------------------------------------------------

/**
 * Returns a model chain with structured output + automatic fallback.
 *
 * IMPORTANT: withStructuredOutput() is called on EACH model individually
 * before withFallbacks() — LangGraph's RunnableWithFallbacks does NOT
 * expose withStructuredOutput(), so this ordering is mandatory.
 *
 * @param schema - Zod schema for structured output
 * @param temperature - LLM temperature (default 0 for deterministic tasks)
 * @returns Runnable that outputs typed structured data with automatic fallback
 */
export function createStructuredModel<T extends z.ZodType>(
  schema: T,
  temperature = 0
) {
  // Use jsonMode instead of functionCalling for better OSS compatibility.
  // We explicitly name the schema 'output' to satisfy LangChain's jsonMode requirements.
  const primary = createPrimaryModel(temperature).withStructuredOutput(schema, { name: "output", method: "jsonMode" });
  const fallback = createFallbackModel(temperature).withStructuredOutput(schema, { name: "output", method: "jsonMode" });
  return primary.withFallbacks([fallback]);
}

/**
 * Returns a plain chat model with automatic fallback (no structured output).
 * Used by the react-agent and anywhere streaming raw text is needed.
 *
 * @param temperature - LLM temperature
 * @param useFallbackOnly - When true, returns just the fallback model (for error recovery paths)
 */
export function createChatModelWithFallback(
  temperature = 0.3,
  useFallbackOnly = false
): ChatOpenAI {
  if (useFallbackOnly) {
    return createFallbackModel(temperature);
  }
  // Note: for plain chat (no structured output), withFallbacks works fine
  // since we're not calling withStructuredOutput afterward.
  const primary = createPrimaryModel(temperature);
  return primary.withFallbacks([createFallbackModel(temperature)]) as unknown as ChatOpenAI;
}

// ---------------------------------------------------------------------------
// Environment validation helper
// ---------------------------------------------------------------------------

/**
 * Validates that OPENROUTER_API_KEY is set.
 * Call this at startup to fail fast with a clear message.
 */
export function validateModelConfig(): void {
  if (!process.env.OPENROUTER_API_KEY) {
    console.error(
      "[Models] ❌ OPENROUTER_API_KEY is not set. " +
        "Add it to .env.local to use OpenRouter models."
    );
  } else {
    console.log(
      `[Models] ✓ OpenRouter configured. Primary: ${MODELS.PRIMARY} | Fallback: ${MODELS.FALLBACK}`
    );
  }
}
