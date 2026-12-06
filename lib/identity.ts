import { createHash, randomBytes } from "node:crypto";

// Same anonymous browser identity as the Routine app: a random HttpOnly cookie,
// stored only as a SHA-256 hash in the database.
export function identify(request: Request) {
  const url = new URL(request.url);
  const cookie = request.headers.get("cookie")?.split(";").map(part => part.trim())
    .find(part => part.startsWith("routine_browser="))?.slice("routine_browser=".length);
  const existing = cookie && /^[a-f0-9]{64}$/.test(cookie) ? cookie : null;
  const token = existing || randomBytes(32).toString("hex");
  const browserId = createHash("sha256").update(token).digest("hex");
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (!existing) {
    headers.set("Set-Cookie", `routine_browser=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${url.protocol === "https:" ? "; Secure" : ""}`);
  }
  return { browserId, isNew: !existing, headers, url };
}

export function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function readJson(request: Request, maxBytes: number): Promise<{ ok: true; body: any } | { ok: false; status: number; error: string }> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return { ok: false, status: 415, error: "Please send JSON." };
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) return { ok: false, status: 413, error: "That is too large to save." };
  try { return { ok: true, body: JSON.parse(text) }; } catch { return { ok: false, status: 400, error: "Invalid JSON." }; }
}
