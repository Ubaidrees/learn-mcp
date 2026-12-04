Live /mcp URL: https://learn-mcp-step-01.ubaidrees.workers.dev/mcp

# Step 01: Hello World - Notes

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Worker: learn-mcp-step-01
Live URL: https://learn-mcp-step-01.ubaidrees.workers.dev
Deployed: 30 November 2026

## What was built

A minimal remote MCP server in TypeScript on Cloudflare Workers, served over
Streamable HTTP at /mcp with Cloudflare's stateless createMcpHandler and MCP
SDK v2. The handler is created once at module level. For every request it
calls a factory that builds a fresh McpServer and registers the tools, so no
request state is kept in memory and any copy of the Worker can answer any
request.

## Tools

- greet: takes a required name string and returns a friendly greeting,
  for example "Hello, Ubaid! Welcome to Stockroom's first MCP server."
- get_time: takes an optional IANA timezone and returns the current date and
  time in that timezone (UTC when none is given). An invalid timezone returns
  a clear error message instead of crashing.

## Files

- package.json: scripts (dev, deploy, typecheck) and pinned dependencies
  (@modelcontextprotocol/server, agents, zod; TypeScript 7, Wrangler and
  @types/node as dev dependencies). TypeScript is used only to type-check
  (noEmit); Wrangler bundles the code.
- wrangler.jsonc: Worker name learn-mcp-step-01, entry point src/index.ts,
  compatibility_date 2026-11-29.
- tsconfig.json: strict mode, moduleResolution "bundler", isolatedModules,
  types for the generated worker configuration and node.
- src/index.ts: the server. buildServer() is the per-request factory;
  createMcpHandler(buildServer, { route: "/mcp" }) is the module-level
  handler.
- .dev.vars.example: placeholder pattern for local secrets. Step 01 needs
  no secrets, and no real secret is committed.

## How to run, test and deploy

- Install: npm install
- Type-check: npm run typecheck (runs wrangler types, then tsc)
- Run locally: npm run dev, then test http://localhost:8787/mcp with the
  MCP Inspector or JSON-RPC calls
- Deploy: npx wrangler login once, then npm run deploy

## Test results

- Typecheck passed clean.
- Local tests: tools/list returned greet and get_time; greet and get_time
  (Asia/Karachi) returned correct results; an invalid timezone returned a
  clear error.
- Stateless check: 20 concurrent greet calls with different names passed
  20/20, each response carrying its own name, which proves no request data
  leaks between calls. If the McpServer were created once at module level
  and shared, request state could bleed between concurrent calls; the
  factory avoids that by construction.
- Live tests on the deployed URL: tools/list, greet and get_time all
  verified working over the public /mcp URL on 30 November 2026.

## Screenshots

- claude.png: Claude calling the greet tool on this server on
  4 December 2026, showing "Used learn-mcp-step-01: Greet someone" and
  the server's exact reply.
- chatgpt.png: ChatGPT calling the greet tool the same day, showing
  "Greeted Ubaid via discovered tool". ChatGPT worded its final greeting
  in its own style rather than repeating the server's sentence word for
  word; the tool-call line is the proof the server was used.
