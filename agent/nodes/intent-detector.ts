/**
 * @file agent/nodes/intent-detector.ts
 * @description Node 1 of the LangGraph pipeline.
 *
 * Classifies the user's query into one of four intents using a fast,
 * cheap LLM call so downstream nodes can be routed accordingly.
 *
 * Models: provided by lib/models.ts (OpenRouter)
 */

import { ChatPromptTemplate, MessagesPlaceholder } from "@langchain/core/prompts";
import { z } from "zod";
import { createStructuredModel } from "../../lib/models";
import { AgentStateType, Intent } from "../state";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const IntentSchema = z.object({
  intent: z
    .enum(["finance", "productivity", "document", "general"])
    .describe(
      "The classified intent of the user query. " +
        "'finance' = money, budgets, expenses, investments. " +
        "'productivity' = tasks, reminders, calendar, goals. " +
        "'document' = uploaded files, PDFs, search, knowledge base. " +
        "'general' = anything else."
    ),
  reasoning: z
    .string()
    .optional()
    .describe("One sentence explaining why you chose this intent."),
});

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const INTENT_PROMPT = ChatPromptTemplate.fromMessages([
  [
    "system",
    `You are an intent classification engine for a personal AI assistant.
Classify the user's query into exactly one intent category.

Categories:
- finance    → money, transactions, expenses, balance, investments, budgeting, currency
- productivity → tasks, reminders, calendar events, goals, habits, time management
- document   → uploaded files, PDFs, documents, knowledge base search
- general    → greetings, general knowledge, anything else

Always respond with the JSON schema provided. Never refuse.`,
  ],
  new MessagesPlaceholder("history"),
  ["human", "{query}"],
]);

// ---------------------------------------------------------------------------
// Node function
// ---------------------------------------------------------------------------

export async function intentDetectorNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const { query, messages } = state;

  console.log(`[IntentDetector] Classifying query: "${query.slice(0, 80)}..."`);

  try {
    // Temperature=0 for deterministic classification.
    // withStructuredOutput is called inside createStructuredModel before withFallbacks.
    const model = createStructuredModel(IntentSchema, 0);
    const chain = INTENT_PROMPT.pipe(model);
    const result = await chain.invoke({ 
      query, 
      history: messages 
    }) as { intent: string; reasoning: string };

    console.log(
      `[IntentDetector] Intent="${result.intent}" | Reason: ${result.reasoning}`
    );

    return { intent: result.intent as Intent };
  } catch (error) {
    console.error("[IntentDetector] Classification failed, defaulting to 'general':", error);
    return { intent: "general" };
  }
}
