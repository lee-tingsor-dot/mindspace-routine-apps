// SVG whiteboard: draws lesson steps with a hand-drawn "marker" animation.
import { BOARD_HEIGHT, BOARD_WIDTH } from "./lesson.mjs";

const NS = "http://www.w3.org/2000/svg";
const FONT_SIZE = { sm: 18, md: 26, lg: 36, xl: 48 };
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function el(name, attrs = {}) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

export class Whiteboard {
  constructor(svg) {
    this.svg = svg;
    svg.setAttribute("viewBox", `0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`);
    svg.replaceChildren();
    const defs = el("defs");
    for (const color of ["ink", "blue", "red", "green", "orange", "purple"]) {
      const marker = el("marker", { id: `arrow-${color}`, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
      marker.append(el("path", { d: "M0,0 L10,5 L0,10 z", class: `fill-${color}` }));
      defs.append(marker);
    }
    this.layer = el("g");
    svg.append(defs, this.layer);
    this.token = 0;
  }

  clear() {
    this.token++;
    this.layer.replaceChildren();
  }

  // Instantly render steps [0..index], used when jumping around.
  renderUpTo(steps, index) {
    this.clear();
    let start = 0;
    for (let i = 0; i <= index; i++) if (steps[i]?.clear) start = i;
    for (let i = start; i <= index; i++) for (const op of steps[i].board) this.place(this.build(op, false), op);
  }

  // Highlights go underneath everything so the writing stays readable.
  place(node, op) {
    if (op.kind === "highlight") this.layer.prepend(node);
    else this.layer.append(node);
  }

  // Animate one step on top of the current board. Resolves when finished or cancelled.
  async drawStep(step, { speed = 1 } = {}) {
    const token = ++this.token;
    if (step.clear) this.layer.replaceChildren();
    const instant = reduceMotion();
    for (const op of step.board) {
      if (token !== this.token) return false;
      const node = this.build(op, !instant);
      this.place(node, op);
      if (!instant) await this.animate(node, op, speed, token);
    }
    return token === this.token;
  }

  build(op, hidden) {
    const stroke = `stroke-${op.color}`;
    switch (op.kind) {
      case "text": {
        const size = FONT_SIZE[op.size] ?? 26;
        const text = el("text", { x: op.x, y: op.y, "font-size": size, class: `board-text fill-${op.color}` });
        op.text.split("\n").forEach((line, i) => {
          const tspan = el("tspan", { x: op.x, dy: i === 0 ? 0 : size * 1.25 });
          tspan.textContent = hidden ? "" : line;
          tspan.dataset.full = line;
          text.append(tspan);
        });
        return text;
      }
      case "line":
      case "arrow": {
        const attrs = { x1: op.x, y1: op.y, x2: op.x2, y2: op.y2, class: `board-stroke ${stroke}` };
        if (op.kind === "arrow") attrs["marker-end"] = `url(#arrow-${op.color})`;
        return el("line", attrs);
      }
      case "rect":
        return el("rect", { x: op.x, y: op.y, width: op.w, height: op.h, rx: 6, class: `board-stroke ${stroke}` });
      case "circle":
        return el("circle", { cx: op.x, cy: op.y, r: op.r, class: `board-stroke ${stroke}` });
      case "path": {
        const p = op.points;
        let d = `M${p[0]},${p[1]}`;
        for (let i = 2; i + 1 < p.length; i += 2) d += ` L${p[i]},${p[i + 1]}`;
        return el("path", { d, class: `board-stroke ${stroke}` });
      }
      case "highlight":
        return el("rect", { x: op.x, y: op.y, width: op.w, height: op.h, rx: 4, class: `board-highlight fill-${op.color}` });
      default:
        return el("g");
    }
  }

  animate(node, op, speed, token) {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms / speed));
    if (op.kind === "text") {
      return (async () => {
        for (const tspan of node.querySelectorAll("tspan")) {
          const full = tspan.dataset.full;
          const stepChars = Math.max(1, Math.ceil(full.length / 30));
          for (let i = stepChars; i < full.length + stepChars; i += stepChars) {
            if (token !== this.token) { tspan.textContent = full; return; }
            tspan.textContent = full.slice(0, i);
            await wait(18);
          }
        }
      })();
    }
    if (op.kind === "highlight") {
      const anim = node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 / speed, fill: "both" });
      return anim.finished.catch(() => {});
    }
    let length = 300;
    try { length = node.getTotalLength(); } catch {}
    node.style.strokeDasharray = `${length}`;
    const duration = Math.min(1100, 180 + length * 1.1) / speed;
    const anim = node.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], { duration, easing: "ease-in-out", fill: "both" });
    return anim.finished.catch(() => {}).then(() => { node.style.strokeDasharray = ""; anim.cancel(); });
  }
}
