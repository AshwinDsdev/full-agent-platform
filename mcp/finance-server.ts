#!/usr/bin/env node
/**
 * @file mcp/finance-server.ts
 * @description Finance MCP Server implementation for LifeOS AI.
 * Exposes financial tools over the Model Context Protocol using stdio.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

// ---------------------------------------------------------------------------
// Server Initialization
// ---------------------------------------------------------------------------

const server = new Server(
  {
    name: "finance-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ---------------------------------------------------------------------------
// Tool Registration
// ---------------------------------------------------------------------------

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "get_balance",
        description: "Retrieve the current bank balance for a user.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
          },
          required: ["userId"],
        },
      },
      {
        name: "get_transactions",
        description: "Fetch recent transactions for a user within a date range.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
            startDate: { type: "string", description: "YYYY-MM-DD" },
            endDate: { type: "string", description: "YYYY-MM-DD" },
          },
          required: ["userId", "startDate", "endDate"],
        },
      },
      {
        name: "get_investment_summary",
        description: "Retrieve an overview of the user's investment portfolio.",
        inputSchema: {
          type: "object",
          properties: {
            userId: { type: "string" },
          },
          required: ["userId"],
        },
      },
    ],
  };
});

// ---------------------------------------------------------------------------
// Tool Execution
// ---------------------------------------------------------------------------

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "get_balance") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            balance: 14500.5,
            currency: "USD",
            asOf: new Date().toISOString(),
          }),
        },
      ],
    };
  }

  if (name === "get_transactions") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify([
            { date: "2023-10-01", amount: -45.0, merchant: "Uber", category: "Transport" },
            { date: "2023-10-02", amount: -120.0, merchant: "Whole Foods", category: "Groceries" },
            { date: "2023-10-05", amount: 3500.0, merchant: "Employer Inc", category: "Salary" },
          ]),
        },
      ],
    };
  }

  if (name === "get_investment_summary") {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            totalValue: 85000.0,
            allocations: {
              Stocks: "70%",
              Bonds: "20%",
              Crypto: "10%",
            },
            ytdReturn: "+12.5%",
          }),
        },
      ],
    };
  }

  throw new Error(`Tool not found: ${name}`);
});

// ---------------------------------------------------------------------------
// Start the server
// ---------------------------------------------------------------------------

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[Finance MCP] Server running on stdio");
}

run().catch((err) => {
  console.error("[Finance MCP] Fatal error:", err);
  process.exit(1);
});
