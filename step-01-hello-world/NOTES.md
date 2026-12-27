Live server: https://learn-mcp-step-01.musman4it.workers.dev/mcp

# Step 01 notes: Hello World

Route: Semester edition
Hours: in class 3 (9:30–12:30) · at home: late-night practice · total: 3 + home practice

## What I built and how to run it

I built a small remote MCP server that runs on Cloudflare Workers. It speaks Streamable HTTP at `/mcp` and has no login. It gives the model two tools: `greet` takes a name and returns a friendly greeting, and `get_time` returns the current date and time, in UTC by default or in any IANA timezone I pass (for example `Asia/Karachi`).

The server is stateless: a `createMcpHandler(createServer)` handler is created once, and for every request it calls `createServer()` to build a fresh `McpServer` with the tools registered. Nothing about one caller's request is stored at module level, so concurrent callers cannot see each other's data. A Vitest test sends 20 concurrent `tools/call` requests to `greet` with different names and checks that every response carries its own caller's name.

Files that matter (all inside `step-01-hello-world/`):

- `src/index.ts` — the Worker and the two tools
- `test/mcp.test.ts` — tests, including the 20-concurrent-callers test
- `cloudflare.config.ts` — Worker name `learn-mcp-step-01`, compatibility date
- `package.json`, `tsconfig.json`, `vitest.config.ts`, `vite.config.ts` — project setup

Commands (run inside `step-01-hello-world/`):

```bash
npm install          # install dependencies
npm run dev          # local server: http://localhost:5173/mcp  (Ctrl+C to stop)
npm run typecheck    # cf workers types && tsc
npm test             # Vitest: 4 tests, including 20 concurrent greet calls
npm run check        # formatting + lint + type checks

# Check it by hand with MCP Inspector
npx @modelcontextprotocol/inspector --cli http://localhost:5173/mcp --protocol-era modern --method tools/list
npx @modelcontextprotocol/inspector --cli http://localhost:5173/mcp --protocol-era modern --method tools/call --tool-name greet --tool-arg name=Ali
npx @modelcontextprotocol/inspector --cli http://localhost:5173/mcp --protocol-era modern --method tools/call --tool-name get_time --tool-arg timezone=Asia/Karachi

# Deploy to my own Cloudflare account
npx cf auth login    # opens the browser; I approve the login
npx cf deploy        # prints https://learn-mcp-step-01.<my-subdomain>.workers.dev
```

The live MCP endpoint is the printed URL plus `/mcp`.

## My decisions

- I used MCP SDK v2 (`@modelcontextprotocol/server`) with `createMcpHandler` from `agents/mcp/server`, not the old SDK v1 or `McpAgent`, because Step 01 asks for the current way.
- I kept the handler at module level and put the `McpServer` inside a `createServer()` factory so each request gets its own server. This is what makes the 20-concurrent-callers test pass.
- `get_time` uses UTC when no timezone is given, and returns a clear tool error (`isError: true`) for an unknown timezone instead of crashing.
- Both tools declare `readOnlyHint: true` and `openWorldHint: false` because they only read/compute and never change anything.
- I declared `capabilities: { tools: { listChanged: false } }` because the tool list never changes at runtime.
- I set the Worker compatibility date to `2026-12-26` (today, UTC) and kept the bootcamp `README.md` unchanged.
- I first put the server online with `npx cf deploy --temporary-account` (60-minute demo URL), claimed it into my own Cloudflare account, then signed the CLI in with `npx cf auth login`, registered the `musman4it` workers.dev subdomain, and ran `npx cf deploy`. The permanent live URL is the one on the first line of this file.

## Practice

Practice: not done yet (optional, not graded)

## Reflection

- What I learned: I learned that MCP is like a waiter, not the kitchen.
- What was hard, and how I got past it: Testing and setting up the plugin felt hard, but I kept trying and did it.
- What I will learn next on my own: I will practise more practically to solve problems.
