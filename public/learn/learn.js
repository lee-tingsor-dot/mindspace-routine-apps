import { Whiteboard } from "./board.mjs";
import { SUBJECT_COLORS, LIMITS, noteToMarkdown } from "./lesson.mjs";
import { PSYCH_FIELDS, SUPPORT_LINES } from "./psych-fields.mjs";

// The same app runs Aha Board (general) and Mind Board (psychology): <body data-mode="psych">.
const MODE = document.body.dataset.mode === "psych" ? "psych" : "general";
const APP_NAME = MODE === "psych" ? "Mind Board" : "Aha Board";

const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return node;
};

const state = {
  subjects: [],
  subjectId: null,
  categoryFilter: "all",
  // The lesson on screen: { lesson, question, subjectId, note (saved note or null), manual }
  current: null,
  draftLesson: null,
};

// ---------- API ----------
async function api(path, { method = "GET", body } = {}) {
  const response = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  let data = null;
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status}).`);
  return data;
}

async function loadSubjects() {
  const data = await api(`/api/learn/subjects?kind=${MODE}`);
  state.subjects = data.subjects;
}

const subjectById = id => state.subjects.find(s => s.id === id);

function notice(message, kind = "info") {
  const box = $("notice");
  box.textContent = message;
  box.dataset.kind = kind;
  box.hidden = !message;
}

// ---------- Tutor ----------
async function askTutor({ subjectId, question, level, followUp }, statusEl) {
  statusEl.textContent = "The tutor is thinking…";
  const response = await fetch("/api/tutor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ subjectId, question, level, followUp }),
  });
  if (!response.ok || !response.body) {
    let message = `The tutor is unavailable (${response.status}).`;
    try { message = (await response.json()).error || message; } catch {}
    throw new Error(message);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      if (event.t === "progress") statusEl.textContent = `Preparing the board… ${Math.min(99, Math.round(event.chars / 60))}%`;
      else if (event.t === "done") result = event.lesson;
      else if (event.t === "error") throw new Error(event.error);
    }
    if (done) break;
  }
  if (!result) throw new Error("The tutor stopped before finishing. Please try again.");
  statusEl.textContent = "";
  return result;
}

// ---------- Router ----------
const views = ["viewHome", "viewSubject", "viewSearch", "viewLesson"];
function show(view) {
  for (const id of views) $(id).hidden = id !== view;
  window.scrollTo({ top: 0 });
}

async function route() {
  player.stop();
  const hash = location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = hash.split("?");
  const params = new URLSearchParams(query);
  const parts = path.split("/").filter(Boolean);
  try {
    if (parts[0] === "s" && parts[1]) return renderSubject(parts[1], params.get("c") || "all");
    if (parts[0] === "n" && parts[1]) return await renderNote(parts[1]);
    if (parts[0] === "new" && parts[1]) return renderManualNote(parts[1]);
    if (parts[0] === "lesson") return state.draftLesson ? renderLesson(state.draftLesson) : (location.hash = "#/");
    if (parts[0] === "search") return await renderSearch(params.get("q") || "");
    renderHome();
  } catch (error) {
    notice(error.message, "error");
  }
}

// ---------- Home ----------
function renderHome() {
  show("viewHome");
  const grid = $("subjectGrid");
  grid.replaceChildren(...state.subjects.map(subject => {
    const card = make("a", { class: "subject-card", href: `#/s/${subject.id}` },
      make("span", { class: "subject-emoji" }, subject.emoji),
      make("strong", {}, subject.name),
      make("span", { class: "muted" }, `${subject.noteCount} note${subject.noteCount === 1 ? "" : "s"} · ${subject.categories.length} categor${subject.categories.length === 1 ? "y" : "ies"}`),
      subject.description ? make("span", { class: "subject-desc" }, subject.description) : null,
    );
    card.style.setProperty("--subject", subject.color);
    return card;
  }));
  $("emptyHome").hidden = state.subjects.length > 0;
}

