#!/usr/bin/env python3
"""Validate the SIE Study Kit content and build the generated files.

    python3 scripts/build.py           validate, then write the generated files
    python3 scripts/build.py --check   validate and fail if any generated file is stale (used in CI)

Generated files (never edit them by hand):
    content/manifest.json             what the site loads
    content/search-index.json         lesson text for the site's search
    downloads/sie-flashcards-all.txt  every flashcard, ready to import into Anki
    downloads/sie-study-guide.md      every lesson as one document, for reading only
    README.md                         only the table between the stats markers

Standard library only, so anyone can run it.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
TOPICS_FILE = CONTENT / "topics.json"
MANIFEST_FILE = CONTENT / "manifest.json"
SEARCH_FILE = CONTENT / "search-index.json"
ANKI_ALL = ROOT / "downloads" / "sie-flashcards-all.txt"
GUIDE = ROOT / "downloads" / "sie-study-guide.md"
README = ROOT / "README.md"
STATS_START, STATS_END = "<!-- stats:start -->", "<!-- stats:end -->"

ID_RE = re.compile(r"^(\d+\.\d+)-(\d{3})$")
TOPIC_TAG_RE = re.compile(r"::(\d+\.\d+)(?:\s|$)")
# Choices are shuffled on screen, so no choice may point at another one.
ORDER_WORDS = re.compile(r"\b(all|none) of the above\b|\bboth [a-d] and [a-d]\b|\b[a-d] and [a-d] only\b", re.I)
DIFFICULTIES = {"easy", "medium", "hard"}
ANKI_HEADER = "#separator:tab\n#html:false\n#tags column:3\n"


def section_number(path):
    return int(re.findall(r"\d+", path.stem)[0])


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def plain(md):
    """Markdown to plain text, for the search index."""
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", md)
    s = re.sub(r"^\s*\|?\s*:?-{3,}.*$", "", s, flags=re.M)  # table separator rows
    s = re.sub(r"^\s*(?:[-*]|\d+\.|>)\s+", "", s, flags=re.M)
    s = re.sub(r"[*`]", "", s).replace("|", " ")
    return re.sub(r"\s+", " ", s).strip()


def search_entries(topic_id, md):
    """Split a lesson into passages by heading, leaving out the Sources list."""
    chunks, head, buf = [], "", []
    for line in md.splitlines():
        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            if buf:
                chunks.append((head, "\n".join(buf)))
            head, buf = (m.group(2).strip() if len(m.group(1)) > 1 else ""), []
        else:
            buf.append(line)
    if buf:
        chunks.append((head, "\n".join(buf)))
    out = []
    for head, body in chunks:
        if head.lower() == "sources":
            continue
        text = plain(body)
        if text:
            out.append({"t": topic_id, "h": head, "x": text})
    return out


def slug(text):
    """GitHub-style heading anchor."""
    return re.sub(r"[^\w\- ]", "", text.strip().lower()).replace(" ", "-")


def study_guide(topics, lessons):
    lines = [
        "# SIE Study Kit: the whole guide",
        "",
        "Every lesson of the SIE Study Kit in one document, in the order of FINRA's content outline. "
        "Unofficial study material, not affiliated with or endorsed by FINRA. "
        "Rules and dollar limits change, so check current details at https://www.finra.org/sie.",
        "",
        f"- Practice questions, timed mock exams and flashcards: {topics['site']}",
        f"- Source and license (content CC BY 4.0, code MIT): {topics['repo']}",
        "",
        "## Contents",
        "",
    ]
    present = [(s, [t for t in s["topics"] if t["id"] in lessons]) for s in topics["sections"]]
    present = [(s, ts) for s, ts in present if ts]
    for s, ts in present:
        title = f"Section {s['id']}: {s['title']}"
        lines.append(f"- [{title}](#{slug(title)})")
        for t in ts:
            name = f"{t['id']} {t['title']}"
            lines.append(f"  - [{name}](#{slug(name)})")
    for s, ts in present:
        lines += ["", "---", "", f"# Section {s['id']}: {s['title']}", "",
                  f"{s['examQuestions']} of the {topics['exam']['scored']} scored exam questions.", ""]
        for t in ts:
            md = re.sub(r"^(#{1,5}) ", lambda m: "#" + m.group(1) + " ", lessons[t["id"]].strip(), flags=re.M)
            lines += [md, ""]
    return "\n".join(lines).rstrip() + "\n"


def stats_table(topics, q_count, c_count, lessons):
    rows = ["| Section | On the exam | Lessons | Practice questions | Flashcards |", "| --- | --- | --- | --- | --- |"]
    totals = [0, 0, 0, 0]
    for s in topics["sections"]:
        ids = [t["id"] for t in s["topics"]]
        nl = sum(1 for i in ids if i in lessons)
        nq = sum(q_count.get(i, 0) for i in ids)
        nc = sum(c_count.get(i, 0) for i in ids)
        rows.append(f"| {s['id']}. {s['title']} | {s['examQuestions']} questions | {nl} of {len(ids)} | {nq} | {nc} |")
        totals = [totals[0] + nl, totals[1] + len(ids), totals[2] + nq, totals[3] + nc]
    rows.append(f"| **Total** | **{topics['exam']['scored']} questions** | **{totals[0]} of {totals[1]}** | **{totals[2]}** | **{totals[3]}** |")
    return "\n".join(rows)


def main():
    check_only = "--check" in sys.argv
    errors, notes = [], []

    topics = load_json(TOPICS_FILE)
    topic_info = {t["id"]: t for s in topics["sections"] for t in s["topics"]}
    topic_section = {t["id"]: s["id"] for s in topics["sections"] for t in s["topics"]}

    # Questions
    q_files = sorted((CONTENT / "questions").glob("section-*.json"), key=section_number)
    seen_ids, seen_stems, q_count = set(), {}, {}
    for path in q_files:
        data = load_json(path)
        section = data.get("section")
        if section != section_number(path):
            errors.append(f"{path.name}: 'section' should be {section_number(path)}")
        for n, q in enumerate(data.get("questions", []), 1):
            qid = q.get("id", "")
            m = ID_RE.match(qid)
            if not m:
                errors.append(f"{path.name} #{n}: bad id {qid!r} (use like 1.1-001)")
                continue
            if qid in seen_ids:
                errors.append(f"{qid}: duplicate id")
            seen_ids.add(qid)
            topic = q.get("topic")
            if topic != m.group(1):
                errors.append(f"{qid}: topic {topic!r} doesn't match the id")
            elif topic not in topic_section:
                errors.append(f"{qid}: unknown topic {topic!r}")
            elif topic_section[topic] != section:
                errors.append(f"{qid}: topic {topic} isn't in section {section}")
            if q.get("difficulty") not in DIFFICULTIES:
                errors.append(f"{qid}: difficulty must be one of {sorted(DIFFICULTIES)}")
            stem = (q.get("question") or "").strip()
            if len(stem) < 15:
                errors.append(f"{qid}: question text is too short")
            key = re.sub(r"\W+", " ", stem.lower()).strip()
            if key in seen_stems:
                errors.append(f"{qid}: same question text as {seen_stems[key]}")
            seen_stems[key] = qid
            choices = q.get("choices")
            if not (isinstance(choices, list) and len(choices) == 4 and all(isinstance(c, str) and c.strip() for c in choices)):
                errors.append(f"{qid}: needs exactly 4 non-empty choices")
            else:
                if len({c.strip().lower() for c in choices}) != 4:
                    errors.append(f"{qid}: two choices are the same")
                for c in choices:
                    if ORDER_WORDS.search(c):
                        errors.append(f"{qid}: choice {c!r} refers to other choices, but choices are shuffled")
            answer = q.get("answer")
            if not (isinstance(answer, int) and not isinstance(answer, bool) and 0 <= answer <= 3):
                errors.append(f"{qid}: answer must be the index 0-3 of the correct choice")
            if len((q.get("explanation") or "").strip()) < 20:
                errors.append(f"{qid}: explanation is missing or too short")
            source = q.get("source") or {}
            if not (isinstance(source.get("label"), str) and source["label"].strip() and str(source.get("url", "")).startswith("https://")):
                errors.append(f"{qid}: source needs a label and an https:// url")
            if topic in topic_section:
                q_count[topic] = q_count.get(topic, 0) + 1

    # Flashcards (Anki import format)
    c_files = sorted((CONTENT / "flashcards").glob("section-*.tsv"), key=section_number)
    c_count, fronts, anki_lines = {}, {}, []
    for path in c_files:
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip() or line.startswith("#"):
                continue
            where = f"{path.name} line {n}"
            parts = line.split("\t")
            if len(parts) != 3:
                errors.append(f"{where}: needs front<TAB>back<TAB>tags")
                continue
            front, back, tags = (p.strip() for p in parts)
            if not front or not back:
                errors.append(f"{where}: empty front or back")
            m = TOPIC_TAG_RE.search(tags)
            if not m or m.group(1) not in topic_section:
                errors.append(f"{where}: tags need a topic, like SIE::S1::1.1")
            else:
                c_count[m.group(1)] = c_count.get(m.group(1), 0) + 1
            k = front.lower()
            if k in fronts:
                errors.append(f"{where}: same front as {fronts[k]}")
            fronts[k] = where
            anki_lines.append(f"{front}\t{back}\t{tags}")

    # Lessons: one per topic, a fixed first line, exam traps and sources
    lesson_files = sorted((CONTENT / "lessons").glob("*.md"))
    lessons = {}
    for p in lesson_files:
        tid = p.stem
        if tid not in topic_info:
            errors.append(f"lessons/{p.name}: no topic {tid} in topics.json")
            continue
        text = p.read_text(encoding="utf-8")
        first = next((l for l in text.splitlines() if l.strip()), "")
        expected = f"# {tid} {topic_info[tid]['title']}"
        if first.strip() != expected:
            errors.append(f"lessons/{p.name}: first line should be '{expected}'")
        for heading in ("## Exam traps", "## Sources"):
            if not re.search(rf"^{re.escape(heading)}\s*$", text, re.M):
                errors.append(f"lessons/{p.name}: missing a '{heading}' section")
        if "](https://" not in text:
            errors.append(f"lessons/{p.name}: no https source links")
        lessons[tid] = text

    if errors:
        for e in errors:
            print("ERROR:", e)
        print(f"\n{len(errors)} problem(s) found.")
        sys.exit(1)

    for tid, t in topic_info.items():
        target = t.get("target")
        if tid in lessons and target and q_count.get(tid, 0) < target:
            notes.append(f"{tid} has {q_count.get(tid, 0)} of its {target} target questions")
        if q_count.get(tid) and tid not in lessons:
            notes.append(f"{tid} has questions but no lesson yet")

    digest = hashlib.sha256()
    for p in [TOPICS_FILE, *q_files, *c_files, *lesson_files]:
        digest.update(p.read_bytes())

    sections = [
        {
            **{k: v for k, v in s.items() if k != "topics"},
            "topics": [
                {**t, "lesson": f"content/lessons/{t['id']}.md" if t["id"] in lessons else None,
                 "questions": q_count.get(t["id"], 0), "cards": c_count.get(t["id"], 0)}
                for t in s["topics"]
            ],
        }
        for s in topics["sections"]
    ]
    manifest = {
        "version": digest.hexdigest()[:12],
        "repo": topics["repo"],
        "site": topics["site"],
        "exam": topics["exam"],
        "sections": sections,
        "questionFiles": [f"content/questions/{p.name}" for p in q_files],
        "flashcardFiles": [f"content/flashcards/{p.name}" for p in c_files],
        "searchIndex": "content/search-index.json",
        "downloads": {"ankiAll": "downloads/sie-flashcards-all.txt", "guide": "downloads/sie-study-guide.md"},
        "totals": {"questions": sum(q_count.values()), "lessons": len(lessons), "cards": sum(c_count.values())},
    }

    entries = []
    for s in topics["sections"]:
        for t in s["topics"]:
            if t["id"] in lessons:
                entries += search_entries(t["id"], lessons[t["id"]])

    outputs = {
        MANIFEST_FILE: json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        SEARCH_FILE: json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + "\n",
        ANKI_ALL: ANKI_HEADER + "\n".join(anki_lines) + "\n",
        GUIDE: study_guide(topics, lessons),
    }
    readme = README.read_text(encoding="utf-8")
    if STATS_START in readme and STATS_END in readme:
        a = readme.index(STATS_START) + len(STATS_START)
        b = readme.index(STATS_END)
        outputs[README] = readme[:a] + "\n" + stats_table(topics, q_count, c_count, lessons) + "\n" + readme[b:]
    else:
        notes.append(f"README.md has no {STATS_START} ... {STATS_END} block, so its stats table wasn't updated")

    if check_only:
        stale = [str(p.relative_to(ROOT)) for p, text in outputs.items() if not p.exists() or p.read_text(encoding="utf-8") != text]
        if stale:
            for s in stale:
                print(f"ERROR: {s} is out of date. Run: python3 scripts/build.py")
            sys.exit(1)
    else:
        for p, text in outputs.items():
            p.parent.mkdir(exist_ok=True)
            p.write_text(text, encoding="utf-8")

    for n in notes:
        print("NOTE:", n)
    t = manifest["totals"]
    print(f"OK: {t['questions']} questions, {t['lessons']} lessons, {t['cards']} flashcards")


if __name__ == "__main__":
    main()
