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
  const READY_SCORE = 80; // the kit's readiness rule: 80%+ on three full mocks in a row
  const READY_RUN = 3;
  const PASSING = 70;
  const FINRA_PRACTICE_TEST = 'https://www.finra.org/registration-exams-ce/qualification-exams/securities-industry-essentials-exam-sie-practice-test';

  const app = document.getElementById('app');
  const nav = document.getElementById('nav');
  const menuBtn = document.getElementById('menu-btn');
  let DATA = null;
  let STATE = loadState();
  let session = null;
  let timer = null;
  const LESSONS = {}; // topic id -> lesson Markdown, loaded on demand
  let SEARCH = null; // lesson passages for search, loaded on first search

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
  const fmtDuration = (sec) => {
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
  };
  const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const hashStr = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  };
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const anchorId = (topicId) => 'topic-' + topicId.replace(/\./g, '-');
  const stripTitle = (md) => md.replace(/^\s*#\s+[^\n]*\n?/, '');

  const ICONS = {
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    flag: '<path d="M6 21V4.5"/><path d="M6 5h10.5l-2 3.75 2 3.75H6"/>',
    clock: '<circle cx="12" cy="12" r="8.25"/><path d="M12 7.75V12l2.75 1.75"/>',
    search: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="M15.5 15.5l4.5 4.5"/>',
    left: '<path d="M14.5 6l-6 6 6 6"/>',
    right: '<path d="M9.5 6l6 6-6 6"/>',
    alert: '<path d="M12 4.25l8.75 15.5H3.25z"/><path d="M12 10v4.25"/><path d="M12 17.1v.2"/>',
    download: '<path d="M12 4.5v10.5"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    print: '<path d="M7 9V4.5h10V9"/><rect x="4.25" y="9" width="15.5" height="7.5" rx="1.5"/><path d="M7.5 14h9v5.5h-9z"/>',
  };
  const icon = (name, cls) => `<svg class="icon${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

  // The home page's engraved rosette, drawn like the guilloché on a stock certificate:
  // rings of waves, each drawn several times with a shifted phase so the lines weave.
  function rosette() {
    const c = 320;
    const ring = (cls, R, A, n, copies) => {
      let out = '';
      const N = n * 22;
      for (let j = 0; j < copies; j++) {
        const ph = (2 * Math.PI * j) / copies;
        let d = '';
        for (let i = 0; i <= N; i++) {
          const t = (2 * Math.PI * i) / N;
          const r = R + A * Math.sin(n * t + ph) + A * 0.35 * Math.sin(2 * n * t - ph);
          d += (i ? 'L' : 'M') + (c + r * Math.cos(t)).toFixed(1) + ' ' + (c + r * Math.sin(t)).toFixed(1);
        }
        out += `<path class="engrave ${cls}" d="${d}Z" pathLength="1"/>`;
      }
      return out;
    };
    return `<svg class="rosette" viewBox="0 0 640 640" aria-hidden="true" focusable="false">
      <circle class="engrave ring-1" cx="${c}" cy="${c}" r="312" pathLength="1"/>
      <circle class="engrave ring-1" cx="${c}" cy="${c}" r="305" pathLength="1"/>
      ${ring('ring-1', 272, 15, 36, 6)}${ring('ring-2', 210, 22, 24, 8)}${ring('ring-3', 146, 18, 16, 8)}${ring('ring-4', 84, 14, 10, 6)}
      <circle class="engrave ring-4" cx="${c}" cy="${c}" r="40" pathLength="1"/>
    </svg>`;
  }

  function blankState() {
    return { q: {}, cards: {}, mocks: [], read: {}, prefs: {} };
  }
  function normalizeState(s) {
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    return { q: obj(s && s.q), cards: obj(s && s.cards), mocks: s && Array.isArray(s.mocks) ? s.mocks : [], read: obj(s && s.read), prefs: obj(s && s.prefs) };
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? normalizeState(JSON.parse(raw)) : blankState();
    } catch (e) {
      return blankState();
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

  const lessonTopics = () => Object.values(DATA.topics).filter((t) => t.lesson);
  const topicQs = (id) => DATA.questions.filter((q) => q.topic === id);
  const sectionQs = (id) => DATA.questions.filter((q) => q.section === id);
  const fullMockReady = () => DATA.sections.every((s) => sectionQs(s.id).length >= s.examQuestions);
  const examTotal = () => DATA.sections.reduce((n, s) => n + s.examQuestions, 0);

  async function getLesson(id) {
    const t = DATA.topics[id];
    if (!t || !t.lesson) throw new Error('There is no lesson for ' + id);
    if (!(id in LESSONS)) LESSONS[id] = await fetchText(t.lesson + DATA.v);
    return LESSONS[id];
  }

  /* ---------- progress records ---------- */

  function stats(qs) {
    const recs = qs.map((q) => STATE.q[q.id]).filter(Boolean);
    const a = recs.reduce((n, r) => n + r.a, 0);
    const c = recs.reduce((n, r) => n + r.c, 0);
    return { total: qs.length, tried: recs.length, a, c, acc: a ? pct(c, a) : null };
  }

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

  function setRead(id, value) {
    if (value) STATE.read[id] = Date.now();
    else delete STATE.read[id];
    saveState();
  }

  const isFullMock = (m) => (m.kind ? m.kind === 'full' : /full/i.test(m.label || ''));
  function readiness() {
    const full = STATE.mocks.filter(isFullMock);
    const last = full.slice(-READY_RUN);
    return { full, last, ready: last.length === READY_RUN && last.every((m) => m.score >= READY_SCORE) };
  }

  /* ---------- shared pieces ---------- */

  function meter(acc) {
    const cls = acc === null ? '' : acc >= 80 ? 'good' : acc >= 70 ? 'mid' : 'low';
    return `<div class="meter" role="img" aria-label="${acc === null ? 'Not started' : acc + '% correct'}"><div class="${cls}" style="width:${acc || 0}%"></div></div>`;
  }

  // How the scored questions split across the four sections, drawn to scale.
  function weightBar(legend) {
    const total = examTotal();
    return `<div class="weight" role="img" aria-label="Exam questions by section: ${DATA.sections.map((s) => `Section ${s.id}, ${s.examQuestions}`).join('; ')}">${DATA.sections.map((s) => `
      <span class="w${s.id}" style="flex:${s.examQuestions} 1 0" title="Section ${s.id}: ${esc(s.title)}"><span class="seg-full"><b>Section ${s.id}</b><br><span><span class="seg-count">${s.examQuestions} questions, </span>${pct(s.examQuestions, total)}%</span></span><span class="seg-short">${pct(s.examQuestions, total)}%</span></span>`).join('')}
    </div>${legend ? `<ul class="weight-legend">${DATA.sections.map((s) => `<li><span class="swatch w${s.id}"></span>Section ${s.id}: ${s.examQuestions} questions</li>`).join('')}</ul>` : ''}`;
  }

  // A score set against the passing line (70) and this kit's ready zone (80+).
  function scale(score) {
    return `
      <div class="scale" role="img" aria-label="Your score, ${score}%, against the ${PASSING} passing line and the ${READY_SCORE} ready zone">
        <div class="scale-track"><span></span><span></span><span></span></div>
        <span class="scale-tick" style="left:${PASSING}%"><span>${PASSING}</span></span>
        <span class="scale-tick" style="left:${READY_SCORE}%"><span>${READY_SCORE}</span></span>
        <span class="scale-you${score < 8 ? ' at-start' : score > 92 ? ' at-end' : ''}" style="left:${Math.max(0, Math.min(100, score))}%"><span>You: ${score}%</span></span>
      </div>
      <p class="scale-legend"><span><i style="background:var(--wrong-tint)"></i>Below the ${PASSING} passing line</span><span><i style="background:var(--brass-tint)"></i>Near it</span><span><i style="background:var(--right-tint)"></i>Ready zone, ${READY_SCORE}+</span></p>`;
  }

  const readLabel = (id) => (STATE.read[id] ? `${icon('check')}<span>Read</span>` : '<span>Mark as read</span>');
  const markReadButton = (id) => `<button class="btn btn-read${STATE.read[id] ? ' is-done' : ''}" data-read="${id}" aria-pressed="${!!STATE.read[id]}">${readLabel(id)}</button>`;
  function bindReadButtons(after) {
    app.querySelectorAll('[data-read]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.read;
      setRead(id, !STATE.read[id]);
      b.innerHTML = readLabel(id);
      b.classList.toggle('is-done', !!STATE.read[id]);
      b.setAttribute('aria-pressed', String(!!STATE.read[id]));
      if (after) after(id);
    }));
  }

  const errorPanel = (title, msg, hint) => `
    <section class="panel">
      <h1 class="page-head-title">${esc(title)}</h1>
      <p>${esc(msg)}</p>
      ${hint ? `<p class="note">${hint}</p>` : ''}
    </section>`;

  /* ---------- tiny Markdown renderer (the subset the lessons use) ---------- */

  function inline(s) {
    return s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }

  // shift moves every heading down that many levels, so a lesson can sit inside a bigger page.
  function renderMarkdown(md, shift = 0) {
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
        const n = Math.min(6, m[1].length + shift);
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

  // Give a rendered lesson its structure: the opening summary as a lede, and the exam traps and sources set apart.
  function enhanceLesson(root) {
    if (!root) return;
    const first = root.firstElementChild;
    if (first && first.tagName === 'BLOCKQUOTE') first.classList.add('lede');
    root.querySelectorAll('h2, h3, h4, h5').forEach((h) => {
      const name = h.textContent.trim().toLowerCase();
      const cls = name === 'exam traps' ? 'traps' : name === 'sources' ? 'sources' : '';
      if (!cls || h.parentElement !== root) return;
      const box = document.createElement('section');
      box.className = cls;
      root.insertBefore(box, h);
      let n = h;
      do {
        const next = n.nextElementSibling;
        box.appendChild(n);
        n = next;
      } while (n && n.tagName !== h.tagName);
      if (cls === 'traps') h.insertAdjacentHTML('afterbegin', icon('alert'));
    });
  }

  /* ---------- routing ---------- */

  const views = {
    '': viewHome,
    lessons: viewLessons,
    lesson: viewLesson,
    read: viewRead,
    search: viewSearch,
    practice: viewPractice,
    mock: viewMock,
    review: viewReview,
    flashcards: viewFlashcards,
    progress: viewProgress,
  };

  function setMenu(open) {
    if (!nav || !menuBtn) return;
    nav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  }

  function route() {
    if (!DATA) return;
    stopTimer();
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('exam-mode');
    session = null;
    setMenu(false);
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const name = parts[0] || '';
    (views[name] || viewNotFound)(parts.slice(1));
    document.querySelectorAll('#nav a, .search-link').forEach((a) => {
      const here = a.getAttribute('href') === '#/' + name;
      a.classList.toggle('active', here);
      if (here) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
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
  if (menuBtn) menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav && nav.classList.contains('open')) {
      setMenu(false);
      menuBtn.focus();
    }
  });
  const skip = document.getElementById('skip');
  if (skip) skip.addEventListener('click', (e) => {
    e.preventDefault();
    app.focus();
  });

  /* ---------- home ---------- */

  // One clear suggestion: review a pile of misses, read the next lesson, drill a weak or untried topic, then mock exams.
  function nextStep() {
    const due = dueIds().length;
    const lessons = lessonTopics();
    const unread = lessons.filter((t) => !STATE.read[t.id]);
    if (due >= 10) {
      return { title: `Review ${due} missed questions`, why: "Clearing misses while they're fresh is the fastest way to raise your score.", href: '#/review', label: 'Start reviewing' };
    }
    if (unread.length) {
      const t = unread[0];
      const n = topicQs(t.id).length;
      const done = lessons.length - unread.length;
      return {
        title: `Read ${t.id} ${t.title}`,
        why: `${done ? `${done} of ${lessons.length} lessons read. ` : ''}${n ? `Then practice its ${n} questions.` : ''}`,
        href: '#/lesson/' + t.id,
        label: 'Read the lesson',
      };
    }
    const tops = lessons.map((t) => Object.assign({ t }, stats(topicQs(t.id)))).filter((x) => x.total);
    const untried = tops.find((x) => !x.tried);
    if (untried) {
      return { title: `Practice ${untried.t.id} ${untried.t.title}`, why: "You haven't tried these questions yet.", href: '#/practice/topic/' + untried.t.id, label: 'Practice' };
    }
    const weak = tops.filter((x) => x.a >= 5).sort((a, b) => a.acc - b.acc)[0];
    if (weak && weak.acc < 75) {
      return { title: `Practice your weakest topic: ${weak.t.id} ${weak.t.title}`, why: `You're at ${weak.acc}% there. Re-read the lesson if it doesn't click.`, href: '#/practice/topic/' + weak.t.id, label: 'Practice' };
    }
    if (fullMockReady()) {
      const r = readiness();
      if (r.ready) {
        return { title: 'You meet the 80% rule', why: `Your last ${READY_RUN} full mocks were all ${READY_SCORE}% or better. Take FINRA's free practice test as a final check before you book.`, href: FINRA_PRACTICE_TEST, label: "FINRA's practice test", external: true };
      }
      return { title: 'Take a full 75-question mock exam', why: `Ready means ${READY_SCORE}% or better on ${READY_RUN} full mocks in a row.`, href: '#/mock', label: 'Go to mock exams' };
    }
    return { title: 'Keep practicing', why: 'Mix topics so everything stays fresh.', href: '#/practice', label: 'Practice' };
  }

  function viewHome() {
    const m = DATA.manifest;
    const ex = m.exam;
    const all = stats(DATA.questions);
    const due = dueIds().length;
    const lessons = lessonTopics();
    const readN = lessons.filter((t) => STATE.read[t.id]).length;
    const r = readiness();
    const step = nextStep();
    const rows = DATA.sections.map((s) => {
      const lessonsN = s.topics.filter((t) => t.lesson).length;
      const cards = DATA.cards.filter((c) => c.section === s.id).length;
      const st = stats(sectionQs(s.id));
      return `<tr>
        <td><span class="sec-name"><span class="swatch w${s.id}"></span><span><small>Section ${s.id}</small>${esc(s.title)}</span></span></td>
        <td class="num">${s.examQuestions}</td>
        <td class="num">${lessonsN}</td>
        <td class="num">${sectionQs(s.id).length}</td>
        <td class="num">${cards}</td>
        <td class="meter-cell">${meter(st.acc)}</td>
        <td class="num">${st.acc === null ? '–' : st.acc + '%'}</td>
      </tr>`;
    }).join('');
    app.innerHTML = `
      <section class="hero">
        ${rosette()}
        <div class="hero-inner">
          <div>
            <p class="hero-exam">For FINRA's Securities Industry Essentials exam</p>
            <h1>Study for the SIE exam</h1>
            <p class="hero-lede">${lessons.length} lessons, ${DATA.questions.length} practice questions, timed mock exams and ${DATA.cards.length} flashcards covering all four sections of the exam. Free and open source. Your progress stays in this browser.</p>
            <div class="actions">
              <a class="btn btn-light" href="#/lessons">Browse the lessons</a>
              <a class="btn btn-outline-light" href="#/mock">Take a mock exam</a>
              ${due ? `<a class="btn btn-outline-light" href="#/review">Review ${due} missed</a>` : ''}
            </div>
          </div>
          <aside class="next-step" aria-label="Your next step">
            <h2>Your next step</h2>
            <p class="next-title">${esc(step.title)}</p>
            ${step.why ? `<p class="next-why">${esc(step.why)}</p>` : ''}
            <a class="btn btn-primary" href="${esc(step.href)}"${step.external ? ' target="_blank" rel="noopener"' : ''}>${esc(step.label)}</a>
          </aside>
        </div>
      </section>
      <div class="home-grid">
        <section class="panel">
          <div class="panel-head"><h2>Your progress</h2><a href="#/progress">Progress and readiness</a></div>
          <dl class="dl">
            <dt>Lessons read</dt><dd>${readN} <span>of ${lessons.length}</span></dd>
            <dt>Questions tried</dt><dd>${all.tried} <span>of ${all.total}</span></dd>
            <dt>Accuracy</dt><dd>${all.acc === null ? '<span>None yet</span>' : all.acc + '%'}</dd>
            <dt>Due for review</dt><dd>${due}</dd>
            <dt>Full mocks taken</dt><dd>${r.full.length}${r.full.length ? ` <span>last ${r.full[r.full.length - 1].score}%</span>` : ''}</dd>
          </dl>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>About the exam</h2><a href="https://www.finra.org/sie" target="_blank" rel="noopener">finra.org/sie</a></div>
          <dl class="dl">
            <dt>Questions</dt><dd>${ex.scored} scored <span>plus ${ex.unscored} unscored you can't tell apart</span></dd>
            <dt>Time</dt><dd>${fmtDuration(ex.minutes * 60)}</dd>
            <dt>Passing score</dt><dd>${ex.passing} <span>on FINRA's scaled score</span></dd>
            <dt>Wrong answers</dt><dd>No penalty <span>so answer every question</span></dd>
          </dl>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2>What the exam covers</h2><span class="note">${examTotal()} scored questions</span></div>
        ${weightBar()}
        <div class="table-wrap"><table class="ledger">
          <thead><tr><th>Section</th><th class="num">On the exam</th><th class="num">Lessons</th><th class="num">Practice questions</th><th class="num">Flashcards</th><th>Your accuracy</th><th class="num"></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <p class="note panel-foot">Every question links to its source. Found a mistake? <a href="${esc(m.repo)}/issues/new?template=report-an-error.md" target="_blank" rel="noopener">Report it</a>.</p>
      </section>`;
  }

  /* ---------- lessons ---------- */

  function viewLessons() {
    const lessons = lessonTopics();
    const readN = lessons.filter((t) => STATE.read[t.id]).length;
    const html = DATA.sections.map((s) => `
      <section class="section-block" aria-labelledby="sec-${s.id}">
        <header class="section-block-head">
          <div><p class="section-num">Section ${s.id}</p><h2 id="sec-${s.id}">${esc(s.title)}</h2></div>
          <p class="section-weight">${s.examQuestions} of ${examTotal()} exam questions</p>
        </header>
        <ol class="topic-rows">
          ${s.topics.map((t) => {
            if (!t.lesson) return `<li><span class="t-num">${t.id}</span><span class="t-title">${esc(t.title)}</span><span class="t-stats">Coming soon</span><span></span></li>`;
            const st = stats(topicQs(t.id));
            return `<li>
              <span class="t-num">${t.id}</span>
              <span class="t-title"><a href="#/lesson/${t.id}">${esc(t.title)}</a>${STATE.read[t.id] ? `<span class="t-read">${icon('check')}Read</span>` : ''}</span>
              <span class="t-stats">${plural(st.total, 'question')}${st.acc !== null ? `, ${st.acc}% correct` : ''}</span>
              <span class="t-action">${st.total ? `<a class="btn btn-sm" href="#/practice/topic/${t.id}">Practice</a>` : ''}</span>
            </li>`;
          }).join('')}
        </ol>
      </section>`).join('');
    app.innerHTML = `
      <header class="page-head">
        <h1>Lessons</h1>
        <p class="page-lede">One short lesson per exam topic, in plain English. Read a lesson, then practice its questions.</p>
        <div class="page-meta">
          <div class="progress-inline"><div class="progress"><span style="width:${pct(readN, lessons.length)}%"></span></div><span>${readN} of ${lessons.length} lessons read</span></div>
          <div class="actions"><a class="btn" href="#/read">Read the whole guide</a><a class="btn" href="#/search">${icon('search')}Search</a></div>
        </div>
      </header>
      ${html}`;
  }

  async function viewLesson([id]) {
    const t = DATA.topics[id];
    if (!t || !t.lesson) return viewNotFound();
    app.innerHTML = '<p class="loading">Loading the lesson…</p>';
    let md;
    try {
      md = await getLesson(id);
    } catch (e) {
      app.innerHTML = errorPanel("Couldn't load this lesson", e.message);
      return;
    }
    if (location.hash !== '#/lesson/' + id) return; // the reader moved on while it loaded
    const list = lessonTopics();
    const i = list.findIndex((x) => x.id === id);
    const prev = list[i - 1];
    const next = list[i + 1];
    const n = topicQs(id).length;
    const sec = DATA.sections.find((s) => s.id === t.section);
    const secLessons = sec.topics.filter((x) => x.lesson);
    const pos = secLessons.findIndex((x) => x.id === id) + 1;
    app.innerHTML = `
      <div class="lesson-layout">
        <aside class="outline" aria-label="Lessons in section ${sec.id}">
          <p class="outline-head"><a href="#/lessons">Section ${sec.id}</a>${esc(sec.title)}</p>
          <ol>${secLessons.map((x) => `<li><a href="#/lesson/${x.id}"${x.id === id ? ' aria-current="page"' : ''}><span class="o-num">${x.id}</span><span>${esc(x.title)}</span>${STATE.read[x.id] ? icon('check', 'o-done') : ''}</a></li>`).join('')}</ol>
        </aside>
        <div class="lesson-main">
          <nav class="crumbs" aria-label="Breadcrumb"><a href="#/lessons">Lessons</a><span class="sep" aria-hidden="true">/</span><span>Section ${sec.id}</span><a class="crumb-aside" href="#/read/${id}">Open in the whole guide</a></nav>
          <header class="lesson-head">
            <p class="lesson-kicker">Section ${sec.id}, lesson ${pos} of ${secLessons.length}</p>
            <h1><span class="lesson-num">${esc(id)}</span> ${esc(t.title)}</h1>
          </header>
          <article class="prose" id="lesson-body">${renderMarkdown(stripTitle(md))}</article>
          <div class="lesson-end">
            <div><h2>Finished this lesson?</h2><p class="note">${n ? `Mark it as read, then try its ${n} practice questions.` : 'Mark it as read.'}</p></div>
            <div class="actions">${markReadButton(id)}${n ? `<a class="btn btn-primary" href="#/practice/topic/${id}">Practice ${n} questions</a>` : ''}</div>
          </div>
          <nav class="pager" aria-label="More lessons">
            ${prev ? `<a class="pager-prev" href="#/lesson/${prev.id}"><small>Previous lesson</small>${prev.id} ${esc(prev.title)}</a>` : '<span></span>'}
            ${next ? `<a class="pager-next" href="#/lesson/${next.id}"><small>Next lesson</small>${next.id} ${esc(next.title)}</a>` : '<span></span>'}
          </nav>
        </div>
      </div>`;
    enhanceLesson(document.getElementById('lesson-body'));
    bindReadButtons((rid) => {
      const a = app.querySelector(`.outline a[href="#/lesson/${rid}"]`);
      if (!a) return;
      const mark = a.querySelector('.o-done');
      if (STATE.read[rid] && !mark) a.insertAdjacentHTML('beforeend', icon('check', 'o-done'));
      if (!STATE.read[rid] && mark) mark.remove();
    });
  }

  /* ---------- read: the whole guide on one page ---------- */

  function jumpTo(id) {
    const el = document.getElementById(anchorId(id));
    if (el) el.scrollIntoView();
  }

  async function viewRead([jump]) {
    const lessons = lessonTopics();
    app.innerHTML = '<p class="loading">Loading the guide…</p>';
    try {
      await Promise.all(lessons.map((t) => getLesson(t.id)));
    } catch (e) {
      app.innerHTML = errorPanel("Couldn't load the guide", e.message);
      return;
    }
    if (!location.hash.startsWith('#/read')) return;
    const showQA = !!STATE.prefs.readQA;
    const dl = DATA.manifest.downloads || {};
    const readN = lessons.filter((t) => STATE.read[t.id]).length;
    const withLessons = (s) => s.topics.filter((t) => t.lesson);
    const secs = DATA.sections.filter((s) => withLessons(s).length);
    const toc = secs.map((s) => `
      <div class="toc-section">
        <h3><span>Section ${s.id}</span>${esc(s.title)}</h3>
        <ol>${withLessons(s).map((t) => `<li><a href="#/read/${t.id}" data-jump="${t.id}"><span class="o-num">${t.id}</span><span>${esc(t.title)}</span><span class="toc-done" data-toc-read="${t.id}"${STATE.read[t.id] ? '' : ' hidden'}>${icon('check')}<span class="sr-only">Read</span></span></a></li>`).join('')}</ol>
      </div>`).join('');
    const qa = (id) => {
      const qs = topicQs(id);
      if (!showQA || !qs.length) return '';
      return `<details class="qa"><summary>Practice questions with answers (${qs.length})</summary><ol>${qs.map((q) => `
        <li>
          <p><strong>${esc(q.question)}</strong></p>
          <ol class="qa-choices" type="A">${q.choices.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
          <details><summary>Show answer</summary>
            <p><strong>${LETTERS[q.answer]}. ${esc(q.choices[q.answer])}</strong> ${esc(q.explanation)}</p>
            <p class="cite">Source: <a href="${esc(q.source.url)}" target="_blank" rel="noopener">${esc(q.source.label)}</a></p>
          </details>
        </li>`).join('')}</ol></details>`;
    };
    const body = secs.map((s) => `
      <section class="guide-section">
        <header class="guide-section-head">
          <p class="section-num">Section ${s.id}</p>
          <h2>${esc(s.title)}</h2>
          <p class="note">${s.examQuestions} of the ${DATA.manifest.exam.scored} scored exam questions</p>
        </header>
        ${withLessons(s).map((t) => `
          <article class="guide-lesson" id="${anchorId(t.id)}">
            <header class="lesson-head"><h3 class="guide-title"><span class="lesson-num">${t.id}</span> ${esc(t.title)}</h3></header>
            <div class="prose">${renderMarkdown(stripTitle(LESSONS[t.id]), 2)}</div>
            ${qa(t.id)}
            <div class="actions no-print">${markReadButton(t.id)}<a class="btn btn-quiet" href="#/read" data-top>Back to contents</a></div>
          </article>`).join('')}
      </section>`).join('');
    app.innerHTML = `
      <div class="guide">
        <header class="page-head no-print">
          <h1>The whole guide</h1>
          <p class="page-lede">Every lesson in exam order on one page, with no quizzes. <span id="read-count">${readN} of ${lessons.length}</span> marked as read.</p>
          <div class="page-meta">
            <div class="actions">
              <button class="btn" id="print">${icon('print')}Print or save as PDF</button>
              ${dl.guide ? `<a class="btn" href="${esc(dl.guide)}" download>${icon('download')}Download as one file (.md)</a>` : ''}
            </div>
          </div>
          <label class="checkbox" style="margin:1.25rem 0 0"><input type="checkbox" id="qa-toggle"${showQA ? ' checked' : ''}> Show each topic's practice questions with answers</label>
        </header>
        <nav class="panel toc no-print" aria-label="Contents"><h2>Contents</h2><div class="toc-grid">${toc}</div></nav>
        <header class="print-only">
          <h1>SIE Study Kit: the whole guide</h1>
          <p>Unofficial study material, not affiliated with or endorsed by FINRA. Content licensed CC BY 4.0: ${esc(DATA.manifest.repo)}</p>
        </header>
        ${body}
      </div>`;
    app.querySelectorAll('.guide-lesson .prose').forEach(enhanceLesson);
    app.querySelectorAll('[data-jump]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      history.replaceState(null, '', '#/read/' + a.dataset.jump);
      jumpTo(a.dataset.jump);
    }));
    app.querySelectorAll('[data-top]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      history.replaceState(null, '', '#/read');
      window.scrollTo(0, 0);
    }));
    bindReadButtons((id) => {
      const mark = app.querySelector(`[data-toc-read="${id}"]`);
      if (mark) mark.hidden = !STATE.read[id];
      const count = document.getElementById('read-count');
      if (count) count.textContent = `${lessons.filter((t) => STATE.read[t.id]).length} of ${lessons.length}`;
    });
    on('print', () => window.print());
    document.getElementById('qa-toggle').addEventListener('change', async (e) => {
      STATE.prefs.readQA = e.target.checked;
      saveState();
      const y = window.scrollY;
      await viewRead([]);
      window.scrollTo(0, y);
    });
    if (jump) jumpTo(jump);
  }

  /* ---------- search ---------- */

  function snippet(text, terms) {
    const low = text.toLowerCase();
    let at = -1;
    terms.forEach((w) => {
      const i = low.indexOf(w);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    });
    const start = Math.max(0, at - 80);
    const end = Math.min(text.length, Math.max(at, 0) + 170);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }
  function highlight(text, terms) {
    let html = esc(text);
    terms.forEach((w) => {
      const pattern = esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(new RegExp('(' + pattern + ')(?![^<]*>)', 'gi'), '<mark>$1</mark>');
    });
    return html;
  }

  async function viewSearch([query]) {
    const q = (query || '').trim();
    app.innerHTML = `
      <header class="page-head"><h1>Search</h1><p class="page-lede">Find any term in the lessons and flashcards.</p></header>
      <form id="search-form" class="search-form" role="search">
        <label class="sr-only" for="search-q">Search the lessons and flashcards</label>
        <div class="search-box">${icon('search')}<input class="input" id="search-q" type="search" name="q" value="${esc(q)}" placeholder="Try breakpoint, 529 plan or wash sale" autocomplete="off"></div>
        <button class="btn btn-primary" type="submit">Search</button>
      </form>
      <div id="results" class="stack" aria-live="polite"></div>`;
    const form = document.getElementById('search-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = String(new FormData(form).get('q') || '').trim();
      if (v) location.hash = '#/search/' + encodeURIComponent(v);
    });
    if (!q) {
      form.querySelector('input').focus();
      return;
    }
    const out = document.getElementById('results');
    out.innerHTML = '<p class="loading">Searching…</p>';
    try {
      if (!SEARCH) SEARCH = await fetchJSON(DATA.manifest.searchIndex + DATA.v);
    } catch (e) {
      out.innerHTML = errorPanel("Couldn't load the search index", e.message);
      return;
    }
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (s) => terms.every((w) => s.toLowerCase().includes(w));
    const lessonHits = SEARCH.filter((e) => hit(e.h + ' ' + e.x)).slice(0, 40);
    const cardHits = DATA.cards.filter((c) => hit(c.front + ' ' + c.back)).slice(0, 40);
    const topicLabel = (id) => (DATA.topics[id] ? `${id} ${DATA.topics[id].title}` : id);
    out.innerHTML = `
      <p class="result-count">${lessonHits.length || cardHits.length ? `${plural(lessonHits.length, 'lesson passage')} and ${plural(cardHits.length, 'flashcard')} match “${esc(q)}”.` : `Nothing matches “${esc(q)}”. Try a shorter word or a different term.`}</p>
      ${lessonHits.length ? `<section class="panel"><h2>In the lessons<span class="count">${lessonHits.length}</span></h2><ul class="results">${lessonHits.map((e) => `
        <li><a href="#/lesson/${esc(e.t)}">${esc(topicLabel(e.t))}${e.h ? `: ${esc(e.h)}` : ''}</a><p>${highlight(snippet(e.x, terms), terms)}</p></li>`).join('')}</ul></section>` : ''}
      ${cardHits.length ? `<section class="panel"><h2>In the flashcards<span class="count">${cardHits.length}</span></h2><ul class="results">${cardHits.map((c) => `
        <li><strong>${highlight(c.front, terms)}</strong><p>${highlight(c.back, terms)}</p>${c.topic ? `<p class="note">${esc(topicLabel(c.topic))}</p>` : ''}</li>`).join('')}</ul></section>` : ''}`;
  }

  /* ---------- practice and review (instant feedback) ---------- */

  function viewPractice(params) {
    if (params[0] === 'topic' && DATA.topics[params[1]]) return startPractice({ topic: params[1] }, 25, false);
    if (params[0] === 'section' && DATA.sections.some((s) => String(s.id) === params[1])) return startPractice({ section: Number(params[1]) }, 25, false);
    const opts = ['<option value="all">All available questions (' + DATA.questions.length + ')</option>']
      .concat(DATA.sections.map((s) => {
        const n = sectionQs(s.id).length;
        return n ? `<option value="s:${s.id}">Section ${s.id}: ${esc(s.title)} (${n})</option>` : '';
      }))
      .concat(Object.values(DATA.topics).map((t) => {
        const n = topicQs(t.id).length;
        return n ? `<option value="t:${t.id}">${t.id} ${esc(t.title)} (${n})</option>` : '';
      })).join('');
    const quick = DATA.sections.map((s) => {
      const st = stats(sectionQs(s.id));
      if (!st.total) return '';
      return `<li><a href="#/practice/section/${s.id}"><span><strong>Section ${s.id}</strong><span class="q-title">${esc(s.title)}</span></span><span class="q-count">${st.total} questions${st.acc !== null ? `<br>${st.acc}% correct` : ''}</span></a></li>`;
    }).join('');
    app.innerHTML = `
      <header class="page-head">
        <h1>Practice</h1>
        <p class="page-lede">Answer a question and see the explanation right away. Anything you miss goes to your review list.</p>
      </header>
      <div class="split">
        <form id="practice-form" class="panel">
          <h2>Build a practice set</h2>
          <label class="field"><span class="field-label">Questions from</span><select class="select" name="scope">${opts}</select></label>
          <fieldset class="field">
            <legend class="field-label">How many</legend>
            <div class="segmented">
              <label><input type="radio" name="count" value="10"><span>10</span></label>
              <label><input type="radio" name="count" value="25" checked><span>25</span></label>
              <label><input type="radio" name="count" value="50"><span>50</span></label>
              <label><input type="radio" name="count" value="0"><span>All</span></label>
            </div>
          </fieldset>
          <label class="checkbox"><input type="checkbox" name="fresh"> Show questions I haven't tried first</label>
          <div class="form-foot">
            <button class="btn btn-primary btn-lg" type="submit">Start practice</button>
            <p class="kbd-hint">Press <kbd>1</kbd> to <kbd>4</kbd> to answer and <kbd>Enter</kbd> for the next question.</p>
          </div>
        </form>
        <section class="panel">
          <h2>25 questions from one section</h2>
          <ul class="quick-list">${quick}</ul>
        </section>
      </div>`;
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
      app.innerHTML = errorPanel('No questions here yet', 'Pick another topic or section.');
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

  const quizTitle = (s) => (s.mode === 'review' ? 'Review' : `Practice: ${s.label}`);

  function renderQuizQuestion() {
    const s = session;
    const item = s.queue[s.i];
    const q = DATA.byId[item.id];
    const t = DATA.topics[q.topic];
    s.answered = false;
    app.innerHTML = `
      <div class="quiz">
        <div class="quiz-bar"><span class="quiz-label">${esc(quizTitle(s))}</span><span class="quiz-count">Question ${s.i + 1} of ${s.queue.length}</span></div>
        <div class="progress"><span style="width:${pct(s.i, s.queue.length)}%"></span></div>
        <article class="sheet question" aria-labelledby="stem">
          <div class="q-meta"><span class="chip">${esc(q.topic)} ${esc(t ? t.title : '')}</span>${q.difficulty ? `<span class="chip diff-${esc(q.difficulty)}">${esc(cap(q.difficulty))}</span>` : ''}</div>
          <h2 class="stem" id="stem">${esc(q.question)}</h2>
          <div class="choices" role="group" aria-label="Answer choices">
            ${item.order.map((ci, k) => `<button class="choice" data-k="${k}"><span class="bubble">${LETTERS[k]}</span><span class="choice-text">${esc(q.choices[ci])}</span><span class="choice-state"></span></button>`).join('')}
          </div>
          <div id="feedback" aria-live="polite"></div>
        </article>
        <p class="kbd-hint">Press <kbd>1</kbd> to <kbd>4</kbd> to answer and <kbd>Enter</kbd> for the next question.</p>
      </div>`;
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
      const state = b.querySelector('.choice-state');
      b.disabled = true;
      if (item.order[kk] === q.answer) {
        b.classList.add('right');
        state.innerHTML = icon('check');
      } else if (kk === k) {
        b.classList.add('wrong');
        state.innerHTML = icon('x');
      } else {
        b.classList.add('dim');
      }
    });
    const last = s.i === s.queue.length - 1;
    document.getElementById('feedback').innerHTML = `
      <div class="feedback ${correct ? 'ok' : 'bad'}">
        <p class="verdict">${icon(correct ? 'check' : 'x')}${correct ? 'Correct' : 'Incorrect'}</p>
        <p>${esc(q.explanation)}</p>
        ${q.source ? `<p class="cite">Source: <a href="${esc(q.source.url)}" target="_blank" rel="noopener">${esc(q.source.label)}</a></p>` : ''}
        ${!correct && s.mode === 'practice' ? `<p class="note">Added to your review list. <a href="#/lesson/${esc(q.topic)}">Re-read lesson ${esc(q.topic)}</a></p>` : ''}
        ${requeuedNow ? '<p class="note">It comes back once more at the end of this round.</p>' : ''}
      </div>
      <div class="quiz-next"><button class="btn btn-primary btn-lg" id="next-btn">${last ? 'See results' : 'Next question'}</button></div>`;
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
    const verdict = score >= READY_SCORE ? 'Strong. Keep it there.' : score >= PASSING ? 'Near the passing line. Review the misses.' : 'Re-read the lesson, then retry your misses.';
    app.innerHTML = `
      <div class="quiz stack">
        <section class="sheet">
          <p class="result-kicker">${esc(quizTitle(s))}</p>
          <div class="score-line"><span class="score-big">${score}%</span><span class="score-sub">${right} of ${total} correct</span></div>
          ${scale(score)}
          <p class="verdict-text">${verdict}</p>
          <div class="actions">
            ${dueIds().length ? '<a class="btn btn-primary" href="#/review">Review missed questions</a>' : ''}
            <a class="btn" href="#/practice">More practice</a>
            <a class="btn btn-quiet" href="#/">Your next step</a>
          </div>
        </section>
        ${missed.length ? `<section class="panel"><h2>Missed this round<span class="count">${missed.length}</span></h2><ol class="answer-list">${missed.map((q) => `
          <li class="bad"><span class="ans-mark">${icon('x')}</span><div><p class="ans-q">${esc(q.question)}</p><p class="ans-a">Correct answer: <strong>${esc(q.choices[q.answer])}</strong></p></div></li>`).join('')}</ol></section>` : ''}
      </div>`;
    window.scrollTo(0, 0);
  }

  function viewReview() {
    const due = dueIds();
    const known = Object.keys(STATE.q).filter((id) => DATA.byId[id]);
    const box = (b) => known.filter((id) => STATE.q[id].box === b).length;
    const mastered = known.filter((id) => STATE.q[id].box >= 6).length;
    const boxes = [
      { n: box(1), label: 'Box 1', when: 'Due now', cls: box(1) ? 'now' : '' },
      { n: box(2), label: 'Box 2', when: 'Back in 1 day' },
      { n: box(3), label: 'Box 3', when: 'Back in 3 days' },
      { n: box(4), label: 'Box 4', when: 'Back in 7 days' },
      { n: box(5), label: 'Box 5', when: 'Back in 14 days' },
      { n: mastered, label: 'Mastered', when: 'Done', cls: mastered ? 'mastered' : '' },
    ];
    app.innerHTML = `
      <header class="page-head">
        <h1>Review</h1>
        <p class="page-lede">Every question you miss lands here. Answer it right and it moves up a box and comes back later: after 1, 3, 7, then 14 days, until it's mastered. Miss it and it starts over.</p>
      </header>
      <div class="stack">
        <section class="panel due-panel">
          <div><p class="due-n">${plural(due.length, 'question')} due now</p><p class="note">${due.length ? 'Missed questions come back right away, then on a widening schedule.' : 'Nothing due. Practice or take a mock, and your misses show up here.'}</p></div>
          ${due.length ? `<button class="btn btn-primary btn-lg" id="start-review">Review ${Math.min(due.length, 50)} now</button>` : '<a class="btn" href="#/practice">Practice</a>'}
        </section>
        <section class="panel">
          <h2>Your review boxes</h2>
          <ol class="boxes">${boxes.map((b) => `<li class="box${b.cls ? ' ' + b.cls : ''}"><span class="box-n">${b.n}</span><span class="box-label">${b.label}</span><span class="box-when">${b.when}</span></li>`).join('')}</ol>
        </section>
      </div>`;
    on('start-review', () => runQuiz('review', 'Review', shuffle(due).slice(0, 50)));
  }

  /* ---------- mock exams (timed, no feedback until the end) ---------- */

  function viewMock() {
    const ready = DATA.sections.map((s) => ({ s, have: sectionQs(s.id).length }));
    const fullReady = ready.every((x) => x.have >= x.s.examQuestions);
    const sectionReady = ready.filter((x) => x.have >= x.s.examQuestions);
    const total = examTotal();
    const recent = STATE.mocks.slice(-5).reverse();
    app.innerHTML = `
      <header class="page-head">
        <h1>Mock exam</h1>
        <p class="page-lede">Timed at the real exam's pace of ${SECONDS_PER_QUESTION} seconds a question, with no feedback until you submit. Flag questions and come back to them, like on test day.</p>
      </header>
      <div class="split">
        <section class="panel exam-card">
          <h2>Full exam</h2>
          <dl class="dl">
            <dt>Questions</dt><dd>${total} <span>in the real exam's section mix</span></dd>
            <dt>Time</dt><dd>${fmtDuration(total * SECONDS_PER_QUESTION)}</dd>
            <dt>Ready rule</dt><dd>${READY_SCORE}% or better <span>on ${READY_RUN} full mocks in a row</span></dd>
          </dl>
          ${weightBar(true)}
          ${fullReady
            ? '<button class="btn btn-primary btn-lg" id="start-full">Start the full mock</button>'
            : `<p class="locked">Unlocks when all four sections have enough questions (${sectionReady.length} of 4 ready).</p>`}
        </section>
        <section class="panel">
          <h2>Section mocks</h2>
          <p class="note">One section at a time, with as many questions as it has on the real exam.</p>
          <ul class="row-list">${sectionReady.map((x) => `<li><span><strong>Section ${x.s.id}</strong><span class="row-title">${esc(x.s.title)}</span><span class="row-meta">${x.s.examQuestions} questions in ${fmtDuration(x.s.examQuestions * SECONDS_PER_QUESTION)}</span></span><button class="btn btn-sm" data-sec="${x.s.id}">Start</button></li>`).join('') || '<li class="note">None ready yet.</li>'}</ul>
        </section>
      </div>
      ${recent.length ? `<section class="panel" style="margin-top:1.25rem"><h2>Recent mocks</h2><div class="table-wrap"><table class="ledger">
        <thead><tr><th>Date</th><th>Exam</th><th class="num">Correct</th><th class="num">Score</th></tr></thead>
        <tbody>${recent.map((h) => `<tr><td>${fmtDate(h.date)}</td><td>${esc(h.label)}</td><td class="num">${h.right} of ${h.total}</td><td class="num"><strong>${h.score}%</strong></td></tr>`).join('')}</tbody>
      </table></div></section>` : ''}`;
    on('start-full', () => startMock(null));
    app.querySelectorAll('[data-sec]').forEach((b) => b.addEventListener('click', () => startMock(Number(b.dataset.sec))));
  }

  function startMock(sectionId) {
    const secs = sectionId ? DATA.sections.filter((s) => s.id === sectionId) : DATA.sections;
    let ids = [];
    secs.forEach((s) => {
      ids = ids.concat(shuffle(sectionQs(s.id)).slice(0, s.examQuestions).map((q) => q.id));
    });
    ids = shuffle(ids);
    session = {
      mode: 'mock',
      kind: sectionId ? 'section' : 'full',
      label: sectionId ? `Section ${sectionId} mock` : 'Full mock exam',
      items: ids.map((id) => ({ id, order: shuffle([0, 1, 2, 3]) })),
      answers: ids.map(() => null),
      flags: new Set(),
      i: 0,
      endsAt: Date.now() + ids.length * SECONDS_PER_QUESTION * 1000,
      done: false,
    };
    document.body.classList.add('exam-mode');
    document.addEventListener('keydown', onKey);
    renderMock();
    window.scrollTo(0, 0);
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
      const box = el.closest('.exam-time');
      if (box) box.classList.toggle('low', left < 300);
    }
    if (left <= 0) submitMock(true);
  }

  function renderMock() {
    const s = session;
    const item = s.items[s.i];
    const q = DATA.byId[item.id];
    const answered = s.answers.filter((a) => a !== null).length;
    const flagged = s.flags.has(s.i);
    const lastQ = s.i === s.items.length - 1;
    const left = (s.endsAt - Date.now()) / 1000;
    app.innerHTML = `
      <div class="exam">
        <header class="exam-bar">
          <div class="exam-title"><strong>SIE practice exam</strong><span>${esc(s.label)}</span></div>
          <div class="exam-count">Question ${s.i + 1} of ${s.items.length}</div>
          <div class="exam-time${left < 300 ? ' low' : ''}" title="Time remaining">${icon('clock')}<span id="timer">${fmtTime(left)}</span><span class="sr-only"> remaining</span></div>
          <a class="exam-exit" href="#/mock">Exit</a>
        </header>
        <div class="exam-body">
          <section class="exam-q" aria-labelledby="stem">
            <div class="exam-q-head">
              <p>Question ${s.i + 1}</p>
              <button class="btn btn-sm flag-btn${flagged ? ' on' : ''}" id="flag" aria-pressed="${flagged}">${icon('flag')}${flagged ? 'Flagged for review' : 'Flag for review'}</button>
            </div>
            <h2 class="stem" id="stem">${esc(q.question)}</h2>
            <div class="choices" role="group" aria-label="Answer choices">
              ${item.order.map((ci, k) => `<button class="choice${s.answers[s.i] === k ? ' picked' : ''}" data-k="${k}" aria-pressed="${s.answers[s.i] === k}"><span class="bubble">${LETTERS[k]}</span><span class="choice-text">${esc(q.choices[ci])}</span><span class="choice-state"></span></button>`).join('')}
            </div>
          </section>
          <aside class="exam-side" aria-label="Question navigator">
            <div class="exam-side-head"><h2>Questions</h2><p class="note">${answered} answered, ${s.flags.size} flagged</p></div>
            <div class="palette">${s.items.map((_, j) => `<button class="pal${s.answers[j] !== null ? ' done' : ''}${s.flags.has(j) ? ' flag' : ''}${j === s.i ? ' here' : ''}" data-j="${j}" aria-label="Question ${j + 1}${s.answers[j] !== null ? ', answered' : ''}${s.flags.has(j) ? ', flagged' : ''}"${j === s.i ? ' aria-current="true"' : ''}>${j + 1}</button>`).join('')}</div>
            <ul class="legend"><li><span class="key key-done"></span>Answered</li><li><span class="key key-flag"></span>Flagged</li><li><span class="key"></span>Not answered</li></ul>
            <button class="btn btn-block" id="submit-any">Submit exam</button>
          </aside>
        </div>
        <footer class="exam-foot">
          <div class="exam-foot-inner">
            <button class="btn" id="prev"${s.i === 0 ? ' disabled' : ''}>${icon('left')}Previous</button>
            <p class="exam-progress">${answered} of ${s.items.length} answered</p>
            ${lastQ ? '<button class="btn btn-primary" id="submit">Submit exam</button>' : `<button class="btn btn-primary" id="next">Next${icon('right')}</button>`}
          </div>
        </footer>
      </div>`;
    app.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => chooseMock(Number(b.dataset.k))));
    app.querySelectorAll('.pal').forEach((b) => b.addEventListener('click', () => {
      session.i = Number(b.dataset.j);
      renderMock();
      window.scrollTo(0, 0);
    }));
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
      window.scrollTo(0, 0);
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
    document.body.classList.remove('exam-mode');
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
    STATE.mocks.push({ date: Date.now(), kind: s.kind, label: s.label, right, total, score, bySection: bySec.map((b) => ({ section: b.sec.id, right: b.right, total: b.total })) });
    saveState();
    const r = readiness();
    const verdict = score >= READY_SCORE ? 'In the ready zone. Keep scoring 80%+ on full mocks.' : score >= PASSING ? 'Near the passing line. Aim for 80%+ before test day.' : 'Not there yet. Review your misses and re-read your weakest lessons.';
    app.innerHTML = `
      <div class="stack" style="max-width:56rem;margin:0 auto">
        <section class="sheet">
          ${timeUp ? '<p class="alert">Time ran out, so your exam was submitted.</p>' : ''}
          <p class="result-kicker">${esc(s.label)}, ${fmtDate(Date.now())}</p>
          <div class="score-line"><span class="score-big">${score}%</span><span class="score-sub">${right} of ${total} correct</span></div>
          ${scale(score)}
          <p class="verdict-text">${verdict}</p>
          ${s.kind === 'full' ? `<p>${r.ready ? `<strong class="yes">You meet the readiness rule:</strong> your last ${READY_RUN} full mocks were all ${READY_SCORE}% or better.` : `Readiness rule: ${READY_SCORE}% or better on ${READY_RUN} full mocks in a row. Your last ${plural(r.last.length, 'full mock')}: ${r.last.map((x) => x.score + '%').join(', ')}.`}</p>` : ''}
          <p class="note">FINRA's passing score is ${PASSING} on a scaled score, so practice percentages are a guide, not a prediction.</p>
          <div class="actions" style="margin-top:1.25rem"><a class="btn btn-primary" href="#/review">Review missed questions</a><a class="btn" href="#/mock">Back to mock exams</a></div>
        </section>
        <section class="panel">
          <h2>By section</h2>
          <div class="table-wrap"><table class="ledger">
            <thead><tr><th>Section</th><th class="num">Correct</th><th>Score</th><th class="num"></th></tr></thead>
            <tbody>${bySec.map((b) => `<tr><td><span class="sec-name"><span class="swatch w${b.sec.id}"></span><span><small>Section ${b.sec.id}</small>${esc(b.sec.title)}</span></span></td><td class="num">${b.right} of ${b.total}</td><td class="meter-cell">${meter(pct(b.right, b.total))}</td><td class="num">${pct(b.right, b.total)}%</td></tr>`).join('')}</tbody>
          </table></div>
        </section>
        <section class="panel">
          <h2>Answers and explanations</h2>
          <ol class="answer-list">
            ${rows.map((row, j) => `<li class="${row.ok ? 'ok' : 'bad'}">
              <span class="ans-mark">${icon(row.ok ? 'check' : 'x')}<span class="sr-only">${row.ok ? 'Correct' : 'Incorrect'}</span></span>
              <div>
                <p class="ans-q"><span class="ans-n">${j + 1}.</span>${esc(row.q.question)}</p>
                <p class="ans-a">${row.pick === null ? 'Not answered' : 'Your answer: ' + esc(row.q.choices[row.pick])}${row.ok ? '' : `<br>Correct answer: <strong>${esc(row.q.choices[row.q.answer])}</strong>`}</p>
                ${row.ok ? '' : `<p class="note">${esc(row.q.explanation)} <a href="#/lesson/${esc(row.q.topic)}">Lesson ${esc(row.q.topic)}</a></p>`}
              </div>
            </li>`).join('')}
          </ol>
        </section>
      </div>`;
    session = null;
    window.scrollTo(0, 0);
  }

  /* ---------- flashcards ---------- */

  function viewFlashcards() {
    const now = Date.now();
    const decks = [{ key: 'all', label: 'All cards', sub: 'Every section', cards: DATA.cards }].concat(
      DATA.sections.map((s) => ({ key: 's' + s.id, label: `Section ${s.id}`, sub: s.title, cards: DATA.cards.filter((c) => c.section === s.id) })).filter((d) => d.cards.length)
    );
    const topics = Object.values(DATA.topics).filter((t) => DATA.cards.some((c) => c.topic === t.id));
    const dueN = DATA.cards.filter((c) => { const r = STATE.cards[c.id]; return r && r.due <= now; }).length;
    const dl = DATA.manifest.downloads || {};
    app.innerHTML = `
      <header class="page-head">
        <h1>Flashcards</h1>
        <p class="page-lede">Key terms and numbers. Flip a card, then mark it Again or Got it. Cards you miss come back sooner.${dueN ? ` ${plural(dueN, 'card')} ${dueN === 1 ? 'is' : 'are'} due again.` : ''}</p>
      </header>
      <div class="stack">
        <section class="panel">
          <h2>Choose a deck</h2>
          <div class="decks">${decks.map((d) => `<button class="deck" data-deck="${d.key}"><strong>${esc(d.label)}</strong><span>${esc(d.sub)}</span><span class="deck-n">${d.cards.length} cards</span></button>`).join('')}</div>
          ${topics.length ? `<form id="topic-deck" class="inline-form"><label class="field"><span class="field-label">Or one topic</span><select class="select" name="t">${topics.map((t) => `<option value="${t.id}">${t.id} ${esc(t.title)} (${DATA.cards.filter((c) => c.topic === t.id).length})</option>`).join('')}</select></label><button class="btn" type="submit">Study this topic</button></form>` : ''}
        </section>
        <section class="panel">
          <h2>Use them in Anki</h2>
          <p>Download the deck, then in Anki choose <strong>File, Import</strong> and pick the file. Each card is tagged by section and topic.</p>
          ${dl.ankiAll ? `<a class="btn" href="${esc(dl.ankiAll)}" download>${icon('download')}Download all cards (.txt)</a>` : ''}
        </section>
      </div>`;
    app.querySelectorAll('[data-deck]').forEach((b) => b.addEventListener('click', () => {
      const d = decks.find((x) => x.key === b.dataset.deck);
      startCards(d.label, d.cards);
    }));
    const form = document.getElementById('topic-deck');
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = String(new FormData(form).get('t'));
      startCards(`${id} ${DATA.topics[id].title}`, DATA.cards.filter((c) => c.topic === id));
    });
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
      <div class="flash-stage">
        <div class="quiz-bar"><span class="quiz-label">Flashcards: ${esc(s.label)}</span><span class="quiz-count">Card ${s.i + 1} of ${s.items.length}</span></div>
        <div class="progress"><span style="width:${pct(s.i, s.items.length)}%"></span></div>
        <section class="flash${s.flipped ? ' flipped' : ''}" id="flash" aria-live="polite">
          <p class="flash-side"><span>${s.flipped ? 'Answer' : 'Term'}</span><span>${t ? esc(c.topic + ' ' + t.title) : ''}</span></p>
          <div class="face">${esc(s.flipped ? c.back : c.front)}</div>
          ${s.flipped ? '' : '<p class="note">Click the card or press Space to flip it</p>'}
        </section>
        <div class="flash-actions">${s.flipped ? '<button class="btn btn-lg" id="again">Again <kbd>1</kbd></button><button class="btn btn-primary btn-lg" id="got">Got it <kbd>2</kbd></button>' : '<button class="btn btn-primary btn-lg" id="flip">Show answer</button>'}</div>
      </div>`;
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
      <div class="flash-stage">
        <section class="sheet">
          <p class="result-kicker">Flashcards: ${esc(s.label)}</p>
          <div class="score-line"><span class="score-big">${s.got}</span><span class="score-sub">of ${s.got + s.again} cards marked Got it</span></div>
          <p>${s.again ? `${plural(s.again, 'card')} marked Again will come back first next time.` : 'You knew every card in this round.'}</p>
          <div class="actions" style="margin-top:1.25rem"><a class="btn btn-primary" href="#/flashcards">Another round</a><a class="btn" href="#/practice">Practice questions</a></div>
        </section>
      </div>`;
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

  /* ---------- progress and readiness ---------- */

  function viewProgress() {
    const now = Date.now();
    const r = readiness();
    const lessons = lessonTopics();
    const readN = lessons.filter((t) => STATE.read[t.id]).length;
    const seals = Array.from({ length: READY_RUN }, (_, k) => {
      const m = r.last[k];
      if (!m) return `<li class="seal-slot"><strong>–</strong>Not taken</li>`;
      return `<li class="seal-slot ${m.score >= READY_SCORE ? 'pass' : 'fail'}"><strong>${m.score}%</strong>${fmtDate(m.date).replace(/,? \d{4}$/, '')}</li>`;
    }).join('');
    const secRows = DATA.sections.map((s) => {
      const st = stats(sectionQs(s.id));
      if (!st.total) return '';
      return `<tr><td><span class="sec-name"><span class="swatch w${s.id}"></span><span><small>Section ${s.id}</small>${esc(s.title)}</span></span></td><td class="num">${s.examQuestions}</td><td class="num">${st.tried} of ${st.total}</td><td class="meter-cell">${meter(st.acc)}</td><td class="num">${st.acc === null ? '–' : st.acc + '%'}</td></tr>`;
    }).join('');
    const rows = Object.values(DATA.topics).map((t) => {
      const qs = topicQs(t.id);
      if (!qs.length && !t.lesson) return '';
      const st = stats(qs);
      const due = qs.filter((q) => isDue(q.id, now)).length;
      return `<tr><td>${t.lesson ? `<a href="#/lesson/${t.id}">${t.id} ${esc(t.title)}</a>` : `${t.id} ${esc(t.title)}`}</td><td class="num">${STATE.read[t.id] ? `<span class="yes">${icon('check')}<span class="sr-only">Read</span></span>` : ''}</td><td class="num">${st.tried} of ${st.total}</td><td class="num">${st.acc === null ? '–' : st.acc + '%'}</td><td class="num">${due || ''}</td></tr>`;
    }).join('');
    const lastScores = r.last.map((m) => m.score + '%').join(', ');
    app.innerHTML = `
      <header class="page-head">
        <h1>Progress</h1>
        <p class="page-lede">Saved in this browser only. Export it to move it to another device.</p>
      </header>
      <div class="stack">
        <section class="panel ready">
          <ol class="seals" aria-label="Your last ${READY_RUN} full mock exams">${seals}</ol>
          <div>
            <h2>Are you ready?</h2>
            ${r.ready
              ? `<p><strong class="yes">Yes, by this kit's rule.</strong> Your last ${READY_RUN} full mocks were all ${READY_SCORE}% or better (${lastScores}).</p>`
              : `<p>Not yet. This kit's rule is <strong>${READY_SCORE}% or better on ${READY_RUN} full mock exams in a row</strong>. ${r.full.length ? `Your last ${plural(r.last.length, 'full mock')}: ${lastScores}.` : "You haven't taken a full mock yet."}</p>`}
            <p class="note">Before you book, also take FINRA's free official practice test as an outside check. FINRA scores the real exam on a scale, so practice percentages are a guide, not a promise.</p>
            <div class="actions"><a class="btn btn-primary" href="#/mock">Mock exams</a><a class="btn" href="${FINRA_PRACTICE_TEST}" target="_blank" rel="noopener">FINRA's practice test</a></div>
          </div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>By exam section</h2><span class="note">${readN} of ${lessons.length} lessons read</span></div>
          <div class="table-wrap"><table class="ledger">
            <thead><tr><th>Section</th><th class="num">On the exam</th><th class="num">Tried</th><th>Accuracy</th><th class="num"></th></tr></thead>
            <tbody>${secRows || '<tr><td colspan="5" class="note">No questions yet.</td></tr>'}</tbody>
          </table></div>
        </section>
        <section class="panel">
          <h2>By topic</h2>
          <div class="table-wrap"><table class="ledger">
            <thead><tr><th>Topic</th><th class="num">Read</th><th class="num">Tried</th><th class="num">Correct</th><th class="num">Due</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="note">No topics yet.</td></tr>'}</tbody>
          </table></div>
        </section>
        ${STATE.mocks.length ? `<section class="panel"><h2>Mock exams</h2><div class="table-wrap"><table class="ledger">
          <thead><tr><th>Date</th><th>Exam</th><th class="num">Correct</th><th class="num">Score</th></tr></thead>
          <tbody>${STATE.mocks.slice().reverse().map((h) => `<tr><td>${new Date(h.date).toLocaleString()}</td><td>${esc(h.label)}</td><td class="num">${h.right} of ${h.total}</td><td class="num"><strong>${h.score}%</strong></td></tr>`).join('')}</tbody>
        </table></div></section>` : ''}
        <section class="panel">
          <h2>Your data</h2>
          <p class="note">Move your progress to another browser with Export and Import.</p>
          <div class="actions">
            <button class="btn" id="export">${icon('download')}Export progress</button>
            <label class="btn">Import progress<input type="file" id="import" accept="application/json,.json" hidden></label>
            <button class="btn btn-danger" id="reset">Reset all progress</button>
          </div>
        </section>
      </div>`;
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
        STATE = normalizeState(s);
        saveState();
        updateDueBadge();
        viewProgress();
      } catch (err) {
        alert('Could not import: ' + err.message);
      }
    });
    on('reset', () => {
      if (!confirm('Erase all progress saved in this browser?')) return;
      STATE = blankState();
      saveState();
      updateDueBadge();
      viewProgress();
    });
  }

  function viewNotFound() {
    app.innerHTML = `
      <header class="page-head">
        <h1>Page not found</h1>
        <p class="page-lede">There's nothing at this address. It may have moved.</p>
      </header>
      <a class="btn btn-primary" href="#/">Go to the home page</a>`;
  }

  /* ---------- start ---------- */

  (async () => {
    try {
      DATA = await loadData();
    } catch (e) {
      app.innerHTML = errorPanel("Couldn't load the study content", e.message,
        'If you opened index.html straight from your computer, serve the folder instead: run <code>python3 -m http.server</code> in it, then open http://localhost:8000.');
      return;
    }
    updateDueBadge();
    route();
  })();
})();