// ---------- Subject ----------
async function renderSubject(subjectId, categoryFilter) {
  const subject = subjectById(subjectId);
  if (!subject) { notice("That subject no longer exists.", "error"); location.hash = "#/"; return; }
  state.subjectId = subjectId;
  state.categoryFilter = categoryFilter;
  show("viewSubject");
  $("viewSubject").style.setProperty("--subject", subject.color);
  $("subjectEmoji").textContent = subject.emoji;
  $("subjectName").textContent = subject.name;
  $("subjectDesc").textContent = subject.description;
  document.title = `${subject.name} · ${APP_NAME}`;

  const folder = (label, filter, countValue, category) => {
    const href = `#/s/${subjectId}${filter === "all" ? "" : `?c=${filter}`}`;
    return make("li", { class: filter === categoryFilter ? "active" : "" },
      make("a", { href }, make("span", { class: "folder-icon", "aria-hidden": "true" }, filter === categoryFilter ? "📂" : "📁"), make("span", { class: "grow" }, label), make("span", { class: "count" }, String(countValue))),
      category ? make("button", { class: "icon-btn", type: "button", "aria-label": `Rename or delete ${label}`, onclick: () => editCategory(category) }, "✎") : null,
    );
  };
  $("categoryList").replaceChildren(
    folder("All notes", "all", subject.noteCount),
    ...subject.categories.map(c => folder(c.name, c.id, c.noteCount, c)),
    folder("Uncategorized", "none", subject.uncategorized),
  );
  const activeCategory = subject.categories.find(c => c.id === categoryFilter);
  $("notesHeading").textContent = categoryFilter === "all" ? "All notes" : categoryFilter === "none" ? "Uncategorized" : activeCategory?.name ?? "Notes";

  const query = new URLSearchParams({ subjectId });
  if (categoryFilter !== "all") query.set("categoryId", categoryFilter);
  $("noteList").replaceChildren(make("li", { class: "muted" }, "Loading…"));
  const { notes } = await api(`/api/learn/notes?${query}`);
  if (state.subjectId !== subjectId) return;
  renderNoteList($("noteList"), notes, false);
  $("emptyNotes").hidden = notes.length > 0;
}

function renderNoteList(list, notes, showSubject) {
  list.replaceChildren(...notes.map(note => {
    const subject = subjectById(note.subjectId);
    const category = subject?.categories.find(c => c.id === note.categoryId);
    const meta = [showSubject && subject ? `${subject.emoji} ${subject.name}` : null, category?.name ?? "Uncategorized", new Date(note.updatedAt).toLocaleDateString()].filter(Boolean).join(" · ");
    return make("li", {}, make("a", { class: "note-card", href: `#/n/${note.id}` },
      make("span", { class: "note-icon", "aria-hidden": "true" }, note.hasLesson ? "🧑‍🏫" : "📝"),
      make("span", { class: "grow" },
        make("strong", {}, note.title),
        make("span", { class: "muted" }, meta),
        note.tags?.length ? make("span", { class: "tags" }, ...note.tags.map(t => make("span", { class: "tag" }, `#${t}`))) : null,
      ),
    ));
  }));
}

async function renderSearch(q) {
  show("viewSearch");
  $("searchInput").value = q;
  $("searchHeading").textContent = q ? `Search: “${q}”` : "Search";
  if (!q) { $("searchList").replaceChildren(); $("emptySearch").hidden = true; return; }
  const { notes } = await api(`/api/learn/notes?${new URLSearchParams({ q, kind: MODE })}`);
  renderNoteList($("searchList"), notes, true);
  $("emptySearch").hidden = notes.length > 0;
}

// ---------- Subject dialog ----------
let editingSubject = null;
let chosenColor = SUBJECT_COLORS[0];
function openSubjectDialog(subject = null) {
  editingSubject = subject;
  chosenColor = subject?.color ?? SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length];
  $("subjectDialogTitle").textContent = subject ? "Edit subject" : "New subject";
  $("saveSubjectBtn").textContent = subject ? "Save" : "Create";
  $("subjectEmojiInput").value = subject?.emoji ?? "📘";
  $("subjectNameInput").value = subject?.name ?? "";
  $("subjectDescInput").value = subject?.description ?? "";
  $("subjectCategoriesInput").value = "";
  $("starterWrap").hidden = Boolean(subject);
  $("deleteSubjectBtn").hidden = !subject;
  $("subjectStatus").textContent = "";
  renderColorChoices();
  $("subjectDialog").showModal();
  $("subjectNameInput").focus();
}

