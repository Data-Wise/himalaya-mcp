import { describe, it, expect } from "vitest";
import { toV3Query, isV3Query } from "../src/himalaya/query-v3.js";
import { parseEnvelopes, extractV2Bodies, parseMessageBody } from "../src/himalaya/parser.js";
import { classifyV3Json } from "../src/himalaya/errors.js";

describe("toV3Query (v2 DSL -> v3 pimdir query)", () => {
  const cases: Array<[string, string]> = [
    ["from alice", "from:alice"],
    ["subject invoice and from paypal", "subject:invoice from:paypal"],
    ['subject "weekly report"', 'subject:"weekly report"'],
    ["address eve", "with:eve"],
    ["body invoice or subject invoice", "body:invoice or subject:invoice"],
    ["flag seen", "is:read"],
    ["not flag seen", "is:unread"],
    ["flag flagged", "is:flagged"],
    ["not flag answered", "not is:answered"],
    ["flag project-x", "tag:project-x"],
    ["attachment", "has:attachment"],
    ["message-id abc@x", "mid:abc@x"],
    ["date 2026-11-14", "date:2026-11-14"],
    ["after 2026-11-14", "date:2026-11-15.."],
    ["before 2026-11-14", "date:..2026-11-13"],
    ["after 2026-02-28", "date:2026-03-01.."],
    ["after 2 days ago", "date:2d"],
    ["after 5 hours ago", "date:5h"],
    ["not from spam", "not from:spam"],
    ["(from a or from b) and flag seen", "( from:a or from:b ) is:read"],
    ["meeting notes", "meeting notes"],
  ];
  it.each(cases)("%s -> %s", (v2, v3) => {
    expect(toV3Query(v2).query).toBe(v3);
  });

  it("maps order by to --sort and strips it from the query", () => {
    expect(toV3Query("from alice order by date desc")).toEqual({ query: "from:alice", sort: "newest-first" });
    expect(toV3Query("from alice order by date asc").sort).toBe("oldest-first");
    expect(toV3Query("from alice order by subject").sort).toBe("title");
    expect(toV3Query("from alice order by from").sort).toBe("sender");
    expect(toV3Query("from alice order by to").sort).toBeUndefined();
  });

  it("passes queries already in v3 syntax through untouched", () => {
    const q = "is:unread date:7d -from:newsletter";
    expect(isV3Query(q)).toBe(true);
    expect(toV3Query(q)).toEqual({ query: q });
  });

  it("does not mistake a bare word for v3", () => {
    expect(isV3Query("from alice")).toBe(false);
  });
});

describe("v3 wire shapes", () => {
  it("normalizes camelCase hasAttachment and null subject in envelopes", () => {
    const raw = JSON.stringify({
      envelopes: [{
        id: "1", messageId: "m", inReplyTo: [], flags: [{ raw: "\\Seen", iana: "seen" }],
        subject: null, from: [{ name: null, email: "a@b.c" }], to: [], date: "2026-12-11T15:54:37Z",
        size: 1, hasAttachment: true,
      }],
      nextPage: null, total: null, errors: [],
    });
    const r = parseEnvelopes(raw);
    expect(r.ok && r.data[0]).toMatchObject({ id: "1", subject: "", has_attachment: true, flags: ["Seen"] });
  });

  it("still reads the v2 kebab-case key", () => {
    const r = parseEnvelopes(JSON.stringify({ envelopes: [{
      id: "2", flags: [], subject: "s", from: [], to: [], date: "d", "has-attachment": true,
    }] }));
    expect(r.ok && r.data[0].has_attachment).toBe(true);
  });

  it("extracts text/html from v3 `message read --json`", () => {
    const v3 = { id: "1", headers: { subject: "s" }, text: "hello", html: null, parts: [] };
    expect(extractV2Bodies(v3)).toEqual({ text: "hello", html: "" });
    const r = parseMessageBody(JSON.stringify(v3));
    expect(r.ok && r.data).toBe("hello");
  });

  it("falls back to html for an html-only v3 message", () => {
    const r = parseMessageBody(JSON.stringify({ headers: {}, text: null, html: "<p>x</p>", parts: [] }));
    expect(r.ok && r.data).toBe("<p>x</p>");
  });
});

describe("classifyV3Json", () => {
  it("maps stable v3 codes", () => {
    const e = classifyV3Json('{"code":"message-not-found","error":"Message `9` not found in mailbox `INBOX`","sources":[],"backtrace":null}', "unm");
    expect(e).toMatchObject({ code: "message_not_found", account: "unm", recoverable: true });
    expect(classifyV3Json('{"code":"mailbox-not-found","error":"x","sources":[]}')?.code).toBe("folder_not_found");
    expect(classifyV3Json('{"code":"rate-limited","error":"x","sources":[]}')?.code).toBe("rate_limited");
    expect(classifyV3Json('{"code":"search-invalid","error":"x","sources":[]}')?.code).toBe("invalid_request");
    expect(classifyV3Json('{"code":"capability-missing","error":"x","sources":[]}')?.code).toBe("unsupported_backend");
  });

  it("falls back to text patterns when code is null (config key rejected)", () => {
    const e = classifyV3Json('{"code":null,"error":"Parse TOML config `/c.toml` error","sources":["unknown field `read`"]}');
    expect(e?.code).toBe("config_invalid");
    expect(e?.message).toContain("unknown field `read`");
  });

  it("returns null for non-JSON or non-error JSON", () => {
    expect(classifyV3Json("plain stderr")).toBeNull();
    expect(classifyV3Json('{"envelopes":[]}')).toBeNull();
  });
});
