import type { Config } from "@netlify/functions";
import { and, asc, desc, eq, ilike, inArray, or, sql, count } from "drizzle-orm";
import { getDb } from "../../db/index.js";
import { categories, notes, subjects } from "../../db/schema.js";
import { identify, readJson, sameOrigin } from "../../lib/identity.js";
import { KINDS, LIMITS, SUBJECT_COLORS, cleanName, cleanTags, isHexColor, isUuid, sanitizeLesson } from "../../public/learn/lesson.mjs";

type Db = ReturnType<typeof getDb>;
const json = (data: unknown, headers: Headers, status = 200) => Response.json(data, { status, headers });

export default async (request: Request) => {
  const { browserId, isNew, headers, url } = identify(request);
  const parts = url.pathname.replace(/^\/api\/learn\/?/, "").split("/").filter(Boolean);
  const [resource, id] = parts;
  const method = request.method;

  if (method !== "GET") {
    if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, headers, 403);
    if (isNew) return json({ error: "Please reload the page and try again." }, headers, 401);
  }
  if (id !== undefined && !isUuid(id)) return json({ error: "Not found." }, headers, 404);

  let body: any = {};
  if (method === "POST" || method === "PATCH") {
    const parsed = await readJson(request, 400_000);
    if (!parsed.ok) return json({ error: parsed.error }, headers, parsed.status);
    body = parsed.body ?? {};
  }

  try {
    const db = getDb();
    if (resource === "subjects") return await handleSubjects(db, browserId, method, id, body, headers, url);
    if (resource === "categories") return await handleCategories(db, browserId, method, id, body, headers);
    if (resource === "notes") return await handleNotes(db, browserId, method, id, body, headers, url);
    return json({ error: "Not found." }, headers, 404);
  } catch (error) {
    console.error("learn api error", error);
    return json({ error: "The notebook storage is unavailable right now. Please try again." }, headers, 503);
  }
};

async function ownsSubject(db: Db, browserId: string, subjectId: unknown) {
  if (!isUuid(subjectId)) return false;
  const [row] = await db.select({ id: subjects.id }).from(subjects)
    .where(and(eq(subjects.id, subjectId as string), eq(subjects.browserId, browserId))).limit(1);
  return Boolean(row);
}

async function categoryInSubject(db: Db, browserId: string, categoryId: unknown, subjectId: string) {
  if (!isUuid(categoryId)) return false;
  const [row] = await db.select({ id: categories.id }).from(categories)
    .where(and(eq(categories.id, categoryId as string), eq(categories.browserId, browserId), eq(categories.subjectId, subjectId))).limit(1);
  return Boolean(row);
}

// Finds a category by name (case-insensitive) or creates it.
async function ensureCategory(db: Db, browserId: string, subjectId: string, rawName: unknown) {
  const name = cleanName(rawName);
  if (!name) return null;
  const existing = await db.select({ id: categories.id, name: categories.name }).from(categories)
    .where(and(eq(categories.browserId, browserId), eq(categories.subjectId, subjectId)));
  const match = existing.find(c => c.name.toLowerCase() === name.toLowerCase());
  if (match) return match.id;
  if (existing.length >= LIMITS.categoriesPerSubject) return null;
  const [created] = await db.insert(categories).values({ browserId, subjectId, name }).returning({ id: categories.id });
  return created.id;
}

const kindOf = (value: unknown) => (KINDS.includes(value as string) ? (value as string) : "general");

