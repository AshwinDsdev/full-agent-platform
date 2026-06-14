import { queryDocuments } from "../../lib/chromadb";

/**
 * Node to retrieve relevant RAG context for the agent
 */
export async function retrieveContext(query: string, userId: string = "default_user"): Promise<string> {
  try {
    console.log(`[RAG] Searching context for query: "${query}"`);
    const context = await queryDocuments(query, userId);
    
    if (!context) {
      return "No relevant context found in documents.";
    }
    
    return context;
  } catch (error) {
    console.error("[RAG Error]", error);
    return "Error retrieving context.";
  }
}
