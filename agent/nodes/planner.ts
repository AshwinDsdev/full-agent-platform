/**
 * @file agent/nodes/planner.ts
 * @description Node 2 of the LangGraph pipeline.
 *
 * Given the user query and classified intent, decides WHICH tools to invoke
 * (and in what conceptual order) before generating a response.
 *
 * Models: provided by lib/models.ts (OpenRouter)
 */

import { ChatPromptTemplate, MessagesPlaceholder } from "@langchain/core/prompts";
import { z } from "zod";
import { createStructuredModel } from "../../lib/models";
import { AgentStateType } from "../state";

// ---------------------------------------------------------------------------
// Available tool manifest (kept in sync with agent/tools/index.ts)
// ---------------------------------------------------------------------------

const TOOL_MANIFEST = `
Available tools and when to use them:

FINANCE TOOLS:
- get_balance       : Retrieve current bank balance. Use when user asks about money available.
- get_transactions  : Fetch recent transactions by date range. Use for expense analysis, history.
- analyze_expenses  : Summarise transactions by category. Use after get_transactions.
- convert_currency  : Convert an amount between currencies.

PRODUCTIVITY TOOLS:
- get_calendar_events : Fetch calendar events in a date range. Use for scheduling questions.
- create_reminder     : Create a task/reminder. Use when user wants to set a reminder or task.

DOCUMENT TOOLS:
- search_files        : Search for files and documents by query string.
- store_note          : Save a quick note or snippet for the user.

UTILITY TOOLS:
- calculate : Evaluate a math expression. Use for any numerical computation.

If the query needs NO tools (e.g., general question, greeting, document-only), return an empty plan [].
`.trim();

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const PlanSchema = z.object({
  plan: z
    .array(z.string())
    .describe(
      "Ordered list of tool names to invoke. Use exact tool names from the manifest. " +
        "Empty array if no tools are needed."
    ),
  reasoning: z
    .string()
    .optional()
    .describe("Brief explanation of why these tools were chosen."),
  needsRag: z
    .boolean()
    .describe(
      "True if user-uploaded documents should be searched to enrich the answer."
    ),
});

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const PLANNER_PROMPT = ChatPromptTemplate.fromMessages([
  [
    "system",
    `You are a planning engine for a personal AI assistant.
Your job is to decide which tools to call (if any) before generating a response.

User intent: {intent}

{toolManifest}

Rules:
1. Only include tools that are DIRECTLY needed to answer the query.
2. Prefer fewer tools — don't over-fetch.
3. If you need get_transactions AND analyze_expenses, list them in that order.
4. ALWAYS set needsRag=true if the user asks about their portfolio, mutual funds, personal data, or uploaded documents. If there is ANY chance the answer is in a document they provided, set it to true.
5. YOU MUST RETURN ONLY A VALID JSON OBJECT matching the schema. NEVER return an empty string. NEVER return markdown formatting around the JSON.`,
  ],
  new MessagesPlaceholder("history"),
  ["human", "User query: {query}"],
]);

// ---------------------------------------------------------------------------
// Node function
// ---------------------------------------------------------------------------

export async function plannerNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const { query, intent, messages } = state;

  console.log(`[Planner] Planning for intent="${intent}", query="${query.slice(0, 80)}..."`);

  try {
    const model = createStructuredModel(PlanSchema, 0);
    const chain = PLANNER_PROMPT.pipe(model);

    const result = await chain.invoke({
      query,
      intent,
      toolManifest: TOOL_MANIFEST,
      history: messages,
    }) as z.infer<typeof PlanSchema>;

    console.log(
      `[Planner] Plan: [${result.plan.join(", ")}] | needsRag=${result.needsRag} | ${result.reasoning}`
    );

    return {
      plan: result.plan,
      // Signal to tool-executor whether RAG retrieval is also needed
      ragContext: result.needsRag ? "__NEEDS_RAG__" : "",
    };
  } catch (error: any) {
    if (error?.lc_error_code === 'OUTPUT_PARSING_FAILURE') {
      console.error("[Planner] Output parsing failure. Applying fallback heuristics.");
    } else {
      console.error("[Planner] Failed to generate plan:", error.message || error);
    }
    
    // Safety Fallback: Manually detect if RAG is needed based on query keywords
    const lowerQuery = query.toLowerCase();
    const needsRagFallback = lowerQuery.includes("portfolio") || 
                             lowerQuery.includes("mutual fund") || 
                             lowerQuery.includes("document") || 
                             lowerQuery.includes("pdf");

    return { 
      plan: [], 
      ragContext: needsRagFallback ? "__NEEDS_RAG__" : "" 
    };
  }
}
