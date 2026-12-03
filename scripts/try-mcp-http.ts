// Connects to Proof Guard's MCP server over HTTP like any agent would:
//   npx tsx scripts/try-mcp-http.ts [https://proofguard.conuron.com/mcp]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = process.argv[2] || "http://localhost:3300/mcp";
const client = new Client({ name: "any-agent", version: "1.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
console.log("instructions:", client.getInstructions()?.split("\n")[0]);
console.log("tools:", (await client.listTools()).tools.map((t) => t.name).join(", "));
const found: any = await client.callTool({ name: "find_token", arguments: { query: "BONK" } });
console.log("find_token BONK ->", found.content[0].text.split("\n")[0]);
const fake: any = await client.callTool({ name: "guard_trade", arguments: { input_mint: "So11111111111111111111111111111111111111112", output_mint: "GFm8Z2hjez4nBynEFD9h7wApLYTUpL5xjwLdXM4MRKwF", amount_usd: 20, symbol: "BONK" } });
console.log("guard_trade fake BONK ->", fake.structuredContent?.decision, "·", fake.structuredContent?.headline);
const real: any = await client.callTool({ name: "guard_trade", arguments: { input_mint: "So11111111111111111111111111111111111111112", output_mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amount_usd: 20 } });
console.log("guard_trade JUP ->", real.structuredContent?.decision, "·", real.structuredContent?.headline);
await client.close();
