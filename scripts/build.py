#!/usr/bin/env python3
"""Validate the SIE Study Kit content and build the generated files.

    python3 scripts/build.py           validate, then write content/manifest.json
                                       and downloads/sie-flashcards-all.txt
    python3 scripts/build.py --check   validate and fail if those files are stale (used in CI)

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
ANKI_ALL = ROOT / "downloads" / "sie-flashcards-all.txt"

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


def main():
    check_only = "--check" in sys.argv
    errors = []

    topics = load_json(TOPICS_FILE)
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

    # Lessons
    lessons = {t: f"content/lessons/{t}.md" for t in topic_section if (CONTENT / "lessons" / f"{t}.md").exists()}

    if errors:
        for e in errors:
            print("ERROR:", e)
        print(f"\n{len(errors)} problem(s) found.")
        sys.exit(1)

    digest = hashlib.sha256()
    for p in [TOPICS_FILE, *q_files, *c_files, *sorted((CONTENT / "lessons").glob("*.md"))]:
        digest.update(p.read_bytes())

    sections = [
        {
            **{k: v for k, v in s.items() if k != "topics"},
            "topics": [
                {**t, "lesson": lessons.get(t["id"]), "questions": q_count.get(t["id"], 0), "cards": c_count.get(t["id"], 0)}
                for t in s["topics"]
            ],
        }
        for s in topics["sections"]
    ]
    manifest = {
        "version": digest.hexdigest()[:12],
        "repo": topics["repo"],
        "exam": topics["exam"],
        "sections": sections,
        "questionFiles": [f"content/questions/{p.name}" for p in q_files],
        "flashcardFiles": [f"content/flashcards/{p.name}" for p in c_files],
        "downloads": {"ankiAll": "downloads/sie-flashcards-all.txt"},
        "totals": {"questions": sum(q_count.values()), "lessons": len(lessons), "cards": sum(c_count.values())},
    }
    manifest_text = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    anki_text = ANKI_HEADER + "\n".join(anki_lines) + "\n"

    if check_only:
        stale = [
            str(p.relative_to(ROOT))
            for p, text in ((MANIFEST_FILE, manifest_text), (ANKI_ALL, anki_text))
            if not p.exists() or p.read_text(encoding="utf-8") != text
        ]
        if stale:
            for s in stale:
                print(f"ERROR: {s} is out of date. Run: python3 scripts/build.py")
            sys.exit(1)
    else:
        MANIFEST_FILE.write_text(manifest_text, encoding="utf-8")
        ANKI_ALL.parent.mkdir(exist_ok=True)
        ANKI_ALL.write_text(anki_text, encoding="utf-8")

    t = manifest["totals"]
    print(f"OK: {t['questions']} questions, {t['lessons']} lessons, {t['cards']} flashcards")


if __name__ == "__main__":
    main()
