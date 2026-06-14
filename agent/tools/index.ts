import { getTransactionsTool, getBalanceTool, analyzeExpensesTool } from "./finance";
import { createReminderTool, getCalendarEventsTool } from "./productivity";
import { convertCurrencyTool, calculateTool } from "./utility";
import { searchFilesTool, storeNoteTool } from "./document";

// Export all tools as an array for easy binding to LLMs
export const allTools = [
  getTransactionsTool,
  getBalanceTool,
  analyzeExpensesTool,
  createReminderTool,
  getCalendarEventsTool,
  convertCurrencyTool,
  calculateTool,
  searchFilesTool,
  storeNoteTool,
];

// Export individually as well
export {
  getTransactionsTool,
  getBalanceTool,
  analyzeExpensesTool,
  createReminderTool,
  getCalendarEventsTool,
  convertCurrencyTool,
  calculateTool,
  searchFilesTool,
  storeNoteTool,
};
