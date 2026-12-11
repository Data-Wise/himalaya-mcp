# Installation

## Prerequisites

| Requirement | Version | Install |
|-------------|---------|---------|
| Claude Code | latest | [claude.ai/download](https://claude.ai/download) or `brew install claude` |
| Node.js | 22+ | [nodejs.org](https://nodejs.org/) or `brew install node` |
| himalaya CLI | latest | `brew install himalaya` |
| Email account | -- | Configured in `~/.config/himalaya/config.toml` |

!!! tip "Homebrew installs deps for you"
    If you use the Homebrew install method, Node.js and himalaya CLI are installed automatically as dependencies. You only need to have an email account configured.

### Verify himalaya works

```bash
himalaya envelope list --json
```

This should print JSON envelopes from your default account. If it fails, check the [himalaya docs](https://github.com/pimalaya/himalaya) for account setup.

!!! note "himalaya v1.x, v2.x and v3.x"
    himalaya-mcp supports himalaya v3.x, v2.x (`--json`) and v1.x (`--output json`) — it
    detects the installed CLI's version automatically. If `himalaya --version` reports a
    v1.x release, use `himalaya --output json envelope list` instead.

!!! warning "Upgrading to himalaya v3"
    v3 refuses a config file that contains a key it no longer knows, and every command fails
    until you remove it. The common culprits are `message.read`, `message.write` and
    `message.delete.*` (also the `table`/colour keys, `envelope.list.datetime-relative`,
    `-c` with `:`-separated paths and `HIMALAYA_CONFIG`). Run `himalaya-mcp doctor` after
    upgrading: it prints the rejected key and its line. See himalaya's
    [MIGRATION.md](https://github.com/pimalaya/himalaya/blob/master/MIGRATION.md).

## Which install do I need?

Claude Code and Claude Desktop are separate apps with separate plugin systems. An install in one does **not** show up in the other.

| You use | Install | Appears in |
|---------|---------|-----------|
| Claude Code (terminal or desktop Code tab) | Option 1 (Homebrew) or Option 2 (GitHub plugin) | `claude plugin list`, `/himalaya:*` skills |
| Claude Desktop chat (next to other connectors) | Option A (`.mcpb`) or Option B (`himalaya-mcp setup`) | Desktop's extensions / connectors list |
| Both | One install from each row | Each app separately |

No plugin marketplace is needed for Desktop: the `.mcpb` from GitHub Releases is enough.

## Install Methods

### Option 1: Homebrew (recommended)

Zero-config install. Homebrew handles dependencies, bundling, plugin registration, and auto-enabling.

```bash
brew tap data-wise/tap
brew install himalaya-mcp
```

**What happens automatically:**

1. Installs himalaya CLI + Node.js as dependencies
2. Builds the standalone and plugin esbuild bundles (~910KB each, no node_modules shipped)
3. Symlinks plugin to `~/.claude/plugins/himalaya-mcp`
4. Registers in local marketplace
5. Auto-runs install script (enables in Claude Code settings if Claude not running)

Restart Claude Code. The **`himalaya`** plugin gives you:

- `/himalaya:inbox` -- list recent emails
- `/himalaya:triage` -- classify and organize
- `/himalaya:digest` -- daily priority digest
- `/himalaya:reply` -- draft with safety gate
- `/himalaya:compose` -- compose new emails
- `/himalaya:respond` -- read, understand, and reply
- `/himalaya:morning` -- morning briefing
- `/himalaya:attachments` -- list, download, calendar invites
- `/himalaya:forward` -- forward with attribution
- `/himalaya:export` -- export to markdown
- `/himalaya:threads` -- conversation threads
- `/himalaya:search` -- search by keyword, sender, flags
- `/himalaya:manage` -- bulk flag/move/archive
- `/himalaya:stats` -- inbox statistics and trends
- `/himalaya:config` -- setup wizard
- `/himalaya:help` -- help hub

**Verify:**

```bash
himalaya-mcp doctor
```

**Upgrade:**

```bash
brew upgrade himalaya-mcp
```

**Uninstall** (cleans up symlinks and marketplace entry):

```bash
brew uninstall himalaya-mcp
```

### Option 2: GitHub Plugin Install

!!! warning "Prerequisites"
    Node.js 22+ and himalaya CLI must be installed separately before using the GitHub marketplace method. Run `brew install node himalaya` first.

```bash
claude plugin marketplace add Data-Wise/himalaya-mcp
claude plugin install himalaya
```

!!! warning "Install from one marketplace only"
    The same plugin can also be offered by an aggregator marketplace (for example `himalaya@data-wise`). Installing it from two marketplaces creates duplicate entries in `claude plugin list`, one enabled and one not. Pick one source; to be explicit, use the scoped form `claude plugin install himalaya@<marketplace>`.

**Verify:**

```bash
himalaya-mcp doctor
```

### Option 3: From Source (development)

```bash
git clone https://github.com/Data-Wise/himalaya-mcp.git
cd himalaya-mcp
npm install
npm run build:bundle        # builds himalaya-mcp-plugin/dist/index.js
claude --plugin-dir ./himalaya-mcp-plugin
```

`--plugin-dir` loads the plugin for that session only, so it never competes with an installed copy. Use it to try unreleased changes.

**Verify:**

```bash
himalaya-mcp doctor
```

### Option 4: Standalone MCP Server

Register the server with Claude Code (no plugin, so no `/himalaya:*` skills):

```bash
claude mcp add himalaya -- node /path/to/himalaya-mcp/dist/index.js
claude mcp list
```

## Claude Desktop Setup

### Option A: .mcpb Package (one-click)

Download `himalaya-mcp-v{version}.mcpb` from [GitHub Releases](https://github.com/Data-Wise/himalaya-mcp/releases) and double-click to install in Claude Desktop. The `.mcpb` is a lightweight (~253 KB) package that bundles the MCP server and configures it automatically.

!!! warning "Prerequisites"
    The `.mcpb` package does **not** bundle the himalaya CLI. You must install it separately:

    ```bash
    brew install himalaya
    ```

During install, you can configure:

- **himalaya binary path** -- path to himalaya binary (default: `himalaya`)
- **Default account** -- email account name (default: system default)
- **Default folder** -- folder for operations (default: `INBOX`)

### Option A2: .mcpb via CLI

If you have himalaya-mcp installed (Homebrew or source), you can install the extension from the command line:

```bash
npm run build:mcpb                                     # Build .mcpb (dev only)
himalaya-mcp install-ext himalaya-mcp-v2.2.2.mcpb      # Install from file
himalaya-mcp install-ext                                # Auto-find in project root
himalaya-mcp remove-ext                                 # Uninstall extension
```

This unpacks the extension to Claude Desktop's extensions directory and registers it. Restart Claude Desktop after install.

### Option B: CLI Setup (Legacy)

After installing himalaya-mcp via Homebrew or from source, configure it as an MCP server for Claude Desktop:

```bash
himalaya-mcp setup           # Add to Claude Desktop config
himalaya-mcp setup --check   # Verify configuration
himalaya-mcp setup --remove  # Remove server entry
himalaya-mcp --help          # See all CLI commands and flags
himalaya-mcp --version       # Print installed version
```

This adds the server to `~/Library/Application Support/Claude/claude_desktop_config.json`. Restart Claude Desktop after running setup.

**Manual configuration** (if you prefer):

```json
{
  "mcpServers": {
    "himalaya": {
      "command": "node",
      "args": ["~/.claude/plugins/himalaya-mcp/dist/index.js"]
    }
  }
}
```

## Configuration

All optional. Set via environment variables in your MCP server config:

| Variable | Default | Description |
|----------|---------|-------------|
| `HIMALAYA_BINARY` | `himalaya` | Path to himalaya binary |
| `HIMALAYA_ACCOUNT` | (system default) | Default email account name |
| `HIMALAYA_FOLDER` | `INBOX` | Default folder for operations |
| `HIMALAYA_TIMEOUT` | `120000` (2 min) | Command timeout in milliseconds (0 = unlimited) |

### Example with env vars

```json
{
  "mcpServers": {
    "himalaya": {
      "command": "node",
      "args": ["/path/to/himalaya-mcp/dist/index.js"],
      "env": {
        "HIMALAYA_ACCOUNT": "work",
        "HIMALAYA_TIMEOUT": "60000"
      }
    }
  }
}
```

## Verify Installation

```bash
# Full diagnostic (checks prereqs, MCP server, email, Desktop extension, plugin)
himalaya-mcp doctor

# Auto-fix common issues
himalaya-mcp doctor --fix

# Run tests (740 tests)
npm test

# Check Claude Desktop config (legacy)
himalaya-mcp setup --check
```

## Troubleshooting

### Homebrew install hangs during post-install

If `brew install` or `brew upgrade` takes a very long time, Claude Code may be holding file locks. Kill the stuck process and complete manually:

```bash
# If brew hangs, press Ctrl+C then:
claude plugin install himalaya@local-plugins
```

This is fixed in the latest formula -- JSON file writes are skipped when Claude is running.

### Homebrew install fails on symlink

If macOS permissions prevent automatic symlinking:

```bash
ln -sf $(brew --prefix)/opt/himalaya-mcp/libexec ~/.claude/plugins/himalaya-mcp
```

### Plugin not loading after install

1. Restart Claude Code
2. Check if plugin is enabled: `claude plugin list`
3. Manually enable: `claude plugin install himalaya@local-plugins`

### Skills not loading (Homebrew install)

If `/himalaya:*` skills don't appear after Homebrew install:

1. Check skills path: `ls ~/.claude/plugins/himalaya-mcp/skills/`
2. If missing, upgrade: `brew upgrade himalaya-mcp`
3. If still broken: `ln -sf $(brew --prefix)/opt/himalaya-mcp/libexec ~/.claude/plugins/himalaya-mcp`

### Tools load but mail fails

If `/himalaya:*` skills and tools appear but every call errors or hangs, the plugin is fine and the mail connection is not. Test the CLI first:

```bash
himalaya envelope list --json
```

If that hangs or reports `stream stopped responding after 60s`, fix it there (Microsoft 365 accounts: see [Microsoft 365 via email-oauth2-proxy](../guide/microsoft-365-oauth-proxy.md)). The plugin cannot work until the CLI does.

### A failing "email" server appears next to the plugin

Releases up to 2.1.2 shipped a project-level `.mcp.json` at the repository root. Running Claude Code inside a clone started a second server named `email` that failed with `CONNECTION_CLOSED` (the plugin's `${CLAUDE_PLUGIN_ROOT}` is unset outside a plugin) and shadowed the working plugin server. It is removed in 2.1.3. On an older clone, `git pull` or delete the root `.mcp.json`.

### MCP server not starting

Verify the bundled server works:

```bash
echo '{}' | node ~/.claude/plugins/himalaya-mcp/dist/index.js
```

If you see a JSON-RPC response, the server is working. Check your MCP configuration paths.

### Desktop Extension not working

Run the doctor command to diagnose:

```bash
himalaya-mcp doctor
```

Common issues it catches:
- himalaya binary not found (PATH not inherited by Desktop)
- Unresolved `${user_config.*}` template variables
- Missing extension registry or settings files

Use `--fix` to auto-resolve what it can, or see the [Troubleshooting Guide](../guide/troubleshooting.md) for manual fixes.

## What's Next?

Ready to use himalaya-mcp? Start with the [Tutorials](../tutorials/index.md) -- read your first email in 2 minutes, then work up to full inbox automation.
