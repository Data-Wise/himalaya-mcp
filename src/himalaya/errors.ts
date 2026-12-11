/**
 * Structured error envelope for himalaya-mcp.
 *
 * Classifies stderr text into stable error codes so downstream tools and
 * future retry logic can act on the failure mode without parsing strings.
 */

export type MCPErrorCode =
  | "imap_connection_failed"
  | "imap_auth_failed"
  | "imap_timeout"
  | "imap_cert_error"
  | "account_not_found"
  | "folder_not_found"
  | "message_not_found"
  | "himalaya_not_installed"
  | "himalaya_config_missing"
  | "himalaya_version_undetected"
  | "unsupported_backend"
  | "config_invalid"
  | "rate_limited"
  | "invalid_request"
  | "parse_error"
  | "transient"
  | "unknown";

export interface MCPError {
  code: MCPErrorCode;
  message: string;
  hint?: string;
  account?: string;
  recoverable: boolean;
  attempts?: number;
  rawStderr?: string;
}

interface Pattern {
  re: RegExp;
  code: MCPErrorCode;
  hint: string;
  recoverable: boolean;
}

const PATTERNS: Pattern[] = [
  {
    re: /ECONNRESET|ETIMEDOUT|\* BYE/i,
    code: "transient",
    hint: "Transient network issue (auto-retried). If persistent, check network or VPN.",
    recoverable: true,
  },
  {
    // Broader than the spec: also matches lowercase "authentication failed"
    // produced by himalaya itself, "login failed/error" variants, and
    // "auth(?:entication)? rejected" forms surfaced by some IMAP servers.
    re: /AUTHENTICATIONFAILED|Invalid credentials|authentication failed|login (?:failed|error|rejected)|auth(?:entication)? rejected/i,
    code: "imap_auth_failed",
    hint: "Re-check app password. Run: himalaya account configure <account>",
    recoverable: true,
  },
  {
    re: /certificate verify failed|self-signed certificate/i,
    code: "imap_cert_error",
    hint: "Trust the cert or set imap-encryption-tls.insecure (NOT for production)",
    recoverable: true,
  },
  {
    re: /Cannot find account/i,
    code: "account_not_found",
    hint: "Run: himalaya account list",
    recoverable: true,
  },
  {
    re: /No such folder|Mailbox doesn't exist/i,
    code: "folder_not_found",
    hint: "Run: himalaya folder list",
    recoverable: true,
  },
  {
    re: /Message not found/i,
    code: "message_not_found",
    hint: "UID may be stale; refresh the inbox listing",
    recoverable: true,
  },
  {
    re: /command not found: himalaya|spawn himalaya ENOENT/i,
    code: "himalaya_not_installed",
    hint: "Run: brew install himalaya",
    recoverable: true,
  },
  {
    re: /Cannot find config/i,
    code: "himalaya_config_missing",
    hint: "Create ~/.config/himalaya/config.toml (himalaya v3 ships config.sample.toml; v2: himalaya account configure)",
    recoverable: true,
  },
  {
    // himalaya v3 fails the whole configuration on an unknown key.
    re: /Parse TOML config/i,
    code: "config_invalid",
    hint: "himalaya v3 rejects unknown config keys (e.g. message.read/write/delete). Run: himalaya-mcp doctor, and see himalaya's MIGRATION.md",
    recoverable: true,
  },
];

// himalaya v3 prints failures as {"code","error","sources"} on stdout under
// --json. Its stable `code` beats scraping text.
const V3_CODES: Record<string, { code: MCPErrorCode; hint: string; recoverable: boolean }> = {
  "message-not-found": { code: "message_not_found", hint: "UID may be stale, or the message lives in another mailbox: v3 scopes reads to the mailbox passed", recoverable: true },
  "mailbox-not-found": { code: "folder_not_found", hint: "Run list_folders", recoverable: true },
  "account-missing": { code: "account_not_found", hint: "Run: himalaya account list", recoverable: true },
  "rate-limited": { code: "rate_limited", hint: "Provider quota hit; wait before retrying", recoverable: true },
  "usage-invalid": { code: "invalid_request", hint: "himalaya rejected the command line", recoverable: false },
  "search-invalid": { code: "invalid_request", hint: "Query did not parse; v3 syntax is subject:foo from:bar is:unread date:7d", recoverable: false },
  "search-unsupported": { code: "invalid_request", hint: "This backend cannot answer that search clause", recoverable: false },
  "capability-missing": { code: "unsupported_backend", hint: "The backend does not support this operation", recoverable: false },
};

