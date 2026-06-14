/**
 * @file agent/nodes/validator.ts
 * @description Node 4 of the LangGraph pipeline.
 *
 * Responsibility: Before the final answer is generated, validate that:
 * 1. Tool results don't contain errors that invalidate the answer.
 * 2. The plan was executed successfully (no critical tool failures).
 * 3. Numerical results are internally consistent (basic sanity check).
 *
 * Design decisions:
 * - Phase 5 uses rule-based validation (fast, deterministic, no extra LLM cost).
 * - Phase 8 will upgrade this to LLM-as-judge with LangSmith evaluation.
 * - `requiresRetry` triggers the graph to re-route through the fallback node.
 * - Max retries (MAX_RETRIES) prevents infinite loops.
 */

import { z } from "zod";
import { AgentStateType, ToolResult, ValidationResult } from "../state";
import { createPrimaryModel } from "../../lib/models";
import { ChatPromptTemplate } from "@langchain/core/prompts";

const MAX_RETRIES = 2;

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const ValidatorEvaluationSchema = z.object({
  isDataSufficient: z.boolean().describe("True if the retrieved tools and context contain enough information to answer the query without hallucinating."),
  issues: z.array(z.string()).describe("List of data conflicts, tool errors, or missing context. Empty array if perfect."),
  confidenceScore: z.number().min(0).max(100).describe("0-100 score on how confident the agent can be with this data."),
});

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

const VALIDATOR_PROMPT = ChatPromptTemplate.fromMessages([
  [
    "system",
    `You are an internal Self-Evaluation Judge for a financial and productivity AI assistant.
Your job is to review the user's query and the data retrieved by the agent (Tool Results & RAG Context).

You must determine:
1. Is the data sufficient to answer the user's query accurately without hallucinating?
2. Are there any errors in the tool executions that prevent a good answer?
3. What is the confidence score (0-100) that a grounded answer can be produced?

If the data is completely irrelevant or all tools failed, set isDataSufficient to false and give a low confidence score (< 50).`,
  ],
  [
    "human",
    `User Query: {query}
    
Tool Results:
{toolData}

RAG Context:
{ragContext}`
  ]
]);

// ---------------------------------------------------------------------------
// Validation rules
// ---------------------------------------------------------------------------

function checkToolErrors(toolResults: ToolResult[]): string[] {
  return toolResults
    .filter((r) => r.error)
    .map((r) => `Tool "${r.toolName}" failed: ${r.error}`);
}

function checkAllToolsFailed(toolResults: ToolResult[], plan: string[]): boolean {
  if (plan.length === 0) return false;
  const failedCount = toolResults.filter((r) => r.error).length;
  return failedCount === plan.length && plan.length > 0;
}

function checkSlowTools(toolResults: ToolResult[], thresholdMs = 10_000): string[] {
  return toolResults
    .filter((r) => r.durationMs > thresholdMs)
    .map((r) => `Tool "${r.toolName}" was slow (${r.durationMs}ms — consider caching)`);
}

// ---------------------------------------------------------------------------
// Confidence scoring heuristic
// ---------------------------------------------------------------------------

function computeConfidenceScore(
  toolResults: ToolResult[],
  plan: string[],
  ragContext: string,
  issues: string[]
): number {
  let score = 100;

  // Deduct per failed tool
  const failedTools = toolResults.filter((r) => r.error).length;
  score -= failedTools * 20;

  // Boost when RAG context was retrieved
  if (ragContext && ragContext.length > 100) score = Math.min(score + 5, 100);

  // Deduct for each validation issue
  score -= issues.length * 5;

  // If no tools were planned and no RAG, slightly lower confidence
  if (plan.length === 0 && !ragContext) score = Math.min(score, 85);

  return Math.max(0, Math.min(100, score));
}

// ---------------------------------------------------------------------------
// Node function
// ---------------------------------------------------------------------------

export async function validatorNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const { query, toolResults, plan, ragContext, retryCount, primaryModelFailed } = state;

  console.log("[Validator] Running LLM-as-judge evaluation...");

  // If no tools were planned and no RAG needed, it's a general query, bypass deep eval.
  if (plan.length === 0 && !ragContext) {
    console.log("[Validator] General query detected. Bypassing evaluation.");
    return {
      validation: {
        passed: true,
        confidenceScore: 90,
        issues: [],
        requiresRetry: false,
      },
      confidenceScore: 90, // General chat
    };
  }

  const toolDataStr = toolResults.length > 0 
    ? JSON.stringify(toolResults.map(r => ({ tool: r.toolName, output: r.output, error: r.error })))
    : "No tools executed.";

  try {
    const model = createPrimaryModel(0.1);
    const evaluator = model.withStructuredOutput(ValidatorEvaluationSchema, {
      name: "evaluate_data",
      method: "jsonMode",
    });

    const chain = VALIDATOR_PROMPT.pipe(evaluator);
    const evaluation = await chain.invoke({
      query,
      toolData: toolDataStr,
      ragContext: ragContext || "None",
    }) as z.infer<typeof ValidatorEvaluationSchema>;

    console.log(`[Validator] Score: ${evaluation.confidenceScore} | Sufficient: ${evaluation.isDataSufficient}`);
    if (evaluation.issues.length > 0) {
      console.warn(`[Validator] Issues flagged:`, evaluation.issues);
    }

    // Determine if retry is warranted (data insufficient AND we have retries left)
    const requiresRetry = !evaluation.isDataSufficient && retryCount < MAX_RETRIES && !primaryModelFailed;

    const validationResult: ValidationResult = {
      passed: evaluation.isDataSufficient,
      confidenceScore: evaluation.confidenceScore,
      issues: evaluation.issues,
      requiresRetry,
    };

    return {
      validation: validationResult,
      confidenceScore: evaluation.confidenceScore,
      retryCount: requiresRetry ? retryCount + 1 : retryCount,
    };
  } catch (error) {
    console.error("[Validator] LLM evaluation failed, falling back to rule-based:", error);
    
    // Fallback to basic rule
    const allFailed = toolResults.length > 0 && toolResults.every((r) => r.error);
    const requiresRetry = allFailed && retryCount < MAX_RETRIES && !primaryModelFailed;
    return {
      validation: {
        passed: !allFailed,
        confidenceScore: allFailed ? 0 : 80,
        issues: allFailed ? ["All tools failed to execute."] : [],
        requiresRetry,
      },
      confidenceScore: allFailed ? 0 : 80,
      retryCount: requiresRetry ? retryCount + 1 : retryCount,
    };
  }
}

// ---------------------------------------------------------------------------
// Routing function (used by graph.ts)
// ---------------------------------------------------------------------------

/**
 * Called by addConditionalEdges after the validator node.
 * Returns the name of the next node to route to.
 */
export function routeAfterValidation(state: AgentStateType): string {
  if (state.validation?.requiresRetry) {
    console.log("[Validator] Routing → fallback (retry)");
    return "fallback";
  }
  console.log("[Validator] Routing → memory_updater");
  return "memory_updater";
}
