/**
 * @file lib/chromadb.ts
 * @description ChromaDB vector store client for RAG document ingestion and retrieval.
 *
 * Embeddings provider: OpenRouter via OpenAI-compatible /embeddings endpoint.
 * Model: text-embedding-3-small (widely available, cost-effective)
 *
 * Why OpenAIEmbeddings + OpenRouter?
 * - OpenRouter exposes an OpenAI-compatible /embeddings endpoint.
 * - Single API key (OPENROUTER_API_KEY) for both chat and embeddings — no extra keys.
 * - text-embedding-3-small produces 1536-dim vectors: high quality, low latency.
 */

import { Chroma } from "@langchain/community/vectorstores/chroma";
import { OpenAIEmbeddings } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

const COLLECTION_NAME = "lifeos_documents";

// ---------------------------------------------------------------------------
// Embeddings — OpenRouter via OpenAI-compatible endpoint
// ---------------------------------------------------------------------------

const embeddings = new OpenAIEmbeddings({
  model: "text-embedding-3-small",
  apiKey: process.env.OPENROUTER_API_KEY,
  configuration: {
    baseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://lifeos.ai",
      "X-Title": "LifeOS AI",
    },
  },
});

// ---------------------------------------------------------------------------
// Vector store helpers
// ---------------------------------------------------------------------------

/** Returns the existing ChromaDB collection, or throws if it doesn't exist yet. */
export async function getVectorStore(): Promise<Chroma> {
  return Chroma.fromExistingCollection(embeddings, {
    collectionName: COLLECTION_NAME,
    url: process.env.CHROMA_URL || "http://localhost:8000",
  });
}

/**
 * Splits text into overlapping chunks, embeds them, and stores in ChromaDB.
 * @returns Number of chunks ingested
 */
export async function ingestDocuments(
  text: string,
  metadata: Record<string, unknown>
): Promise<number> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500,
    chunkOverlap: 50,
  });

  const docs = await splitter.createDocuments([text], [metadata]);

  const vectorStore = new Chroma(embeddings, {
    collectionName: COLLECTION_NAME,
    url: process.env.CHROMA_URL || "http://localhost:8000",
  });

  await vectorStore.addDocuments(docs);
  return docs.length;
}

/**
 * Runs a semantic similarity search scoped to a specific user.
 * @returns Concatenated page content from the top-k matching chunks
 */
export async function queryDocuments(
  query: string,
  userId: string,
  topK = 5
): Promise<string> {
  const vectorStore = await getVectorStore();

  const results = await vectorStore.similaritySearch(query, topK, {
    userId,
  });

  return results.map((r: Document) => r.pageContent).join("\n\n---\n\n");
}
