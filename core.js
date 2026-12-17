/* Grading and question selection. No page code in here. */
window.ExamCore = (function () {
  "use strict";
  const BLANK = "____";

  /* ---------- grading ---------- */

  function clean(s) {
    return String(s == null ? "" : s)
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[\u2018\u2019\u02bc`]/g, "'")
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .replace(/\s+/g, " ").trim();
  }
  function words(s) {
    return clean(s)
      .replace(/(\d)\s*(?:-|to)\s*(?=\$?\d)/g, "$1-")       // 30 to 45 -> 30-45
      .replace(/\b(percent|per cent)\b/g, "")
      .replace(/(\d),(?=\d{3})/g, "$1")
      .replace(/'s\b/g, "s")
      .replace(/(\d)-(?=\d|\$)/g, "$1~")                    // protect number ranges
      .replace(/[^a-z0-9.~]+/g, " ")
      .replace(/\.(?!\d)/g, "")
      .trim().split(" ").filter(Boolean);
  }
  function stem(w) {
    if (/\d/.test(w) || w.length < 4) return w;
    if (/ies$/.test(w)) return w.slice(0, -3) + "y";
    if (/(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (/[^s]s$/.test(w)) return w.slice(0, -1);
    return w;
  }
  const noArticle = ws => (ws.length > 1 && /^(the|a|an)$/.test(ws[0]) ? ws.slice(1) : ws);
  const key = ws => ws.map(stem).join("");                  // also makes "life cycle" = "lifecycle"

  /* Edit distance where swapping two neighbouring letters counts as one slip. */
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[a.length][b.length];
  }
  function opposite(a, b) {                                 // tangible / intangible is not a typo
    return ["in", "un", "non", "im", "dis", "not"].some(p => a === p + b || b === p + a);
  }

  /* Returns "correct", "close", "wrong" or "blank". */
  function gradeFill(q, input) {
    const typed = noArticle(words(input));
    if (!typed.length) return "blank";
    const [before, after] = q.q.split(BLANK).map(words);

    // Also accept the answer typed together with the words around the blank ("open rate").
    const forms = [typed];
    const eq = (x, y) => x.length === y.length && x.every((w, i) => stem(w) === stem(y[i]));
    for (let n = 0; n <= 3; n++)
      for (let m = 0; m <= 3; m++) {
        if (!(n || m) || n + m >= typed.length || n > before.length || m > after.length) continue;
        if (eq(typed.slice(0, n), before.slice(before.length - n)) && eq(typed.slice(typed.length - m), after.slice(0, m)))
          forms.push(typed.slice(n, typed.length - m));
      }
    const targets = [q.answer].concat(q.accept || []).map(t => key(noArticle(words(t))));
    const mine = forms.map(key);
    if (mine.some(f => targets.includes(f))) return "correct";

    const close = mine.some(f => targets.some(t => {
      if (/\d/.test(t) || t.length < 4 || opposite(f, t)) return false;
      return distance(f, t) <= (t.length >= 7 ? 2 : 1);
    }));
    return close ? "close" : "wrong";
  }

  /* a = saved answer: { value, override } */
  function grade(q, a) {
    if (!a || a.value == null || a.value === "") return "blank";
    if (q.type === "mcq") return a.value === q.answer ? "correct" : "wrong";
    return gradeFill(q, a.value);
  }
  const isRight = (q, a) => !!(a && a.override) || grade(q, a) === "correct";

  /* ---------- choosing questions ---------- */

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* Share `total` evenly between topics, as far as each topic has questions. */
  function quotas(topics, available, total) {
    const n = {}; topics.forEach(t => { n[t] = 0; });
    let left = Math.min(total, topics.reduce((s, t) => s + available(t), 0));
    while (left > 0) for (const t of shuffle(topics)) if (left > 0 && n[t] < available(t)) { n[t]++; left--; }
    return n;
  }

  const flat = s => words(s).map(stem).join(" ");
  const revealMemo = new Map();
  /* Does the text of question b contain the answer of fill-in a? */
  function reveals(a, b) {
    if (a.type !== "fill" || a === b) return false;
    const id = a.id + ">" + b.id;
    if (!revealMemo.has(id)) {
      const text = " " + flat(b.q + " " + b.answer) + " ";
      revealMemo.set(id, [a.answer].concat(a.accept || []).some(t => flat(t).length > 2 && text.includes(" " + flat(t) + " ")));
    }
    return revealMemo.get(id);
  }

  function pickTopic(pool, nM, nF, seen) {
    let best = null, bestCost = Infinity;
    const times = pool.map(q => seen[q.id] || 0), spread = 1 + Math.max(...times) - Math.min(...times);
    for (let trial = 0; trial < 250 && bestCost > 0; trial++) {
      const noise = 1 + spread * 2 * trial / 250;         // start with the least seen, then look wider
      const ranked = type => pool.filter(q => q.type === type)
        .map(q => ({ q, r: (seen[q.id] || 0) + Math.random() * noise })).sort((x, y) => x.r - y.r).map(x => x.q);
      const facts = new Set(), chosen = [];
      const take = (list, n) => {
        const later = [];
        for (const q of list) {
          if (!n) return;
          if (facts.has(q.fact)) { later.push(q); continue; }
          facts.add(q.fact); chosen.push(q); n--;
        }
        chosen.push(...later.slice(0, n));
      };
      const first = Math.random() < 0.5;
      if (first) { take(ranked("mcq"), nM); take(ranked("fill"), nF); } else { take(ranked("fill"), nF); take(ranked("mcq"), nM); }
      const low = { mcq: Infinity, fill: Infinity };
      pool.forEach(q => { low[q.type] = Math.min(low[q.type], seen[q.id] || 0); });
      let cost = 1000 * (chosen.length - facts.size);
      chosen.forEach(a => { cost += (seen[a.id] || 0) - low[a.type]; chosen.forEach(b => { if (reveals(a, b)) cost += 100; }); });
      if (cost < bestCost) { bestCost = cost; best = chosen; }
    }
    return best || [];
  }

  /* Returns questions in order: multiple choice first, then fill-ins. */
  function build(bank, topics, seen, perType) {
    const count = type => t => bank.questions.filter(q => q.topic === t && q.type === type).length;
    const qm = quotas(topics, count("mcq"), perType), qf = quotas(topics, count("fill"), perType);
    const all = topics.flatMap(t => pickTopic(bank.questions.filter(q => q.topic === t), qm[t], qf[t], seen));
    return shuffle(all.filter(q => q.type === "mcq")).concat(shuffle(all.filter(q => q.type === "fill")));
  }

  return { BLANK, gradeFill, grade, isRight, shuffle, build };
})();
