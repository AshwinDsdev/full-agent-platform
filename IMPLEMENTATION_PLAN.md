# LifeOS AI — Full Implementation Plan
### *Personal Operating System Agent — Portfolio-Grade, Production-Ready*

> **Perspectives Embedded:** Product Engineer · Product Owner · Lead Software Engineer · VP Engineering · Business Analyst

---

## 🧭 Executive Summary

**LifeOS AI** is an autonomous, multi-agent personal life management platform. It combines RAG, LangGraph agent workflows, MCP tools, Redis memory, and LangSmith observability into a single product that simulates a real startup. This plan is structured so you can **learn while building**, understand every line of code, and end up with a **launchable, portfolio-defining product**.

**Tech Stack:**
| Layer | Technology |
|---|---|
| Frontend | Next.js 16 + Vanilla CSS |
| Backend | Next.js API Routes (Node.js) |
| AI Orchestration | LangGraph + LangChain |
| Tools | MCP SDK |
| Vector DB | ChromaDB (then Pinecone) |
| Memory | Redis |
| Observability | LangSmith |
| Deployment | Docker + Railway/Render |

---

## 📐 Architecture Overview

```mermaid
graph TD
    A[Next.js UI] -->|REST/Stream| B[Next.js API Routes]
    B --> C[LangGraph Agent Graph]
    C --> D[Intent Detector Node]
    D --> E[Planner Node]
    E --> F[Tool Executor Node]
    F --> G{MCP Tools}
    G --> G1[Finance MCP]
    G --> G2[Productivity MCP]
    G --> G3[Document MCP]
    F --> H[Validator Node]
    H --> I[Memory Update Node]
    I --> J[Response Node]
    C --> K[Redis Memory]
    C --> L[ChromaDB - RAG]
    C --> M[LangSmith Traces]
```

---

## 🚀 Phase 0 — Foundation & Project Scaffolding
### *Week 1 | Goal: Solid base everyone can read and understand*

> **Why this matters:** A clean foundation is what separates beginner projects from professional ones. Every future phase depends on getting this right.

### 0.1 Folder Structure

```
full-agent-platform/
├── app/                          # Next.js App Router (Frontend)
│   ├── page.tsx                  # Dashboard + Chat UI (done)
│   ├── Chat.module.css           # Styling (done)
│   ├── layout.tsx                # Root layout
│   └── globals.css               # Global styles
├── lib/                          # Shared utilities
│   ├── redis.ts                  # Redis client singleton
│   ├── langsmith.ts              # LangSmith config
│   └── chromadb.ts               # Vector DB client
├── agent/                        # All LangGraph logic
│   ├── graph.ts                  # Main LangGraph graph definition
│   ├── nodes/                    # Individual graph nodes
│   │   ├── intent-detector.ts
│   │   ├── planner.ts
│   │   ├── tool-executor.ts
│   │   ├── validator.ts
│   │   ├── memory-updater.ts
│   │   └── responder.ts
│   └── state.ts                  # Graph state schema
├── mcp/                          # MCP Tool Servers
│   ├── finance-server.ts         # Finance MCP Server
│   ├── productivity-server.ts    # Productivity MCP Server
│   └── document-server.ts        # Document MCP Server
├── api/                          # Next.js API Routes (app/api/)
│   └── chat/
│       └── route.ts              # POST /api/chat
├── memory/
│   ├── short-term.ts             # Redis conversation cache
│   └── long-term.ts              # Redis persistent user profile
├── evaluation/
│   └── evaluators.ts             # LangSmith evaluators
├── types/
│   └── index.ts                  # Shared TypeScript types
├── .env.local                    # Secrets (never commit)
└── docker-compose.yml            # Redis + ChromaDB local setup
```

### 0.2 Environment Setup

```env
# .env.local
MISTRAL_API_KEY=
GEMINI_API_KEY=
LANGSMITH_API_KEY=
LANGSMITH_PROJECT=lifeos-ai
REDIS_URL=redis://localhost:6379
CHROMA_URL=http://localhost:8000
```

### 0.3 Docker Compose (Local Services)

```yaml
# docker-compose.yml
services:
  redis:
    image: redis:alpine
    ports: ["6379:6379"]
  chromadb:
    image: chromadb/chroma
    ports: ["8000:8000"]
```

**Learning Outcome:** You understand full-stack project structure, environment isolation, and container-based local dev.

---

