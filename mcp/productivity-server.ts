#!/usr/bin/env node
/**
 * @file mcp/productivity-server.ts
 * @description Productivity MCP Server implementation for LifeOS AI.
 * Exposes calendar, task, and reminder tools over stdio.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
  {
    name: "productivity-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "get_calendar_events",
        description: "Fetch calendar events in a date range.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
            startDate: { type: "string" },
            endDate: { type: "string" },
          },
          required: ["userId", "startDate", "endDate"],
        },
      },
      {
        name: "create_reminder",
        description: "Create a new task or reminder.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
            title: { type: "string" },
            datetime: { type: "string" },
          },
          required: ["userId", "title", "datetime"],
        },
      },
      {
        name: "get_tasks",
        description: "Get the user's tasks, optionally filtered by status.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
            status: { type: "string", enum: ["pending", "completed", "all"] },
          },
          required: ["userId"],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "get_calendar_events") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify([
            { id: 1, title: "Dentist Appointment", start: "10:00", end: "11:00" },
            { id: 2, title: "Team Sync", start: "13:00", end: "14:00" },
          ]),
        },
      ],
    };
  }

  if (name === "create_reminder") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ success: true, message: `Reminder created: ${args?.title}` }),
        },
      ],
    };
  }

  if (name === "get_tasks") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify([
            { id: 101, title: "Buy groceries", status: "pending" },
            { id: 102, title: "Pay electric bill", status: "completed" },
          ]),
        },
      ],
    };
  }

  throw new Error(`Tool not found: ${name}`);
});

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[Productivity MCP] Server running on stdio");
}

run().catch((err) => {
  console.error("[Productivity MCP] Fatal error:", err);
  process.exit(1);
});
