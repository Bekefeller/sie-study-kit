/*
 * SIE Study Kit: a static, no-build study app for GitHub Pages.
 * Code: MIT License. Content: CC BY 4.0. Not affiliated with FINRA.
 */
(() => {
  'use strict';

  const STORE_KEY = 'siekit:v1';
  const SECONDS_PER_QUESTION = 84; // the real exam's pace: 105 minutes for 75 questions
  const DAY_MS = 24 * 60 * 60 * 1000;
  const REVIEW_DAYS = { 2: 1, 3: 3, 4: 7, 5: 14 }; // Leitner boxes: 1 = due now, 6 = mastered
  const CARD_DAYS = { 2: 1, 3: 3, 4: 7, 5: 14, 6: 30 };
  const LETTERS = ['A', 'B', 'C', 'D'];

  const app = document.getElementById('app');
  let DATA = null;
  let STATE = loadState();
  let session = null;
  let timer = null;

  /* ---------- small helpers ---------- */

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const fmtTime = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
  };
  const hashStr = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  };
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };

  function loadState() {
    const empty = { q: {}, cards: {}, mocks: [] };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return empty;
      const s = JSON.parse(raw);
      return { q: s.q || {}, cards: s.cards || {}, mocks: Array.isArray(s.mocks) ? s.mocks : [] };
    } catch (e) {
      return empty;
    }
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(STATE)); } catch (e) { /* storage unavailable */ }
  }

  async function fetchText(path) {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(path + ' returned HTTP ' + res.status);
    return res.text();
  }
  async function fetchJSON(path) {
    return JSON.parse(await fetchText(path));
  }

  /* ---------- data ---------- */

  async function loadData() {
    const manifest = await fetchJSON('content/manifest.json');
    const v = '?v=' + encodeURIComponent(manifest.version || '');
    const files = await Promise.all(manifest.questionFiles.map((p) => fetchJSON(p + v)));
    const questions = [];
    files.forEach((f) => f.questions.forEach((q) => questions.push(Object.assign({ section: f.section }, q))));
    const cardTexts = await Promise.all(manifest.flashcardFiles.map((p) => fetchText(p + v)));
    const cards = [];
    cardTexts.forEach((t) => parseCards(t).forEach((c) => cards.push(c)));
    const topics = {};
    manifest.sections.forEach((s) => s.topics.forEach((t) => { topics[t.id] = Object.assign({ section: s.id }, t); }));
    const byId = {};
    questions.forEach((q) => { byId[q.id] = q; });
    return { manifest, sections: manifest.sections, topics, questions, byId, cards, v };
  }

  // Anki-style text: front<TAB>back<TAB>tags, lines starting with # are headers.
  function parseCards(text) {
    const out = [];
    text.split(/\r?\n/).forEach((line) => {
      if (!line.trim() || line.startsWith('#')) return;
      const [front, back, tags] = line.split('\t');
      if (!front || !back) return;
      const tag = (tags || '').split(/\s+/).find((t) => /::\d+\.\d+$/.test(t));
      const topic = tag ? tag.split('::').pop() : null;
      out.push({ id: hashStr(front), front, back, topic, section: topic ? Number(topic.split('.')[0]) : null });
    });
    return out;
  }

  /* ---------- progress records ---------- */

  function recordAnswer(id, correct, fromReview) {
    const r = STATE.q[id] || { a: 0, c: 0, box: 0, due: null, last: 0 };
    r.a += 1;
    if (correct) r.c += 1;
    r.last = Date.now();
    if (!correct) {
      r.box = 1;
      r.due = Date.now();
    } else if (fromReview && r.box >= 1 && r.box <= 5) {
      r.box += 1;
      r.due = r.box >= 6 ? null : Date.now() + REVIEW_DAYS[r.box] * DAY_MS;
    }
    STATE.q[id] = r;
    saveState();
    updateDueBadge();
  }

  function isDue(id, now) {
    const r = STATE.q[id];
    return !!(r && r.box >= 1 && r.box <= 5 && r.due !== null && r.due <= now);
  }
  function dueIds() {
    const now = Date.now();
    return DATA.questions.filter((q) => isDue(q.id, now)).map((q) => q.id);
  }
  function updateDueBadge() {
    const el = document.getElementById('due-badge');
    if (!el || !DATA) return;
    const n = dueIds().length;
    el.textContent = n;
    el.hidden = n === 0;
  }

  /* ---------- tiny Markdown renderer (the subset the lessons use) ---------- */

  function inline(s) {
    return s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }

  function renderMarkdown(md) {
    const lines = md.replace(/\r\n?/g, '\n').split('\n');
    const isSep = (l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l);
    const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => inline(esc(c.trim())));
    const blockStart = /^(#{1,4}\s|>|\s*[-*]\s+|\s*\d+\.\s+|\s*\|)/;
    let html = '';
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (!line.trim()) { i++; continue; }
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const n = m[1].length;
        html += `<h${n}>${inline(esc(m[2]))}</h${n}>`;
        i++;
        continue;
      }
      if (/^>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        html += `<blockquote>${inline(esc(buf.join(' ')))}</blockquote>`;
        continue;
      }
      if (line.trim().startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
        const head = cells(line);
        i += 2;
        let body = '';
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          body += '<tr>' + cells(lines[i++]).map((c) => `<td>${c}</td>`).join('') + '</tr>';
        }
        html += `<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
        continue;
      }
      const listStart = line.match(/^(\d+)\.\s+/) || line.match(/^[-*]\s+/);
      if (listStart) {
        // One level of nesting: lines indented 2+ spaces with "- " become sub-bullets of the item above.
        const ordered = /^\d/.test(line);
        const itemRe = ordered ? /^\d+\.\s+(.*)$/ : /^[-*]\s+(.*)$/;
        const start = ordered ? Number(listStart[1]) : 1;
        let items = '';
        let m2;
        while (i < lines.length && (m2 = lines[i].match(itemRe))) {
          i++;
          let sub = '';
          while (i < lines.length && /^\s{2,}[-*]\s+/.test(lines[i])) sub += `<li>${inline(esc(lines[i++].replace(/^\s+[-*]\s+/, '')))}</li>`;
          items += `<li>${inline(esc(m2[1]))}${sub ? `<ul>${sub}</ul>` : ''}</li>`;
        }
        html += ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>${items}</ol>` : `<ul>${items}</ul>`;
        continue;
      }
      const buf = [line.trim()];
      i++;
      while (i < lines.length && lines[i].trim() && !blockStart.test(lines[i])) buf.push(lines[i++].trim());
      html += `<p>${inline(esc(buf.join(' ')))}</p>`;
    }
    return html;
  }

  /* ---------- routing ---------- */

  const views = {
    '': viewHome,
    lessons: viewLessons,
    lesson: viewLesson,
    practice: viewPractice,
    mock: viewMock,
    review: viewReview,
    flashcards: viewFlashcards,
    progress: viewProgress,
  };

  function route() {
    if (!DATA) return;
    stopTimer();
    document.removeEventListener('keydown', onKey);
    session = null;
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const name = parts[0] || '';
    (views[name] || viewNotFound)(parts.slice(1));
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#/' + name));
    window.scrollTo(0, 0);
  }

  let currentHash = location.hash;
  let ignoreHash = false;
  window.addEventListener('hashchange', () => {
    if (ignoreHash) {
      ignoreHash = false;
      currentHash = location.hash;
      return;
    }
    if (session && session.mode === 'mock' && !session.done && !confirm('Leave this mock exam? Your answers will be lost.')) {
      ignoreHash = true;
      location.hash = currentHash;
      return;
    }
    currentHash = location.hash;
    route();
  });
  window.addEventListener('beforeunload', (e) => {
    if (session && session.mode === 'mock' && !session.done) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  /* ---------- home ---------- */

  function viewHome() {
    const m = DATA.manifest;
    const ex = m.exam;
    const seen = Object.keys(STATE.q).filter((id) => DATA.byId[id]);
    const attempts = seen.reduce((n, id) => n + STATE.q[id].a, 0);
    const correct = seen.reduce((n, id) => n + STATE.q[id].c, 0);
    const due = dueIds().length;
    const hours = Math.floor(ex.minutes / 60);
    const mins = ex.minutes % 60;
    const rows = DATA.sections.map((s) => {
      const qs = DATA.questions.filter((q) => q.section === s.id).length;
      const lessons = s.topics.filter((t) => t.lesson).length;
      return `<tr><td>${s.id}. ${esc(s.title)}</td><td class="num">${s.examQuestions}</td><td class="num">${lessons} of ${s.topics.length}</td><td class="num">${qs}</td></tr>`;
    }).join('');
    app.innerHTML = `
      <section class="hero">
        <h1>Free, open practice for the SIE exam</h1>
        <p>Lessons, practice questions, timed mock exams and flashcards for FINRA's Securities Industry Essentials exam. Your progress is saved in this browser only.</p>
        <div class="actions">
          <a class="btn primary" href="#/lessons">Start with the lessons</a>
          <a class="btn" href="#/practice">Practice questions</a>
          ${due ? `<a class="btn" href="#/review">Review ${due} missed</a>` : ''}
        </div>
      </section>
      <section class="grid2">
        <div class="card">
          <h2>The exam</h2>
          <ul class="facts">
            <li><strong>${ex.scored}</strong> scored questions, plus ${ex.unscored} unscored ones you can't tell apart</li>
            <li><strong>${hours ? hours + ' hr ' : ''}${mins ? mins + ' min' : ''}</strong> to finish</li>
            <li><strong>${ex.passing}</strong> to pass, on FINRA's scaled score. Aim for 80%+ on practice.</li>
            <li>No penalty for guessing, so answer every question</li>
          </ul>
          <p class="muted small">Check current details at <a href="https://www.finra.org/sie" target="_blank" rel="noopener">finra.org/sie</a>.</p>
        </div>
        <div class="card">
          <h2>Your progress</h2>
          <ul class="facts">
            <li><strong>${seen.length}</strong> of ${DATA.questions.length} questions tried</li>
            <li><strong>${pct(correct, attempts)}%</strong> correct overall (${attempts} answers)</li>
            <li><strong>${due}</strong> due for review</li>
            <li><strong>${STATE.mocks.length}</strong> mock exams taken</li>
          </ul>
          <a class="small" href="#/progress">See progress by topic</a>
        </div>
      </section>
      <section class="card">
        <h2>What's here so far</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Exam section</th><th class="num">Exam questions</th><th class="num">Lessons</th><th class="num">Practice questions</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <p class="muted small">New sections are added as they're written. Found a mistake? <a href="${esc(m.repo)}/issues/new?template=report-an-error.md" target="_blank" rel="noopener">Report it</a>.</p>
      </section>`;
  }

  /* ---------- lessons ---------- */

  function viewLessons() {
    const html = DATA.sections.map((s) => `
      <section class="card">
        <h2>Section ${s.id}: ${esc(s.title)} <span class="pill">${s.examQuestions} exam questions</span></h2>
        <ul class="topic-list">
          ${s.topics.map((t) => {
            const n = DATA.questions.filter((q) => q.topic === t.id).length;
            return t.lesson
              ? `<li><a href="#/lesson/${t.id}">${t.id} ${esc(t.title)}</a> <span class="muted small">· ${n} questions</span></li>`
              : `<li class="muted">${t.id} ${esc(t.title)} · coming soon</li>`;
          }).join('')}
        </ul>
      </section>`).join('');
    app.innerHTML = `<h1>Lessons</h1><p class="muted">Short lessons in plain English, one per exam topic. Read one, then practice it.</p>${html}`;
  }

  async function viewLesson([id]) {
    const t = DATA.topics[id];
    if (!t || !t.lesson) return viewNotFound();
    app.innerHTML = '<p class="muted">Loading lesson…</p>';
    let md;
    try {
      md = await fetchText(t.lesson + DATA.v);
    } catch (e) {
      app.innerHTML = `<p>Couldn't load this lesson: ${esc(e.message)}</p>`;
      return;
    }
    if (location.hash !== '#/lesson/' + id) return; // the reader moved on while it loaded
    const list = Object.values(DATA.topics).filter((x) => x.lesson);
    const i = list.findIndex((x) => x.id === id);
    const prev = list[i - 1];
    const next = list[i + 1];
    const n = DATA.questions.filter((q) => q.topic === id).length;
    app.innerHTML = `
      <article class="lesson">${renderMarkdown(md)}</article>
      <div class="actions">${n ? `<a class="btn primary" href="#/practice/topic/${id}">Practice ${esc(t.title)} (${n} questions)</a>` : ''}</div>
      <nav class="pager">
        ${prev ? `<a href="#/lesson/${prev.id}">← ${prev.id} ${esc(prev.title)}</a>` : '<span></span>'}
        ${next ? `<a href="#/lesson/${next.id}">${next.id} ${esc(next.title)} →</a>` : '<span></span>'}
      </nav>`;
  }

  /* ---------- practice and review (instant feedback) ---------- */

  function viewPractice(params) {
    if (params[0] === 'topic' && DATA.topics[params[1]]) return startPractice({ topic: params[1] }, 25, false);
    if (params[0] === 'section' && DATA.sections.some((s) => String(s.id) === params[1])) return startPractice({ section: Number(params[1]) }, 25, false);
    const opts = ['<option value="all">All available questions (' + DATA.questions.length + ')</option>']
      .concat(DATA.sections.map((s) => {
        const n = DATA.questions.filter((q) => q.section === s.id).length;
        return n ? `<option value="s:${s.id}">Section ${s.id}: ${esc(s.title)} (${n})</option>` : '';
      }))
      .concat(Object.values(DATA.topics).map((t) => {
        const n = DATA.questions.filter((q) => q.topic === t.id).length;
        return n ? `<option value="t:${t.id}">${t.id} ${esc(t.title)} (${n})</option>` : '';
      })).join('');
    app.innerHTML = `
      <h1>Practice</h1>
      <p class="muted">Answer, see the explanation right away, and anything you miss goes to your review list.</p>
      <form id="practice-form" class="card form">
        <label>Questions from <select name="scope">${opts}</select></label>
        <label>How many <select name="count"><option>10</option><option selected>25</option><option>50</option><option value="0">All</option></select></label>
        <label><input type="checkbox" name="fresh"> Questions I haven't tried first</label>
        <button class="btn primary" type="submit">Start</button>
      </form>
      <p class="muted small">Keyboard: press 1–4 or A–D to answer, Enter for the next question.</p>`;
    document.getElementById('practice-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const scope = f.get('scope');
      const filter = scope === 'all' ? {} : scope.startsWith('s:') ? { section: Number(scope.slice(2)) } : { topic: scope.slice(2) };
      startPractice(filter, Number(f.get('count')), f.get('fresh') === 'on');
    });
  }

  function startPractice(filter, count, freshFirst) {
    let pool = shuffle(DATA.questions.filter((q) => (filter.topic ? q.topic === filter.topic : filter.section ? q.section === filter.section : true)));
    if (freshFirst) pool.sort((a, b) => (STATE.q[a.id] ? 1 : 0) - (STATE.q[b.id] ? 1 : 0));
    if (count) pool = pool.slice(0, count);
    if (!pool.length) {
      app.innerHTML = '<p>No questions here yet.</p>';
      return;
    }
    const label = filter.topic ? `${filter.topic} ${DATA.topics[filter.topic].title}` : filter.section ? `Section ${filter.section}` : 'All topics';
    runQuiz('practice', label, pool.map((q) => q.id));
  }

  function runQuiz(mode, label, ids) {
    session = { mode, label, queue: ids.map((id) => ({ id, order: shuffle([0, 1, 2, 3]) })), i: 0, results: [], answered: false, requeued: new Set() };
    document.addEventListener('keydown', onKey);
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const s = session;
    const item = s.queue[s.i];
    const q = DATA.byId[item.id];
    const t = DATA.topics[q.topic];
    s.answered = false;
    app.innerHTML = `
      <div class="quiz-head"><span>${esc(s.label)}</span><span>Question ${s.i + 1} of ${s.queue.length}</span></div>
      <div class="progress-bar"><div style="width:${pct(s.i, s.queue.length)}%"></div></div>
      <section class="card question">
        <p class="muted small">${esc(q.topic)} ${esc(t ? t.title : '')} · ${esc(q.difficulty)}</p>
        <h2 class="stem">${esc(q.question)}</h2>
        <div class="choices">
          ${item.order.map((ci, k) => `<button class="choice" data-k="${k}"><span class="letter">${LETTERS[k]}</span><span>${esc(q.choices[ci])}</span></button>`).join('')}
        </div>
        <div id="feedback" aria-live="polite"></div>
      </section>`;
    app.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => answerQuiz(Number(b.dataset.k))));
  }

  function answerQuiz(k) {
    const s = session;
    if (!s || s.answered || (s.mode !== 'practice' && s.mode !== 'review')) return;
    const item = s.queue[s.i];
    const q = DATA.byId[item.id];
    const correct = item.order[k] === q.answer;
    s.answered = true;
    s.results.push({ id: q.id, correct });
    recordAnswer(q.id, correct, s.mode === 'review');
    let requeuedNow = false;
    if (!correct && s.mode === 'review' && !s.requeued.has(q.id)) {
      s.requeued.add(q.id);
      s.queue.push({ id: q.id, order: shuffle([0, 1, 2, 3]) });
      requeuedNow = true;
    }
    app.querySelectorAll('.choice').forEach((b) => {
      const kk = Number(b.dataset.k);
      b.disabled = true;
      if (item.order[kk] === q.answer) b.classList.add('right');
      else if (kk === k) b.classList.add('wrong');
    });
    const last = s.i === s.queue.length - 1;
    document.getElementById('feedback').innerHTML = `
      <div class="explain ${correct ? 'ok' : 'bad'}">
        <p><strong>${correct ? 'Correct.' : 'Not quite.'}</strong> ${esc(q.explanation)}</p>
        ${q.source ? `<p class="small">Source: <a href="${esc(q.source.url)}" target="_blank" rel="noopener">${esc(q.source.label)}</a></p>` : ''}
        ${!correct && s.mode === 'practice' ? '<p class="small muted">Added to your review list.</p>' : ''}
        ${requeuedNow ? '<p class="small muted">It comes back once more at the end of this round.</p>' : ''}
      </div>
      <button class="btn primary" id="next-btn">${last ? 'See results' : 'Next question'}</button>`;
    on('next-btn', nextQuiz);
    document.getElementById('next-btn').focus({ preventScroll: true });
  }

  function nextQuiz() {
    const s = session;
    if (!s || !s.answered) return;
    if (s.i < s.queue.length - 1) {
      s.i += 1;
      renderQuizQuestion();
      window.scrollTo(0, 0);
    } else {
      finishQuiz();
    }
  }

  function finishQuiz() {
    const s = session;
    document.removeEventListener('keydown', onKey);
    session = null;
    const first = new Map(); // score the first try at each question
    s.results.forEach((r) => { if (!first.has(r.id)) first.set(r.id, r.correct); });
    const total = first.size;
    const right = [...first.values()].filter(Boolean).length;
    const score = pct(right, total);
    const missed = [...first.entries()].filter(([, ok]) => !ok).map(([id]) => DATA.byId[id]);
    const verdict = score >= 80 ? 'Strong. Keep it there.' : score >= 70 ? 'Near the passing line. Review the misses.' : 'Re-read the lesson, then retry your misses.';
    app.innerHTML = `
      <section class="card center">
        <h1>${right} of ${total} correct (${score}%)</h1>
        <p class="muted">${verdict}</p>
        <div class="actions center">
          ${dueIds().length ? '<a class="btn primary" href="#/review">Review missed questions</a>' : ''}
          <a class="btn" href="#/practice">More practice</a>
        </div>
      </section>
      ${missed.length ? `<section class="card"><h2>Missed this round</h2><ul class="missed">${missed.map((q) => `<li><strong>${esc(q.question)}</strong><br><span class="small">Answer: ${esc(q.choices[q.answer])}</span></li>`).join('')}</ul></section>` : ''}`;
    window.scrollTo(0, 0);
  }

  function viewReview() {
    const due = dueIds();
    const known = Object.keys(STATE.q).filter((id) => DATA.byId[id]);
    const box = (b) => known.filter((id) => STATE.q[id].box === b).length;
    const mastered = known.filter((id) => STATE.q[id].box >= 6).length;
    app.innerHTML = `
      <h1>Review</h1>
      <p class="muted">Every question you miss lands here. Answer it right and it comes back later (1, 3, 7, then 14 days) until it's mastered. Miss it and it starts over.</p>
      <section class="card center">
        <h2>${due.length} due now</h2>
        ${due.length ? `<button class="btn primary" id="start-review">Review ${Math.min(due.length, 50)} now</button>` : '<p class="muted">Nothing due. Practice or take a mock, and your misses show up here.</p>'}
      </section>
      <section class="card">
        <h2>Your review boxes</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Box</th><th class="num">Questions</th><th>Comes back</th></tr></thead>
          <tbody>
            <tr><td>1 · just missed</td><td class="num">${box(1)}</td><td>Now</td></tr>
            <tr><td>2</td><td class="num">${box(2)}</td><td>1 day later</td></tr>
            <tr><td>3</td><td class="num">${box(3)}</td><td>3 days later</td></tr>
            <tr><td>4</td><td class="num">${box(4)}</td><td>7 days later</td></tr>
            <tr><td>5</td><td class="num">${box(5)}</td><td>14 days later</td></tr>
            <tr><td>Mastered</td><td class="num">${mastered}</td><td>Done</td></tr>
          </tbody>
        </table></div>
      </section>`;
    on('start-review', () => runQuiz('review', 'Review', shuffle(due).slice(0, 50)));
  }

  /* ---------- mock exams (timed, no feedback until the end) ---------- */

  function viewMock() {
    const ready = DATA.sections.map((s) => ({ s, have: DATA.questions.filter((q) => q.section === s.id).length }));
    const fullReady = ready.every((x) => x.have >= x.s.examQuestions);
    const sectionReady = ready.filter((x) => x.have >= x.s.examQuestions);
    const recent = STATE.mocks.slice(-5).reverse();
    app.innerHTML = `
      <h1>Mock exam</h1>
      <p class="muted">Timed at the real pace (${SECONDS_PER_QUESTION} seconds a question). No feedback until you submit. Flag questions and come back to them.</p>
      <section class="card">
        <h2>Full exam: 75 questions, 1 hr 45 min</h2>
        ${fullReady
          ? `<p>Questions come in the real exam's proportions: ${DATA.sections.map((s) => `${s.examQuestions} from Section ${s.id}`).join(', ')}.</p><button class="btn primary" id="start-full">Start the full mock</button>`
          : `<p class="muted">Unlocks when all four sections have enough questions (${sectionReady.length} of 4 ready).</p>`}
      </section>
      <section class="card">
        <h2>Section mocks</h2>
        <p class="muted small">The same number of questions as that section has on the real exam, at the real pace.</p>
        <div class="actions">${sectionReady.map((x) => `<button class="btn" data-sec="${x.s.id}">Section ${x.s.id}: ${x.s.examQuestions} questions in ${fmtTime(x.s.examQuestions * SECONDS_PER_QUESTION)}</button>`).join('') || '<span class="muted">None ready yet.</span>'}</div>
      </section>
      ${recent.length ? `<section class="card"><h2>Recent mocks</h2><ul class="facts">${recent.map((h) => `<li>${new Date(h.date).toLocaleDateString()} · ${esc(h.label)} · <strong>${h.score}%</strong> (${h.right} of ${h.total})</li>`).join('')}</ul></section>` : ''}`;
    on('start-full', () => startMock(null));
    app.querySelectorAll('[data-sec]').forEach((b) => b.addEventListener('click', () => startMock(Number(b.dataset.sec))));
  }

  function startMock(sectionId) {
    const secs = sectionId ? DATA.sections.filter((s) => s.id === sectionId) : DATA.sections;
    let ids = [];
    secs.forEach((s) => {
      ids = ids.concat(shuffle(DATA.questions.filter((q) => q.section === s.id)).slice(0, s.examQuestions).map((q) => q.id));
    });
    ids = shuffle(ids);
    session = {
      mode: 'mock',
      label: sectionId ? `Section ${sectionId} mock` : 'Full mock exam',
      items: ids.map((id) => ({ id, order: shuffle([0, 1, 2, 3]) })),
      answers: ids.map(() => null),
      flags: new Set(),
      i: 0,
      endsAt: Date.now() + ids.length * SECONDS_PER_QUESTION * 1000,
      done: false,
    };
    document.addEventListener('keydown', onKey);
    renderMock();
    timer = setInterval(tickMock, 1000);
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function tickMock() {
    if (!session || session.mode !== 'mock' || session.done) return stopTimer();
    const left = (session.endsAt - Date.now()) / 1000;
    const el = document.getElementById('timer');
    if (el) {
      el.textContent = fmtTime(left);
      el.classList.toggle('low', left < 300);
    }
    if (left <= 0) submitMock(true);
  }

  function renderMock() {
    const s = session;
    const item = s.items[s.i];
    const q = DATA.byId[item.id];
    const answered = s.answers.filter((a) => a !== null).length;
    const lastQ = s.i === s.items.length - 1;
    app.innerHTML = `
      <div class="quiz-head sticky"><span>${esc(s.label)} · ${answered} of ${s.items.length} answered</span><span class="timer" id="timer">${fmtTime((s.endsAt - Date.now()) / 1000)}</span></div>
      <section class="card question">
        <p class="muted small">Question ${s.i + 1} of ${s.items.length}${s.flags.has(s.i) ? ' · flagged' : ''}</p>
        <h2 class="stem">${esc(q.question)}</h2>
        <div class="choices">
          ${item.order.map((ci, k) => `<button class="choice ${s.answers[s.i] === k ? 'picked' : ''}" data-k="${k}" aria-pressed="${s.answers[s.i] === k}"><span class="letter">${LETTERS[k]}</span><span>${esc(q.choices[ci])}</span></button>`).join('')}
        </div>
        <div class="actions spread">
          <button class="btn" id="prev" ${s.i === 0 ? 'disabled' : ''}>← Previous</button>
          <button class="btn ${s.flags.has(s.i) ? 'flagged' : ''}" id="flag">${s.flags.has(s.i) ? 'Unflag' : 'Flag for review'}</button>
          ${lastQ ? '<button class="btn primary" id="submit">Submit exam</button>' : '<button class="btn primary" id="next">Next →</button>'}
        </div>
      </section>
      <section class="card">
        <div class="palette">${s.items.map((_, j) => `<button class="pal ${s.answers[j] !== null ? 'done' : ''} ${s.flags.has(j) ? 'flag' : ''} ${j === s.i ? 'here' : ''}" data-j="${j}" aria-label="Go to question ${j + 1}">${j + 1}</button>`).join('')}</div>
        <div class="actions"><button class="btn" id="submit-any">Submit exam</button></div>
      </section>`;
    app.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => chooseMock(Number(b.dataset.k))));
    app.querySelectorAll('.pal').forEach((b) => b.addEventListener('click', () => { session.i = Number(b.dataset.j); renderMock(); }));
    on('prev', () => moveMock(-1));
    on('next', () => moveMock(1));
    on('flag', () => {
      if (s.flags.has(s.i)) s.flags.delete(s.i);
      else s.flags.add(s.i);
      renderMock();
    });
    on('submit', () => submitMock(false));
    on('submit-any', () => submitMock(false));
  }

  function chooseMock(k) {
    if (!session || session.mode !== 'mock' || session.done) return;
    session.answers[session.i] = k;
    renderMock();
  }
  function moveMock(d) {
    if (!session || session.mode !== 'mock' || session.done) return;
    const j = session.i + d;
    if (j >= 0 && j < session.items.length) {
      session.i = j;
      renderMock();
    }
  }

  function submitMock(timeUp) {
    const s = session;
    if (!s || s.mode !== 'mock' || s.done) return;
    const blank = s.answers.filter((a) => a === null).length;
    if (!timeUp && blank && !confirm(`${blank} question${blank > 1 ? 's are' : ' is'} unanswered, and there's no penalty for guessing. Submit anyway?`)) return;
    s.done = true;
    stopTimer();
    document.removeEventListener('keydown', onKey);
    const rows = s.items.map((it, j) => {
      const q = DATA.byId[it.id];
      const pick = s.answers[j] === null ? null : it.order[s.answers[j]];
      return { q, pick, ok: pick === q.answer };
    });
    rows.forEach((r) => recordAnswer(r.q.id, r.ok, false));
    const right = rows.filter((r) => r.ok).length;
    const total = rows.length;
    const score = pct(right, total);
    const bySec = DATA.sections.map((sec) => {
      const rs = rows.filter((r) => r.q.section === sec.id);
      return rs.length ? { sec, right: rs.filter((r) => r.ok).length, total: rs.length } : null;
    }).filter(Boolean);
    STATE.mocks.push({ date: Date.now(), label: s.label, right, total, score, bySection: bySec.map((b) => ({ section: b.sec.id, right: b.right, total: b.total })) });
    saveState();
    const verdict = score >= 80 ? 'In the ready zone. Keep scoring 80%+ on full mocks.' : score >= 70 ? 'Near the passing line. Aim for 80%+ before test day.' : 'Not there yet. Review your misses and re-read your weakest lessons.';
    app.innerHTML = `
      <section class="card center">
        ${timeUp ? '<p class="muted">Time ran out, so your exam was submitted.</p>' : ''}
        <h1>${score}%: ${right} of ${total} correct</h1>
        <p>${verdict}</p>
        <p class="muted small">FINRA's passing score is 70 on a scaled score, so practice percentages are a guide, not a prediction.</p>
      </section>
      <section class="card">
        <h2>By section</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Section</th><th class="num">Correct</th><th class="num">Score</th></tr></thead>
          <tbody>${bySec.map((b) => `<tr><td>${b.sec.id}. ${esc(b.sec.title)}</td><td class="num">${b.right} of ${b.total}</td><td class="num">${pct(b.right, b.total)}%</td></tr>`).join('')}</tbody>
        </table></div>
      </section>
      <section class="card">
        <h2>Answers and explanations</h2>
        <ol class="review-list">
          ${rows.map((r) => `<li class="${r.ok ? 'ok' : 'bad'}">
            <p><strong>${esc(r.q.question)}</strong></p>
            <p class="small">${r.pick === null ? 'Not answered' : 'Your answer: ' + esc(r.q.choices[r.pick])}${r.ok ? ' ✓' : ' · Correct: ' + esc(r.q.choices[r.q.answer])}</p>
            ${r.ok ? '' : `<p class="small muted">${esc(r.q.explanation)}</p>`}
          </li>`).join('')}
        </ol>
        <div class="actions"><a class="btn primary" href="#/review">Review missed questions</a><a class="btn" href="#/mock">Back to mocks</a></div>
      </section>`;
    session = null;
    window.scrollTo(0, 0);
  }

  /* ---------- flashcards ---------- */

  function viewFlashcards() {
    const decks = [{ key: 'all', label: 'All cards', cards: DATA.cards }].concat(
      DATA.sections.map((s) => ({ key: 's' + s.id, label: `Section ${s.id}`, cards: DATA.cards.filter((c) => c.section === s.id) })).filter((d) => d.cards.length)
    );
    const dl = DATA.manifest.downloads || {};
    app.innerHTML = `
      <h1>Flashcards</h1>
      <p class="muted">Key terms and numbers. Flip a card, then mark "Again" or "Got it". Cards you miss come back sooner.</p>
      <section class="card">
        <div class="actions">${decks.map((d) => `<button class="btn" data-deck="${d.key}">${esc(d.label)} (${d.cards.length})</button>`).join('')}</div>
      </section>
      <section class="card">
        <h2>Use them in Anki</h2>
        <p>Download the deck, then in Anki choose <strong>File → Import</strong> and pick the file. Each card is tagged by section and topic.</p>
        ${dl.ankiAll ? `<p><a class="btn" href="${esc(dl.ankiAll)}" download>Download all cards (.txt)</a></p>` : ''}
      </section>`;
    app.querySelectorAll('[data-deck]').forEach((b) => b.addEventListener('click', () => {
      const d = decks.find((x) => x.key === b.dataset.deck);
      startCards(d.label, d.cards);
    }));
  }

  function startCards(label, cards) {
    const now = Date.now();
    const due = shuffle(cards.filter((c) => { const r = STATE.cards[c.id]; return !r || r.due <= now; }));
    const items = (due.length ? due : shuffle(cards)).slice(0, 20);
    session = { mode: 'cards', label, items, i: 0, flipped: false, again: 0, got: 0 };
    document.addEventListener('keydown', onKey);
    renderCard();
  }

  function renderCard() {
    const s = session;
    const c = s.items[s.i];
    const t = c.topic && DATA.topics[c.topic];
    app.innerHTML = `
      <div class="quiz-head"><span>${esc(s.label)}</span><span>Card ${s.i + 1} of ${s.items.length}</span></div>
      <section class="card flash ${s.flipped ? 'flipped' : ''}" id="flash">
        <p class="muted small">${t ? esc(c.topic + ' ' + t.title) : ''}</p>
        <div class="face">${esc(s.flipped ? c.back : c.front)}</div>
        ${s.flipped ? '' : '<p class="muted small">Click the card or press Space to flip</p>'}
      </section>
      <div class="actions center">${s.flipped ? '<button class="btn" id="again">Again (1)</button><button class="btn primary" id="got">Got it (2)</button>' : '<button class="btn primary" id="flip">Show answer</button>'}</div>`;
    const flip = () => {
      if (s.flipped) return;
      s.flipped = true;
      renderCard();
    };
    document.getElementById('flash').addEventListener('click', flip);
    on('flip', flip);
    on('again', () => gradeCard(false));
    on('got', () => gradeCard(true));
  }

  function gradeCard(ok) {
    const s = session;
    if (!s || s.mode !== 'cards' || !s.flipped) return;
    const c = s.items[s.i];
    const r = STATE.cards[c.id] || { box: 1, due: 0 };
    r.box = ok ? Math.min(r.box + 1, 6) : 1;
    r.due = Date.now() + (ok ? (CARD_DAYS[r.box] || 1) * DAY_MS : 0);
    STATE.cards[c.id] = r;
    saveState();
    if (ok) s.got += 1;
    else s.again += 1;
    if (s.i < s.items.length - 1) {
      s.i += 1;
      s.flipped = false;
      renderCard();
      return;
    }
    document.removeEventListener('keydown', onKey);
    session = null;
    app.innerHTML = `
      <section class="card center">
        <h1>Deck done</h1>
        <p>${s.got} got it · ${s.again} again</p>
        <div class="actions center"><a class="btn primary" href="#/flashcards">Another round</a><a class="btn" href="#/practice">Practice questions</a></div>
      </section>`;
  }

  /* ---------- keyboard ---------- */

  function onKey(e) {
    if (!session || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    const key = e.key.toLowerCase();
    let idx = ['1', '2', '3', '4'].indexOf(key);
    if (idx < 0) idx = ['a', 'b', 'c', 'd'].indexOf(key);
    if (session.mode === 'mock') {
      if (idx >= 0) { chooseMock(idx); e.preventDefault(); }
      else if (key === 'arrowright') { moveMock(1); e.preventDefault(); }
      else if (key === 'arrowleft') { moveMock(-1); e.preventDefault(); }
      return;
    }
    if (session.mode === 'cards') {
      if ((key === ' ' || key === 'enter') && !session.flipped) {
        session.flipped = true;
        renderCard();
        e.preventDefault();
      } else if (session.flipped && (key === '1' || key === '2')) {
        gradeCard(key === '2');
        e.preventDefault();
      }
      return;
    }
    if (idx >= 0 && !session.answered) {
      answerQuiz(idx);
      e.preventDefault();
    } else if (key === 'enter' && session.answered) {
      if (document.activeElement && document.activeElement.id === 'next-btn') return; // the button's own click handles it
      nextQuiz();
      e.preventDefault();
    }
  }

  /* ---------- progress ---------- */

  function viewProgress() {
    const now = Date.now();
    const rows = Object.values(DATA.topics).map((t) => {
      const qs = DATA.questions.filter((q) => q.topic === t.id);
      if (!qs.length) return '';
      const recs = qs.map((q) => STATE.q[q.id]).filter(Boolean);
      const a = recs.reduce((n, r) => n + r.a, 0);
      const c = recs.reduce((n, r) => n + r.c, 0);
      const due = qs.filter((q) => isDue(q.id, now)).length;
      return `<tr><td>${t.id} ${esc(t.title)}</td><td class="num">${recs.length} of ${qs.length}</td><td class="num">${a ? pct(c, a) + '%' : '–'}</td><td class="num">${due}</td></tr>`;
    }).join('');
    app.innerHTML = `
      <h1>Progress</h1>
      <p class="muted">Saved in this browser only. Export it to move it to another device.</p>
      <section class="card"><div class="table-wrap"><table>
        <thead><tr><th>Topic</th><th class="num">Tried</th><th class="num">Correct</th><th class="num">Due</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4" class="muted">No questions yet.</td></tr>'}</tbody>
      </table></div></section>
      ${STATE.mocks.length ? `<section class="card"><h2>Mock exams</h2><ul class="facts">${STATE.mocks.slice().reverse().map((h) => `<li>${new Date(h.date).toLocaleString()} · ${esc(h.label)} · <strong>${h.score}%</strong> (${h.right} of ${h.total})</li>`).join('')}</ul></section>` : ''}
      <section class="card">
        <h2>Your data</h2>
        <div class="actions">
          <button class="btn" id="export">Export progress</button>
          <label class="btn">Import progress<input type="file" id="import" accept="application/json,.json" hidden></label>
          <button class="btn danger" id="reset">Reset all progress</button>
        </div>
      </section>`;
    on('export', () => {
      const blob = new Blob([JSON.stringify(STATE, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'sie-study-kit-progress.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    document.getElementById('import').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const s = JSON.parse(await file.text());
        if (!s || typeof s.q !== 'object') throw new Error('this is not a progress file');
        STATE = { q: s.q || {}, cards: s.cards || {}, mocks: Array.isArray(s.mocks) ? s.mocks : [] };
        saveState();
        updateDueBadge();
        viewProgress();
      } catch (err) {
        alert('Could not import: ' + err.message);
      }
    });
    on('reset', () => {
      if (!confirm('Erase all progress saved in this browser?')) return;
      STATE = { q: {}, cards: {}, mocks: [] };
      saveState();
      updateDueBadge();
      viewProgress();
    });
  }

  function viewNotFound() {
    app.innerHTML = '<h1>Not found</h1><p><a href="#/">Go to the home page</a></p>';
  }

  /* ---------- start ---------- */

  (async () => {
    try {
      DATA = await loadData();
    } catch (e) {
      app.innerHTML = `
        <section class="card">
          <h1>Couldn't load the study content</h1>
          <p>${esc(e.message)}</p>
          <p class="muted small">If you opened index.html straight from your computer, serve the folder instead: run <code>python3 -m http.server</code> in it, then open http://localhost:8000.</p>
        </section>`;
      return;
    }
    updateDueBadge();
    route();
  })();
})();
