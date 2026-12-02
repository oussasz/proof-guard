// Calls the Proof Guard MCP server like an agent would: npx tsx --env-file=.env.local scripts/try-mcp.ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const client = new Client({ name: "try", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", "mcp/server.ts"], env: process.env as Record<string, string> }));
console.log((await client.listTools()).tools.map((t) => t.name));
const r: any = await client.callTool({ name: "guard_trade", arguments: { input_mint: "So11111111111111111111111111111111111111112", output_mint: "GFm8Z2hjez4nBynEFD9h7wApLYTUpL5xjwLdXM4MRKwF", amount_usd: 20, symbol: "BONK" } });
console.log(r.content[0].text);
const s: any = await client.callTool({ name: "guarded_swap", arguments: { input_mint: "So11111111111111111111111111111111111111112", output_mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount_usd: 10, wallet: "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9" } });
console.log(s.structuredContent.decision, s.structuredContent.simulation, String(s.structuredContent.transaction).length);
await client.close();