## 📡 Phase 1 — LLM Foundations & System Prompts
### *Week 2 | Goal: Controllable AI personality with structured outputs*

> **Business Value:** A well-prompted agent = better, safer, consistent responses = higher user trust.

### 1.1 What to Build
- Base LLM client with **Mistral AI** (primary) and **Gemini** (backup/fallback)
- Three **Personality Modes** selectable from the UI:
  - 🏦 **Financial Advisor** — precise, data-driven, conservative
  - 📅 **Productivity Coach** — action-oriented, motivating
  - 📋 **Strict Planner** — minimal, structured, no fluff
- **Structured output parsing** using Zod schemas
- System prompt injection per personality mode

### 1.2 Key Files
| File | Purpose |
|---|---|
| `agent/nodes/responder.ts` | Wraps LLM with personality system prompt |
| `types/index.ts` | Zod schema for structured LLM responses |
| `app/page.tsx` | Mode selector dropdown UI |

### 1.3 Key Concepts You'll Learn
- `ChatMistralAI` and `ChatGoogleGenerativeAI` initialization with model params
- `ChatPromptTemplate` and `SystemMessage`
- Output parsers (`StructuredOutputParser`, Zod)
- Token management and max_tokens

**Portfolio Signal:** You understand *how* to control LLM behavior — not just call an API.

---

## 🔍 Phase 2 — RAG (Retrieval Augmented Generation)
### *Week 3 | Goal: Agent answers from YOUR documents, not hallucination*

> **Business Value:** Users upload their own insurance, bank, and tax documents. Agent surfaces exact relevant answers. Real product behavior.

### 2.1 What to Build
- Document upload UI (drag-and-drop area in sidebar)
- PDF parsing pipeline: **PDF → chunks → embeddings → ChromaDB**
- Semantic retrieval on user query
- Retrieved context injected into agent prompt

### 2.2 Data Flow

```
User uploads PDF
       ↓
pdf-parse extracts text
       ↓
RecursiveCharacterTextSplitter (500 tokens, 50 overlap)
       ↓
MistralAIEmbeddings generates vectors
       ↓
ChromaDB stores with metadata (source, page, userId)
       ↓
On query: similarity search top-k=5
       ↓
Injected as context into LLM prompt
```

### 2.3 Key Files
| File | Purpose |
|---|---|
| `lib/chromadb.ts` | ChromaDB client, add docs, query |
| `app/api/upload/route.ts` | POST /api/upload — handles PDF ingestion |
| `agent/nodes/rag-retriever.ts` | New node: retrieves relevant doc chunks |

### 2.4 Key Concepts You'll Learn
- Chunking strategies and why overlap matters
- Embedding models (`text-embedding-3-small`)
- Vector similarity search (cosine distance)
- Metadata filtering (per-user isolation)

**Portfolio Signal:** You can implement production RAG — not just copy-paste tutorials.

---

## 🔧 Phase 3 — Tool Calling
### *Week 4 | Goal: Agent takes actions, not just talks*

> **Business Value:** The difference between a chatbot and an agent is tool use. This phase makes LifeOS genuinely useful.

### 3.1 Tools to Build
| Tool | Input | Output |
|---|---|---|
| `get_transactions` | userId, dateRange | Transaction list |
| `get_balance` | userId | Current balance |
| `analyze_expenses` | transactions | Category summary |
| `convert_currency` | amount, from, to | Converted value |
| `calculate` | expression | Numeric result |
| `create_reminder` | title, date | Confirmation |
| `get_calendar_events` | userId, dateRange | Event list |

### 3.2 Architecture
- Each tool is a **LangChain StructuredTool** with Zod input schema
- Tools are **registered** in the LangGraph ToolNode
- For now, tools return mock data — **swappable with real APIs later**

### 3.3 Key Concepts You'll Learn
- `DynamicStructuredTool` and `tool()` helper
- Zod schema validation for tool inputs
- `ToolNode` in LangGraph
- Error handling and tool retries

**Portfolio Signal:** You understand tool calling at an architectural level — not just basic function calling syntax.

---

## 🔄 Phase 4 — ReAct Agent Loop
### *Week 5 | Goal: Agent thinks, acts, observes, repeats*

> **Business Value:** Multi-step reasoning = agent can handle complex real-world queries like "Help me reduce expenses" without being explicitly told every step.

### 4.1 ReAct Loop Flow