/**
 * Classify a himalaya v3 JSON failure object. Returns null when `text` is not
 * one (so callers fall back to {@link classifyStderr}).
 */
export function classifyV3Json(text: string, account?: string): MCPError | null {
  let obj: { code?: unknown; error?: unknown; sources?: unknown };
  try {
    obj = JSON.parse(text.trim());
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object" || typeof obj.error !== "string") return null;
  const sources = Array.isArray(obj.sources) ? obj.sources.filter((x): x is string => typeof x === "string") : [];
  const detail = [obj.error, ...sources].join(": ");
  const known = typeof obj.code === "string" ? V3_CODES[obj.code] : undefined;
  if (known) {
    return { ...known, message: detail, account, rawStderr: text };
  }
  // No actionable code: reuse the text patterns (auth, cert, config, ...).
  return { ...classifyStderr(detail, account), rawStderr: text };
}

/**
 * Classify a raw stderr string into a structured MCPError envelope.
 * Falls through to code: "unknown" with the raw stderr preserved.
 */
export function classifyStderr(stderr: string, account?: string): MCPError {
  for (const p of PATTERNS) {
    if (p.re.test(stderr)) {
      return {
        code: p.code,
        message: stderr.trim(),
        hint: p.hint,
        account,
        recoverable: p.recoverable,
        rawStderr: stderr,
      };
    }
  }
  return {
    code: "unknown",
    message: stderr.trim() || "Unknown himalaya error",
    account,
    recoverable: false,
    rawStderr: stderr,
  };
}

/**
 * Build a HimalayaError for parser failures so the MCP response shape is
 * invariant: every tool error reaches Claude as `{ error: MCPError }` JSON,
 * regardless of whether the subprocess or the JSON parser produced it.
 */
export function parseError(detail: string, account?: string): HimalayaError {
  return new HimalayaError({
    code: "parse_error",
    message: `himalaya output failed to parse: ${detail}`,
    hint: "This usually indicates a himalaya version mismatch or corrupt response. Run: himalaya --version",
    account,
    recoverable: false,
  });
}

/**
 * Build a HimalayaError for a failed/timed-out/unparseable `himalaya --version`
 * probe. Distinct from "himalaya_not_installed" (binary missing entirely) and
 * from a generic "unknown" exec failure — the caller needs to know version
 * detection itself failed, not that a real command failed.
 */
export function versionDetectionError(detail: string): HimalayaError {
  return new HimalayaError({
    code: "himalaya_version_undetected",
    message: `Could not detect himalaya CLI version: ${detail}`,
    hint: "Run: himalaya --version. If it hangs or errors, reinstall: brew reinstall himalaya",
    recoverable: false,
  });
}

/**
 * Build a HimalayaError for an operation (e.g. folder create/delete) that has
 * no implementation for the account's backend. Raised client-side, pre-flight
 * — before any subprocess is spawned — so it never risks being classified as
 * a "transient" stderr pattern and retried.
 */
export function unsupportedBackendError(operation: string, account?: string): HimalayaError {
  return new HimalayaError({
    code: "unsupported_backend",
    message: `${operation} is not supported for this account's backend.`,
    hint: "This operation currently requires an IMAP-backed account.",
    account,
    recoverable: false,
  });
}

/**
 * Error type carrying a structured MCPError envelope.
 * Thrown by HimalayaClient on subprocess failure; caught by tool handlers
 * and surfaced as a JSON-formatted MCP error response.
 */
export class HimalayaError extends Error {
  envelope: MCPError;
  constructor(envelope: MCPError) {
    super(envelope.message);
    this.name = "HimalayaError";
    this.envelope = envelope;
  }
}
