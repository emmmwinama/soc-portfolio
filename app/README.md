# SOC Path

A study app for a blue-team plan from complete beginner (or from the basics) to a first SOC analyst job: the plan itself, flashcards, log-reading drills, a 236-book reading list, a lab log with ATT&CK coverage, a job board and study-time tracking, in one place.

It uses the same architecture as FluentPath: plain HTML, CSS and JavaScript with no build step, one file per activity type, content as data files, a tiny local launcher, and everything saved in the browser. The same code can also run online, where progress syncs between devices and the connected features switch on. The online entry page is not part of this repository.

## Start

Double-click **`Start SOC Path.cmd`**. It starts a small local web server on port 8767 and opens the app in your browser. Opening `index.html` directly also works.

On first open, a welcome card asks where you are starting from:

- **Complete beginner** adds a *Getting started* stage (how computers and the internet work, a first Linux VM, CS50 Cybersecurity, Security+ videos, ISC2 CC topics) and suggests a 24-month pace.
- **I know the basics** starts at Technical foundations and suggests 12 months.

You also pick a plan length (12, 18 or 24 months). Every stage stretches to fit, and you can change both later in Settings without losing progress.

## What's in it

| Screen | What it does |
|---|---|
| **Today** | The path (your whole plan as a staircase, one step per two-week block), the one task to do next, then due cards, the book to read and a log drill. This week's study days and goal sit alongside. |
| **Plan** | The current two-week block (what to do, read, use and finish), the coverage matrix and the 49 plan tasks across 5 stages (8 more for beginners). Every task has a status (To do → Doing → Done) and **notes**. |
| **Attack track** | Twelve modules under Plan, each tied to a plan block: how an attack works, legal places to practise it, the traces it leaves, how to stop it, and a short quiz. |
| **Law in Malawi** | Under Plan: what the 2016 cyber security Act, the 2024 data protection Act and the Reserve Bank guidelines mean for an analyst, who to report to, and a quiz. |
| **Practice** | Due review across all decks, log drills, and each deck as flashcards or a multiple-choice quiz. Spaced repetition: 1, 3, 7, 16, then 35 days. |
| **Library** | 236 books on 14 shelves, with search, filters, status and notes, plus a tab of free tools. Free books link to official copies. |
| **Certificates** | The main certificates for a SOC career in six groups, from free to offensive and senior, with cost, preparation links and status. Ten exams have practice tests with original questions weighted by topic. |
| **Lab log** | Log labs and challenges with ATT&CK technique tags, see an **ATT&CK coverage map**, and export everything as Markdown write-ups. |
| **Jobs** | Search jobs (online version, with an Indeed connection) or use the search links, check a job against your progress, and track applications. |
| **Progress** | 12-week study calendar, hours per week against your goal, plan and reading progress, practice accuracy, history and CSV export. |
| **Settings** | Name, start date, daily and weekly goals, theme, **backup and restore**. |

Practice sessions record their time automatically. Use **Log study time** for reading, courses and labs.

## Local app vs online version

| | Local (`Start SOC Path.cmd`) | Online version |
|---|---|---|
| Saved where | This browser only. Download backups. | Your online account, in an area only you can read; syncs between your devices. Everyone you share the page with gets their own separate progress. |
| Job search | Links to Indeed and LinkedIn searches | Search inside the app with your Indeed connector |
| Schedule study | Downloads a calendar file (.ics) | Creates the event with your Google Calendar connector |
| AI helper | Not included | Runs on your own account; asks before the first use |

A backup file moves your progress between the two: **Settings → Download backup** in one, **Restore from file** in the other.

## For tinkerers

```
index.html                   the entry page; loads js/load.js
js/load.js                   the ordered script list (classic scripts, no build)
js/core/                     ui, storage (+ cloud mirror), cloud detection, stats, srs, catalog, packs, notes,
                             planner (Today's plan), ai (AI helper, online only), connectors (jobs + calendar), app (router + player)
js/templates/                one file per activity type: flashcards, quiz, logdrill, exam
js/screens/                  today, plan, practice, attacks, law, library, certs, lab, jobs, progress, settings, maker
content/                     plan.js, blocks.js (the two-week schedule), books.js, tools.js, decks.js, drills.js, attack.js, certs.js, questions.js, attacks.js, law.js. The study material, as data
tools/serve.ps1              the tiny local server used by the launcher
```

- A **template** registers itself with `LC.registerTemplate({ id, name, kind, render(stage, act, api) })`. Call `api.submit({ right, wrong })` to save a result and `api.next()` to move on.
- A **screen** is a function on `LC.screens` that calls `LC.app.page(name)` and fills the returned `body`.
- To add **content**, edit a file in `content/`. Each one documents its format at the top.
- To add a **file**, add it to the list in `js/load.js`. CI checks that every listed file exists.
- **Storage**: each area (progress, notes, srs, records…) is one JSON value. `LC.store.set()` saves it locally and, online, mirrors it to a document store. The newer copy wins.
