import { defaultSteps, validateSteps, formatTime } from "./routine.mjs";

const element = id => document.getElementById(id);
let steps = structuredClone(defaultSteps);
let draft = [];
let currentStepIdx = 0;
let timeLeft = steps[0].minutes * 60;
let deadline = 0;
let timerId = null;
let isRunning = false;
let started = false;
let completed = false;
let checked = new Set();
let mode = "run";
let soundEnabled = true;
let loading = true;
let storageReady = false;
let saving = false;
let dirty = false;

function speak(text) {
  if (!soundEnabled || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const message = new SpeechSynthesisUtterance(text);
    message.lang = "zh-CN";
    window.speechSynthesis.speak(message);
  } catch {}
}

function stopTimer() {
  if (isRunning) timeLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  clearInterval(timerId);
  timerId = null;
  isRunning = false;
}

function resetSession() {
  stopTimer();
  currentStepIdx = 0;
  timeLeft = (steps[0]?.minutes ?? 0) * 60;
  checked = new Set();
  completed = false;
  started = false;
}

function updateTimer() {
  element("timerDisplay").textContent = formatTime(timeLeft);
}

function updateChecks() {
  const current = steps[currentStepIdx];
  element("checkCount").textContent = completed || !current ? "—" : `${checked.size} / ${current.substeps.length}`;
}

function renderControls() {
  const hasSteps = steps.length > 0;
  element("mainBtn").disabled = loading || (!hasSteps && !completed);
  element("mainBtn").textContent = completed ? "↻ 再来一次" : isRunning ? "Ⅱ 暂停" : started ? "▷ 继续执行" : "▷ 开始执行";
  element("mainBtn").classList.toggle("running", isRunning);
  element("mainBtn").classList.toggle("paused", started && !isRunning && !completed);
  element("runStatus").textContent = completed ? "已完成" : !hasSteps ? "暂无步骤" : isRunning ? "进行中" : started ? "已暂停" : "准备开始";
  for (const id of ["addOne", "addFive", "nextBtn"]) element(id).disabled = loading || completed || !hasSteps;
  element("nextBtn").textContent = currentStepIdx === steps.length - 1 ? "完成 →" : "下一步 →";
  element("saveBtn").disabled = saving || !storageReady;
  element("addStep").disabled = saving || draft.length >= 30;
  element("resetDefaults").disabled = saving;
}

function renderRunView() {
  const current = steps[currentStepIdx];
  element("stepProgress").textContent = completed ? `${steps.length} / ${steps.length} 步骤已完成` : current ? `步骤 ${currentStepIdx + 1} / ${steps.length}` : "步骤 0 / 0";
  element("stepTitle").textContent = completed ? "今日例程，全部完成！" : current ? current.title : "还没有步骤";
  element("timerCaption").textContent = completed ? "做得很好，带着好心情出发吧" : current ? "留一点时间，给自己" : "在自定义步骤中添加你的第一步";
  element("viewRun").classList.toggle("completion", completed);
  element("summaryText").textContent = `${steps.length} 个步骤 · ${steps.reduce((sum, step) => sum + step.minutes, 0)} 分钟`;
  const track = element("stepTrack");
  track.replaceChildren();
  steps.forEach((step, index) => {
    const segment = document.createElement("span");
    segment.className = `track-part${completed || index < currentStepIdx ? " done" : index === currentStepIdx ? " current" : ""}`;
    segment.title = step.title;
    track.append(segment);
  });
  const container = element("substepsContainer");
  container.replaceChildren();
  if (!completed && current) {
    current.substeps.forEach((substep, index) => {
      const label = document.createElement("label");
      label.className = `substep-item${checked.has(index) ? " done" : ""}`;
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = checked.has(index);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) checked.add(index);
        else checked.delete(index);
        label.classList.toggle("done", checkbox.checked);
        updateChecks();
      });
      const text = document.createElement("span");
      text.textContent = substep;
      label.append(checkbox, text);
      container.append(label);
    });
  }
  if (!container.children.length) {
    const note = document.createElement("p");
    note.className = "empty-note";
    note.textContent = completed ? "每一小步，都让今天更从容。" : current ? "这一步没有子步骤，按自己的节奏进行。" : "切换到「自定义步骤」，开始安排你的日常。";
    container.append(note);
  }
  updateTimer();
  updateChecks();
  renderControls();
}

