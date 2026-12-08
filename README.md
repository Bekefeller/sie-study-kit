# SIE Study Kit

Free, open study material for FINRA's Securities Industry Essentials (SIE) exam: lessons, practice questions with explanations, timed mock exams, spaced review and an Anki flashcard deck.

- **Study online:** https://bekefeller.github.io/sie-study-kit/
- **Just want to read?** Open [the whole guide as one file](downloads/sie-study-guide.md), or use the **Read** page on the site (you can print it or save it as a PDF).

> **Unofficial.** Not affiliated with or endorsed by FINRA. Every question here is original and written from public sources. None of them are real exam questions.

## What's in it

<!-- stats:start -->
| Section | On the exam | Lessons | Practice questions | Flashcards |
| --- | --- | --- | --- | --- |
| 1. Knowledge of Capital Markets | 12 questions | 4 of 4 | 96 | 70 |
| 2. Understanding Products and Their Risks | 33 questions | 10 of 10 | 285 | 98 |
| 3. Understanding Trading, Customer Accounts and Prohibited Activities | 23 questions | 11 of 11 | 193 | 83 |
| 4. Overview of the Regulatory Framework | 7 questions | 3 of 3 | 62 | 24 |
| **Total** | **75 questions** | **28 of 28** | **636** | **275** |
<!-- stats:end -->

The practice bank is weighted like the real exam (12 / 33 / 23 / 7 questions per section), so a full mock draws from every section in the right proportions.

## Two ways to use it

**Study mode**

- **Your next step:** the home page tells you what to do next: read the next lesson, drill a weak topic, clear your reviews, or take a mock.
- **Lessons:** a short read per topic, ending with exam traps and sources. Mark each one as read.
- **Practice:** drill a section or a single topic. You see right away whether you're right, why, and the source.
- **Mock exam:** timed like the real exam (84 seconds per question): the full 75 questions in the real section mix, or one section at a time.
- **Review:** every question you miss comes back right away, then after 1, 3, 7 and 14 days, until you've got it.
- **Flashcards:** by section or by topic, or download the Anki deck.
- **Search:** find any term across the lessons and flashcards.
- **Progress:** accuracy by section and topic, plus a readiness check.

**Read mode** (no quizzes)

- The **Read** page shows every lesson in exam order on one page, with a table of contents. Tick "Show each topic's practice questions with answers" to read the questions too.
- Print it or save it as a PDF from the Read page.
- Or open [`downloads/sie-study-guide.md`](downloads/sie-study-guide.md): the whole guide as one file, which GitHub shows formatted.

Your progress is saved in your browser only. Nothing is sent anywhere. To move it to another device, use **Export** and **Import** on the Progress page.

Keyboard: 1 to 4 (or A to D) to answer, Enter for the next question, Space to flip a card.

## Am I ready?

The kit's rule: score **80% or better on three full mock exams in a row**, then take [FINRA's free official practice test](https://www.finra.org/registration-exams-ce/qualification-exams/securities-industry-essentials-exam-sie-practice-test) as an outside check. FINRA scores the real exam on a scale, so practice percentages are a guide, not a promise. The Progress page tracks the rule for you.

## Rules that changed recently

The content reflects the rules in effect in December 2026. Recent and coming changes the lessons cover:

- **Gifts:** FINRA's gift limit rose from $100 to $300 per person per year (effective March 30, 2026).
- **Day trading:** the pattern day trader rule and its $25,000 minimum were replaced by intraday margin standards (effective June 4, 2026).
- **SIE retakes:** from January 19, 2027, the wait after a failed attempt drops to 15 days (60 days after a third failure).
- **Coming:** performance projections allowed in communications under conditions (February 1, 2027), and one outside activities rule, Rule 3290, replacing Rules 3270 and 3280 (October 25, 2027).

Each lesson says which rule applies now and what's changing. Spot something outdated? Please report it.

## Flashcards in Anki

1. Download [`downloads/sie-flashcards-all.txt`](downloads/sie-flashcards-all.txt). On GitHub, use the **Download raw file** button.
2. In Anki on a computer, choose **File → Import** and pick the file.
3. Anki reads the settings from the file's header. Choose the **Basic** note type and a deck, then click **Import**.

Cards are tagged by section and topic (for example `SIE::S2::2.3`), so you can study one topic at a time.

## Run it on your computer

```bash
git clone https://github.com/Bekefeller/sie-study-kit.git
cd sie-study-kit
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from the folder won't work, because browsers block a page from loading other local files.

## About the exam

| | |
| --- | --- |
| Questions | 75 scored, plus 10 unscored (85 in all) |
| Time | 1 hour 45 minutes |
| Passing score | 70 |
| Questions per section | 12 / 33 / 23 / 7 |

Check [FINRA's SIE page](https://www.finra.org/registration-exams-ce/qualification-exams/securities-industry-essentials-exam-sie) for current rules, fees and scheduling, and the [official content outline (PDF)](https://www.finra.org/sites/default/files/SIE_Content_Outline.pdf) for the full list of topics.

## How the content is made

- **Original.** Written from public primary sources: the SEC and Investor.gov, FINRA rules and notices, the Federal Reserve, the Treasury and IRS, FinCEN, and statutes and regulations (via Cornell LII). Nothing is copied from FINRA's outline, prep companies or the real exam.
- **Sourced.** Every question links its source, and every lesson lists its sources.
- **Checked.** `scripts/build.py` validates every question, flashcard and lesson (ids, four unique choices, an explanation and an https source for each question; exam traps and sources in each lesson). CI runs it on every push.

## Repo layout

```
index.html                     the app: one page, plain JavaScript, no build step
assets/                        app.js, style.css and the fonts (Public Sans and Source Serif 4)
content/topics.json            sections and topics, following FINRA's outline, with question targets
content/lessons/               one Markdown lesson per topic (1.1.md, 1.2.md, ...)
content/questions/             practice questions, one JSON file per section
content/flashcards/            flashcards in Anki import format, one file per section
content/manifest.json          generated: what the site loads
content/search-index.json      generated: lesson text for search
downloads/                     generated: the Anki deck and the whole guide as one file
scripts/build.py               validator and builder (Python standard library only)
```

## Found a mistake?

[Report an error](https://github.com/Bekefeller/sie-study-kit/issues/new?template=report-an-error.md) or open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

- **Content** (lessons, questions, flashcards): [CC BY 4.0](LICENSE-CONTENT.md). Share or adapt it, with credit.
- **Code:** [MIT](LICENSE).
- **Fonts:** Public Sans and Source Serif 4, under the [SIL Open Font License](assets/fonts/). They're stored in the repo, so the site loads nothing from other websites.

SIE® and Securities Industry Essentials® are registered trademarks of FINRA.
