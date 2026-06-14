/**
 * @file agent/nodes/tool-executor.ts
 * @description Node 3 of the LangGraph pipeline.
 *
 * Executes the tools specified in state.plan concurrently, collects results,
 * and optionally retrieves RAG context — all in one node pass.
 *
 * Models: provided by lib/models.ts (OpenRouter) — used only for dynamic
 * tool input resolution; tools themselves are pure functions.
 */

import { HumanMessage } from "@langchain/core/messages";
import { allTools } from "../tools";
import { retrieveContext } from "./rag-retriever";
import { createStructuredModel } from "../../lib/models";
import { AgentStateType, ToolResult } from "../state";
import { z } from "zod";
import { redisClient, isRedisConnected } from "../../lib/redis";

// ---------------------------------------------------------------------------
// Tool registry — map tool name → tool object for direct invocation
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toolRegistry = new Map<string, { invoke: (input: any) => Promise<unknown>; schema: unknown; name: string }>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  allTools.map((t) => [t.name, t as { invoke: (input: any) => Promise<unknown>; schema: unknown; name: string }])
);

// ---------------------------------------------------------------------------
// Node function
// ---------------------------------------------------------------------------

export async function toolExecutorNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const { plan, query, userId, ragContext: ragSignal } = state;

  const needsRag = ragSignal === "__NEEDS_RAG__";
  const hasPlan = plan.length > 0;

  if (!hasPlan && !needsRag) {
    console.log("[ToolExecutor] No tools needed and RAG not required. Skipping.");
    return { toolResults: [], ragContext: "" };
  }

  console.log(
    `[ToolExecutor] Executing ${plan.length} tool(s)${needsRag ? " + RAG" : ""}`
  );

  // ── 1. Run tools concurrently ─────────────────────────────────────────────
  const toolResultPromises: Promise<ToolResult>[] = plan.map(async (toolName) => {
    const tool = toolRegistry.get(toolName);
    const start = Date.now();

    if (!tool) {
      return {
        toolName,
        input: {},
        output: null,
        durationMs: 0,
        error: `Tool "${toolName}" not found in registry.`,
      };
    }

    try {
      const toolInput = await resolveToolInput(toolName, query, userId);
      
      // Phase 9: Tool Result Caching (Cache for 5 minutes)
      const isReadOnly = ["get_balance", "get_transactions", "get_calendar_events", "calculate", "convert_currency"].includes(toolName);
      const cacheKey = `tool_cache:${userId}:${toolName}:${JSON.stringify(toolInput)}`;
      
      if (isReadOnly && isRedisConnected) {
        try {
          const cachedOutput = await redisClient.get(cacheKey);
          if (cachedOutput) {
            console.log(`[ToolExecutor] ⚡ Cache HIT for ${toolName}`);
            return { toolName, input: toolInput, output: JSON.parse(cachedOutput), durationMs: 0 };
          }
        } catch (e) {
          // Ignore cache read errors
        }
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const output = await (tool.invoke as (input: any) => Promise<unknown>)(toolInput);
      const durationMs = Date.now() - start;

      if (isReadOnly && isRedisConnected) {
        try {
          await redisClient.setEx(cacheKey, 300, JSON.stringify(output));
        } catch (e) {
          // Ignore cache write errors
        }
      }

      console.log(`[ToolExecutor] ✓ ${toolName} (${durationMs}ms)`);
      return { toolName, input: toolInput, output, durationMs };
    } catch (err: unknown) {
      const durationMs = Date.now() - start;
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error(`[ToolExecutor] ✗ ${toolName}: ${errorMessage}`);
      return { toolName, input: {}, output: null, durationMs, error: errorMessage };
    }
  });

  // ── 2. Run RAG concurrently with tools ────────────────────────────────────
  const [toolResults, ragContext] = await Promise.all([
    Promise.all(toolResultPromises),
    needsRag ? retrieveContext(query, userId) : Promise.resolve(""),
  ]);

  console.log(
    `[ToolExecutor] Done. ${toolResults.length} tools executed, ` +
      `RAG context: ${ragContext.length} chars`
  );

  return { toolResults, ragContext };
}

// ---------------------------------------------------------------------------
// Helper: resolve correct input for a tool via LLM extraction
// ---------------------------------------------------------------------------

/**
 * Uses the LLM to extract structured parameters for a given tool from the user query.
 * Common tools with predictable inputs use built-in defaults to skip the LLM round-trip.
 */
async function resolveToolInput(
  toolName: string,
  query: string,
  userId: string
): Promise<Record<string, unknown>> {
  const today = new Date().toISOString().split("T")[0];
  const oneMonthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
  const oneWeekFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];

  // Built-in defaults avoid an extra LLM round-trip for predictable tools
  const defaultInputs: Record<string, Record<string, unknown>> = {
    get_balance: { userId },
    get_transactions: {
      userId,
      startDate: oneMonthAgo,
      endDate: today,
    },
    get_calendar_events: {
      userId,
      startDate: today,
      endDate: oneWeekFromNow,
    },
  };

  if (defaultInputs[toolName]) {
    return defaultInputs[toolName];
  }

  // For dynamic tools (calculate, convert_currency, create_reminder, analyze_expenses),
  // use the LLM to extract parameters from the user's query.
  const tool = toolRegistry.get(toolName);
  if (!tool) throw new Error(`Tool ${toolName} not in registry`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const model = createStructuredModel(tool.schema as z.ZodType<any>, 0);

  const result = await model.invoke([
    new HumanMessage(
      `Today's date: ${today}. User ID: ${userId}.\n` +
        `Extract parameters for the tool "${toolName}" from the user's query.\n\n` +
        `User query: ${query}`
    ),
  ]);

  return result as Record<string, unknown>;
}

export { toolRegistry };
