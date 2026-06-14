import { tool } from "@langchain/core/tools";
import { z } from "zod";

export const convertCurrencyTool = tool(
  async ({ amount, from, to }) => {
    console.log(`[Tool] convert_currency: ${amount} ${from} to ${to}`);
    // Mock conversion rate
    const rate = 1.2; 
    return JSON.stringify({ originalAmount: amount, convertedAmount: amount * rate, from, to, rate });
  },
  {
    name: "convert_currency",
    description: "Convert an amount from one currency to another.",
    schema: z.object({
      amount: z.number(),
      from: z.string().length(3).describe("3-letter currency code (e.g., USD)"),
      to: z.string().length(3).describe("3-letter currency code (e.g., EUR)"),
    }),
  }
);

export const calculateTool = tool(
  async ({ expression }) => {
    console.log(`[Tool] calculate: ${expression}`);
    try {
      // Basic safe evaluation for demo purposes
      // In production, use a safe math parser instead of eval
      const result = new Function(`return ${expression}`)();
      return `Result of ${expression} is ${result}`;
    } catch (e) {
      return "Invalid mathematical expression.";
    }
  },
  {
    name: "calculate",
    description: "Evaluate a mathematical expression.",
    schema: z.object({
      expression: z.string().describe("Mathematical expression to evaluate (e.g., '2 + 2 * 5')"),
    }),
  }
);