```
User Query
    ↓
Thought: What do I need to answer this?
    ↓
Action: Call tool X
    ↓
Observation: Tool returns result Y
    ↓
Thought: Do I have enough info?
    ↓
[Repeat if needed]
    ↓
Final Answer
```

### 4.2 What to Build
- ReAct prompt template with Thought/Action/Observation structure
- Agent loop with **max_iterations = 5** guard
- Stream intermediate thoughts to UI (live step-by-step view)
- UI: "Thinking..." step tracker panel

### 4.3 Key Concepts You'll Learn
- ReAct prompting pattern
- Agent scratchpad
- Stopping conditions (`AgentFinish`, max_iterations)
- Streaming with Next.js `ReadableStream`

**Portfolio Signal:** You can explain *why* ReAct works and its failure modes — interview gold.

---

## 🕸️ Phase 5 — LangGraph Multi-Node Agent
### *Week 6–7 | Goal: Replace single-chain agent with a proper graph-based workflow*

> **This is the centrepiece of the entire project.** LangGraph is what separates you from 95% of candidates.

### 5.1 Graph Definition

```typescript
// agent/graph.ts
const graph = new StateGraph(AgentState)
  .addNode("intent_detector", intentDetectorNode)
  .addNode("planner", plannerNode)
  .addNode("tool_executor", toolExecutorNode)
  .addNode("validator", validatorNode)
  .addNode("memory_updater", memoryUpdaterNode)
  .addNode("responder", responderNode)
  .addNode("human_approval", humanApprovalNode)   // breakpoint
  .addNode("fallback", fallbackNode)              // error recovery
  .addEdge("__start__", "intent_detector")
  .addConditionalEdges("intent_detector", routeByIntent)
  .addEdge("planner", "tool_executor")
  .addConditionalEdges("validator", validateOrRetry)
  .addEdge("memory_updater", "responder")
  .addEdge("responder", "__end__")
```

### 5.2 Node Responsibilities

| Node | What It Does | Key LangGraph Concept |
|---|---|---|
| `intent_detector` | Classifies query intent (finance/productivity/doc) | Conditional routing |
| `planner` | Decides which tools to call and in what order | Planning with LLM |
| `tool_executor` | Runs selected tools, collects results | ToolNode |
| `validator` | Checks outputs for accuracy + hallucination | Evaluation node |
| `memory_updater` | Persists learnings to Redis | Side-effect node |
| `responder` | Formats and returns final answer | Streaming output |
| `human_approval` | Pauses graph for high-risk actions | Interrupt/breakpoint |
| `fallback` | Retries with backup model (Gemini) if primary (Mistral) fails | Error recovery |

### 5.3 State Schema

```typescript
// agent/state.ts
import { Annotation } from "@langchain/langgraph";

export const AgentState = Annotation.Root({
  query: Annotation<string>(),
  intent: Annotation<string>(),
  plan: Annotation<string[]>(),
  toolResults: Annotation<Record<string, unknown>[]>(),
  ragContext: Annotation<string>(),
  validationScore: Annotation<number>(),
  response: Annotation<string>(),
  messages: Annotation<BaseMessage[]>({ reducer: messagesReducer }),
  userId: Annotation<string>(),
});
```

### 5.4 Key Concepts You'll Learn
- StateGraph vs MessageGraph
- Annotation and state reducers
- `addConditionalEdges` with routing functions
- Checkpointing (persisting graph state mid-run)
- Interrupt/Human-in-the-loop pattern

**Portfolio Signal:** You built a *real* LangGraph application — not a tutorial. You can whiteboard the graph in an interview.

---

## 🛠️ Phase 6 — MCP (Model Context Protocol) Tools
### *Week 8 | Goal: Agent communicates with tools via standardised protocol*

> **Why MCP?** MCP is the industry standard for agent-tool communication. Knowing MCP in 2025 = knowing REST in 2010.

### 6.1 MCP Servers to Build

**Finance MCP Server** (`mcp/finance-server.ts`)
- `get_transactions(userId, from, to)`
- `get_balance(userId)`
- `get_investment_summary(userId)`

**Productivity MCP Server** (`mcp/productivity-server.ts`)
- `get_calendar_events(userId, dateRange)`
- `create_reminder(userId, title, datetime)`
- `get_tasks(userId, status)`

**Document MCP Server** (`mcp/document-server.ts`)
- `search_files(userId, query)`
- `read_pdf(fileId)`
- `store_note(userId, content)`

