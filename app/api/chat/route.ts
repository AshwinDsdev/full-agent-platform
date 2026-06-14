/**
 * @file app/api/chat/route.ts
 * @description Next.js App Router API route for the chat endpoint.
 *
 * This route now drives the full LangGraph multi-node agent (Phase 5).
 * It streams structured NDJSON events to the client so the UI can show
 * node-level progress ("🔍 Detecting intent...", "🛠 Running tools...", etc.)
 *
 * Event shape (all events are newline-delimited JSON):
 *   { type: 'node_start',   node: string }
 *   { type: 'token',        content: string }
 *   { type: 'tool_start',   tool: string }
 *   { type: 'tool_end',     tool: string, durationMs: number }
 *   { type: 'confidence',   score: number }
 *   { type: 'suggestions',  actions: string[] }
 *   { type: 'done',         intent: string, retryCount: number }
 *   { type: 'error',        message: string }
 */

import { NextResponse } from "next/server";
import { streamGraph } from "../../../agent/graph";
import { PersonalityModeEnum } from "../../../types";
import { checkRateLimit } from "../../../lib/redis";

// ---------------------------------------------------------------------------
// Node-to-label mapping for the UI status panel
// ---------------------------------------------------------------------------

const NODE_LABELS: Record<string, string> = {
  intent_detector: "🔍 Detecting intent...",
  planner: "📋 Planning approach...",
  tool_executor: "🛠️ Fetching data...",
  validator: "✅ Validating results...",
  memory_updater: "💾 Saving context...",
  responder: "✍️ Generating response...",
  fallback: "🔄 Switching to backup model...",
};

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { message, mode, userId = "user_123", sessionId = "default" } = body;

    if (!message || !mode) {
      return NextResponse.json(
        { error: "message and mode are required" },
        { status: 400 }
      );
    }

    // Validate mode against enum
    const parsedMode = PersonalityModeEnum.safeParse(mode);
    if (!parsedMode.success) {
      return NextResponse.json({ error: "Invalid mode value" }, { status: 400 });
    }

    // Phase 9: Rate Limiting
    const limitStatus = await checkRateLimit(userId, 50, 60 * 60); // 50 requests per hour
    if (!limitStatus.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please wait before sending more messages." },
        { status: 429 }
      );
    }

    // ── Stream graph events to client ────────────────────────────────────
    const stream = new ReadableStream({
      async start(controller) {
        const encode = (obj: object) =>
          new TextEncoder().encode(JSON.stringify(obj) + "\n");

        try {
          const eventStream = streamGraph({
            query: message,
            userId,
            mode: parsedMode.data,
            sessionId,
          });

          for await (const rawEvent of eventStream) {
            // LangGraph stream events are typed as unknown from our AsyncIterable<unknown>
            const event = rawEvent as {
              event: string;
              name?: string;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              data?: Record<string, any>;
            };
            const { event: eventType, name, data } = event;

            // ── Node lifecycle events ──────────────────────────────────
            if (eventType === "on_chain_start" && name && name in NODE_LABELS) {
              controller.enqueue(
                encode({ type: "node_start", node: name, label: NODE_LABELS[name] })
              );
            }

            // ── Token streaming from LLM ───────────────────────────────
            if (eventType === "on_chat_model_stream" && name === "responder") {
              const content = data?.chunk?.content;
              if (typeof content === "string" && content.length > 0) {
                controller.enqueue(encode({ type: "token", content }));
              }
            }

            // ── Tool execution events ──────────────────────────────────
            if (eventType === "on_tool_start") {
              controller.enqueue(
                encode({ type: "tool_start", tool: name })
              );
            }

            if (eventType === "on_tool_end") {
              const durationMs = data?.output
                ? undefined // we log this in tool-executor, not available in events
                : undefined;
              controller.enqueue(
                encode({ type: "tool_end", tool: name, durationMs })
              );
            }

            if (
              eventType === "on_chain_end" &&
              name === "responder" &&
              data?.output
            ) {
              const output = data.output;

              if (output.response) {
                controller.enqueue(
                  encode({ type: "final_text", text: output.response })
                );
              }

              if (output.confidenceScore !== undefined) {
                controller.enqueue(
                  encode({ type: "confidence", score: output.confidenceScore })
                );
              }

              if (
                output.suggestedActions &&
                output.suggestedActions.length > 0
              ) {
                controller.enqueue(
                  encode({
                    type: "suggestions",
                    actions: output.suggestedActions,
                  })
                );
              }
            }
          }

          // Signal completion
          controller.enqueue(
            encode({ type: "done" })
          );
          controller.close();
        } catch (streamError: unknown) {
          const message =
            streamError instanceof Error
              ? streamError.message
              : "Unknown streaming error";
          console.error("[ChatRoute] Streaming error:", streamError);
          controller.enqueue(encode({ type: "error", message }));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache, no-transform",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal Server Error";
    console.error("[ChatRoute] Request error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