function renderColorChoices() {
  $("colorChoices").replaceChildren(...SUBJECT_COLORS.map(color => {
    const button = make("button", { type: "button", class: `swatch${color === chosenColor ? " chosen" : ""}`, "aria-label": `Colour ${color}`, "aria-pressed": String(color === chosenColor), onclick: () => { chosenColor = color; renderColorChoices(); } });
    button.style.setProperty("--swatch", color);
    return button;
  }));
}

async function saveSubject(event) {
  event.preventDefault();
  const body = {
    name: $("subjectNameInput").value,
    emoji: $("subjectEmojiInput").value,
    description: $("subjectDescInput").value,
    color: chosenColor,
    kind: MODE,
    categories: $("subjectCategoriesInput").value.split(/[,，\n]/).map(s => s.trim()).filter(Boolean),
  };
  $("saveSubjectBtn").disabled = true;
  try {
    const result = editingSubject
      ? await api(`/api/learn/subjects/${editingSubject.id}`, { method: "PATCH", body })
      : await api("/api/learn/subjects", { method: "POST", body });
    await loadSubjects();
    $("subjectDialog").close();
    location.hash = `#/s/${result.subject.id}`;
    route();
  } catch (error) {
    $("subjectStatus").textContent = error.message;
  } finally {
    $("saveSubjectBtn").disabled = false;
  }
}

async function deleteSubject() {
  if (!editingSubject) return;
  if (!confirm(`Delete “${editingSubject.name}” and all ${editingSubject.noteCount} of its notes? This cannot be undone.`)) return;
  try {
    await api(`/api/learn/subjects/${editingSubject.id}`, { method: "DELETE" });
    await loadSubjects();
    $("subjectDialog").close();
    location.hash = "#/";
  } catch (error) {
    $("subjectStatus").textContent = error.message;
  }
}

// ---------- Category prompt ----------
function promptText({ title, label, value = "", allowDelete = false }) {
  return new Promise(resolve => {
    $("promptTitle").textContent = title;
    $("promptLabel").textContent = label;
    $("promptInput").value = value;
    $("promptDelete").hidden = !allowDelete;
    const dialog = $("promptDialog");
    const finish = result => { cleanup(); dialog.close(); resolve(result); };
    const onSubmit = e => { e.preventDefault(); const v = $("promptInput").value.trim(); if (v) finish({ value: v }); };
    const onCancel = () => finish(null);
    const onDelete = () => finish({ delete: true });
    const cleanup = () => {
      $("promptForm").removeEventListener("submit", onSubmit);
      $("promptCancel").removeEventListener("click", onCancel);
      $("promptDelete").removeEventListener("click", onDelete);
      dialog.removeEventListener("cancel", onCancel);
    };
    $("promptForm").addEventListener("submit", onSubmit);
    $("promptCancel").addEventListener("click", onCancel);
    $("promptDelete").addEventListener("click", onDelete);
    dialog.addEventListener("cancel", onCancel);
    dialog.showModal();
    $("promptInput").focus();
  });
}

async function addCategory() {
  const result = await promptText({ title: "New category", label: "Name" });
  if (!result) return;
  try {
    const { category } = await api("/api/learn/categories", { method: "POST", body: { subjectId: state.subjectId, name: result.value } });
    await loadSubjects();
    location.hash = `#/s/${state.subjectId}?c=${category.id}`;
  } catch (error) { notice(error.message, "error"); }
}

