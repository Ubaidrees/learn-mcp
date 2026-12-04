Live /mcp URL: https://learn-mcp-step-02.ubaidrees.workers.dev/mcp

# Step 02: Tool Design - Notes

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Worker: learn-mcp-step-02
Live URL: https://learn-mcp-step-02.ubaidrees.workers.dev
Deployed: 4 December 2026
KV namespace: NOTES, id 47c802ac4dce46119ebf2bf493654762

## What was built

The Step 01 stateless remote MCP server extended into a small notes
service. Notes are stored in a Cloudflare Workers KV namespace bound as
NOTES, so they survive across requests and Worker restarts. The server
stays stateless in the Step 01 sense: a fresh McpServer is built per
request by the factory, and all shared state lives in KV, never in
module-level memory.

## Tools

Four small, single-purpose tools, each with a tight input schema, a
description written for the model that has to choose between them, and
structured output:

- list_notes: lists note summaries (id, title, category, created date).
  Takes an optional category filter and an optional limit.
- get_note: returns the full text of one note by its exact id. A missing
  id returns a clear error telling the caller to use list_notes first.
- create_note: saves a new note from a title and body, with an optional
  category (default general). Returns the new note's id.
- delete_note: deletes one note by its exact id and confirms the deletion.

## Tool design lesson (BAD_VS_GOOD.md)

src/bad-tool.ts keeps a deliberately bad tool, do_stuff, which takes one
vague action string and an anything-goes data object: the model cannot
tell what it does, when to call it, or what a valid call looks like.
BAD_VS_GOOD.md compares it side by side with the four real tools: one
verb per tool, names that say what happens, required fields only where
they are truly required, and errors that tell the caller how to recover.
That contrast is the point of this step: a model can only use a toolset
well when each tool is small, named by its action, and honest about its
inputs and failures.

## Files

- src/index.ts: the four notes tools over the NOTES KV binding.
- src/bad-tool.ts: the deliberately bad comparison tool (not registered
  on the live server).
- BAD_VS_GOOD.md: the written comparison of the two designs.
- wrangler.jsonc: Worker name learn-mcp-step-02 and the KV binding.
- package.json, tsconfig.json: same setup as Step 01.

## Test results

- Typecheck passed clean.
- Local tests in wrangler dev: all four tools worked end to end.
- Live tests on the deployed URL, 4 December 2026: tools/list returned
  exactly the four notes tools; create_note saved a test note (id
  03a152c7), list_notes showed it, get_note returned its full text, and
  delete_note deleted it. One honest observation: right after deletion,
  list_notes still showed the note for a short while, because Workers KV
  is eventually consistent; after about a minute the list was empty and
  get_note returned its clean not-found error. That delay is a property
  of KV, not a bug in the tools.

## Screenshots

- claude.png: Claude creating a note on this server on 4 December 2026
  and listing it back with its id (3e5bc94f, "Claude test"). The note was
  verified directly against the live server afterwards.
- chatgpt.png: ChatGPT creating its own note the same day (d34fa485,
  "ChatGPT test") and listing both notes, including the one Claude made.
  Both clients read and write the same KV store, which is the shared
  state working as designed.
