# Week 6 Exercise 2

The TypeScript MCP v2 server exposes two read-only tools, one to check QA metrics and one to inspect the course-directory fixture source. It supports stdio and Streamable HTTP. A separate runner uses Playwright MCP for accessibility and Chrome DevTools MCP for a performance trace, network requests and headers, response body, and console diagnostics.

## Run

Use Node 24 and installed Google Chrome. Run `npm ci` then `npm test`. After building, launch the stdio server with `node dist/server.js --stdio` so only MCP protocol frames reach standard output. Use `npm run mcp:http` for http://127.0.0.1:3390/mcp. The HTTP endpoint rejects mismatched Host and Origin.

Run `npm run audit` to collect diagnostics and read the fixture HTML over Streamable HTTP without a model key. Run `npm run agent` with GOOGLE_GENERATIVE_AI_API_KEY set for the Gemini tool loop, or `npm run gemini:mcp` to use the Google GenAI SDK with the read-only source tool over Streamable HTTP. Set GEMINI_MODEL to override the default model. The loop is bounded to 20 steps. The only file edit adds a fixed search label after explicit terminal approval, and it applies to a temporary copy. The model has no browsing or filesystem tool that accepts arbitrary targets.

The local audit loads a single same-origin document. The trace reports observed page-load metrics and may omit INP because the fixture does not trigger a timed interaction. Live Gemini calls require credentials.
