// Proof Guard's public MCP server (Streamable HTTP, stateless): any MCP agent adds
// https://proofguard.conuron.com/mcp and gets find_token, check_token, guard_trade and guarded_swap.
// Nothing to install and no key needed; the limits below keep the shared keys from being drained.

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { logVerdict } from "@/lib/guardlog";
import { allow } from "@/lib/limit";
import { buildServer } from "@/lib/mcp-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
};

async function handle(req: Request): Promise<Response> {
  if (req.method === "POST") {
    const limited = allow(req, "mcp", 120);
    if (limited) return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: limited }, id: null }, { status: 429, headers: CORS });
  }
  const server = buildServer({ onVerdict: (v) => logVerdict(v, "mcp") });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  } finally {
    // stateless: one server per request
    void server.close().catch(() => {});
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
