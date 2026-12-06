# 我的个人 Routine 助手

一个中文、移动端友好的个人例程网站，提供分步骤倒计时、子步骤打卡、语音提示，以及自定义步骤。

## 使用

在运行模式点击「开始执行」。可暂停、增加时间或提前进入下一步；倒计时结束后会自动开始下一步。打卡不会因计时刷新而消失，完成全部步骤后可以重新开始。切换至编辑模式会暂停当前例程；没有保存更改时，返回运行模式会继续保留当前进度。

在自定义步骤中编辑名称、分钟数和子步骤，然后点击「保存设置」。每个步骤支持 1–180 分钟，最多 30 个主步骤，每个主步骤最多 30 个子步骤。子步骤以换行、英文逗号或中文逗号分隔。保存设置会重置当前例程。删除全部步骤是允许的，可以随时添加步骤或恢复默认设置。

## 存储与隐私

自定义步骤使用 Netlify Database 与 Drizzle ORM 持久化，不使用 localStorage。网站通过服务器生成的随机 HttpOnly Cookie 区分浏览器，数据库仅存储对应标识的哈希值。无需创建账号，不同浏览器的设置不会共享；清除 Cookie、Cookie 到期或更换浏览器后，原设置无法恢复。此方式不提供账号登录或跨设备同步。

语音与振动依赖浏览器支持。页面关闭不会在后台继续执行例程；刷新页面会重新开始。后台标签页的提醒可能被浏览器延迟，返回页面后计时会根据截止时间校正。存储不可用时可运行默认例程，保存功能会被禁用并提供重试入口。

## 开发与部署

安装依赖：`npm install`。使用已安装的 Netlify CLI：`netlify dev --port 8889`。类型检查：`npm run typecheck`。

Netlify 发布目录为 `public`，函数目录为 `netlify/functions`。`db/schema.ts` 定义数据库结构，`netlify/database/migrations` 包含初始迁移，Netlify 在部署时自动应用。修改数据库结构后运行 `npx drizzle-kit generate --name <descriptive_name>` 生成新迁移。不需要前端构建命令。

---

# Aha Board — learning notebook (`/learn/`)

An AI tutor that explains your question **step by step on a whiteboard** (drawing each step while reading it out), and a notebook that **files every lesson** into subject folders and categories.

## How to use

1. **Create a subject first** (e.g. Physics, Japanese, Machine vision). Give it an icon, colour, a short description (helps the tutor pitch its answers) and optional starter categories.
2. Inside the subject, **ask the tutor**. Pick a level (beginner / intermediate / advanced).
3. Watch the lesson: the board is drawn step by step with voice narration. Pause, step back/forward, jump to any step, change speed, or turn the voice off. Keyboard: Space = play/pause, ← / → = previous/next step.
4. **File it**: the tutor suggests a category (reusing an existing one when it fits) and tags. Add your own notes in your own words and save. You can move notes between categories or subjects any time.
5. Each lesson comes with a study note, key points and a "check yourself" question. Ask a **follow-up** if something is still unclear.
6. Also: write plain notes without the tutor, search across all notes (titles, tags, your notes and lesson content), and **export a subject as Markdown** grouped by category.

## Setup

The tutor calls Claude (`claude-opus-5-5`) from `netlify/functions/tutor.mts`, with the server-side refusal fallback enabled. On Netlify, AI Gateway provides the API credentials automatically; otherwise set `ANTHROPIC_API_KEY` in the site's environment variables. Without credentials, the notebook still works and the tutor shows a "not configured" message.

Storage uses the same Netlify Database and anonymous browser cookie as the Routine app (tables `learn_subjects`, `learn_categories`, `learn_notes`; migration in `netlify/database/migrations`). Same limits apply: no login, no cross-device sync; clearing cookies loses access.

---

# Mind Board — psychology & mental health (`/psych/`)

A psychology edition of Aha Board, with its own folders (kept separate from Aha Board subjects) and a tutor tuned for psychology.

- **Ready-made fields**: one click creates folders with categories — Mental Health & Clinical, Therapy & Counselling, Coping & Wellbeing, Neurodiversity (ADHD / autism / AuDHD), Cognitive, Developmental, Social, Biological, Personality, Research Methods. You can also make your own folders.
- **Psychology-style lessons**: models drawn as diagrams (CBT cycle, maintenance loops, curves, brain sketches, study designs), plus key terms, key studies & theorists, real-life application, evidence & critique, and a gentle reflection question. Levels: curious learner / psychology student / professional.
- **Care for mental-health topics**: the tutor teaches and never diagnoses, uses non-stigmatising language, avoids medication advice and never invents studies. If a question suggests someone may be in crisis, a support panel with helplines is shown at the top of the lesson. Helplines (Malaysia, edit in `public/learn/psych-fields.mjs`) are always in the page footer.

The same code powers both pages (`<body data-mode="psych">`); subjects carry a `kind` column (`general` / `psych`).
