/**
 * Translate himalaya v2's search DSL into v3's pimdir query language.
 *
 * v3 (MIGRATION.md, "Search") replaced `subject foo and from bar` with
 * `subject:foo from:bar`, moved `order by` to `--sort`, and made
 * `after`/`before` inclusive date ranges. The MCP tool contract keeps
 * documenting the v2 syntax, so on v3 the client translates it; a query that
 * already uses `key:value` predicates is passed through untouched.
 */

export interface V3Query {
  query: string;
  /** `--sort` value derived from a v2 `order by` clause, if any. */
  sort?: string;
}

const ADDRESS_KEYS = new Set(["from", "to", "cc", "bcc"]);
const SORTS: Record<string, string | undefined> = {
  "date desc": "newest-first",
  "date asc": "oldest-first",
  date: "oldest-first",
  subject: "title",
  from: "sender",
};
const UNIT: Record<string, string> = {
  hour: "h", hours: "h", day: "d", days: "d", week: "w", weeks: "w",
};

/** Split on whitespace, keeping quoted runs (with their quotes) as one token. */
function tokenize(query: string): string[] {
  const out: string[] = [];
  const re = /"[^"]*"|'[^']*'|\(|\)|[^\s()]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query)) !== null) out.push(m[0]);
  return out;
}

function quoteIfNeeded(value: string): string {
  if (/^'.*'$/.test(value)) return `"${value.slice(1, -1)}"`;
  return value;
}

function shiftDay(date: string, days: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
}

function flagPredicate(flag: string): string {
  if (flag === "seen") return "is:read";
  if (["flagged", "answered", "draft"].includes(flag)) return `is:${flag}`;
  return `tag:${flag}`;
}

/** True when the query already speaks v3 (`key:value` predicates). */
export function isV3Query(query: string): boolean {
  return /(^|[\s(])-?(from|to|cc|bcc|with|subject|body|is|tag|has|mid|date):\S/.test(query);
}

/**
 * Convert a v2 query to v3. Unknown constructs are passed through verbatim so
 * himalaya reports its own `search-invalid` rather than this layer guessing.
 */
export function toV3Query(input: string): V3Query {
  const trimmed = input.trim();
  if (!trimmed || isV3Query(trimmed)) return { query: trimmed };

  let sort: string | undefined;
  let body = trimmed;
  const orderIdx = trimmed.search(/\border\s+by\b/i);
  if (orderIdx >= 0) {
    const clause = trimmed.slice(orderIdx).replace(/^order\s+by\s+/i, "").trim().toLowerCase();
    sort = SORTS[clause];
    body = trimmed.slice(0, orderIdx).trim();
  }

  const t = tokenize(body);
  const out: string[] = [];
  for (let i = 0; i < t.length; i += 1) {
    const w = t[i];
    const lw = w.toLowerCase();
    const next = t[i + 1];
    const lnext = next?.toLowerCase();

    if (lw === "and") continue; // v3: juxtaposition is AND
    if (lw === "or") { out.push("or"); continue; }
    if (w === "(" || w === ")") { out.push(w); continue; }
    if (lw === "not" && lnext === "flag" && t[i + 2]) {
      const f = t[i + 2].toLowerCase();
      out.push(f === "seen" ? "is:unread" : `not ${flagPredicate(f)}`);
      i += 2;
      continue;
    }
    if (lw === "not") { out.push("not"); continue; }
    if (lw === "flag" && next) { out.push(flagPredicate(lnext as string)); i += 1; continue; }
    if (lw === "attachment") { out.push("has:attachment"); continue; }
    if (lw === "message-id" && next) { out.push(`mid:${quoteIfNeeded(next)}`); i += 1; continue; }
    if (lw === "address" && next) { out.push(`with:${quoteIfNeeded(next)}`); i += 1; continue; }
    if ((ADDRESS_KEYS.has(lw) || lw === "subject" || lw === "body") && next) {
      out.push(`${lw}:${quoteIfNeeded(next)}`);
      i += 1;
      continue;
    }
    if (lw === "date" && next) { out.push(`date:${next}`); i += 1; continue; }
    if ((lw === "after" || lw === "before") && next) {
      const unit = /^\d+$/.test(next) ? UNIT[(t[i + 2] ?? "").toLowerCase()] : undefined;
      if (unit && (t[i + 3] ?? "").toLowerCase() === "ago") {
        out.push(lw === "after" ? `date:${next}${unit}` : `date:..${next}${unit}`);
        i += 3;
        continue;
      }
      const shifted = shiftDay(next, lw === "after" ? 1 : -1);
      if (shifted) {
        out.push(lw === "after" ? `date:${shifted}..` : `date:..${shifted}`);
        i += 1;
        continue;
      }
    }
    out.push(w); // bare word: v3 searches the whole message
  }
  return { query: out.join(" "), ...(sort ? { sort } : {}) };
}