async function handleSubjects(db: Db, browserId: string, method: string, id: string | undefined, body: any, headers: Headers, url: URL) {
  if (method === "GET" && !id) {
    const kind = kindOf(url.searchParams.get("kind"));
    const subjectRows = await db.select().from(subjects).where(and(eq(subjects.browserId, browserId), eq(subjects.kind, kind))).orderBy(asc(subjects.createdAt));
    const categoryRows = await db.select().from(categories).where(eq(categories.browserId, browserId)).orderBy(asc(categories.name));
    const counts = await db.select({ subjectId: notes.subjectId, categoryId: notes.categoryId, n: count() })
      .from(notes).where(eq(notes.browserId, browserId)).groupBy(notes.subjectId, notes.categoryId);
    return json({
      subjects: subjectRows.map(s => ({
        id: s.id, kind: s.kind, name: s.name, emoji: s.emoji, color: s.color, description: s.description,
        noteCount: counts.filter(c => c.subjectId === s.id).reduce((sum, c) => sum + Number(c.n), 0),
        uncategorized: Number(counts.find(c => c.subjectId === s.id && c.categoryId === null)?.n ?? 0),
        categories: categoryRows.filter(c => c.subjectId === s.id).map(c => ({
          id: c.id, name: c.name, noteCount: Number(counts.find(n => n.categoryId === c.id)?.n ?? 0),
        })),
      })),
    }, headers);
  }

  const values = {
    name: cleanName(body.name),
    emoji: cleanName(body.emoji, 8) || "📘",
    color: isHexColor(body.color) ? body.color : SUBJECT_COLORS[0],
    description: cleanName(body.description, LIMITS.description),
  };

  if (method === "POST" && !id) {
    if (!values.name) return json({ error: "Give the subject a name." }, headers, 400);
    const [{ n }] = await db.select({ n: count() }).from(subjects).where(eq(subjects.browserId, browserId));
    if (Number(n) >= LIMITS.subjects) return json({ error: `You can have up to ${LIMITS.subjects} subjects.` }, headers, 400);
    const [created] = await db.insert(subjects).values({ browserId, kind: kindOf(body.kind), ...values }).returning();
    const starter = Array.isArray(body.categories) ? body.categories.slice(0, 12) : [];
    for (const name of starter) await ensureCategory(db, browserId, created.id, name);
    return json({ subject: created }, headers, 201);
  }

  if (!id) return json({ error: "Not found." }, headers, 404);
  const where = and(eq(subjects.id, id), eq(subjects.browserId, browserId));

  if (method === "PATCH") {
    if (!values.name) return json({ error: "Give the subject a name." }, headers, 400);
    const [updated] = await db.update(subjects).set(values).where(where).returning();
    return updated ? json({ subject: updated }, headers) : json({ error: "Not found." }, headers, 404);
  }
  if (method === "DELETE") {
    await db.delete(subjects).where(where);
    return json({ ok: true }, headers);
  }
  return json({ error: "Method not allowed." }, headers, 405);
}

async function handleCategories(db: Db, browserId: string, method: string, id: string | undefined, body: any, headers: Headers) {
  if (method === "POST" && !id) {
    if (!(await ownsSubject(db, browserId, body.subjectId))) return json({ error: "Subject not found." }, headers, 404);
    if (!cleanName(body.name)) return json({ error: "Give the category a name." }, headers, 400);
    const categoryId = await ensureCategory(db, browserId, body.subjectId, body.name);
    if (!categoryId) return json({ error: `Up to ${LIMITS.categoriesPerSubject} categories per subject.` }, headers, 400);
    return json({ category: { id: categoryId } }, headers, 201);
  }
  if (!id) return json({ error: "Not found." }, headers, 404);
  const where = and(eq(categories.id, id), eq(categories.browserId, browserId));
  if (method === "PATCH") {
    const name = cleanName(body.name);
    if (!name) return json({ error: "Give the category a name." }, headers, 400);
    const [updated] = await db.update(categories).set({ name }).where(where).returning();
    return updated ? json({ category: updated }, headers) : json({ error: "Not found." }, headers, 404);
  }
  if (method === "DELETE") {
    // Notes in a deleted category stay in the subject, as uncategorized.
    await db.delete(categories).where(where);
    return json({ ok: true }, headers);
  }
  return json({ error: "Method not allowed." }, headers, 405);
}

const summaryColumns = {
  id: notes.id, subjectId: notes.subjectId, categoryId: notes.categoryId, title: notes.title,
  question: notes.question, tags: notes.tags, createdAt: notes.createdAt, updatedAt: notes.updatedAt,
  hasLesson: sql<boolean>`${notes.lesson} is not null`,
};

