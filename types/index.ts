import { z } from "zod";

export const PersonalityModeEnum = z.enum([
  "FINANCIAL_ADVISOR",
  "PRODUCTIVITY_COACH",
  "STRICT_PLANNER",
]);

export type PersonalityMode = z.infer<typeof PersonalityModeEnum>;

// Structured output schema for the final response
export const AgentResponseSchema = z.object({
  message: z.string().describe("The primary response message to the user."),
  suggestedActions: z.array(z.string()).optional().describe("A list of 1-3 suggested follow-up actions or quick replies."),
  confidenceScore: z.number().min(0).max(100).optional().describe("Confidence score of the response accuracy (0-100)."),
});

export type AgentResponse = z.infer<typeof AgentResponseSchema>;
