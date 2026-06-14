import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getMcpClient } from "../../lib/mcp-clients";

export const searchFilesTool = tool(
  async (args) => {
    const client = await getMcpClient("document-server");
    const result = await client.callTool({ name: "search_files", arguments: args });
    const content = result.content as { text: string }[];
    return content[0].text;
  },
  {
    name: "search_files",
    description: "Search for files and documents by query string.",
    schema: z.object({
      userId: z.string(),
      query: z.string(),
    }),
  }
);

export const storeNoteTool = tool(
  async (args) => {
    const client = await getMcpClient("document-server");
    const result = await client.callTool({ name: "store_note", arguments: args });
    const content = result.content as { text: string }[];
    return content[0].text;
  },
  {
    name: "store_note",
    description: "Save a quick note or snippet for the user.",
    schema: z.object({
      userId: z.string(),
      content: z.string(),
    }),
  }
);
