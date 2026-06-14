import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getMcpClient } from "../../lib/mcp-clients";

export const createReminderTool = tool(
  async (args) => {
    const client = await getMcpClient("productivity-server");
    const result = await client.callTool({ name: "create_reminder", arguments: args });
    const content = result.content as { text: string }[];
    return content[0].text;
  },
  {
    name: "create_reminder",
    description: "Create a reminder or task for the user.",
    schema: z.object({
      userId: z.string(),
      title: z.string().describe("The title or description of the reminder"),
      datetime: z.string().describe("The date and time for the reminder in ISO string format"),
    }),
  }
);

export const getCalendarEventsTool = tool(
  async (args) => {
    const client = await getMcpClient("productivity-server");
    const result = await client.callTool({ name: "get_calendar_events", arguments: args });
    const content = result.content as { text: string }[];
    return content[0].text;
  },
  {
    name: "get_calendar_events",
    description: "Get calendar events for a user within a specific date range.",
    schema: z.object({
      userId: z.string(),
      startDate: z.string().describe("Start date in ISO format"),
      endDate: z.string().describe("End date in ISO format"),
    }),
  }
);
