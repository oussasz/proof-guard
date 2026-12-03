// Proof Guard as a local MCP server (stdio), with your own keys. The same tools are public at
// https://proofguard.conuron.com/mcp for any MCP agent, with nothing to install (see /connect).
//
//   claude mcp add proof-guard -- npx tsx --env-file=/path/to/token-desk/.env.local /path/to/token-desk/mcp/server.ts
//
// Tools: find_token, check_token, guard_trade, guarded_swap (lib/mcp-tools.ts).

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "../lib/mcp-tools";

await buildServer().connect(new StdioServerTransport());
