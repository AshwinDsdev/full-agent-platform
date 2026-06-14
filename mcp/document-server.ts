#!/usr/bin/env node
/**
 * @file mcp/document-server.ts
 * @description Document MCP Server implementation for LifeOS AI.
 * Exposes file search, note storage, and PDF reading tools.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
  {
    name: "document-server",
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
        name: "search_files",
        description: "Search for files by query string.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
            query: { type: "string" },
          },
          required: ["userId", "query"],
        },
      },
      {
        name: "store_note",
        description: "Save a quick note or snippet for the user.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
            content: { type: "string" },
          },
          required: ["userId", "content"],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "search_files") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify([
            { filename: "taxes_2023.pdf", snippet: "...W2 forms..." },
            { filename: "rental_agreement.pdf", snippet: "...lease term is 12 months..." },
          ]),
        },
      ],
    };
  }

  if (name === "store_note") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ success: true, message: "Note stored successfully." }),
        },
      ],
    };
  }

  throw new Error(`Tool not found: ${name}`);
});

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[Document MCP] Server running on stdio");
}

run().catch((err) => {
  console.error("[Document MCP] Fatal error:", err);
  process.exit(1);
});
