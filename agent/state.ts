/**
 * @file agent/state.ts
 * @description Defines the shared state that flows through every node of the LangGraph graph.
 *
 * Design decisions:
 * - `messages` uses the built-in messagesStateReducer (append-only, handles trim by ID).
 * - Fields with custom reducers use the { value, default } form explicitly.
 * - Simple last-write-wins fields use plain Annotation<T>() with no options.
 * - `toolResults` accumulates across iterations via a concat reducer.
 */

import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";
import { PersonalityMode } from "../types";

// ---------------------------------------------------------------------------
// Sub-types
// ---------------------------------------------------------------------------

/** Structured output from a single tool invocation. */
export interface ToolResult {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
  durationMs: number;
  error?: string;
}

/** Validation outcome from the validator node. */
export interface ValidationResult {
  passed: boolean;
  confidenceScore: number; // 0-100
  issues: string[];
  requiresRetry: boolean;
}

/** Graph-level routing intent. */
export type Intent =
  | "finance"
  | "productivity"
  | "document"
  | "general"
  | "unknown";

// ---------------------------------------------------------------------------
// State schema
// ---------------------------------------------------------------------------

export const AgentState = Annotation.Root({
  // ── Input fields ──────────────────────────────────────────────────────────
  /** The raw user query for this turn. */
  query: Annotation<string>(),

  /** The userId driving this session — used for per-user memory/RAG isolation. */
  userId: Annotation<string>(),

  /** Active personality mode chosen by the user. */
  mode: Annotation<PersonalityMode>(),

  // ── Conversation history ──────────────────────────────────────────────────
  /**
   * Full chat history. Uses the LangGraph addMessages reducer:
   * appends new messages, deduplicates by ID.
   */
  messages: Annotation<BaseMessage[]>({
    value: messagesStateReducer,
    default: () => [],
  }),

  // ── Intermediate pipeline state ───────────────────────────────────────────
  /** Classified intent of the current query. */
  intent: Annotation<Intent>(),

  /** Ordered list of tool names the planner wants to invoke. */
  plan: Annotation<string[]>({
    value: (_prev: string[], next: string[]) => next, // planner always replaces
    default: () => [],
  }),

  /** Accumulated tool outputs from the tool-executor node. */
  toolResults: Annotation<ToolResult[]>({
    value: (prev: ToolResult[], next: ToolResult[]) => [...prev, ...next],
    default: () => [],
  }),

  /** RAG context retrieved for the current query (last-write-wins). */
  ragContext: Annotation<string>(),

  // ── Validation ────────────────────────────────────────────────────────────
  /** Outcome from the validator node (last-write-wins). */
  validation: Annotation<ValidationResult | null>(),

  /** How many times the current query has been retried (accumulates). */
  retryCount: Annotation<number>({
    value: (prev: number, next: number) => prev + next,
    default: () => 0,
  }),

  // ── Output ────────────────────────────────────────────────────────────────
  /** The final formatted response to return to the user. */
  response: Annotation<string>(),

  /** Confidence score to surface in the UI (0-100). */
  confidenceScore: Annotation<number>(),

  /** Optional list of suggested follow-up actions for the UI. */
  suggestedActions: Annotation<string[]>(),

  // ── Error tracking ────────────────────────────────────────────────────────
  /** Set by any node when an unrecoverable error occurs; triggers the fallback node. */
  error: Annotation<string | null>(),

  /** Whether the primary LLM (Mistral) has already failed this run. */
  primaryModelFailed: Annotation<boolean>(),
});

/** Inferred TypeScript type of the state object. */
export type AgentStateType = typeof AgentState.State;
