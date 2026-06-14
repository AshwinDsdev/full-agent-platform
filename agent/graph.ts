/**
 * @file agent/graph.ts
 * @description The central LangGraph StateGraph definition for LifeOS AI.
 *
 * Pipeline topology:
 *
 *   START
 *     │
 *     ▼
 *   intent_detector  ──────────────────────────────────────────────────────┐
 *     │                                                                     │
 *     │  routeByIntent()                                                    │ (intent=general,
 *     ▼                                                                     │  skip tools)
 *   planner                                                                 │
 *     │                                                                     │
 *     ▼                                                                     │
 *   tool_executor  ◄──────────────────────────┐                            │
 *     │                                       │ (fallback retry)            │
 *     ▼                                       │                            │
 *   validator ──► routeAfterValidation()      │                            │
 *     │                                       │                            │
 *     ├── "memory_updater" ──► responder ──► END                           │
 *     │                                                                     │
 *     └── "fallback" ──► fallback ──► routeAfterFallback()                 │
 *                              │                                            │
 *                              └──────────────────────────────────────────►─┘
 *                                        (or straight to responder on max retries)
 *
 * Checkpointing:
 * - MemorySaver is used for Phase 5 (in-process, non-persistent).
 * - Phase 7 will swap this for a Redis-backed checkpointer.
 *
 * Thread IDs:
 * - Each user session has a unique thread_id = userId + sessionId.
 * - This enables LangGraph to restore graph state mid-conversation.
 */

import { StateGraph, END, START, MemorySaver } from "@langchain/langgraph";
import { RedisSaver } from "@langchain/langgraph-checkpoint-redis";
import { redisClient, isRedisConnected } from "../lib/redis";
import { AgentState, AgentStateType, Intent } from "./state";

import { intentDetectorNode } from "./nodes/intent-detector";
import { plannerNode } from "./nodes/planner";
import { toolExecutorNode } from "./nodes/tool-executor";
import { validatorNode, routeAfterValidation } from "./nodes/validator";
import { memoryUpdaterNode } from "./nodes/memory-updater";
import { responderNode } from "./nodes/responder";
import { fallbackNode, routeAfterFallback } from "./nodes/fallback";

// ---------------------------------------------------------------------------
// Routing functions
// ---------------------------------------------------------------------------

/**
 * After intent detection, decide whether we need the full planning pipeline
 * or can skip straight to the responder for simple general queries.
 */
function routeByIntent(state: AgentStateType): string {
  const { intent } = state;

  // General queries (greetings, simple knowledge) skip tool planning
  if (intent === "general" || intent === "unknown") {
    console.log(`[Graph] Intent="${intent}" → skipping planner, going direct to responder`);
    return "responder";
  }

  console.log(`[Graph] Intent="${intent}" → routing to planner`);
  return "planner";
}

// ---------------------------------------------------------------------------
// Graph assembly
// ---------------------------------------------------------------------------

function buildGraph() {
  const graph = new StateGraph(AgentState)
    // ── Register nodes ────────────────────────────────────────────────────
    .addNode("intent_detector", intentDetectorNode)
    .addNode("planner", plannerNode)
    .addNode("tool_executor", toolExecutorNode)
    .addNode("validator", validatorNode)
    .addNode("memory_updater", memoryUpdaterNode)
    .addNode("responder", responderNode)
    .addNode("fallback", fallbackNode)

    // ── Edges ─────────────────────────────────────────────────────────────
    // Entry point
    .addEdge(START, "intent_detector")

    // After intent detection: branch based on intent
    .addConditionalEdges("intent_detector", routeByIntent, {
      planner: "planner",
      responder: "responder",
    })

    // Linear: planner → tool_executor → validator
    .addEdge("planner", "tool_executor")
    .addEdge("tool_executor", "validator")

    // After validation: go to memory_updater (happy path) or fallback (retry)
    .addConditionalEdges("validator", routeAfterValidation, {
      memory_updater: "memory_updater",
      fallback: "fallback",
    })

    // After fallback: retry tool_executor OR give up and go to responder
    .addConditionalEdges("fallback", routeAfterFallback, {
      tool_executor: "tool_executor",
      responder: "responder",
    })

    // Final edges
    .addEdge("memory_updater", "responder")
    .addEdge("responder", END);

  // ── Compile with Checkpointer ───────────────────────────────────────────
  // If Redis is connected, use RedisSaver for persistent state.
  // Otherwise, fallback to in-memory checkpointer so the app doesn't crash.
  let checkpointer;
  if (isRedisConnected) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    checkpointer = new RedisSaver(redisClient as any);
  } else {
    checkpointer = new MemorySaver();
  }

  return graph.compile({ checkpointer });
}

