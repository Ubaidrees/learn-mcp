# Step 00: Readiness Check - Notes

Name: Muhammad Ubaid Idrees
GitHub: Ubaidrees
Fork: https://github.com/Ubaidrees/learn-mcp
Date: 29 November 2026

## Tool versions (checked on my coding partner's computer, where this bootcamp is being built)

- Node.js: v24.22.1 (version 24 or later, as required)
- npm: 10.9.4
- git: 2.43.0
- Wrangler (via npx): 4.169.1

## Results

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Yes | Forked panaversity/learn-mcp to Ubaidrees/learn-mcp and cloned it. I can read a diff, commit, tag (step-00-done) and push to my own fork. Nothing is ever pushed to the upstream repo and no pull request is opened there. |
| 2. The terminal | Yes | Ran node, npm, git and npx wrangler version commands and read their output. Set STOCKROOM_ENV=dev and read it back as dev. A brand new terminal prints nothing for it because an environment variable lives only in the shell session that set it, unless it is saved in a profile or config file. |
| 3. Reading TypeScript | Yes | Read checkStock without running it. (1) checkStock({ sku: "A-1", quantity: 2.5 }, url) returns { ok: false, message: "sku and a positive whole quantity are required" } because the Zod schema requires quantity to be a whole number (.int().positive()), so validation fails before any request is sent. (2) await is used before fetch because fetch returns a Promise, and the next lines need the finished response. (3) If the stock service answers 404, res.ok is false, so it returns { ok: false, message: "Stock service answered 404" }. |
| 4. HTTP, JSON and APIs | Yes | Ran curl -i https://api.github.com/repos/panaversity/learn-mcp. Status was 200 OK, content-type was application/json; charset=utf-8, and "default_branch" in the JSON body was "main". A repo that does not exist returns 404 Not Found, which I also verified. An Authorization: Bearer header carries a token that proves who the caller is. |
| 5. SQL basics | Yes | Worked the query by hand. WHERE o.total > 100 removes order 12 (50) before grouping, so Lahore Traders drops out. Karachi Foods keeps orders 300 and 200, SUM = 500. Result: one row, Karachi Foods \| 500. customers.id is the primary key, and orders.customer_id is a foreign key pointing to it. |
| 6. Keeping secrets safe | Yes | In this repo's .gitignore, the lines .dev.vars and .dev.vars.* (with !.dev.vars.example as the only exception) keep local secret files out of git. Locally a Worker reads NEON_URL from .dev.vars. In production the secret is set with wrangler secret put NEON_URL. If a real key is pushed to a public fork, rotate it first: create a new key and revoke the old one, because deleting the commit is not enough once it has been public. |
| 7. Working with Claude in a Claude project | Yes | I work with Muse as my coding partner in a workspace that contains this local clone and my GitHub fork. Muse plans and explains before editing, and runs commands only in this bootcamp folder. The deployment model that fits a server Claude and ChatGPT reach over the internet is a remote MCP server over HTTP (Streamable HTTP at /mcp), not a local stdio server. At my explicit instruction, Muse works and pushes only to my own fork, Ubaidrees/learn-mcp, and never to upstream. |

## Notes for later steps

- Each step is built in its own folder and deploys as its own Worker named learn-mcp-step-NN.
- Secrets never go in code, in chat, or in a commit. Local values go in .dev.vars, production values in wrangler secret put.
- Screenshots for each step go in that step's folder as claude.png and chatgpt.png.
