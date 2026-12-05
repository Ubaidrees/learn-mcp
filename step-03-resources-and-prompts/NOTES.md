Live /mcp URL: https://learn-mcp-step-03.ubaidrees.workers.dev/mcp

# Step 03: Resources and Prompts - Notes

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Worker: learn-mcp-step-03
Live URL: https://learn-mcp-step-03.ubaidrees.workers.dev
Deployed: 4 December 2026
KV namespace: NOTES, id 47c802ac4dce46119ebf2bf493654762 (the same
namespace as Step 02, deliberately reused)

## What was built

The Step 02 notes server extended with the other two MCP building
blocks: resources and a prompt. The four notes tools are unchanged.

- Resources: every saved note is also published as a resource with the
  URI note://{id}. A client can list the resources to see every note,
  and read one to pull its full text into the conversation as context,
  without the model having to call a tool first.
- Prompt: summarize_notes, with one optional argument, category. It
  returns a ready-made instruction that tells the model to find the
  saved notes with list_notes, read the ones that matter with get_note,
  and write a short summary grouped by customer with open follow-ups.

## Tools vs resources vs prompts, in one line each

- A tool is an action the model decides to call (create_note changes
  data; list_notes fetches it).
- A resource is data the user or client can attach directly, addressed
  by a URI (note://3e5bc94f), so the exact note enters the conversation
  instead of the model guessing which one to fetch.
- A prompt is a reusable, server-authored instruction the user picks,
  so a common job (summarize my notes) is one click instead of retyping
  the same careful request every time.

## Design notes

- The same KV namespace as Step 02 is reused on purpose: the notes
  created during the Step 02 Claude and ChatGPT tests (ids 3e5bc94f
  and d34fa485) appear in this server's resource list unchanged, which
  proves the data layer is independent of the server version.
- Resources are listed concretely (one entry per note) rather than
  only through a URI template, so clients that list resources show the
  real notes with their titles.

## Test results

- Typecheck passed clean.
- Local tests: resources and the prompt verified in wrangler dev
  before deployment.
- Live tests on the deployed URL, 4 December 2026: tools/list returned
  the four notes tools; resources/list returned both existing notes as
  note:// resources; resources/read on note://3e5bc94f returned the
  full text of the Claude test note; prompts/list returned
  summarize_notes and prompts/get returned its instruction message.

## Screenshots

- claude.png: the summarize_notes prompt run in Claude on
  5 December 2026. Claude read both saved notes through the tools and
  summarized them in a table grouped by customer, honestly reporting
  that both are tool tests and that no follow-ups are open.
- claude-resource.png: a note resource attached directly in Claude
  (the ChatGPT test note, attached from the connector's Files list)
  and summarized in one paragraph with no tool call at all, which is
  exactly the difference between a resource and a tool.
- chatgpt.png: ChatGPT listing both notes through the tools on this
  server, with their real ids. ChatGPT does not offer the prompt or
  resource attach for custom servers, so only the tools are shown
  there; that difference is expected.
