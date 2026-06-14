/**
 * @file agent/nodes/fallback.ts
 * @description Fallback/error recovery node.
 *
 * Responsibility: When the validator determines a retry is needed, or when
 * the primary model fails, this node:
 * 1. Clears the failed tool results.
 * 2. Marks `primaryModelFailed = true` so downstream nodes use Gemini.
 * 3. Resets the plan so the tool-executor retries with a fresh approach.
 *
 * Design decisions:
 * - Does NOT make another LLM call itself — it just resets state.
 * - The graph routes FROM fallback BACK TO tool_executor for a retry pass.
 * - After MAX_RETRIES, the graph routes to the responder with a graceful
 *   degradation message baked into the state.
 */

import { AgentStateType } from "../state";

export async function fallbackNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const { retryCount, plan, toolResults, query } = state;

  console.warn(
    `[Fallback] Entered fallback recovery. Retry attempt #${retryCount}. ` +
      `Plan was: [${plan.join(", ")}]`
  );

  const failedTools = toolResults.filter((r) => r.error).map((r) => r.toolName);
  console.warn(`[Fallback] Failed tools: [${failedTools.join(", ")}]`);

  // Mark primary model as failed → tool-executor and responder will use Gemini
  return {
    primaryModelFailed: true,
    // Clear the failed tool results so the executor starts fresh
    toolResults: [],
    // Keep the same plan — the executor will retry
    error: null,
  };
}

// ---------------------------------------------------------------------------
// Routing function (used by graph.ts after fallback node)
// ---------------------------------------------------------------------------

/**
 * After the fallback node, decide whether to retry tool execution
 * or give up and go directly to the responder with a degraded response.
 */
export function routeAfterFallback(state: AgentStateType): string {
  const { retryCount, plan } = state;

  // If there are tools to retry and we haven't exhausted retries, try again
  if (retryCount <= 2 && plan.length > 0) {
    console.log("[Fallback] Routing → tool_executor (retry with backup model)");
    return "tool_executor";
  }

  // Exhausted retries — go straight to responder with whatever we have
  console.warn(
    "[Fallback] Max retries reached. Routing → responder with degraded response."
  );
  return "responder";
}
