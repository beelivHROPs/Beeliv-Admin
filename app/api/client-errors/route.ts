import { NextResponse } from "next/server";

/**
 * Crash reports from the browser (components/shared/crash-report.ts). Each valid report becomes ONE "[client-crash]"
 * line in the server log (Vercel > Logs, search "client-crash"). Nothing is stored and nothing is sent back. Same-site
 * only, 4 KB max, at most 300 reports a minute per server instance, so it cannot be used to flood the logs.
 */
export const runtime = "nodejs";

const MAX_BYTES = 4096;
const PER_MINUTE = 300;
let windowStart = 0;
let count = 0;
const done = () => new NextResponse(null, { status: 204 });
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return done();
    } catch {
      return done();
    }
  }
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    count = 0;
  }
  if (++count > PER_MINUTE) return done();
  const text = await req.text().catch(() => "");
  if (!text || text.length > MAX_BYTES) return done();
  let d: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return done();
    d = parsed as Record<string, unknown>;
  } catch {
    return done();
  }
  const kind = str(d.kind, 20);
  if (!["boundary", "error", "promise"].includes(kind)) return done();
  console.error("[client-crash]", JSON.stringify({
    kind,
    name: str(d.name, 60),
    message: str(d.message, 300),
    path: str(d.path, 200),
    digest: str(d.digest, 80) || undefined,
    ua: str(d.ua, 200),
    stack: str(d.stack, 1500),
  }));
  return done();
}
