# Agent-safe local API

A desktop app that AI agents can control (through MCP), with the guards that keep everyone else out. No dependencies: one server file, one MCP bridge, and a test for every guard.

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
- [test.mjs](test.mjs): raw HTTP requests, so the tests control every header, including a forged `Host` and `Origin`.

## Limits

This protects the app from other machines, web pages and over-privileged tools. It does not protect against other programs running as you: anything that can read your files can read the token. That's the normal limit for a local API.

## License

MIT
