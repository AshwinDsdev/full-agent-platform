/**
 * @file agent/nodes/memory-updater.ts
 * @description Node 5 of the LangGraph pipeline.
 *
 * Responsibility: Extract and persist Long-Term Memory (User Profile) insights
 * from the user's query and tool results into Redis. Short-term memory is natively
 * handled by LangGraph's RedisSaver Checkpointer.
 */

import { z } from "zod";
import { AgentStateType } from "../state";
import { createPrimaryModel } from "../../lib/models";
import { redisClient, isRedisConnected } from "../../lib/redis";

// ---------------------------------------------------------------------------
// Profile Extraction Schema
// ---------------------------------------------------------------------------

const ProfileUpdateSchema = z.object({
  hasUpdates: z.boolean().describe("True if the query/tools reveal new facts about the user."),
  preferences: z.object({
    travelStyle: z.string().optional(),
    dietaryPreference: z.string().optional(),
    meetingPreference: z.string().optional(),
  }).optional().describe("User preferences to update."),
  spendingCategories: z.array(z.string()).optional().describe("Top spending categories detected."),
  activeGoals: z.array(z.string()).optional().describe("Any new financial or productivity goals mentioned."),
});

// ---------------------------------------------------------------------------
// Node function
// ---------------------------------------------------------------------------

export async function memoryUpdaterNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const { userId, query, intent, toolResults } = state;

  console.log(`[MemoryUpdater] Evaluating long-term memory for userId="${userId}"`);

  if (!isRedisConnected) {
    console.log(`[MemoryUpdater] Redis offline. Skipping long-term memory extraction.`);
    return {};
  }

  try {
    // ── 1. Update basic last-seen metadata ───────────────────────────────
    await redisClient.hSet(`user_profile:${userId}`, "lastSeenAt", new Date().toISOString());
    await redisClient.hSet(`user_profile:${userId}`, "lastIntent", intent ?? "unknown");

    // ── 2. Extract deep insights using LLM ───────────────────────────────
    if (query.length < 5 && toolResults.length === 0) {
      // Too short to have meaningful facts, skip extraction to save tokens
      return {};
    }

    const model = createPrimaryModel(0.3);
    const extractor = model.withStructuredOutput(ProfileUpdateSchema, {
      name: "extract_profile",
      method: "jsonMode",
    });

    const prompt = `
      You are a memory extraction unit. 
      Analyze the following user query and tool results to detect if any long-term profile facts were revealed.
      Look for: travel style, diet, meeting times, top spending categories, and explicit user goals.
      
      User Query: "${query}"
      Tool Results: ${JSON.stringify(toolResults.map(r => r.output).slice(0, 2))}
      
      Return a JSON object matching the requested schema. If nothing new is revealed, you MUST STILL return a valid JSON object: {"hasUpdates": false}. NEVER return an empty string.
    `;

    const extraction = await extractor.invoke(prompt) as {
      hasUpdates: boolean;
      preferences?: Record<string, string>;
      spendingCategories?: string[];
      activeGoals?: string[];
    };

    if (!extraction.hasUpdates) {
      console.log(`[MemoryUpdater] No new profile facts detected.`);
      return {};
    }

    // ── 3. Merge insights into Redis Hash ─────────────────────────────────
    console.log(`[MemoryUpdater] New facts detected! Persisting to Redis...`);
    
    // Fetch existing profile to merge correctly (especially for arrays)
    const existingStr = await redisClient.hGet(`user_profile:${userId}`, "profile_data");
    const existingProfile = existingStr ? JSON.parse(existingStr) : {
      preferences: {},
      spendingCategories: [],
      activeGoals: [],
    };

    const updatedProfile = {
      preferences: {
        ...existingProfile.preferences,
        ...extraction.preferences,
      },
      spendingCategories: Array.from(new Set([
        ...(existingProfile.spendingCategories || []),
        ...(extraction.spendingCategories || []),
      ])),
      activeGoals: Array.from(new Set([
        ...(existingProfile.activeGoals || []),
        ...(extraction.activeGoals || []),
      ])),
    };

    await redisClient.hSet(`user_profile:${userId}`, "profile_data", JSON.stringify(updatedProfile));
    console.log(`[MemoryUpdater] Profile updated successfully.`);

    return {};
  } catch (error: any) {
    if (error?.lc_error_code === 'OUTPUT_PARSING_FAILURE') {
      console.log("[MemoryUpdater] Model returned empty output (no updates). Skipping.");
    } else {
      console.error("[MemoryUpdater] Non-fatal memory update error:", error.message || error);
    }
    return {};
  }
}
