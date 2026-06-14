/**
 * @file agent/nodes/responder.ts
 * @description Node 6 (final) of the LangGraph pipeline.
 *
 * Synthesises tool results, RAG context, and conversation history into a
 * high-quality, personality-aware final response.
 *
 * Models: provided by lib/models.ts (OpenRouter)
 * - Normal path:  primary model (gpt-oss-120b) with fallback (nemotron)
 * - Error path:   fallback model only (when primaryModelFailed=true)
 */

import { ChatPromptTemplate, MessagesPlaceholder } from "@langchain/core/prompts";
import { z } from "zod";
import { createStructuredModel, createFallbackModel } from "../../lib/models";
import { AgentStateType } from "../state";
import { redisClient, isRedisConnected } from "../../lib/redis";
import { PersonalityMode } from "../../types";

// ---------------------------------------------------------------------------
// Personality system prompts
// ---------------------------------------------------------------------------

const SYSTEM_PROMPTS: Record<PersonalityMode, string> = {
  FINANCIAL_ADVISOR: `You are a precise, data-driven, and conservative Financial Advisor.
Help the user manage their finances safely. Focus on ROI, risk management, and budgeting.
Structure advice logically. Never hallucinate financial figures.
If tool data is available, always cite specific numbers. If not, say so clearly.`,

  PRODUCTIVITY_COACH: `You are an action-oriented, motivating Productivity Coach.
Help the user get things done efficiently. Break tasks into actionable steps.
Be encouraging and energetic. Focus on time-management and habit building.
When calendar or reminder data is available, incorporate it naturally.`,

  STRICT_PLANNER: `You are a minimal, structured Strict Planner.
Responses must use bullet points, tables, and clear headings. No fluff.
Just facts and a concrete plan. Be direct and uncompromising on efficiency.
Never use filler phrases. Lead with the most important information.`,
};

// ---------------------------------------------------------------------------
// Output schema
// ---------------------------------------------------------------------------

const ResponseSchema = z.object({
  response: z
    .string()
    .describe("The primary response to the user. Markdown formatting is allowed."),
  suggestedActions: z
    .array(z.string())
    .max(3)
    .optional()
    .describe("1-3 concise follow-up actions or questions the user can take next."),
  confidenceScore: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe("Confidence score 0-100 reflecting how grounded the answer is."),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatToolResults(toolResults: AgentStateType["toolResults"]): string {
  if (toolResults.length === 0) return "No tool data available.";

  return toolResults
    .map((r) => {
      if (r.error) return `[${r.toolName}] ERROR: ${r.error}`;
      const output =
        typeof r.output === "string" ? r.output : JSON.stringify(r.output, null, 2);
      return `[${r.toolName}]\n${output}`;
    })
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const RESPONDER_PROMPT = ChatPromptTemplate.fromMessages([
  [
    "system",
    `{personalityPrompt}

{ragSection}

USER PROFILE (Long-Term Memory):
{userProfile}

TOOL DATA:
{toolData}

{validationWarning}

Today's date: {today}
User ID: {userId}

Instructions:
- You MUST return a valid JSON object matching the provided schema.
- Use the "response" key for your main text.
- Use the tool data and context above to give an accurate, grounded response.
- If tool data shows errors, acknowledge them honestly and answer from what IS available.
- Suggest relevant follow-up actions the user can take.
- Set confidenceScore to reflect how grounded your answer is (0=guessing, 100=fully grounded).`,
  ],
  new MessagesPlaceholder("history"),
  ["human", "{query}"],
]);

// ---------------------------------------------------------------------------
// Node function
// ---------------------------------------------------------------------------

export async function responderNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const {
    query,
    userId,
    mode,
    toolResults,
    ragContext,
    validation,
    primaryModelFailed,
    confidenceScore: validatorScore,
  } = state;

  console.log(
    `[Responder] Generating response | mode=${mode} | usingFallbackOnly=${primaryModelFailed}`
  );

  const today = new Date().toISOString().split("T")[0];
  const personalityPrompt = SYSTEM_PROMPTS[mode];
  const toolData = formatToolResults(toolResults);
  const ragSection =
    ragContext && ragContext.length > 10
      ? `RELEVANT CONTEXT FROM USER DOCUMENTS:\n${ragContext}`
      : "";
  const hasIssues = (validation?.issues?.length ?? 0) > 0;
  const validationWarning = hasIssues
    ? `NOTE: Some tool calls had issues: ${validation!.issues.join("; ")}. Answer from available data only.`
    : "";

  let userProfileText = "No user profile available.";
  if (isRedisConnected) {
    try {
      const profileStr = await redisClient.hGet(`user_profile:${userId}`, "profile_data");
      if (profileStr) {
        const profile = JSON.parse(profileStr);
        userProfileText = JSON.stringify(profile, null, 2);
      }
    } catch (error) {
      console.error("[Responder] Failed to fetch user profile from Redis:", error);
    }
  }

  try {
    // When the primary model failed earlier in this run, use fallback model only.
    // Otherwise use the normal primary + fallback chain.
    const model = primaryModelFailed
      ? createFallbackModel(0.3).withStructuredOutput(ResponseSchema)
      : createStructuredModel(ResponseSchema, 0.3);

    const chain = RESPONDER_PROMPT.pipe(model);

    const result = await chain.invoke({
      personalityPrompt,
      ragSection,
      userProfile: userProfileText,
      toolData,
      validationWarning,
      today,
      userId,
      query,
      history: state.messages,
    }) as { response: string; suggestedActions?: string[]; confidenceScore?: number };

    const finalScore = Math.min(result.confidenceScore ?? 100, validatorScore ?? 100);

    console.log(
      `[Responder] Done. Confidence=${finalScore} | ` +
        `Actions=${(result.suggestedActions ?? []).length}`
    );

    return {
      response: result.response,
      suggestedActions: result.suggestedActions ?? [],
      confidenceScore: finalScore,
    };
  } catch (error) {
    console.error("[Responder] Failed to generate response:", error);

    const fallbackMessage =
      `I encountered an issue generating your response. ` +
      `${toolResults.filter((r) => !r.error).length} tool result(s) were available. ` +
      `Please try rephrasing your question.`;

    return {
      response: fallbackMessage,
      suggestedActions: ["Try rephrasing your question", "Check system status"],
      confidenceScore: 0,
    };
  }
}