### 6.2 Architecture

```
LangGraph Agent
      ↓ (MCP Client)
MCP Transport Layer (stdio/HTTP)
      ↓
MCP Server (Finance / Productivity / Document)
      ↓
Actual Data / APIs / DB
```

### 6.3 Key Concepts You'll Learn
- MCP server lifecycle (`StdioServerTransport` vs `HttpServerTransport`)
- Tool registration with input schema via MCP SDK
- MCP client in LangGraph
- Why MCP = swappable, testable, auditable tools

**Portfolio Signal:** MCP is cutting-edge. Only a tiny percentage of candidates know it.

---

## 🧠 Phase 7 — Memory System (Short-Term + Long-Term)
### *Week 9 | Goal: Agent remembers users across sessions*

> **Business Value:** This is what makes LifeOS feel like a *personal* assistant, not a generic chatbot.

### 7.1 Two-Layer Memory Architecture

**Layer 1: Short-Term Memory (Conversation Context)**
- Stored in Redis as a list of `BaseMessage` objects
- Key: `conversation:{userId}:{sessionId}`
- TTL: 2 hours (auto-expire)
- Used: Injected into every LLM call as chat history

**Layer 2: Long-Term Memory (User Profile)**
- Stored in Redis Hash
- Key: `user_profile:{userId}`
- Contains: preferences, spending patterns, recurring goals
- Updated by `memory_updater` node after every conversation

### 7.2 User Profile Schema

```typescript
interface UserProfile {
  preferences: {
    travelStyle: "budget" | "comfort" | "luxury";
    dietaryPreference: string;
    meetingPreference: "morning" | "afternoon";
  };
  spendingPatterns: {
    topCategories: string[];
    averageMonthlySpend: number;
  };
  activeGoals: Goal[];
  lastSeenAt: string;
}
```

### 7.3 Key Concepts You'll Learn
- Redis `HSET`, `HGET`, `LPUSH`, `LRANGE`, `EXPIRE`
- Selective context injection (avoid token bloat)
- Memory summarisation (compress old messages)

**Portfolio Signal:** You implemented *stateful* agents — not just stateless LLM calls.

---

## ✅ Phase 8 — Evaluation System
### *Week 10 | Goal: Agent validates its own outputs before responding*

> **Business Value:** In finance, a wrong answer costs money. Evaluation is the safety layer that makes LifeOS trustworthy.

### 8.1 What to Build

**Self-Evaluation Node** (runs before every final response):
- ✅ **Calculation Check**: Re-runs any numbers through calculator tool
- ✅ **Grounding Check**: Verifies claims against retrieved RAG context
- ✅ **Hallucination Check**: Flags responses with no factual backing
- ✅ **Confidence Score**: 0–100, shown in UI

**LangSmith Evaluation Suite:**
- Correctness evaluator (LLM-as-judge)
- Faithfulness evaluator (RAG quality)
- Custom financial accuracy evaluator

### 8.2 Confidence Score UI

```
Agent Response:
"Your available balance after bills is ₹42,000"
[■■■■■■■■■□] 92% confident
```

### 8.3 Key Concepts You'll Learn
- LangSmith `evaluate()` API
- LLM-as-judge pattern
- Creating datasets and test runs in LangSmith
- Threshold-based response gating

**Portfolio Signal:** You understand *responsible AI engineering* — rare and extremely valued.

---

## 🏭 Phase 9 — Production Architecture
### *Week 11–12 | Goal: Real users can use this reliably*

> **VP Engineering View:** This phase transforms a demo into a product.