async function handleNotes(db: Db, browserId: string, method: string, id: string | undefined, body: any, headers: Headers, url: URL) {
  if (method === "GET" && !id) {
    const filters = [eq(notes.browserId, browserId)];
    const subjectId = url.searchParams.get("subjectId");
    const categoryId = url.searchParams.get("categoryId");
    const q = url.searchParams.get("q")?.trim().slice(0, 100);
    if (subjectId && isUuid(subjectId)) filters.push(eq(notes.subjectId, subjectId));
    else if (url.searchParams.has("kind")) {
      const kind = kindOf(url.searchParams.get("kind"));
      filters.push(inArray(notes.subjectId, db.select({ id: subjects.id }).from(subjects).where(and(eq(subjects.browserId, browserId), eq(subjects.kind, kind)))));
    }
    if (categoryId === "none") filters.push(sql`${notes.categoryId} is null`);
    else if (categoryId && isUuid(categoryId)) filters.push(eq(notes.categoryId, categoryId));
    if (q) {
      const pattern = `%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`;
      filters.push(or(ilike(notes.title, pattern), ilike(notes.question, pattern), ilike(notes.body, pattern),
        sql`${notes.tags}::text ilike ${pattern}`, sql`${notes.lesson}::text ilike ${pattern}`)!);
    }
    const where = and(...filters);
    if (url.searchParams.get("full") === "1") {
      const rows = await db.select().from(notes).where(where).orderBy(asc(notes.createdAt)).limit(1000);
      return json({ notes: rows.map(({ browserId: _, ...rest }) => rest) }, headers);
    }
    const rows = await db.select(summaryColumns).from(notes).where(where).orderBy(desc(notes.updatedAt)).limit(300);
    return json({ notes: rows }, headers);
  }

  if (method === "GET" && id) {
    const [row] = await db.select().from(notes).where(and(eq(notes.id, id), eq(notes.browserId, browserId))).limit(1);
    return row ? json({ note: row }, headers) : json({ error: "Not found." }, headers, 404);
  }

  if (method === "POST" && !id) {
    if (!(await ownsSubject(db, browserId, body.subjectId))) return json({ error: "Pick a subject first." }, headers, 404);
    const lesson = body.lesson == null ? null : sanitizeLesson(body.lesson);
    if (body.lesson != null && !lesson) return json({ error: "The lesson could not be saved." }, headers, 400);
    const title = cleanName(body.title, LIMITS.noteTitle) || lesson?.title || "";
    if (!title) return json({ error: "Give the note a title." }, headers, 400);
    let categoryId: string | null = null;
    if (body.categoryId && (await categoryInSubject(db, browserId, body.categoryId, body.subjectId))) categoryId = body.categoryId;
    else if (body.newCategory) categoryId = await ensureCategory(db, browserId, body.subjectId, body.newCategory);
    const [created] = await db.insert(notes).values({
      browserId, subjectId: body.subjectId, categoryId, title, lesson,
      question: typeof body.question === "string" ? body.question.slice(0, LIMITS.question) : "",
      body: typeof body.body === "string" ? body.body.slice(0, LIMITS.noteBody) : "",
      tags: cleanTags(body.tags),
    }).returning();
    return json({ note: created }, headers, 201);
  }

  if (!id) return json({ error: "Not found." }, headers, 404);
  const where = and(eq(notes.id, id), eq(notes.browserId, browserId));

  if (method === "PATCH") {
    const [current] = await db.select({ subjectId: notes.subjectId }).from(notes).where(where).limit(1);
    if (!current) return json({ error: "Not found." }, headers, 404);
    const set: Partial<typeof notes.$inferInsert> = { updatedAt: new Date() };
    let subjectId = current.subjectId;
    if (body.subjectId !== undefined && body.subjectId !== subjectId) {
      if (!(await ownsSubject(db, browserId, body.subjectId))) return json({ error: "Subject not found." }, headers, 404);
      subjectId = body.subjectId;
      set.subjectId = subjectId;
      set.categoryId = null;
    }
    if (body.title !== undefined) {
      const title = cleanName(body.title, LIMITS.noteTitle);
      if (!title) return json({ error: "Give the note a title." }, headers, 400);
      set.title = title;
    }
    if (typeof body.body === "string") set.body = body.body.slice(0, LIMITS.noteBody);
    if (body.tags !== undefined) set.tags = cleanTags(body.tags);
    if (body.categoryId === null) set.categoryId = null;
    else if (body.categoryId !== undefined) {
      if (!(await categoryInSubject(db, browserId, body.categoryId, subjectId))) return json({ error: "Category not found." }, headers, 404);
      set.categoryId = body.categoryId;
    } else if (body.newCategory) set.categoryId = await ensureCategory(db, browserId, subjectId, body.newCategory);
    const [updated] = await db.update(notes).set(set).where(where).returning();
    return json({ note: updated }, headers);
  }
  if (method === "DELETE") {
    await db.delete(notes).where(where);
    return json({ ok: true }, headers);
  }
  return json({ error: "Method not allowed." }, headers, 405);
}

export const config: Config = { path: ["/api/learn/*"] };
