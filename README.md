# qedfy.github.io

QEDFY: pre-execution verification for autonomous treasuries (x402, 0.25 USDC on Base, signed receipt from an Intel TDX enclave).

- Site: https://qedfy.com (night) · [day](day.html)
- For agents: [llms.txt](llms.txt) · [llms-full.txt](llms-full.txt) · [OpenAPI](openapi.json) · [agent card](.well-known/agent-card.json) · [x402 profile](.well-known/x402.json)
- First mainnet receipt (first-party test): [receipts/first-check.json](receipts/first-check.json)
- Terms & refunds: https://qedfy.com/terms.html · Security: security@qedfy.com

## HTTP 428 Counterparty Turnstile & Pre-Sign Guard (Two Roles)

- **Put a receipt lock on your API or pool ($0, offline Ed25519):** `npm i @qedfy/verify@0.1.5` (`expressRequireQedfyReceipt` building `expectedRequest` from receiver state) or `pip install qedfy-verify` (`verify_qedfy_header`).
- **Pass HTTP 428 locks automatically from TypeScript agents (0.25 USDC on Base via x402, sign-once):** `npm i @qedfy/guard@0.1.6` (`fetchWithQedfy428`), or guard wallet/MCP payouts pre-sign via `withQedfyGuard` and `uvx qedfy-mcp` (`https://qedfy.com/pay.html#http-428-recipes`).