async function editCategory(category) {
  const result = await promptText({ title: "Category", label: "Name", value: category.name, allowDelete: true });
  if (!result) return;
  try {
    if (result.delete) {
      if (!confirm(`Delete the category “${category.name}”? Its notes are kept and moved to Uncategorized.`)) return;
      await api(`/api/learn/categories/${category.id}`, { method: "DELETE" });
      await loadSubjects();
      location.hash = `#/s/${state.subjectId}`;
    } else {
      await api(`/api/learn/categories/${category.id}`, { method: "PATCH", body: { name: result.value } });
      await loadSubjects();
    }
    route();
  } catch (error) { notice(error.message, "error"); }
}

// ---------- Export ----------
async function exportSubject() {
  const subject = subjectById(state.subjectId);
  if (!subject) return;
  $("exportBtn").disabled = true;
  try {
    const { notes } = await api(`/api/learn/notes?${new URLSearchParams({ subjectId: subject.id, full: "1" })}`);
    const groups = [...subject.categories.map(c => ({ name: c.name, id: c.id })), { name: "Uncategorized", id: null }];
    const lines = [`# ${subject.emoji} ${subject.name}`, "", subject.description, ""];
    for (const group of groups) {
      const inGroup = notes.filter(n => (n.categoryId ?? null) === group.id);
      if (!inGroup.length) continue;
      lines.push(`# ${group.name}`, "");
      for (const note of inGroup) lines.push(noteToMarkdown(note));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const link = make("a", { href: URL.createObjectURL(blob), download: `${subject.name.replace(/[^\w\- ]+/g, "").trim() || "notes"}.md` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  } catch (error) {
    notice(error.message, "error");
  } finally {
    $("exportBtn").disabled = false;
  }
}

// ---------- Player ----------
const speechOk = "speechSynthesis" in window;
const player = {
  board: null,
  steps: [],
  index: -1,
  playing: false,
  run: 0,
  voice: localStorage.getItem("aha-voice") !== "off",
  speed: 1,

  load(steps) {
    this.stop();
    this.board ??= new Whiteboard($("board"));
    this.steps = steps;
    this.index = -1;
    this.board.clear();
    $("stepList").replaceChildren(...steps.map((step, i) => make("li", {}, make("button", { type: "button", onclick: () => this.jump(i) }, make("span", { class: "step-num" }, String(i + 1)), step.title))));
    this.caption();
    this.buttons();
  },

  caption() {
    const step = this.steps[this.index];
    $("stepBadge").textContent = step ? `Step ${this.index + 1} / ${this.steps.length}` : `${this.steps.length} steps`;
    $("caption").textContent = step ? step.say : "Press Play and the tutor will explain on the board, step by step.";
    [...$("stepList").children].forEach((li, i) => li.classList.toggle("active", i === this.index));
  },

  buttons() {
    $("playBtn").textContent = this.playing ? "⏸ Pause" : this.index >= this.steps.length - 1 && this.index >= 0 ? "↻ Play again" : this.index >= 0 ? "▶ Continue" : "▶ Play";
    $("prevBtn").disabled = this.index <= 0;
    $("nextBtn").disabled = this.index >= this.steps.length - 1;
    $("voiceBtn").textContent = this.voice ? "🔊 Voice on" : "🔇 Voice off";
    $("voiceBtn").setAttribute("aria-pressed", String(this.voice));
    $("voiceBtn").hidden = !speechOk;
  },

  speak(text, run) {
    const reading = new Promise(resolve => setTimeout(resolve, Math.max(1800, text.length * 55) / this.speed));
    if (!this.voice || !speechOk || !text) return reading;
    return new Promise(resolve => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = /[぀-ヿ]/.test(text) ? "ja-JP" : /[一-鿿]/.test(text) ? "zh-CN" : /[가-힯]/.test(text) ? "ko-KR" : (navigator.language || "en-US");
      utterance.rate = Math.min(2, this.speed);
      let finished = false;
      const done = () => { if (!finished) { finished = true; resolve(); } };
      utterance.onend = done;
      utterance.onerror = done;
      // Safety net if the browser never fires onend.
      setTimeout(done, (text.length * 120 + 4000) / this.speed);
      if (run === this.run) { speechSynthesis.cancel(); speechSynthesis.speak(utterance); } else done();
    });
  },

  async playStep(i, run) {
    this.index = i;
    this.caption();
    this.buttons();
    await Promise.all([this.board.drawStep(this.steps[i], { speed: this.speed }), this.speak(this.steps[i].say, run)]);
  },

  async play() {
    if (this.playing) return this.pause();
    if (this.index >= this.steps.length - 1) { this.index = -1; this.board.clear(); }
    this.playing = true;
    const run = ++this.run;
    this.buttons();
    for (let i = this.index + 1; i < this.steps.length; i++) {
      await this.playStep(i, run);
      if (run !== this.run) return;
      await new Promise(resolve => setTimeout(resolve, 500 / this.speed));
      if (run !== this.run) return;
    }
    this.playing = false;
    this.buttons();
  },

  pause() {
    this.run++;
    this.playing = false;
    if (speechOk) speechSynthesis.cancel();
    if (this.index >= 0) this.board.renderUpTo(this.steps, this.index);
    this.buttons();
  },

  stop() {
    this.run++;
    this.playing = false;
    if (speechOk) speechSynthesis.cancel();
  },

  // Jump to a step: show previous steps instantly, then draw and narrate this one.
  async jump(i) {
    if (i < 0 || i >= this.steps.length) return;
    this.stop();
    const run = this.run;
    this.board.renderUpTo(this.steps, i - 1);
    if (this.steps[i].clear) this.board.clear();
    await this.playStep(i, run);
    if (run === this.run) this.buttons();
  },
};

// ---------- Lesson / note view ----------
function fillCategorySelect(subjectId, selectedId, suggestedName) {
  const subject = subjectById(subjectId);
  const select = $("noteCategory");
  const options = [make("option", { value: "" }, "— Uncategorized —")];
  let selected = selectedId ?? "";
  for (const category of subject?.categories ?? []) {
    options.push(make("option", { value: category.id }, category.name));
    if (!selectedId && suggestedName && category.name.toLowerCase() === suggestedName.toLowerCase()) selected = category.id;
  }
  options.push(make("option", { value: "__new" }, "+ New category…"));
  select.replaceChildren(...options);
  if (!selectedId && suggestedName && !selected) {
    selected = "__new";
    $("newCategory").value = suggestedName;
  }
  select.value = selected;
  $("newCategoryWrap").hidden = select.value !== "__new";
}

function fillSubjectSelect(subjectId) {
  $("noteSubject").replaceChildren(...state.subjects.map(s => make("option", { value: s.id }, `${s.emoji} ${s.name}`)));
  $("noteSubject").value = subjectId;
}

function renderLesson(current) {
  state.current = current;
  const { lesson, note, subjectId, manual } = current;
  const subject = subjectById(subjectId);
  show("viewLesson");
  $("viewLesson").style.setProperty("--subject", subject?.color ?? SUBJECT_COLORS[0]);
  $("lessonCrumb").href = `#/s/${subjectId}`;
  $("lessonCrumb").textContent = `← ${subject ? `${subject.emoji} ${subject.name}` : "Back"}`;
  $("lessonTitle").textContent = note?.title ?? lesson?.title ?? "New note";
  $("lessonQuestion").textContent = current.question ? `“${current.question}”` : "";
  document.title = `${$("lessonTitle").textContent} · ${APP_NAME}`;

  const hasLesson = Boolean(lesson);
  $("playerArea").hidden = !hasLesson;
  $("studyNote").hidden = !hasLesson;
  $("followForm").hidden = !hasLesson;
  if (hasLesson) {
    player.load(lesson.steps);
    $("summaryText").textContent = lesson.summary;
    $("keyPoints").replaceChildren(...lesson.key_points.map(p => make("li", {}, p)));
    $("checkBox").hidden = !lesson.check_question;
    $("checkQuestion").textContent = lesson.check_question;
    $("checkAnswer").textContent = lesson.check_answer;
    $("checkAnswer").hidden = true;
    $("revealBtn").textContent = "Show answer";
    renderPsychExtras(lesson);
  } else renderPsychExtras(null);

  $("fileHeading").textContent = note ? "Notebook entry" : manual ? "New note" : "File this lesson";
  $("saveNoteBtn").textContent = note ? "Save changes" : "Save to notebook";
  $("deleteNoteBtn").hidden = !note;
  $("noteTitle").value = note?.title ?? lesson?.title ?? "";
  fillSubjectSelect(subjectId);
  $("newCategory").value = "";
  fillCategorySelect(subjectId, note ? note.categoryId : (state.categoryFilter !== "all" && state.categoryFilter !== "none" && state.subjectId === subjectId && !lesson ? state.categoryFilter : null), note ? null : lesson?.category);
  $("noteTags").value = (note?.tags ?? lesson?.tags ?? []).join(", ");
  $("noteBody").value = note?.body ?? "";
  $("fileStatus").textContent = note ? `Last saved ${new Date(note.updatedAt).toLocaleString()}` : hasLesson ? "Not saved yet." : "";
  $("followInput").value = "";
  $("followStatus").textContent = "";

  // Start teaching straight away for a fresh lesson.
  if (hasLesson && !note) setTimeout(() => { if (state.current === current) player.play(); }, 300);
}

// Psychology-only sections (present in /psych/ only).
function renderPsychExtras(lesson) {
  if (!$("psychNote")) return;
  const terms = lesson?.key_terms ?? [];
  const studies = lesson?.studies ?? [];
  const any = terms.length || studies.length || lesson?.real_world || lesson?.critique || lesson?.reflection;
  $("psychNote").hidden = !any;
  const definitionList = (items, a, b) => items.flatMap(item => [make("dt", {}, item[a]), make("dd", {}, item[b])]);
  $("keyTermsWrap").hidden = !terms.length;
  $("keyTerms").replaceChildren(...definitionList(terms, "term", "definition"));
  $("studiesWrap").hidden = !studies.length;
  $("studies").replaceChildren(...definitionList(studies, "name", "finding"));
  for (const [key, id] of [["real_world", "realWorld"], ["critique", "critique"], ["reflection", "reflection"]]) {
    $(id).textContent = lesson?.[key] ?? "";
    $(`${id}Wrap`).hidden = !lesson?.[key];
  }
  $("lessonSupport").hidden = !lesson?.support_needed;
}

function renderSupportLines() {
  for (const list of document.querySelectorAll("[data-support-lines]")) {
    list.replaceChildren(...SUPPORT_LINES.map(line => make("li", {}, make("span", {}, line.name), " ", make("a", { href: `tel:${line.contact.replace(/[^\d+]/g, "")}` }, line.contact))));
  }
}

// ---------- Psychology folder setup ----------
function openFieldsDialog() {
  const existing = new Set(state.subjects.map(s => s.name.toLowerCase()));
  $("fieldChoices").replaceChildren(...PSYCH_FIELDS.map((field, i) => {
    const have = existing.has(field.name.toLowerCase());
    const item = make("label", { class: `field-choice${have ? " have" : ""}` },
      make("input", { type: "checkbox", value: String(i), checked: !have && field.recommended, disabled: have }),
      make("span", { class: "field-emoji", "aria-hidden": "true" }, field.emoji),
      make("span", { class: "grow" }, make("strong", {}, field.name + (have ? " (already added)" : "")), make("span", { class: "muted" }, field.categories.join(" · "))),
    );
    item.style.setProperty("--subject", field.color);
    return item;
  }));
  $("fieldsStatus").textContent = "";
  $("fieldsDialog").showModal();
}

async function createFields(event) {
  event.preventDefault();
  const picked = [...$("fieldChoices").querySelectorAll("input:checked")].map(input => PSYCH_FIELDS[Number(input.value)]);
  if (!picked.length) { $("fieldsStatus").textContent = "Tick at least one field."; return; }
  $("createFieldsBtn").disabled = true;
  try {
    for (const [i, field] of picked.entries()) {
      $("fieldsStatus").textContent = `Creating ${i + 1} / ${picked.length}: ${field.name}…`;
      await api("/api/learn/subjects", { method: "POST", body: { kind: MODE, name: field.name, emoji: field.emoji, color: field.color, description: field.description, categories: field.categories } });
    }
    await loadSubjects();
    $("fieldsDialog").close();
    location.hash = "#/";
    route();
  } catch (error) {
    $("fieldsStatus").textContent = error.message;
    await loadSubjects().catch(() => {});
  } finally {
    $("createFieldsBtn").disabled = false;
  }
}

async function renderNote(noteId) {
  const { note } = await api(`/api/learn/notes/${noteId}`);
  renderLesson({ lesson: note.lesson, note, subjectId: note.subjectId, question: note.question, manual: !note.lesson });
}

function renderManualNote(subjectId) {
  if (!subjectById(subjectId)) { location.hash = "#/"; return; }
  renderLesson({ lesson: null, note: null, subjectId, question: "", manual: true });
  $("noteTitle").focus();
}

async function saveNote(event) {
  event.preventDefault();
  const current = state.current;
  if (!current) return;
  const categoryValue = $("noteCategory").value;
  const body = {
    title: $("noteTitle").value,
    subjectId: $("noteSubject").value,
    tags: $("noteTags").value.split(/[,，]/).map(t => t.trim()).filter(Boolean),
    body: $("noteBody").value,
  };
  if (categoryValue === "__new") {
    body.newCategory = $("newCategory").value.trim();
    if (!body.newCategory) { $("fileStatus").textContent = "Type a name for the new category."; return; }
  } else body.categoryId = categoryValue || null;
  $("saveNoteBtn").disabled = true;
  $("fileStatus").textContent = "Saving…";
  try {
    let saved;
    if (current.note) {
      ({ note: saved } = await api(`/api/learn/notes/${current.note.id}`, { method: "PATCH", body }));
    } else {
      ({ note: saved } = await api("/api/learn/notes", { method: "POST", body: { ...body, question: current.question, lesson: current.lesson } }));
      state.draftLesson = null;
    }
    await loadSubjects();
    const wasNew = !current.note;
    if (wasNew) {
      history.replaceState(null, "", `#/n/${saved.id}`);
      // Keep the board as it is; just switch the form into "saved" mode.
      current.note = saved;
      current.subjectId = saved.subjectId;
      $("fileHeading").textContent = "Notebook entry";
      $("saveNoteBtn").textContent = "Save changes";
      $("deleteNoteBtn").hidden = false;
    } else {
      current.note = saved;
      current.subjectId = saved.subjectId;
    }
    fillCategorySelect(saved.subjectId, saved.categoryId, null);
    $("lessonTitle").textContent = saved.title;
    $("lessonCrumb").href = `#/s/${saved.subjectId}`;
    const category = subjectById(saved.subjectId)?.categories.find(c => c.id === saved.categoryId);
    $("fileStatus").textContent = `Saved ✓ ${category ? `in ${category.name}` : "(uncategorized)"}`;
  } catch (error) {
    $("fileStatus").textContent = error.message;
  } finally {
    $("saveNoteBtn").disabled = false;
  }
}

async function deleteNote() {
  const note = state.current?.note;
  if (!note || !confirm(`Delete “${note.title}”? This cannot be undone.`)) return;
  try {
    await api(`/api/learn/notes/${note.id}`, { method: "DELETE" });
    await loadSubjects();
    location.hash = `#/s/${note.subjectId}`;
  } catch (error) { $("fileStatus").textContent = error.message; }
}

async function startLesson({ subjectId, question, level, followUp }, statusEl, button) {
  button.disabled = true;
  try {
    const lesson = await askTutor({ subjectId, question, level, followUp }, statusEl);
    state.draftLesson = { lesson, question, subjectId, note: null, manual: false };
    if (location.hash === "#/lesson") renderLesson(state.draftLesson);
    else location.hash = "#/lesson";
    return true;
  } catch (error) {
    statusEl.textContent = error.message;
    return false;
  } finally {
    button.disabled = false;
  }
}

// ---------- Events ----------
function bind() {
  window.addEventListener("hashchange", route);
  if ($("fieldsDialog")) {
    for (const button of document.querySelectorAll("[data-open-fields]")) button.addEventListener("click", openFieldsDialog);
    $("fieldsForm").addEventListener("submit", createFields);
    $("cancelFieldsBtn").addEventListener("click", () => $("fieldsDialog").close());
  }
  renderSupportLines();
  $("newSubjectBtn").addEventListener("click", () => openSubjectDialog());
  $("editSubjectBtn").addEventListener("click", () => openSubjectDialog(subjectById(state.subjectId)));
  $("subjectForm").addEventListener("submit", saveSubject);
  $("cancelSubjectBtn").addEventListener("click", () => $("subjectDialog").close());
  $("deleteSubjectBtn").addEventListener("click", deleteSubject);
  $("addCategoryBtn").addEventListener("click", addCategory);
  $("exportBtn").addEventListener("click", exportSubject);
  $("manualNoteBtn").addEventListener("click", () => { location.hash = `#/new/${state.subjectId}`; });

  $("searchForm").addEventListener("submit", event => {
    event.preventDefault();
    const q = $("searchInput").value.trim();
    location.hash = q ? `#/search?${new URLSearchParams({ q })}` : "#/";
  });

  $("askForm").addEventListener("submit", async event => {
    event.preventDefault();
    const question = $("askInput").value.trim();
    if (!question) return;
    const ok = await startLesson({ subjectId: state.subjectId, question, level: $("levelSelect").value }, $("askStatus"), $("askBtn"));
    if (ok) $("askInput").value = "";
  });
  $("askInput").addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) $("askForm").requestSubmit();
  });

  $("followForm").addEventListener("submit", event => {
    event.preventDefault();
    const current = state.current;
    const question = $("followInput").value.trim();
    if (!current?.lesson || !question) return;
    player.stop();
    startLesson({
      subjectId: current.subjectId,
      question,
      level: $("levelSelect").value,
      followUp: { title: current.lesson.title, summary: current.lesson.summary },
    }, $("followStatus"), $("followBtn"));
  });

  $("playBtn").addEventListener("click", () => player.play());
  $("prevBtn").addEventListener("click", () => player.jump(player.index - 1));
  $("nextBtn").addEventListener("click", () => player.jump(player.index + 1));
  $("replayBtn").addEventListener("click", () => { player.pause(); player.index = -1; player.board.clear(); player.play(); });
  $("voiceBtn").addEventListener("click", () => {
    player.voice = !player.voice;
    localStorage.setItem("aha-voice", player.voice ? "on" : "off");
    if (!player.voice && speechOk) speechSynthesis.cancel();
    player.buttons();
  });
  $("speedSelect").addEventListener("change", () => { player.speed = Number($("speedSelect").value) || 1; });

  $("revealBtn").addEventListener("click", () => {
    const answer = $("checkAnswer");
    answer.hidden = !answer.hidden;
    $("revealBtn").textContent = answer.hidden ? "Show answer" : "Hide answer";
  });
  $("noteSubject").addEventListener("change", () => fillCategorySelect($("noteSubject").value, null, null));
  $("noteCategory").addEventListener("change", () => {
    $("newCategoryWrap").hidden = $("noteCategory").value !== "__new";
    if ($("noteCategory").value === "__new") $("newCategory").focus();
  });
  $("fileForm").addEventListener("submit", saveNote);
  $("deleteNoteBtn").addEventListener("click", deleteNote);

  document.addEventListener("keydown", event => {
    if ($("viewLesson").hidden || $("playerArea").hidden || event.target.closest("input, textarea, select, dialog")) return;
    if (event.key === " ") { event.preventDefault(); player.play(); }
    else if (event.key === "ArrowRight") player.jump(player.index + 1);
    else if (event.key === "ArrowLeft") player.jump(player.index - 1);
  });
}

async function init() {
  bind();
  $("askInput").maxLength = LIMITS.question;
  try {
    await loadSubjects();
    notice("");
  } catch (error) {
    notice(`${error.message} Your notebook can't be loaded right now.`, "error");
  }
  route();
}

init();
