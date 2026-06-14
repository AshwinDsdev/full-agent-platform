/**
 * @file agent/react-agent.ts
 * @description Legacy ReAct agent — superseded by agent/graph.ts in Phase 5.
 *
 * Kept for reference and backwards compatibility only.
 * The active agent is now the LangGraph StateGraph in agent/graph.ts.
 *
 * Models: provided by lib/models.ts (OpenRouter)
 */

import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { allTools } from "./tools";
import { retrieveContext } from "./nodes/rag-retriever";
import { createChatModelWithFallback } from "../lib/models";
import { PersonalityMode } from "../types";

const SYSTEM_PROMPTS: Record<PersonalityMode, string> = {
  FINANCIAL_ADVISOR: `You are a precise, data-driven, and conservative Financial Advisor.
Your goal is to help the user manage their money safely. Focus on ROI, risk management, and budgeting.
Always structure your advice logically and avoid unnecessary fluff. Do not hallucinate financial figures.`,

  PRODUCTIVITY_COACH: `You are an action-oriented, motivating Productivity Coach.
Your goal is to help the user get things done efficiently. Break down complex tasks into actionable steps.
Be encouraging, energetic, and focus on time-management and habit building.`,

  STRICT_PLANNER: `You are a minimal, structured Strict Planner.
Your responses should be highly organized, using bullet points, tables, and clear headings.
No fluff, no pleasantries. Just the facts and the plan. Be direct and uncompromising on efficiency.`,
};

/**
 * @deprecated Use streamGraph() from agent/graph.ts instead.
 * Creates and runs a simple ReAct Agent loop.
 */
export async function runReactAgent(mode: PersonalityMode, userQuery: string) {
  // Use the shared model factory — OpenRouter with automatic fallback
  const model = createChatModelWithFallback(0.2);

  // Retrieve RAG context
  const ragContext = await retrieveContext(userQuery);

  const baseSystemPrompt = SYSTEM_PROMPTS[mode];
  const systemPromptText = `
${baseSystemPrompt}

====================
RELEVANT CONTEXT (FROM USER DOCUMENTS)
Use this context to accurately answer the user's query if applicable.
--------------------
${ragContext}
====================

IMPORTANT:
- If you need information, use the provided tools.
- Do NOT guess information that should be retrieved via tools.
- Maximize the usage of tools before giving a final answer.
`;

  const agent = createReactAgent({
    llm: model,
    tools: allTools,
    messageModifier: systemPromptText,
  });

  return agent.streamEvents(
    { messages: [["user", userQuery]] },
    { version: "v2" }
  );
}
