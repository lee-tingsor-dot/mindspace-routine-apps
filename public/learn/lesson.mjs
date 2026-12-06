// Shared between the browser and Netlify functions: the lesson format the tutor
// produces, plus validation for everything stored in the notebook.

export const BOARD_WIDTH = 1000;
export const BOARD_HEIGHT = 620;
export const COLORS = ["ink", "blue", "red", "green", "orange", "purple"];
export const SIZES = ["sm", "md", "lg", "xl"];
export const LEVELS = ["beginner", "intermediate", "advanced"];
export const SUBJECT_COLORS = ["#38bdf8", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#ec4899", "#14b8a6", "#64748b"];

export const LIMITS = {
  subjects: 60,
  categoriesPerSubject: 60,
  name: 60,
  description: 300,
  question: 2000,
  noteTitle: 160,
  noteBody: 20000,
  tags: 8,
  tag: 30,
  steps: 10,
  opsPerStep: 16,
};

const num = { type: "number" };
const color = { type: "string", enum: COLORS };
const op = (kind, props) => ({
  type: "object",
  properties: { kind: { type: "string", const: kind }, ...props },
  required: ["kind", ...Object.keys(props)],
  additionalProperties: false,
});

// JSON schema sent to Claude as the structured output format.
export const lessonSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    key_points: { type: "array", items: { type: "string" } },
    category: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    check_question: { type: "string" },
    check_answer: { type: "string" },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          say: { type: "string" },
          clear: { type: "boolean" },
          board: {
            type: "array",
            items: {
              anyOf: [
                op("text", { x: num, y: num, text: { type: "string" }, color, size: { type: "string", enum: SIZES } }),
                op("line", { x: num, y: num, x2: num, y2: num, color }),
                op("arrow", { x: num, y: num, x2: num, y2: num, color }),
                op("rect", { x: num, y: num, w: num, h: num, color }),
                op("circle", { x: num, y: num, r: num, color }),
                op("path", { points: { type: "array", items: num }, color }),
                op("highlight", { x: num, y: num, w: num, h: num, color }),
              ],
            },
          },
        },
        required: ["title", "say", "clear", "board"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "summary", "key_points", "category", "tags", "check_question", "check_answer", "steps"],
  additionalProperties: false,
};

const str = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const clamp = (value, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min;
};
const cx = value => clamp(value, -20, BOARD_WIDTH + 20);
const cy = value => clamp(value, -20, BOARD_HEIGHT + 20);
const pickColor = value => (COLORS.includes(value) ? value : "ink");

function sanitizeOp(raw) {
  if (!raw || typeof raw !== "object") return null;
  const c = pickColor(raw.color);
  switch (raw.kind) {
    case "text": {
      const text = str(raw.text, 240);
      return text ? { kind: "text", x: cx(raw.x), y: cy(raw.y), text, color: c, size: SIZES.includes(raw.size) ? raw.size : "md" } : null;
    }
    case "line":
    case "arrow":
      return { kind: raw.kind, x: cx(raw.x), y: cy(raw.y), x2: cx(raw.x2), y2: cy(raw.y2), color: c };
    case "rect":
    case "highlight":
      return { kind: raw.kind, x: cx(raw.x), y: cy(raw.y), w: clamp(raw.w, 4, BOARD_WIDTH), h: clamp(raw.h, 4, BOARD_HEIGHT), color: c };
    case "circle":
      return { kind: "circle", x: cx(raw.x), y: cy(raw.y), r: clamp(raw.r, 3, 300), color: c };
    case "path": {
      if (!Array.isArray(raw.points)) return null;
      const points = [];
      for (let i = 0; i + 1 < raw.points.length && points.length < 400; i += 2) points.push(cx(raw.points[i]), cy(raw.points[i + 1]));
      return points.length >= 4 ? { kind: "path", points, color: c } : null;
    }
    default:
      return null;
  }
}

export function cleanTags(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const tag of value) {
    const t = str(tag, LIMITS.tag).replace(/^#/, "").toLowerCase();
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    if (out.length >= LIMITS.tags) break;
  }
  return out;
}

// Returns a clean lesson object or null if the input has nothing usable.
export function sanitizeLesson(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.steps)) return null;
  const steps = raw.steps.slice(0, LIMITS.steps).map(step => ({
    title: str(step?.title, 120) || "Step",
    say: str(step?.say, 1200),
    clear: Boolean(step?.clear),
    board: Array.isArray(step?.board) ? step.board.slice(0, LIMITS.opsPerStep).map(sanitizeOp).filter(Boolean) : [],
  })).filter(step => step.say || step.board.length);
  if (!steps.length) return null;
  return {
    title: str(raw.title, LIMITS.noteTitle) || "Untitled lesson",
    summary: str(raw.summary, 4000),
    key_points: Array.isArray(raw.key_points) ? raw.key_points.map(p => str(p, 300)).filter(Boolean).slice(0, 10) : [],
    category: str(raw.category, LIMITS.name),
    tags: cleanTags(raw.tags),
    check_question: str(raw.check_question, 600),
    check_answer: str(raw.check_answer, 1200),
    steps,
  };
}

export function cleanName(value, max = LIMITS.name) {
  return str(value, max).replace(/\s+/g, " ");
}

export function isHexColor(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

// Markdown export of one note (used for "Export subject").
export function noteToMarkdown(note) {
  const lines = [`## ${note.title}`, ""];
  if (note.question) lines.push(`> ${note.question.replace(/\n/g, "\n> ")}`, "");
  if (note.tags?.length) lines.push(note.tags.map(t => `#${t}`).join(" "), "");
  const lesson = note.lesson;
  if (lesson) {
    if (lesson.summary) lines.push(lesson.summary, "");
    if (lesson.key_points?.length) lines.push(...lesson.key_points.map(p => `- ${p}`), "");
    lesson.steps.forEach((step, i) => lines.push(`**${i + 1}. ${step.title}** — ${step.say}`, ""));
    if (lesson.check_question) lines.push(`**Check yourself:** ${lesson.check_question}`, "", `*Answer:* ${lesson.check_answer}`, "");
  }
  if (note.body) lines.push("### My notes", "", note.body, "");
  return lines.join("\n");
}
