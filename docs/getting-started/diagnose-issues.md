# Diagnose Email Issues

**Time:** 5 minutes | **Builds on:** [Multi-Account Email](../tutorials/multi-account.md)

When something stops working — auth fails, an account goes dark, a folder disappears — himalaya-mcp gives you two ways in: ask Claude (`health_check` tool), or run the CLI (`himalaya-mcp doctor`).

---

## Step 1: Ask Claude to run a health check

```
You: "Is email working?"
```

Claude calls the `health_check` tool. The response is structured JSON with one of three top-level states — `healthy`, `degraded`, or `broken` — plus the detected himalaya version and binary path, and per-account detail. Each account is probed on two surfaces (folder list + envelope fetch) and reports both in `surfaces`:

```json
{
  "overall": "degraded",
  "himalayaVersion": "himalaya v2.0.0 +gmail +jmap +msgraph +smtp +rustls-ring +imap +m2dir",
  "himalayaBinary": "/opt/homebrew/bin/himalaya",
  "accounts": [
    {
      "name": "work",
      "reachable": true,
      "surfaces": {
        "folders": { "ok": true },
        "envelopes": { "ok": true }
      }
    },
    {
      "name": "personal",
      "reachable": false,
      "code": "imap_auth_failed",
      "hint": "Re-check app password. Run: himalaya account configure <account>",
      "attempts": 1,
      "surfaces": {
        "folders": {
          "ok": false,
          "code": "imap_auth_failed",
          "hint": "Re-check app password. Run: himalaya account configure <account>"
        },
        "envelopes": { "ok": false, "code": "imap_auth_failed" }
      }
    }
  ]
}
```

`reachable` reflects the folder surface (the primary probe); an account with working folders but a failing envelope probe stays `reachable: true` while `overall` degrades. Claude reads the `code` and `hint` and tells you in plain English what to do.

## Step 2: Scope to one account

If `health_check` flagged one account, narrow the test:

```
You: "Check just my personal account"
```

Claude calls `health_check({ account: "personal" })` and returns one row. Useful when one account is slow and you don't want to wait on the others.

## Step 3: Run the CLI doctor for the full stack

`health_check` covers IMAP reachability. For a full-stack check (binary, config, MCP server, Desktop extension, plugin cache, environment, per-account IMAP), drop to a terminal:

```bash
himalaya-mcp doctor
```

Doctor groups checks by category and ends with a per-account `Accounts` section. Failures point you to `docs/guide/troubleshooting.md` with the matching error code.

## Step 4: Target one account from the CLI

```bash
himalaya-mcp doctor --account personal
```

Skips the account list discovery and probes a single account with a 15-second timeout. Good for `personal` being slow without holding up `work`.

## Step 5: Apply auto-fixes

```bash
himalaya-mcp doctor --fix
```

Only safe, deterministic fixes run automatically:

- Empty `himalaya_binary` in Desktop settings → set to `which himalaya`
- Missing Desktop extension settings file → create defaults
- Stale plugin cache at `~/.claude/plugins/cache/` → remove
- Stale plugin directory copy (`~/.claude/plugins/himalaya-mcp` or `~/.claude/local-marketplace/himalaya-mcp` at an older version than the installed binary) → deletes the copy and relinks it to the Homebrew `libexec` install, so `brew upgrade` propagates again

Auth, cert, and network failures are never auto-fixed — they need user action.

## Step 6: Decode the error code

Both `health_check` and `doctor` surface the same stable codes:

| Code | What it means | Where to look |
|------|---------------|---------------|
| `imap_auth_failed` | App password expired or wrong | Re-run `himalaya account configure <name>` |
| `imap_cert_error` | TLS cert not trusted | Trust the cert or use `imap-encryption-tls.insecure` |
| `transient` | Network blip (retried once) | Check VPN / network |
| `message_not_found` | UID stale, or the message is in another mailbox (v3 scopes reads to the mailbox passed) | Re-list the mailbox, pass `folder` |
| `folder_not_found` | UID or folder stale | Run `himalaya mailbox list --json` (v1.x: `himalaya folder list --output json`) |
| `config_invalid` | himalaya v3 rejected a config key (`Parse TOML config`) | Delete the key named in the message (e.g. `message.read`); see [Troubleshooting](../guide/troubleshooting.md#himalaya-v3-parse-toml-config-error) |
| `rate_limited` | Provider quota hit (himalaya v3 `rate-limited`, e.g. a Gmail daily quota) | Wait for the quota to reset |
| `invalid_request` | himalaya v3 refused the command or search (`usage-invalid`, `search-invalid`, `search-unsupported`) | Rephrase the query; some backends cannot answer every clause (IMAP has no `has:attachment`) |
| `himalaya_not_installed` | Binary missing on PATH | `brew install himalaya` |
| `himalaya_version_undetected` | `himalaya --version` timed out (15s probe) or returned unparseable output | Run `himalaya --version` directly; reinstall if it hangs or errors. A timeout on a slow, loaded machine or in Docker can be a false failure — retry first |
| `unsupported_backend` | Folder create/delete attempted on a non-IMAP account (himalaya v2+) | Only IMAP-backed accounts support folder create/delete on the current CLI |

The full table lives in [Troubleshooting](../guide/troubleshooting.md).

## Decision flow

```mermaid
flowchart TD
    A[Email tool failed in Claude] --> B{What kind of failure?}
    B -->|"Don't know yet"| C["Ask Claude:<br/>'is email working?'<br/>(health_check)"]
    B -->|"Install / config"| D["himalaya-mcp doctor"]
    C --> E{Code surfaced}
    D --> E
    E -->|auth / cert / transient| F[Follow hint — user action needed]
    E -->|cache / settings| G["himalaya-mcp doctor --fix"]
    F --> H[Re-run health_check to verify]
    G --> H
```

## What you learned

- `health_check` is the in-conversation diagnostic — Claude calls it for you
- `himalaya-mcp doctor` is the full-stack CLI version — broader than just IMAP
- Both share the same stable error codes (`imap_auth_failed`, `transient`, etc.)
- `--account <name>` scopes either tool to a single account
- `doctor --fix` only fixes deterministic things (caches, settings); auth/cert needs you

---

**Next:** [Triage Your Inbox](../tutorials/triage-inbox.md) | **Back to:** [Tutorials](../tutorials/index.md)