function tick() {
  if (!isRunning) return;
  timeLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  updateTimer();
  if (timeLeft === 0) {
    try { navigator.vibrate?.([300, 200, 300]); } catch {}
    nextStep();
  }
}

function startTimer() {
  if (!steps.length || completed || loading) return;
  deadline = Date.now() + timeLeft * 1000;
  isRunning = true;
  started = true;
  speak(`开始进行：${steps[currentStepIdx].title}`);
  timerId = setInterval(tick, 250);
  renderControls();
  tick();
}

function toggleTimer() {
  if (completed) {
    resetSession();
    renderRunView();
    startTimer();
  } else if (isRunning) {
    stopTimer();
    renderControls();
    updateTimer();
  } else startTimer();
}

function addTime(seconds) {
  if (completed || !steps.length || loading) return;
  if (isRunning) {
    deadline += seconds * 1000;
    tick();
  } else {
    timeLeft += seconds;
    updateTimer();
  }
}

function nextStep() {
  if (completed || !steps.length || loading) return;
  stopTimer();
  checked = new Set();
  if (currentStepIdx < steps.length - 1) {
    currentStepIdx += 1;
    timeLeft = steps[currentStepIdx].minutes * 60;
    started = false;
    renderRunView();
    startTimer();
  } else {
    completed = true;
    timeLeft = 0;
    renderRunView();
    speak("太棒了，今日例程全部完成！");
  }
}

function markDirty() {
  dirty = true;
  element("saveStatus").classList.remove("error");
  element("saveStatus").textContent = "有未保存的更改，完成后请点击「保存设置」。";
}

function makeField(index, title, type, value, onInput) {
  const group = document.createElement("div");
  group.className = "form-group";
  const label = document.createElement("label");
  const input = document.createElement(type === "textarea" ? "textarea" : "input");
  input.id = `step-${index}-${type}`;
  label.htmlFor = input.id;
  label.textContent = title;
  if (type !== "textarea") input.type = type;
  if (type === "number") {
    input.min = "1";
    input.max = "180";
    input.step = "1";
    input.required = true;
  } else input.maxLength = type === "text" ? 120 : 12000;
  input.value = value;
  input.addEventListener("input", () => { onInput(input.value); markDirty(); });
  group.append(label, input);
  return group;
}

