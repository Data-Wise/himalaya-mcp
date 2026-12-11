import { describe, it, expect, afterEach } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { bearerMatches, startHttpServer } from "../src/http.js";

const TOKEN = "test-token-123";
let server: Server | undefined;

function makeMcp(): McpServer {
  const m = new McpServer({ name: "t", version: "0" });
  m.tool("ping", "Ping", { x: z.string() }, async ({ x }) => ({
    content: [{ type: "text", text: `pong ${x}` }],
  }));
  return m;
}

async function start(): Promise<string> {
  server = await startHttpServer(makeMcp, { token: TOKEN, port: 0 });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
}

afterEach(async () => {
  await new Promise((r) => (server ? server.close(() => r(null)) : r(null)));
  server = undefined;
});

describe("bearerMatches", () => {
  it("accepts the right token and rejects others", () => {
    expect(bearerMatches(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(bearerMatches("Bearer nope", TOKEN)).toBe(false);
    expect(bearerMatches(TOKEN, TOKEN)).toBe(false);
    expect(bearerMatches(undefined, TOKEN)).toBe(false);
  });
});

describe("HTTP transport", () => {
  it("refuses to start without a token", () => {
    expect(() => startHttpServer(makeMcp, { token: "" })).toThrow(/token/);
  });

  it("rejects missing or wrong credentials with 401", async () => {
    const url = await start();
    expect((await fetch(url, { method: "POST" })).status).toBe(401);
    const bad = await fetch(url, { method: "POST", headers: { Authorization: "Bearer x" } });
    expect(bad.status).toBe(401);
  });

  it("returns 404 for other paths and 405 for non-POST", async () => {
    const url = await start();
    const auth = { Authorization: `Bearer ${TOKEN}` };
    expect((await fetch(url.replace("/mcp", "/other"), { method: "POST", headers: auth })).status).toBe(404);
    expect((await fetch(url, { headers: auth })).status).toBe(405);
  });

  it("serves tools/list and tools/call through a real MCP client", async () => {
    const url = await start();
    const client = new Client({ name: "c", version: "0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
      }),
    );
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["ping"]);
    const r = await client.callTool({ name: "ping", arguments: { x: "a" } });
    expect(JSON.stringify(r)).toContain("pong a");
    await client.close();
  });
});
