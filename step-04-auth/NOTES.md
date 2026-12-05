# Step 04: Auth - Notes

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Worker: learn-mcp-step-04
Live URL: https://learn-mcp-step-04.ubaidrees.workers.dev/mcp
Deployed: 5 December 2026
KV namespace: NOTES, id 47c802ac4dce46119ebf2bf493654762 (the same namespace
as Steps 02 and 03, deliberately reused)
D1 database: learn-mcp-step-04-auth, id 44adccec-2aba-4363-a23b-efbcd4d74909

## What was built

The Step 03 notes server, now with sign-in. Every request to /mcp needs a
real signed-in user, and every note belongs to that user's company, so one
user can never see another user's notes. An unauthenticated request to the
live /mcp endpoint is refused with "missing authorization header", checked
from the terminal right after deploy.

- Sign-in: Better Auth, email and password, with a sign-in page served by
  the Worker at /sign-in. No social login in this step.
- OAuth for MCP clients: the server is an OAuth 2.1 authorization server.
  Claude connects with CIMD, ChatGPT registers dynamically (DCR). Both
  sign in with the same account, so both see the same company and notes.
- Tenant isolation: KV keys are now org:user:note, and list_notes only
  reads the signed-in user's own company prefix. Tested locally: user 2
  sees zero of user 1's notes, and asking for user 2's note id as user 1
  returns not found. Tested live as well: the new account's first list was
  empty, and the Step 02 and 03 notes did not appear.
- New tool: list_company_members, admin only. A member asking for it gets
  a plain 403-style refusal. Tested locally after demoting a user to
  member in D1. Live, it showed the account owner as Admin.
- The four notes tools and the summarize_notes prompt are unchanged.
  Resources (note://{id}) are unchanged.

## How the sign-in looks in each client

- Claude: the Add custom connector form detected OAuth on its own and
  showed Claude's OAuth client (CIMD). Adding the connector opened the
  server's own sign-in page; after creating the account there and giving
  consent, the connector connected. First list was empty, then the note
  "Step 04 Claude test" (id aac1ad98) was created, and
  list_company_members showed one member, the owner, as Admin.
  Screenshots: claude.png.
- ChatGPT: added as a custom MCP server with Authentication set to OAuth.
  Signed in with the same account as Claude, and list_notes showed the
  same note aac1ad98 that Claude had created, which proves both clients
  share one account, one company and one set of notes. Screenshots:
  chatgpt.png.

## Design notes

- The D1 database holds only auth data: users, sessions, organizations,
  members, OAuth clients and tokens. Notes stay in KV, as before.
- A personal company is created for each user at sign-up, and the user
  becomes its admin. Users cannot create extra companies themselves.
- SSO is Step 09, deliberately skipped here. This step is email and
  password only.
- Sign-up in a plain browser ends in a `client_id is required` page.
  That error comes AFTER the account is created, when the page tries to
  send you back to a client that is not there. Always sign up through
  Claude or ChatGPT instead.

## Defence video

[link, after upload, unlisted YouTube]
