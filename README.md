# Agent-safe local API: an MCP server example with guardrails for AI agents

[![M8ven Score](https://m8ven.ai/badge/mcp/malikabdullahhh-agent-safe-local-api-jnup8h?v=afab43c473a3b5483d16f49c32723b0d)](https://m8ven.ai/mcp/malikabdullahhh-agent-safe-local-api-jnup8h?s=readme)

A safe local API for AI agents: a minimal, dependency-free MCP server example and local HTTP API with MCP guardrails (loopback only, DNS-rebinding and Origin checks, scoped keys, an action allow-list, per-key rate limits), and a test for every guard. Built by [Abdullah Malik](https://abdullahmalik.work) at [Fluxwright](https://www.fluxwright.co).

A desktop app that AI agents can control (through MCP), with the guards that keep everyone else out. No dependencies: one server file, one MCP bridge, and a test for every guard.

**Live demo:** [localapi.abdullahmalik.work](https://localapi.abdullahmalik.work). Send it a DNS-rebinding request, a stolen key or a runaway agent and see which guard stops it.

## Features

- Local API that listens on `127.0.0.1` only and checks the `Host` header against DNS rebinding
- Refuses any request with an `Origin` header, so no web page gets in
- Bearer token in the `Authorization` header only, compared in constant time
- Scoped keys (**read** or **can act**), an allow-list of actions, per-key rate limits and a 1 MB body cap
- Minimal MCP server over stdio that starts read-only and lists only the tools the key may run
- Tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on every tool, so the host can warn before a call
- Text written by other people is returned to the model marked as data, not instructions (prompt-injection hygiene)
- Signed webhooks with a user-set secret, and errors without paths or stack traces
- 16 tests with raw HTTP requests, one per guard (`node --test`), Node.js 20+, zero dependencies

I wrote it after auditing the local API and MCP server of [Clip Me Money](https://clipmemoney.fluxwright.co), my desktop app, against this list. The ★ items are the ones my own app was missing.

```bash
node --test        # 16 tests, one per guard
```

## The checklist

| # | Guard | Why | Test |
|---|---|---|---|
| 1 | Listen on `127.0.0.1` only | Other machines on the same Wi-Fi can't connect at all | `1.` |
| 2 | Check the `Host` header is a loopback name | DNS rebinding: a web page re-points its own domain at 127.0.0.1, but the browser still sends `Host: evil.example` | `2.` |
| 2b ★ | Refuse any request with an `Origin` header | Browsers add it to cross-site requests; CLIs, scripts and MCP bridges don't. No web page gets in, even with a stolen token | `2b.` |
| 3 | A token on every request, compared in constant time | So timing doesn't reveal how much of a guess was right | `3.` `3c.` |
| 3b ★ | Token only in the `Authorization` header, never `?token=` in the URL | URLs end up in logs, shell history and screenshots | `3b.` |
| 4 | Scoped keys: **read** or **can act**, one per tool, shown once | A dashboard doesn't need to approve anything. Revoke one tool without breaking the rest | `4.` `4b.` |
| 5 | An allow-list of actions, with nothing that deletes data or changes paths | Unknown names are refused, including `constructor` and other prototype tricks | `5.` |
| 6 ★ | Rate limit **per key**, plus a 1 MB body cap | One runaway agent can't lock out your Stream Deck | `6.` `6b.` |
| 7 | The token lives in a file only you can read (0600); the agent's config just points at the bridge | The secret never gets pasted into a chat app's settings | `7.` |
| 8 | Errors don't return paths or stack traces | They tell an attacker where things are | `8.` |
| 9 ★ | Webhooks signed with a secret the user sets; no default secret | A fixed default secret is a signature anyone can forge | `9.` |
| 10 ★ | The MCP bridge starts read-only and only lists tools the key may run | An agent can't call what it can't see | `10.` |
| 11 | Text that came from other people is returned marked as data, not instructions | Titles, chat messages and transcripts are written by strangers. That's where prompt injection comes in | `11.` |

## Files

- [server.mjs](server.mjs): the local API. The guards are numbered in comments to match the table.
- [mcp.mjs](mcp.mjs): a minimal MCP server over stdio. Set `LOCAL_API_SCOPE=act` to give an agent acting tools; read-only is the default.
- [test/local-api.test.mjs](test/local-api.test.mjs): raw HTTP requests, so the tests control every header, including a forged `Host` and `Origin`. The MCP tests start the real bridge and call both tools over stdio.
- [demo/](demo): the live demo, a Cloudflare Worker that runs `server.mjs` unchanged. You don't need it to use the API.

## Limits

This protects the app from other machines, web pages and over-privileged tools. It does not protect against other programs running as you: anything that can read your files can read the token. That's the normal limit for a local API.

## Connect an AI agent (MCP)

`mcp.mjs` is a minimal MCP server over stdio. Point it at the connection file the app writes (mode 0600), so the token never goes into the agent's config:

```json
{
  "mcpServers": {
    "local-api": {
      "command": "node",
      "args": ["/path/to/mcp.mjs"],
      "env": { "LOCAL_API_FILE": "/path/to/connection.json" }
    }
  }
}
```

It starts read-only. Add `"LOCAL_API_SCOPE": "act"` to `env` to give the agent acting tools. Without a file, `LOCAL_API_URL` and `LOCAL_API_TOKEN` work too.

## FAQ

**What is an MCP server?**  
An MCP (Model Context Protocol) server exposes tools that an AI agent such as Claude can call. This repo's `mcp.mjs` is a small MCP server example over stdio (JSON-RPC) that forwards each tool call to a local HTTP API.

**What are MCP guardrails?**  
Limits that hold no matter what the model asks for: the bridge only lists tools the key is allowed to run, starts read-only, and marks text written by other people as data rather than instructions. The API behind it checks the token, the scope, the allow-list and the rate limit on every request.

**Why is a local API on 127.0.0.1 not safe by default?**  
Any web page you open can send requests to localhost, and DNS rebinding lets a page re-point its own domain at 127.0.0.1. This API checks the `Host` header and refuses any request with an `Origin` header, so browsers can't reach it even with a stolen token.

**What does it not protect against?**  
Other programs running as you. Anything that can read your files can read the token. That's the normal limit for a local API.

**How do I test it?**  
`node --test` runs 16 tests, one per guard, with raw HTTP requests so they control every header, including a forged `Host` and `Origin`.

## More AI builds

- [Break My Agent](https://breakmyagent.abdullahmalik.work): prompt injection demo, an AI agent with a real refund tool, rules in the prompt vs rules in code (14/30 attacks vs 0/30)
- [Source Check](https://sourcecheck.abdullahmalik.work): AI citation checker
- [Grounded](https://supportbot.abdullahmalik.work): RAG support bot that says "I don't know"

## Built by

[Abdullah Malik](https://abdullahmalik.work) · [Fluxwright](https://www.fluxwright.co) · [GitHub](https://github.com/MalikAbdullahhh) · [LinkedIn](https://www.linkedin.com/in/abdullahmalik7/)

## License

MIT
