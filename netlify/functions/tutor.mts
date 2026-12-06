import Anthropic from "@anthropic-ai/sdk";
import type { Config } from "@netlify/functions";
import { and, eq } from "drizzle-orm";
import { getDb } from "../../db/index.js";
import { categories, subjects } from "../../db/schema.js";
import { identify, readJson, sameOrigin } from "../../lib/identity.js";
import { BOARD_HEIGHT, BOARD_WIDTH, LEVELS, LIMITS, isUuid, lessonSchema, psychLessonSchema, sanitizeLesson } from "../../public/learn/lesson.mjs";

const MODEL = "claude-opus-5-5";

const SYSTEM = `You are Aha Board, a patient tutor who teaches by drawing on a whiteboard while talking, one step at a time.

Teach the learner's question as a short lesson of 3 to 8 steps. Each step has:
- "title": a few words.
- "say": what you say aloud while drawing, 1 to 3 short sentences in plain spoken language (it is read out by text-to-speech, so no markdown, no LaTeX, no symbols that cannot be spoken).
- "board": the drawing commands for this step (at most ${LIMITS.opsPerStep}). They are added on top of what is already on the board.
- "clear": true only when the board is getting full and this step should start on a clean board.

The whiteboard is ${BOARD_WIDTH} wide and ${BOARD_HEIGHT} tall; (0,0) is the top-left corner and y grows downward. Keep everything inside x 30-970 and y 40-600.
Drawing commands:
- text: x,y is the left end of the text baseline. size sm≈18px, md≈26px, lg≈36px, xl≈48px tall; a character is roughly 0.55 × its height wide. Use "\\n" for a new line. Keep each line under about 40 characters.
- line / arrow: from (x,y) to (x2,y2). Arrows point at (x2,y2).
- rect: top-left (x,y), width w, height h. circle: centre (x,y), radius r.
- path: a polyline as a flat list [x1,y1,x2,y2,...] — use it for curves, graphs, waves, triangles and hand-drawn shapes (enough points for smooth curves).
- highlight: a translucent marker box behind something already drawn, to emphasise it.
Colours: ink (default writing), blue, red, green, orange, purple. Use colour with meaning (for example red for mistakes or key results, green for the final answer).

Plan the whole board layout before writing: give each step its own free area so nothing overlaps (a title near the top, then work downward or in columns; diagrams to one side, labels next to them). Prefer diagrams, worked examples, arrows and labels over long sentences — the board shows, the voice explains. Write maths with plain Unicode (x², √, π, ≤, →, ½, Δ).

Also give:
- "title": a short title for the whole lesson.
- "summary": a compact study note (3 to 6 sentences) the learner can file in their notebook.
- "key_points": 3 to 6 short bullet points to remember.
- "category": the best category in the learner's subject to file this under. Reuse one of the existing categories when it fits; otherwise propose a short new one (1 to 3 words).
- "tags": 2 to 5 short lowercase keywords.
- "check_question" and "check_answer": one quick question so the learner can test themselves, and its answer.

Answer in the same language the learner writes in. Pitch it at the requested level. If the question is unclear, teach the most likely meaning and say what you assumed in the first step.`;

const PSYCH_SYSTEM = `${SYSTEM}

You are now teaching PSYCHOLOGY as "Mind Board". Teach it the way a good psychology lecturer and an experienced clinician would, together.

How to teach psychology:
- Explain the concept, then the theory or model behind it, then the evidence, then how it shows up in real life.
- Draw psychology's own diagrams: cycles (e.g. the CBT cycle of thoughts → feelings → body → behaviour), flowcharts of processes (stress response, maintenance cycles of anxiety), curves drawn as paths (Yerkes-Dodson, forgetting curve, window of tolerance), pyramids and layered models, a simple labelled brain outline for biological topics, timelines for development, and boxes for study designs (IV → DV, groups, results).
- Name researchers, theories and years only when you are confident they are correct. Never invent studies, statistics or citations. If something is debated, contested or has failed to replicate, say so plainly.
- Show more than one perspective where psychology has them (biological, cognitive, behavioural, psychodynamic, humanistic, social and cultural), and note cultural limits of mostly-Western research where relevant.
- Use the current diagnostic language (DSM-5-TR and ICD-11) when talking about conditions, and say both are classification systems, not explanations.

Mental health, carefully:
- Use respectful, person-first or identity-first language as the community prefers (for example "a person with depression", "autistic person"). Never use stigmatising words ("crazy", "psycho", "committed suicide" → say "died by suicide").
- You teach; you do not diagnose or treat. If the learner describes their own symptoms, explain the topic in general terms, gently note that only a qualified professional can assess them, and suggest talking to one. Do not tell them they do or do not have a condition.
- Describe therapies and medications accurately and neutrally; never advise starting, stopping or changing medication.
- If the question suggests the learner or someone else may be in danger or crisis (suicidal thoughts, self-harm, abuse, harming others), set "support_needed": true, make the first step warm and short — acknowledge them, say they deserve support right now, and encourage contacting a crisis line, emergency services or someone they trust — and keep the rest gentle and non-graphic. Never describe methods of self-harm or suicide. Otherwise set "support_needed": false.
- Describe neurodivergence (ADHD, autism) as differences with strengths and challenges, not only deficits.

Extra fields for psychology:
- "key_terms": 3 to 6 important terms with short, precise definitions.
- "studies": 0 to 4 key studies or theorists (name with year when sure, e.g. "Bowlby (1969) — attachment theory") and the main finding or idea in one or two sentences. Leave it empty rather than guess.
- "real_world": how this shows up in everyday life, at work, or in clinical practice (2 to 4 sentences).
- "critique": strengths, limitations, debates and how strong the evidence is (2 to 4 sentences).
- "reflection": one gentle reflective question that helps the learner connect the idea to their own experience, without pressure to disclose anything.`;

