(function () {
  "use strict";
  const C = window.ExamCore, BANK = window.QUESTION_BANK, PER_TYPE = 30, GUARD_MS = 400;
  const $ = id => document.getElementById(id);
  const byId = new Map(BANK.questions.map(q => [q.id, q]));
  const topicName = id => (BANK.topics.find(t => t.id === id) || { name: id }).name;
  const root = document.documentElement;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- saved data ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem("ees." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("ees." + k, JSON.stringify(v)); } catch (e) { /* private mode: keep going without saving */ } }
  };
  const seen = store.get("seen", {});
  let picked = store.get("topics", null);
  /* S = { mode: "practice"|"exam", retry, status: "active"|"done", i,
           items: [{ id, opts: [texts] }],
           ans: { id: { draft, value, override, flag } } }
     draft = selected or typed, value = confirmed. Only value is ever graded. */
  let S = loadSession();

  function loadSession() {
    const s = store.get("session", null);
    if (!s || !Array.isArray(s.items)) return null;
    // Questions may have been edited since the session was saved.
    s.items = s.items.filter(it => {
      const q = byId.get(it.id);
      return q && (q.type === "fill" || (it.opts && it.opts.length === 4 && [q.answer, ...q.wrong].every(o => it.opts.includes(o))));
    });
    if (!s.items.length) return null;
    s.ans = s.ans || {};
    s.i = Math.min(s.i || 0, s.items.length - 1);
    return s;
  }
  const save = () => store.set("session", S);

  /* ---------- small helpers ---------- */
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sentence = q => esc(q.q).replace(C.BLANK, '<span class="blank"><span class="vh">blank</span></span>');
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

  function show(id) {
    for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== id;
    const page = document.querySelector("#" + id + " .page, #" + id + ".page");
    if (page) page.scrollTop = 0;
    if (id !== "quiz") input.blur();
    syncViewport();
  }

  function ask(title, text, buttons) {
    $("askTitle").textContent = title;
    $("askText").textContent = text;
    const box = $("askBtns"); box.textContent = "";
    buttons.forEach(([label, fn, primaryStyle]) => {
      const b = document.createElement("button");
      b.className = "btn" + (primaryStyle ? " primary" : ""); b.textContent = label;
      b.onclick = () => { $("askDlg").close(); if (fn) fn(); };
      box.append(b);
    });
    $("askDlg").showModal();
  }

  /* ---------- theme ---------- */
  const sysDark = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (root.dataset.theme ? root.dataset.theme === "dark" : sysDark.matches);
  function setTheme(t) {
    if (t === "system") delete root.dataset.theme; else root.dataset.theme = t;
    try { localStorage.setItem("ees.theme", t); } catch (e) { /* not saved */ }
    paintTheme();
  }
  function paintTheme() {
    const t = root.dataset.theme || "system";
    document.querySelectorAll('input[name="theme"]').forEach(r => { r.checked = r.value === t; });
    document.querySelector('meta[name="theme-color"]').content = isDark() ? "#070b14" : "#ffffff";
  }
  sysDark.addEventListener("change", paintTheme);
  $("themeSeg").addEventListener("change", e => setTheme(e.target.value));
  $("quizTheme").onclick = () => setTheme(isDark() ? "light" : "dark");

  /* ---------- home and practice setup ---------- */
  function home() {
    const m = BANK.questions.filter(q => q.type === "mcq").length;
    $("bankInfo").textContent = `${m} multiple-choice and ${BANK.questions.length - m} fill-in questions from your summary slides.`;
    const active = S && S.status === "active";
    $("resumeCard").hidden = !active;
    if (active) {
      const done = S.items.filter(it => hasValue(it.id)).length;
      $("resumeTitle").textContent = (S.retry ? "Mistakes" : S.mode === "exam" ? "Exam" : "Practice") + " in progress";
      $("resumeInfo").textContent = `${done} of ${S.items.length} answered`;
    }
    $("lastResults").hidden = !(S && S.status === "done");
    show("home");
  }
  $("resumeBtn").onclick = () => openQuiz();
  $("lastResults").onclick = () => showResults();

  function guardActive(next) {
    if (S && S.status === "active" && S.items.some(it => hasValue(it.id)))
      ask("Replace your current session?", "You have a session in progress. Starting a new one deletes its answers.",
        [["Keep it", null], ["Start new", next, true]]);
    else next();
  }
  $("goExam").onclick = () => guardActive(() => start("exam", BANK.topics.map(t => t.id)));
  $("goPractice").onclick = () => { drawTopics(); show("setup"); };
  $("setupBack").onclick = home;

  const countOf = (t, type) => BANK.questions.filter(q => q.topic === t && q.type === type).length;
  function drawTopics() {
    const on = new Set(picked || BANK.topics.map(t => t.id));
    $("topicList").innerHTML = BANK.topics.map(t =>
      `<label class="topic"><input type="checkbox" value="${t.id}" ${on.has(t.id) ? "checked" : ""}>
       <span class="box">${icon("check")}</span><span class="tname">${esc(t.name)}</span>
       <span class="muted">${countOf(t.id, "mcq") + countOf(t.id, "fill")}</span></label>`).join("");
    topicsChanged();
  }
  const chosenTopics = () => [...document.querySelectorAll("#topicList input:checked")].map(i => i.value);
  function topicsChanged() {
    const ts = chosenTopics(), sum = type => Math.min(PER_TYPE, ts.reduce((n, t) => n + countOf(t, type), 0));
    picked = ts.length ? ts : null; store.set("topics", picked);
    const n = sum("mcq") + sum("fill");
    $("setupStart").textContent = n ? `Start ${n} questions` : "Choose a topic";
    $("setupStart").setAttribute("aria-disabled", String(!n));
  }
  $("topicList").addEventListener("change", topicsChanged);
  const setAll = v => { document.querySelectorAll("#topicList input").forEach(i => { i.checked = v; }); topicsChanged(); };
  $("topicsAll").onclick = () => setAll(true);
  $("topicsNone").onclick = () => setAll(false);
  $("setupStart").onclick = () => { const ts = chosenTopics(); if (ts.length) guardActive(() => start("practice", ts)); };

  function start(mode, topics) { begin(mode, C.build(BANK, topics, seen, PER_TYPE), false); }
  function begin(mode, questions, retry) {
    S = {
      mode, retry, status: "active", i: 0, ans: {},
      items: questions.map(q => (q.type === "mcq" ? { id: q.id, opts: C.shuffle([q.answer, ...q.wrong]) } : { id: q.id }))
    };
    save(); openQuiz();
  }

  /* ---------- question screen ---------- */
  const input = $("fillInput");
  let guardUntil = 0;
  const item = () => S.items[S.i];
  const cur = () => byId.get(item().id);
  const A = id => S.ans[id] || (S.ans[id] = {});
  const hasValue = id => { const a = S.ans[id]; return !!(a && a.value); };
  const locked = () => S.mode === "practice" && hasValue(item().id);
  const isLast = () => S.i === S.items.length - 1;

  const optionsBox = $("options");
  for (let i = 0; i < 4; i++) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "opt"; b.setAttribute("role", "radio");
    b.innerHTML = `<span class="num" aria-hidden="true">${i + 1}</span><span class="otext"></span><span class="mark"></span>`;
    b.onclick = () => choose(i);
    optionsBox.append(b);
  }
  const optBtns = [...optionsBox.children];

  function openQuiz() { $("quiz").dataset.mode = S.mode; show("quiz"); drawQuestion(); }

  function drawQuestion() {
    const q = cur(), a = A(q.id), fill = q.type === "fill";
    $("quiz").dataset.type = q.type;
    $("qtext").innerHTML = fill ? sentence(q) : esc(q.q);
    $("qarea").scrollTop = 0;
    if (fill) {
      input.value = a.draft != null ? a.draft : a.value || "";
      if (finePointer) input.focus({ preventScroll: true });
    } else {
      if (document.activeElement === input) input.blur();
      optBtns.forEach((b, i) => { b.querySelector(".otext").textContent = item().opts[i]; });
    }
    $("qCount").textContent = `${S.i + 1} / ${S.items.length}`;
    $("qKind").textContent = (S.retry ? "Mistakes: " : "") + (fill ? "fill in the blank" : "multiple choice");
    $("progress").firstElementChild.style.transform = `scaleX(${(S.i + 1) / S.items.length})`;
    drawState();
    $("qarea").tabIndex = $("qarea").scrollHeight > $("qarea").clientHeight + 1 ? 0 : -1;
  }

  /* Everything that can change while the same question stays on screen. */
  function drawState() {
    const q = cur(), a = A(q.id), lock = locked(), pending = isPending(a);
    const chosen = a.draft != null ? a.draft : a.value;

    if (q.type === "mcq") optBtns.forEach((b, i) => {
      const text = item().opts[i], sel = chosen === text;
      const right = lock && text === q.answer, wrong = lock && sel && !right;
      b.setAttribute("aria-checked", String(sel));
      b.setAttribute("aria-disabled", String(lock));
      b.classList.toggle("right", right);
      b.classList.toggle("wrong", wrong);
      b.querySelector(".mark").innerHTML = right ? icon("check") + '<span class="vh">Correct answer</span>'
        : wrong ? icon("cross") + '<span class="vh">Your answer, incorrect</span>' : "";
    });
    const g = lock ? C.grade(q, a) : "", ok = lock && C.isRight(q, a);
    input.setAttribute("aria-readonly", String(lock));
    $("fillbox").dataset.state = !lock ? "" : ok ? "right" : "wrong";

    let html = "";
    if (lock) {
      const head = ok ? ["check", a.override ? "Marked as correct" : "Correct"]
        : g === "close" ? ["close", "Close, check the spelling"] : ["cross", "Incorrect"];
      const ans = q.type === "fill" && g !== "correct" ? `Answer: <b>${esc(q.answer)}</b>. ` : "";
      html = `<p class="fbhead ${ok ? "ok" : "no"}">${icon(head[0])}<span>${head[1]}</span></p>
        <p>${ans}${esc(q.why)} <span class="src">${esc(q.src)}</span></p>`;
    } else if (S.mode === "exam") {
      html = pending ? "<p>Not confirmed yet. Press Confirm to save.</p>"
        : a.value ? `<p class="saved">${icon("check")}<span>Answer saved. You can still change it.</span></p>` : "";
    }
    $("fbText").innerHTML = html;
    $("feedback").scrollTop = 0;
    const ov = $("overrideBtn");
    ov.hidden = !(lock && q.type === "fill" && g !== "correct");
    ov.textContent = a.override ? "Undo" : "I was right";

    const p = $("primaryBtn");
    let label = "Confirm", enabled = pending;
    if (lock || (!pending && a.value)) {
      enabled = true;
      label = isLast() ? (S.mode === "exam" ? "Review and submit" : "See results") : "Next";
    } else if (pending && !a.draft.trim()) label = "Clear answer";
    p.textContent = label;
    p.setAttribute("aria-disabled", String(!enabled));
    $("flagBtn").setAttribute("aria-pressed", String(!!a.flag));
    $("prevBtn").setAttribute("aria-disabled", String(S.i === 0));
  }

  /* Something is selected or typed that differs from the confirmed answer. */
  function isPending(a) {
    if (a.draft == null) return false;
    return a.draft.trim() !== (a.value || "");
  }

  function choose(i) {
    if (locked() || cur().type !== "mcq") return;
    A(item().id).draft = item().opts[i];
    save(); drawState();
  }

  function primary() {
    const now = performance.now();
    if (now < guardUntil) return;                 // double tap or double Enter
    const a = A(item().id);
    if (isPending(a) && !locked()) {
      guardUntil = now + GUARD_MS;
      a.value = a.draft.trim(); delete a.draft;
      if (S.mode === "practice") markSeen(item().id);
      save(); drawState();
    } else if (a.value) {
      guardUntil = now + GUARD_MS;
      if (!isLast()) go(S.i + 1);
      else if (S.mode === "exam") openGrid();
      else finish();
    }
  }
  function go(i) {
    if (i < 0 || i >= S.items.length) return;
    S.i = i; save(); drawQuestion();
  }
  function markSeen(id) { seen[id] = (seen[id] || 0) + 1; store.set("seen", seen); }

  /* Tapping a button must not close the phone keyboard, or the layout would jump. */
  ["primaryBtn", "overrideBtn", "prevBtn", "nextBtn", "flagBtn"].forEach(id =>
    $(id).addEventListener("mousedown", e => e.preventDefault()));
  $("primaryBtn").onclick = primary;
  $("prevBtn").onclick = () => go(S.i - 1);
  $("nextBtn").onclick = () => (isLast() ? openGrid() : go(S.i + 1));
  $("flagBtn").onclick = () => { const a = A(item().id); a.flag = !a.flag; save(); drawState(); };
  $("overrideBtn").onclick = () => { const a = A(item().id); a.override = !a.override; save(); drawState(); };

  input.addEventListener("beforeinput", e => { if (locked()) e.preventDefault(); });
  input.addEventListener("input", () => {
    const a = A(item().id);
    if (locked()) { input.value = a.value; return; }
    a.draft = input.value; save(); drawState();
  });

  document.addEventListener("keydown", e => {
    if ($("quiz").hidden || document.querySelector("dialog[open]") || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, inside = s => !!(t.closest && t.closest(s));
    const otherButton = inside("button") && !inside("#options") && t.id !== "primaryBtn";
    if (e.key === "Enter" && !otherButton) {
      e.preventDefault();
      if (!e.repeat) primary();
    } else if (t !== input && cur().type === "mcq") {
      if (/^[1-4]$/.test(e.key)) { e.preventDefault(); choose(+e.key - 1); }
      else if (/^Arrow(Up|Down)$/.test(e.key) && inside("#options")) {
        e.preventDefault();
        const n = (optBtns.indexOf(t.closest(".opt")) + (e.key === "ArrowDown" ? 1 : 3)) % 4;
        optBtns[n].focus(); choose(n);
      }
    }
  });

  $("exitBtn").onclick = () => {
    const btns = [["Continue", null, true], ["Save and go home", home]];
    const canFinish = S.mode === "practice" && S.items.some(it => hasValue(it.id));
    if (canFinish) btns.splice(1, 0, ["Finish now", finish]);
    ask("Leave this session?", canFinish
      ? "Your progress is saved. You can resume later, or finish now and see results for the questions you answered."
      : "Your progress is saved and you can resume later.", btns);
  };

  /* ---------- all-questions panel (exam) ---------- */
  function openGrid() {
    const n = { open: 0, pending: 0, done: 0, flag: 0 };
    const cell = (it, i) => {
      const a = S.ans[it.id] || {}, st = isPending(a) ? "pending" : a.value ? "done" : "open";
      n[st]++; if (a.flag) n.flag++;
      const words = { pending: "selected but not confirmed", done: "answered", open: "unanswered" }[st] + (a.flag ? ", flagged" : "");
      return `<button class="cell ${st}${i === S.i ? " here" : ""}" data-i="${i}" aria-label="Question ${i + 1}, ${words}">
        <span>${i + 1}</span><i>${st === "done" ? icon("check") : st === "pending" ? "?" : ""}</i>${a.flag ? `<em>${icon("flag")}</em>` : ""}</button>`;
    };
    const part = (type, title) => {
      const cells = S.items.map((it, i) => (byId.get(it.id).type === type ? cell(it, i) : "")).join("");
      return cells && `<h3>${title}</h3><div class="cells">${cells}</div>`;
    };
    $("gridBody").innerHTML = part("mcq", "Multiple choice") + part("fill", "Fill in the blank") +
      `<ul class="legend"><li><span class="cell done">${icon("check")}</span>Answered</li><li><span class="cell pending">?</span>Not confirmed</li>
       <li><span class="cell open"></span>Unanswered</li><li><span class="cell open flagged">${icon("flag")}</span>Flagged</li></ul>`;
    const bits = [];
    if (n.open) bits.push(`${n.open} unanswered`);
    if (n.pending) bits.push(`${n.pending} not confirmed`);
    if (n.flag) bits.push(`${n.flag} flagged`);
    $("gridInfo").textContent = bits.length ? bits.join(", ") : "All questions answered.";
    $("gridDlg").dataset.missing = n.open;
    $("gridDlg").dataset.pending = n.pending;
    input.blur();
    if (!$("gridDlg").open) $("gridDlg").showModal();
    $("gridBody").scrollTop = 0;
  }
  $("gridBtn").onclick = openGrid;
  $("gridClose").onclick = () => $("gridDlg").close();
  $("gridBody").onclick = e => { const c = e.target.closest("button.cell"); if (c) { $("gridDlg").close(); go(+c.dataset.i); } };
  $("submitBtn").onclick = () => {
    if (performance.now() < guardUntil) return;
    const miss = +$("gridDlg").dataset.missing, pend = +$("gridDlg").dataset.pending, notes = [];
    if (miss) notes.push(`${plural(miss, "question")} unanswered.`);
    if (pend) notes.push(`${plural(pend, "answer")} not confirmed: the selection or change won't count.`);
    notes.push("You can't change answers after submitting.");
    $("gridDlg").close();
    ask("Submit the exam?", notes.join(" "), [["Go back", openGrid], ["Submit", finish, true]]);
  };

  /* ---------- results ---------- */
  function finish() {
    if (S.mode === "exam") S.items.forEach(it => markSeen(it.id));
    S.status = "done"; save(); showResults();
  }
  function scored() {                                  // practice: only what was answered; exam: everything
    return S.items.filter(it => S.mode === "exam" || hasValue(it.id)).map(it => ({ q: byId.get(it.id), a: S.ans[it.id] || {} }));
  }
  function showResults() { drawResults(); show("results"); }

  function drawResults() {
    const rows = scored(), ok = r => C.isRight(r.q, r.a), right = rows.filter(ok).length;
    const pct = (n, d) => (d ? Math.round(100 * n / d) : 0);
    const line = (name, list) => {
      const n = list.filter(ok).length;
      return list.length ? `<li><span>${esc(name)}</span><span class="track"><i style="width:${pct(n, list.length)}%"></i></span><b>${n} / ${list.length}</b></li>` : "";
    };
    const wrong = rows.filter(r => !ok(r)), fixed = rows.filter(r => r.a.override);
    const skipped = S.items.length - rows.length;
    const review = r => {
      const g = C.grade(r.q, r.a);
      const state = r.a.override ? ["check", "Marked as correct"]
        : { wrong: ["cross", "Incorrect"], close: ["close", "Close, check the spelling"], blank: ["cross", "Unanswered"] }[g];
      const text = r.q.type === "fill" ? sentence(r.q) : esc(r.q.q);
      return `<article class="rev"><p class="fbhead ${r.a.override ? "ok" : "no"}">${icon(state[0])}<span>${state[1]}</span></p>
        <h3>${text}</h3>
        <dl>${g === "blank" ? "" : `<dt>Your answer</dt><dd>${esc(r.a.value)}</dd>`}<dt>Correct answer</dt><dd><b>${esc(r.q.answer)}</b></dd></dl>
        <p>${esc(r.q.why)}</p><p class="muted">${esc(topicName(r.q.topic))} · ${esc(r.q.src)}</p>
        ${r.q.type === "fill" && g !== "blank" ? `<button class="btn small" data-ov="${r.q.id}">${r.a.override ? "Undo" : "I was right"}</button>` : ""}</article>`;
    };
    $("resBody").innerHTML = `<h1>${S.retry ? "Mistakes retried" : S.mode === "exam" ? "Exam results" : "Practice results"}</h1>
      <p class="score"><b>${pct(right, rows.length)}%</b><span>${right} of ${rows.length} correct${skipped ? `<br>${skipped} not reached, not counted` : ""}</span></p>
      <h2>By section</h2><ul class="bars">${line("Multiple choice", rows.filter(r => r.q.type === "mcq"))}${line("Fill in the blank", rows.filter(r => r.q.type === "fill"))}</ul>
      <h2>By topic</h2><ul class="bars">${BANK.topics.map(t => line(t.name, rows.filter(r => r.q.topic === t.id))).join("")}</ul>
      <h2>${wrong.length ? plural(wrong.length, "mistake") : "No mistakes"}</h2>
      ${wrong.map(review).join("")}${fixed.length ? `<h2>Marked as correct by you</h2>${fixed.map(review).join("")}` : ""}`;
    $("resRetry").textContent = wrong.length ? "Retry only my mistakes" : "New practice";
  }
  $("resBody").onclick = e => {
    const b = e.target.closest("[data-ov]"); if (!b) return;
    const a = A(b.dataset.ov); a.override = !a.override; save();
    const y = $("resPage").scrollTop; drawResults(); $("resPage").scrollTop = y;
  };
  $("resHome").onclick = home;
  $("resRetry").onclick = () => {
    const wrong = scored().filter(r => !C.isRight(r.q, r.a)).map(r => r.q);
    if (!wrong.length) { drawTopics(); show("setup"); return; }
    begin("practice", ["mcq", "fill"].flatMap(t => C.shuffle(wrong.filter(q => q.type === t))), true);
  };

  /* ---------- phone keyboard ----------
     The app is a fixed box. While the keyboard is open, shrink the box to the part
     of the screen that is really visible, and follow it if the browser pans. */
  function syncViewport() {
    const vv = window.visualViewport;
    if (!vv || vv.scale > 1.05) return;
    const open = document.activeElement === input && window.innerHeight - vv.height > 100;
    root.classList.toggle("kb", open);
    if (open) {
      root.style.setProperty("--app-h", vv.height + "px");
      root.style.setProperty("--app-y", vv.offsetTop + "px");
    } else {
      root.style.removeProperty("--app-h"); root.style.removeProperty("--app-y");
      if (window.scrollY) window.scrollTo(0, 0);
    }
  }
  if (window.visualViewport) {
    visualViewport.addEventListener("resize", syncViewport);
    visualViewport.addEventListener("scroll", syncViewport);
  }
  input.addEventListener("focus", syncViewport);
  input.addEventListener("blur", syncViewport);

  if ("serviceWorker" in navigator && /^http/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(() => {});

  paintTheme();
  if (S && S.status === "active") openQuiz(); else home();
})();
