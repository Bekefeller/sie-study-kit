# Contributing

Thanks for helping. People use this to pass a licensing exam, so accuracy matters more than volume.

## Report an error

Open an issue with the **Report an error** template. Say where it is (a question id like `1.2-007`, a lesson topic like `1.3`, or a flashcard front), what's wrong, and link a source.

## Ground rules for content

- **Original only.** Don't copy FINRA's outline wording, questions from prep companies, or anything presented as a real exam question.
- **Source every fact**, with a public primary source where possible: SEC and Investor.gov, FINRA rules, the Federal Reserve, statutes and regulations (Cornell LII is fine), MSRB, SIPC, FDIC.
- **Plain English.** Short sentences. Define a term the first time it appears.

## Questions: `content/questions/section-N.json`

```json
{
  "id": "1.2-025",
  "topic": "1.2",
  "difficulty": "medium",
  "question": "A market maker quotes ...",
  "choices": ["...", "...", "...", "..."],
  "answer": 2,
  "explanation": "Why the right answer is right, and the trap if there is one.",
  "source": { "label": "SEC: Spread", "url": "https://www.sec.gov/answers/spread.htm" }
}
```

- `id` is the topic plus a three-digit number. Never reuse or renumber an id: people's progress is saved by id.
- Exactly four choices. `answer` is the index (0 to 3) of the right one.
- Choices are shuffled on screen, so no "all of the above", "none of the above" or "both A and B".
- `difficulty` is `easy`, `medium` or `hard`.

## Flashcards: `content/flashcards/section-N.tsv`

One card per line: `front<TAB>back<TAB>tags`, plain text, with tags like `SIE::S1::1.2`. Keep the three `#` header lines at the top so Anki can import the file as is.

## Lessons: `content/lessons/<topic>.md`

The site renders a small Markdown subset: headings, paragraphs, **bold**, *italic*, `code`, https links, bullet and numbered lists (one level of nesting), blockquotes and pipe tables. End each lesson with **Exam traps** and **Sources**.

## Before you open a pull request

```
python3 scripts/build.py
```

This checks every content file and rebuilds `content/manifest.json` and `downloads/sie-flashcards-all.txt`. Commit those two files with your change. CI runs `python3 scripts/build.py --check` on every push and pull request.

## License

By contributing, you agree that your content is licensed CC BY 4.0 and your code MIT, as described in the [README](README.md).