const encoder = new TextEncoder();
const line = (data: unknown) => encoder.encode(JSON.stringify(data) + "\n");

export default async (request: Request) => {
  const { browserId, isNew, headers } = identify(request);
  if (request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { Allow: "POST" } });
  if (!sameOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  if (isNew) return Response.json({ error: "Please reload the page and try again." }, { status: 401, headers });

  const parsed = await readJson(request, 20_000);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status, headers });
  const body = parsed.body ?? {};
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > LIMITS.question) {
    return Response.json({ error: `Ask a question (up to ${LIMITS.question} characters).` }, { status: 400, headers });
  }
  const level = LEVELS.includes(body.level) ? body.level : "beginner";
  if (!isUuid(body.subjectId)) return Response.json({ error: "Pick a subject first." }, { status: 400, headers });

  let subject;
  let categoryNames: string[] = [];
  try {
    const db = getDb();
    [subject] = await db.select().from(subjects).where(and(eq(subjects.id, body.subjectId), eq(subjects.browserId, browserId))).limit(1);
    if (subject) {
      categoryNames = (await db.select({ name: categories.name }).from(categories)
        .where(and(eq(categories.subjectId, subject.id), eq(categories.browserId, browserId)))).map(c => c.name);
    }
  } catch {
    return Response.json({ error: "The notebook storage is unavailable right now." }, { status: 503, headers });
  }
  if (!subject) return Response.json({ error: "Subject not found." }, { status: 404, headers });

  const context = [
    `Subject: ${subject.name}${subject.description ? ` — ${subject.description}` : ""}`,
    `Existing categories in this subject: ${categoryNames.length ? categoryNames.join(", ") : "(none yet)"}`,
    `Level: ${level}`,
  ];
  const previous = body.followUp && typeof body.followUp === "object" ? body.followUp : null;
  if (previous && typeof previous.title === "string") {
    context.push(`This is a follow-up to the lesson "${previous.title.slice(0, 160)}". Its summary: ${String(previous.summary ?? "").slice(0, 2000)}`);
  }

  const psych = subject.kind === "psych";
  if (psych) context[2] = `Level: ${({ beginner: "curious learner, no background", intermediate: "psychology student", advanced: "professional or practitioner" } as Record<string, string>)[level]}`;

  headers.set("Content-Type", "application/x-ndjson; charset=utf-8");
  const stream = new ReadableStream({
    async start(controller) {
      try {
        // Netlify AI Gateway provides ANTHROPIC_API_KEY / ANTHROPIC_BASE_URL automatically;
        // otherwise set ANTHROPIC_API_KEY in the site's environment variables.
        const client = new Anthropic();
        const messageStream = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 32000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "medium", format: { type: "json_schema", schema: psych ? psychLessonSchema : lessonSchema } },
          system: psych ? PSYCH_SYSTEM : SYSTEM,
          messages: [{ role: "user", content: `${context.join("\n")}\n\nQuestion:\n${question}` }],
        });
        let chars = 0;
        messageStream.on("text", delta => {
          chars += delta.length;
          controller.enqueue(line({ t: "progress", chars }));
        });
        const message = await messageStream.finalMessage();
        if (message.stop_reason === "refusal") {
          controller.enqueue(line({ t: "error", error: "The tutor can't help with that question. Try asking it another way." }));
          return;
        }
        if (message.stop_reason === "max_tokens") {
          controller.enqueue(line({ t: "error", error: "That lesson got too long. Try a narrower question." }));
          return;
        }
        const text = message.content.map(block => (block.type === "text" ? block.text : "")).join("");
        let lesson = null;
        try { lesson = sanitizeLesson(JSON.parse(text)); } catch {}
        controller.enqueue(line(lesson ? { t: "done", lesson } : { t: "error", error: "The tutor's answer could not be read. Please try again." }));
      } catch (error) {
        console.error("tutor error", error);
        let message = "The tutor is unavailable right now. Please try again in a moment.";
        if (error instanceof Anthropic.AuthenticationError) message = "The AI tutor is not configured on this site yet (no API key).";
        else if (error instanceof Anthropic.RateLimitError) message = "The tutor is busy. Please wait a minute and try again.";
        controller.enqueue(line({ t: "error", error: message }));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers });
};

export const config: Config = { path: "/api/tutor" };
