/**
 * @file lib/mcp-clients.ts
 * @description Manages MCP Client connections for the Next.js app.
 * Uses a singleton pattern to keep the Stdio transports alive across API requests
 * during development, avoiding the overhead of spawning node processes repeatedly.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "path";
import { fileURLToPath } from "url";

// Define a type for our global cache to persist clients in Next.js hot-reloading
declare global {
  var _mcpClients: Map<string, Client> | undefined;
}

const mcpClients = globalThis._mcpClients ?? new Map<string, Client>();
if (process.env.NODE_ENV !== "production") {
  globalThis._mcpClients = mcpClients;
}

/**
 * Gets or initializes an MCP client connected to a specific server script.
 */
export async function getMcpClient(serverName: string): Promise<Client> {
  if (mcpClients.has(serverName)) {
    return mcpClients.get(serverName)!;
  }

  console.log(`[MCP] Starting new StdioClientTransport for ${serverName}...`);
  
  // Resolve the path to the MCP server script
  const serverPath = path.resolve(process.cwd(), `mcp/${serverName}.ts`);

  // We use tsx to execute the typescript MCP server directly
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["tsx", serverPath],
  });

  const client = new Client(
    { name: "lifeos-client", version: "1.0.0" },
    { capabilities: {} }
  );

  await client.connect(transport);
  console.log(`[MCP] Connected to ${serverName} successfully.`);

  mcpClients.set(serverName, client);
  return client;
}