// Singleton graph instance — compiled once at module load.
export const lifeOSGraph = buildGraph();

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface RunGraphInput {
  query: string;
  userId: string;
  mode: "FINANCIAL_ADVISOR" | "PRODUCTIVITY_COACH" | "STRICT_PLANNER";
  sessionId?: string;
}

export interface GraphRunResult {
  response: string;
  intent: Intent;
  confidenceScore: number;
  suggestedActions: string[];
  toolResults: AgentStateType["toolResults"];
  retryCount: number;
}

/**
 * Run the graph for a single user turn.
 * Returns the final state after all nodes have completed.
 */
export async function runGraph(input: RunGraphInput): Promise<GraphRunResult> {
  const { query, userId, mode, sessionId = "default" } = input;
  const threadId = `${userId}:${sessionId}`;

  console.log(`\n${"=".repeat(60)}`);
  console.log(`[Graph] Starting run | user=${userId} | thread=${threadId}`);
  console.log(`[Graph] Query: "${query.slice(0, 100)}..."`);
  console.log("=".repeat(60));

  // Cast initial values to AgentStateType to satisfy LangGraph's Annotation type system.
  // The graph's Annotation channels set defaults so these overrides will be merged correctly.
  const initialState = {
    query,
    userId,
    mode,
    intent: "unknown" as Intent,
    plan: [] as string[],
    toolResults: [] as AgentStateType["toolResults"],
    ragContext: "",
    validation: null as AgentStateType["validation"],
    retryCount: 0,
    response: "",
    confidenceScore: 100,
    suggestedActions: [] as string[],
    error: null as string | null,
    primaryModelFailed: false,
    messages: [] as AgentStateType["messages"],
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const finalState = await lifeOSGraph.invoke(initialState as any, {
    configurable: { 
      thread_id: threadId,
      // Phase 9: LangSmith Observability Tags
      tags: [`intent:${initialState.intent}`, `userId:${userId}`, `mode:${mode}`]
    },
    recursionLimit: 20, // safety guard against infinite loops
  });

  console.log(`[Graph] Run complete. Response length: ${finalState.response?.length ?? 0} chars`);
  console.log("=".repeat(60) + "\n");

  return {
    response: finalState.response ?? "I was unable to generate a response. Please try again.",
    intent: finalState.intent ?? "unknown",
    confidenceScore: finalState.confidenceScore ?? 0,
    suggestedActions: finalState.suggestedActions ?? [],
    toolResults: finalState.toolResults ?? [],
    retryCount: finalState.retryCount ?? 0,
  };
}

/**
 * Stream graph events for real-time UI updates.
 * Yields structured events that the API route can forward to the client.
 */
export async function* streamGraph(input: RunGraphInput) {
  const { query, userId, mode, sessionId = "default" } = input;
  const threadId = `${userId}:${sessionId}`;

  // Same typed initial state as runGraph
  const initialState = {
    query,
    userId,
    mode,
    intent: "unknown" as Intent,
    plan: [] as string[],
    toolResults: [] as AgentStateType["toolResults"],
    ragContext: "",
    validation: null as AgentStateType["validation"],
    retryCount: 0,
    response: "",
    confidenceScore: 100,
    suggestedActions: [] as string[],
    error: null as string | null,
    primaryModelFailed: false,
    messages: [] as AgentStateType["messages"],
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eventStream = lifeOSGraph.streamEvents(initialState as any, {
    version: "v2",
    configurable: { 
      thread_id: threadId,
      // Phase 9: LangSmith Observability Tags
      tags: [`intent:${initialState.intent}`, `userId:${userId}`, `mode:${mode}`]
    },
    recursionLimit: 20,
  }) as AsyncIterable<unknown>;

  for await (const event of eventStream) {
    yield event;
  }
}