### 9.1 Redis Production Patterns
- **Conversation caching**: Avoid re-querying same data in same session
- **Rate limiting**: `INCR` + `EXPIRE` per userId
- **Result caching**: Cache tool results for 5 minutes (finance data doesn't change in seconds)

### 9.2 LangSmith Observability Dashboard
- Every agent run → traced in LangSmith
- View: Full node execution tree
- View: Token usage per node
- View: Tool call latency
- Custom tags: `intent`, `userId`, `confidence_score`

### 9.3 Error Handling Strategy
| Error Type | Recovery |
|---|---|
| LLM timeout | Retry up to 3x with exponential backoff |
| Tool failure | Skip tool, note in response |
| Validator rejection or Model Failure | Fallback to backup model (Gemini) |
| Redis down | Gracefully degrade (no memory, still works) |

### 9.4 Streaming
- Use Next.js `ReadableStream` + `TransformStream`
- Stream tokens to UI as they arrive
- Show node-level status in UI ("🔍 Searching documents...", "🧮 Calculating...")

### 9.5 Security
- Auth with **NextAuth.js** (Google OAuth)
- Per-user data isolation in Redis and ChromaDB (userId prefix)
- Input sanitization before LLM prompt injection
- Rate limiting per authenticated user

---

## 🚢 Phase 10 — Deployment & Launch
### *Week 13 | Goal: Live on the internet*

### 10.1 Dockerise Everything

```dockerfile
# Dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
RUN npm run build
CMD ["npm", "start"]
```

### 10.2 Deployment Options (Pick One)
| Platform | Cost | Effort | Best For |
|---|---|---|---|
| **Railway** | ~$5/mo | ⭐ Easiest | Fast launch |
| **Render** | Free tier | ⭐⭐ | Budget launch |
| **Vercel + Redis Cloud** | Free tier | ⭐⭐ | Frontend-first |
| **AWS ECS + ElastiCache** | ~$20/mo | ⭐⭐⭐⭐ | Full control |

### 10.3 Pre-Launch Checklist
- [ ] `.env.local` secrets in platform dashboard (never in code)
- [ ] Redis Cloud (or Railway Redis addon) provisioned
- [ ] ChromaDB or Pinecone cloud setup
- [ ] LangSmith project linked
- [ ] Domain configured
- [ ] HTTPS enforced
- [ ] Error monitoring (Sentry free tier)

---

## 🌟 Advanced Features (Phase 11 — Stand-Out on Resume)
### *After launch — makes this a startup-level project*

### 11.1 Goal Planner Agent
- User sets: "Save ₹1 Lakh in 6 months"
- Agent creates monthly sub-goals, tracks progress weekly
- Proactively messages user if off-track

### 11.2 Financial Risk Detector
- Monitors: income trends, expense spikes, savings drops
- Runs as a **background cron agent** (LangGraph + cron)
- Sends UI alerts proactively

### 11.3 Subscription Killer
- Detects recurring charges from transaction data
- Calculates annual cost
- Suggests which to cancel based on usage patterns

### 11.4 Multi-Modal Upload
- Upload bank statement images → OCR → auto-ingestion
- WhatsApp expense forward → parse + categorise

---

## 📊 Portfolio Presentation Guide
### *How to talk about this project in interviews*

> **"I built an autonomous personal AI operating system that uses LangGraph for multi-node agent orchestration, MCP for standardised tool communication, Redis for two-layer memory (short-term conversation context + long-term user profile), and LangSmith for production evaluation and observability. The agent validates its own outputs before responding and can perform multi-step financial reasoning across uploaded documents, calendar data, and transaction history."**

### What This Demonstrates to Interviewers
| Skill | Evidence |
|---|---|
| LLM Engineering | Prompt engineering, structured outputs, streaming |
| Agentic AI | LangGraph graphs, ReAct, tool use, planning |
| RAG | ChromaDB, embeddings, chunking strategy |
| MCP | Custom MCP servers, protocol-level tool integration |
| Production Engineering | Redis, Docker, LangSmith, error recovery |
| Full-Stack | Next.js, API routes, streaming UI |
| System Design | Multi-layer memory, evaluation, fallback strategies |

---

## 📅 Master Timeline

| Phase | Focus | Duration |
|---|---|---|
| 0 | Foundation & Scaffolding | Week 1 |
| 1 | LLM + System Prompts | Week 2 |
| 2 | RAG | Week 3 |
| 3 | Tool Calling | Week 4 |
| 4 | ReAct Agent | Week 5 |
| 5 | LangGraph Graph | Week 6–7 |
| 6 | MCP Tools | Week 8 |
| 7 | Memory System | Week 9 |
| 8 | Evaluation | Week 10 |
| 9 | Production Architecture | Week 11 |
| 10 | Deployment & Launch | Week 12 |
| 11 | Advanced Features | Week 13+ |

> **Tip:** Complete each phase in your own branch (`git checkout -b phase/1-llm-foundations`). This creates a perfect learning trail and shows progression on GitHub.

> **Important:** After Phase 5 (LangGraph), the project is already interview-ready. Phases 6–11 make it production-ready and truly exceptional.

> **Note:** Every phase is designed to teach you one major concept deeply. Resist skipping phases — the architecture is interconnected.
