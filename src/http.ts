/**
 * Opt-in streamable HTTP transport (for ChatGPT and other remote MCP clients).
 *
 * Stateless: one McpServer + transport per request. Requires a bearer token.
 * Binds to loopback by default; expose it through your own HTTPS tunnel.
 */

import { createServer as createHttpServer, type Server } from "node:http";
import { timingSafeEqual, createHash } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

export interface HttpOptions {
  token: string;
  host?: string;
  port?: number;
  path?: string;
}

function digest(s: string): Buffer {
  return createHash("sha256").update(s).digest();
}

/** Constant-time check of an `Authorization: Bearer <token>` header. */
export function bearerMatches(header: string | undefined, token: string): boolean {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "");
  if (!m) return false;
  return timingSafeEqual(digest(m[1]), digest(token));
}

export function startHttpServer(
  createMcp: () => McpServer,
  opts: HttpOptions,
): Promise<Server> {
  if (!opts.token) throw new Error("HTTP transport requires a bearer token (HIMALAYA_MCP_TOKEN)");
  const path = opts.path ?? "/mcp";
  const host = opts.host ?? "127.0.0.1";

  const httpServer = createHttpServer((req, res) => {
    const url = (req.url ?? "").split("?")[0];
    if (url !== path) {
      res.writeHead(404).end();
      return;
    }
    if (!bearerMatches(req.headers.authorization, opts.token)) {
      res.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST" }).end();
      return;
    }
    const mcp = createMcp();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void mcp.close();
    });
    mcp
      .connect(transport)
      .then(() => transport.handleRequest(req, res))
      .catch((err) => {
        console.error("HTTP request failed:", err);
        if (!res.headersSent) res.writeHead(500).end();
      });
  });

  return new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(opts.port ?? 3000, host, () => resolve(httpServer));
  });
}
