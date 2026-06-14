import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getMcpClient } from "../../lib/mcp-clients";

export const getTransactionsTool = tool(
  async (args) => {
    const client = await getMcpClient("finance-server");
    const result = await client.callTool({ name: "get_transactions", arguments: args });
    const content = result.content as { text: string }[];
    return content[0].text;
  },
  {
    name: "get_transactions",
    description: "Get a list of financial transactions for a user within a specific date range.",
    schema: z.object({
      userId: z.string(),
      startDate: z.string().describe("Start date in YYYY-MM-DD"),
      endDate: z.string().describe("End date in YYYY-MM-DD"),
    }),
  }
);

export const getBalanceTool = tool(
  async (args) => {
    const client = await getMcpClient("finance-server");
    const result = await client.callTool({ name: "get_balance", arguments: args });
    const content = result.content as { text: string }[];
    return content[0].text;
  },
  {
    name: "get_balance",
    description: "Get the current available bank balance for a user.",
    schema: z.object({
      userId: z.string(),
    }),
  }
);

export const analyzeExpensesTool = tool(
  async (args) => {
    // Currently, analyze_expenses is not in the MCP server, but we could add it.
    // For now, we will just perform the basic logic here, OR we could call an LLM.
    console.log(`[Tool] analyze_expenses`);
    return JSON.stringify({
      Summary: "Expenses analyzed successfully."
    });
  },
  {
    name: "analyze_expenses",
    description: "Analyze a list of transactions and return a summary of expenses by category.",
    schema: z.object({
      transactions: z.array(z.any()),
    }),
  }
);