function renderEditView() {
  const container = element("editList");
  container.replaceChildren();
  if (!draft.length) {
    const note = document.createElement("p");
    note.className = "empty-note";
    note.textContent = "从一个小步骤开始，建立属于你的例程。";
    container.append(note);
  }
  draft.forEach((step, index) => {
    const card = document.createElement("div");
    card.className = "card step-edit-card";
    const head = document.createElement("div");
    head.className = "edit-card-head";
    const title = document.createElement("h3");
    title.textContent = `主步骤 ${String(index + 1).padStart(2, "0")}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn-danger";
    remove.textContent = "删除";
    remove.setAttribute("aria-label", `删除主步骤 ${index + 1}`);
    remove.addEventListener("click", () => {
      if (!window.confirm(`确定删除「${step.title || "此步骤"}」吗？`)) return;
      draft.splice(index, 1);
      markDirty();
      renderEditView();
    });
    head.append(title, remove);
    card.append(head,
      makeField(index, "步骤名称", "text", step.title, value => { step.title = value; }),
      makeField(index, "所需时长（1–180 分钟）", "number", step.minutes, value => { step.minutes = Number(value); }),
      makeField(index, "子步骤（用逗号或换行隔开，最多 30 项）", "textarea", step.substeps.join("\n"), value => {
        step.substeps = value.split(/[\n,，]/).map(item => item.trim()).filter(Boolean);
      }),
    );
    container.append(card);
  });
  renderControls();
}

function showMode(nextMode) {
  if (mode === nextMode || saving) return;
  if (nextMode === "run" && dirty && !window.confirm("更改尚未保存，确定放弃更改并返回运行模式吗？")) return;
  stopTimer();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  mode = nextMode;
  element("viewRun").hidden = mode !== "run";
  element("viewEdit").hidden = mode !== "edit";
  for (const [id, tabMode] of [["tabRun", "run"], ["tabEdit", "edit"]]) {
    element(id).classList.toggle("active", mode === tabMode);
    element(id).setAttribute("aria-pressed", String(mode === tabMode));
  }
  dirty = false;
  if (mode === "edit") {
    draft = structuredClone(steps);
    element("saveStatus").textContent = "";
    renderEditView();
  } else renderRunView();
}

async function loadSettings() {
  loading = true;
  element("retryLoad").hidden = true;
  element("storageNotice").classList.remove("error");
  element("storageText").textContent = "正在读取你的设置…";
  renderControls();
  try {
    const response = await fetch("/api/routine", { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("load");
    const data = await response.json();
    if (!validateSteps(data.steps)) throw new Error("invalid");
    steps = data.steps;
    storageReady = true;
    resetSession();
    element("storageText").textContent = "设置已同步 · 此浏览器专属";
    if (mode === "edit" && !dirty) {
      draft = structuredClone(steps);
      renderEditView();
    }
  } catch {
    storageReady = false;
    element("storageNotice").classList.add("error");
    element("storageText").textContent = "设置暂未连接。可使用默认例程；保存功能需连接后使用。";
    element("retryLoad").hidden = false;
  } finally {
    loading = false;
    renderRunView();
  }
}

async function saveSettings() {
  if (saving || !storageReady) return;
  const normalized = draft.map(step => ({ ...step, title: step.title.trim() }));
  const status = element("saveStatus");
  if (!validateSteps(normalized)) {
    status.classList.add("error");
    status.textContent = "请检查：名称不能为空且不超过 120 字；时长为 1–180 的整数；子步骤最多 30 项，每项不超过 200 字。";
    return;
  }
  saving = true;
  status.classList.remove("error");
  status.textContent = "正在保存…";
  element("editList").inert = true;
  renderControls();
  try {
    const response = await fetch("/api/routine", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ steps: normalized }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "保存失败，请稍后重试。");
    if (!validateSteps(data.steps)) throw new Error("服务器返回的设置无效，请重试。");
    steps = data.steps;
    draft = structuredClone(steps);
    resetSession();
    dirty = false;
    status.textContent = "设置已保存。返回运行模式，开始新的例程。";
    renderEditView();
    renderRunView();
  } catch (error) {
    status.classList.add("error");
    status.textContent = error.name === "TimeoutError" || error instanceof TypeError ? "保存未确认，编辑内容仍在。请检查网络并重试。" : error.message;
  } finally {
    saving = false;
    element("editList").inert = false;
    renderControls();
  }
}

element("tabRun").addEventListener("click", () => showMode("run"));
element("tabEdit").addEventListener("click", () => showMode("edit"));
element("mainBtn").addEventListener("click", toggleTimer);
element("addOne").addEventListener("click", () => addTime(60));
element("addFive").addEventListener("click", () => addTime(300));
element("nextBtn").addEventListener("click", nextStep);
element("saveBtn").addEventListener("click", saveSettings);
element("retryLoad").addEventListener("click", () => {
  if (isRunning || started) {
    if (!window.confirm("重新加载设置会重置当前例程，确定继续吗？")) return;
    stopTimer();
  }
  loadSettings();
});
element("addStep").addEventListener("click", () => {
  if (draft.length >= 30 || saving) return;
  draft.push({ title: "新主步骤", minutes: 10, substeps: ["微步骤 1", "微步骤 2"] });
  markDirty();
  renderEditView();
  element(`step-${draft.length - 1}-text`).focus();
});
element("resetDefaults").addEventListener("click", () => {
  if (saving || !window.confirm("确定恢复默认设置吗？保存后将替换你的自定义步骤。")) return;
  draft = structuredClone(defaultSteps);
  markDirty();
  renderEditView();
});
element("soundBtn").addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  element("soundBtn").textContent = `语音 · ${soundEnabled ? "开" : "关"}`;
  element("soundBtn").setAttribute("aria-pressed", String(soundEnabled));
  element("soundBtn").setAttribute("aria-label", soundEnabled ? "关闭语音提醒" : "开启语音提醒");
  if (!soundEnabled && "speechSynthesis" in window) window.speechSynthesis.cancel();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
window.addEventListener("beforeunload", event => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = "";
});
renderRunView();
loadSettings();
