/**
 * @file eval/evaluate.ts
 * @description Phase 8 LangSmith Evaluation Suite.
 * 
 * This script runs evaluation jobs against our LangGraph agent using LangSmith.
 * It demonstrates:
 * 1. Correctness evaluating (LLM-as-judge)
 * 2. Faithfulness evaluator (Hallucination detection)
 * 
 * To run: npx tsx eval/evaluate.ts
 */

import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import { runGraph } from "../agent/graph";
import { createPrimaryModel } from "../lib/models";

const client = new Client();

// ---------------------------------------------------------------------------
// Evaluators
// ---------------------------------------------------------------------------

async function correctnessEvaluator(run: any, example: any) {
  const model = createPrimaryModel(0);
  const prompt = `
  You are an expert evaluator. Compare the agent's output against the expected answer.
  
  Query: ${example.inputs.query}
  Expected: ${example.outputs.expected}
  Actual: ${run.outputs?.response}
  
  Grade this on a scale of 0 to 1. Return ONLY the number.
  `;
  const response = await model.invoke(prompt);
  const score = parseFloat(response.content as string) || 0;
  return { key: "correctness", score };
}

async function faithfulnessEvaluator(run: any) {
  const model = createPrimaryModel(0);
  const prompt = `
  Check if the Actual response is fully supported by the retrieved Context.
  
  Context: ${JSON.stringify(run.outputs?.toolResults || [])}
  Actual: ${run.outputs?.response}
  
  Is the Actual response faithful to the Context? Return 1 if yes, 0 if it contains hallucinations.
  `;
  const response = await model.invoke(prompt);
  const score = parseFloat(response.content as string) || 0;
  return { key: "faithfulness", score };
}

// ---------------------------------------------------------------------------
// Run Evaluation
// ---------------------------------------------------------------------------

async function main() {
  console.log("🚀 Starting LangSmith Evaluation Suite...");

  // Example Dataset (in a real app, this would be fetched from LangSmith)
  const inputs = [
    { query: "What is my current bank balance?", mode: "FINANCIAL_ADVISOR" },
    { query: "Do I have any meetings next week?", mode: "PRODUCTIVITY_COACH" },
  ];

  const expectedOutputs = [
    { expected: "Your balance is $14,500.50 USD." },
    { expected: "You have a Dentist Appointment and a Team Sync." }
  ];

  // Map inputs over our agent
  async function agentTarget(input: any) {
    const result = await runGraph({
      query: input.query,
      mode: input.mode,
      userId: "eval_user_1",
      sessionId: "eval_session",
    });
    return {
      response: result.response,
      toolResults: result.toolResults,
      confidenceScore: result.confidenceScore,
    };
  }

  // Actually run the eval
  // Note: requires process.env.LANGCHAIN_API_KEY
  if (!process.env.LANGCHAIN_API_KEY) {
    console.warn("⚠️ LANGCHAIN_API_KEY not set. Skipping actual LangSmith publish.");
    console.log("Agent output test:");
    const testOut = await agentTarget(inputs[0]);
    console.log(`[Score: ${testOut.confidenceScore}] ${testOut.response}`);
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await evaluate(agentTarget as any, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: inputs.map((input, idx) => ({ inputs: input, outputs: expectedOutputs[idx] })) as any,
    evaluators: [correctnessEvaluator, faithfulnessEvaluator],
    experimentPrefix: "lifeos-eval-",
  });

  console.log("✅ Evaluation completed and published to LangSmith.");
}

main().catch(console.error);
