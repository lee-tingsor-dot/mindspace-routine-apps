import { createHash, randomBytes } from "node:crypto";
import type { Config } from "@netlify/functions";
import { eq } from "drizzle-orm";
import { getDb } from "../../db/index.js";
import { routines, type RoutineStep } from "../../db/schema.js";
import { defaultSteps, validateSteps } from "../../public/routine.mjs";

export default async (request: Request) => {
  const url = new URL(request.url);
  if (!["GET", "PUT"].includes(request.method)) {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, PUT" } });
  }
  if (request.method === "PUT" && request.headers.get("origin") !== url.origin) {
    return Response.json({ error: "请求来源无效。" }, { status: 403 });
  }
  const cookie = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith("routine_browser="))?.slice("routine_browser=".length);
  const existing = cookie && /^[a-f0-9]{64}$/.test(cookie) ? cookie : null;
  if (request.method === "PUT" && !existing) {
    return Response.json({ error: "请刷新页面后再保存设置。" }, { status: 401 });
  }
  const browserToken = existing || randomBytes(32).toString("hex");
  const browserId = createHash("sha256").update(browserToken).digest("hex");
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (!existing) {
    headers.set("Set-Cookie", `routine_browser=${browserToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${url.protocol === "https:" ? "; Secure" : ""}`);
  }
  try {
    const db = getDb();
    if (request.method === "GET") {
      const [stored] = await db.select({ steps: routines.steps }).from(routines).where(eq(routines.browserId, browserId)).limit(1);
      return Response.json({ steps: stored?.steps ?? defaultSteps }, { headers });
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return Response.json({ error: "请使用 JSON 提交设置。" }, { status: 415, headers });
    }
    const payload = await request.text();
    if (Buffer.byteLength(payload, "utf8") > 100000) {
      return Response.json({ error: "设置内容过大。" }, { status: 413, headers });
    }
    let body;
    try { body = JSON.parse(payload); } catch {
      return Response.json({ error: "设置格式无效。" }, { status: 400, headers });
    }
    if (!validateSteps(body?.steps)) {
      return Response.json({ error: "请填写步骤名称，时长须为 1–180 分钟，最多 30 个步骤与 30 个子步骤。" }, { status: 400, headers });
    }
    const steps = body.steps as RoutineStep[];
    await db.insert(routines).values({ browserId, steps }).onConflictDoUpdate({
      target: routines.browserId,
      set: { steps, updatedAt: new Date() },
    });
    return Response.json({ steps }, { headers });
  } catch {
    return Response.json({ error: "暂时无法连接设置存储，请稍后重试。" }, { status: 503, headers });
  }
};

export const config: Config = { path: "/api/routine" };
