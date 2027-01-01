# Daily Grid

**A working concept for a news-to-recall product, built as an assessment piece.** It is not a live
service and nothing is being sold. What it shows is a product judgement: pick a buyer, find the bill
they already pay, build the smallest thing that replaces it, and be strict about what the product
claims.

Every number in the demo that is not real is labelled in the app. The eight clues, the batch totals
and the sample history are simulated; the grid, timer, event log, day-7 check, approval lock and
dashboard maths are real code you can click through.

## The product

A four-minute news recall drill for exam-prep coaching institutes in India (UPSC, SSC, banking).

Eight clues from today's news. Four minutes on the clock. A source line after every answer, so a
wrong answer still teaches the story. Seven days later the same eight facts come back as plain
questions, which is the only number an institute can show a parent.

## The proposed business model (a proposal, not a live service)

**Who would pay:** the owner or academic head of a 300-2,000 student institute that already spends
Rs 15,000-30,000 a month on a freelance current-affairs writer, or burns faculty hours on daily
material. The product replaces that bill rather than adding one.

**What it would cost:** Rs 2,999 for a 14-day pilot, then Rs 9,999 a month up to 500 students,
Rs 19,999 up to 2,000. At 500 students that is about Rs 20 per student per month.

**What it would cost to run:** one faculty-facing editor to approve eight clues a day, plus hosting
and a small database for the unnamed session summaries. The expensive part is the editorial feed, not
the software, which is why the faculty approval screen is the centre of the product rather than a
settings page.

**What it replaces:** a content bill the institute already pays, and a retention number it can put in
front of parents.

## The privacy line

**Per-student history stays on the device. What leaves the device is an unnamed session summary:
batch code, date, completion, time taken, and per-clue solve and hint counts. No names, no device
IDs, no cross-day tracking, and no per-student report to the institute, ever.**

How the build holds that line:

- Every correct letter, every timing, every hint and every source opened stays in the browser, keyed
  to a gameplay ID. A mistyped character is counted per word, never stored.
- The outgoing payload is one row per session: `batch`, `date`, `completion`, `seconds`, and per clue
  `solved` and `hints`. Nothing in it joins one day to the next.
- A per-student row on a server would make this personal data under the DPDP Act even with the name
  replaced by a gameplay ID, because the institute can map that ID to its own roll list. So the
  product does not build one.
- The owner dashboard stays empty below **30 distinct daily receipts**. A small batch is a list of
  people with the names taken off, not a statistic.

## What this build does

| Screen | What works |
| --- | --- |
| Today | Eight-clue grid, 4:00 timer, tap a square or a clue row to switch, type to fill, a source headline and a one-line fact after each solve, hint and reveal recorded, streak and batch score |
| Day-7 check | Seven days on, all eight facts, shuffled, unaided, before that day's grid. Reports a retention level and the split by what the student did on the day |
| My record | Per-clue results, time, hints, wrong-letter counts (not the letters), weak topics, an advice line built from the student's own numbers, and the raw event log |
| Settings | Share toggle (off by default), batch code, gameplay ID, reset |
| Faculty approval | Every clue with its source headline, approve or reject, bound to a content hash of the exact puzzle. Any edit breaks the approval and publishing is refused; there is no override |
| Owner dashboard | Participation, average solved, average finish, per-clue difficulty, weakest topics, seven-day participation, CSV, and the 30-receipt floor |
| What leaves this device | The exact payload, and the split between what stays and what is sent |

Retention is reported as a level and a split, never as an improvement: asking only the facts a
student missed on day zero would make the number meaningless.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static output in dist/
```

No backend, no environment variables, no external services. Everything is client-side and the browser
is the only store.

## How an edition is made

```
.github/workflows/edition.yml   daily at 06:00 IST (and on demand)
tools/generate_edition.py       pulls that day's news, builds the puzzle, checks the clue rule
tools/approve_edition.py        records a faculty approval with a content hash
public/editions/<date>.json     the edition the site reads
```

The generator uses the crossword engine from `MDUSMANMD/news-crossword-agents` read-only, cloning
it in the workflow. On top of the engine it enforces the rule this product needs:

**No clue may be answerable from school general knowledge.** Every clue has to carry a name, a number
or a place from that day's story. Answers that are news words but still answerable without reading
anything (TEST, HAPPY, IDEAS) are filtered out of the word pool before the grid is filled, and a clue
with no name or number in it fails the edition.

An edition is written as `pending`. The site serves an edition only when its status is `approved` and
the approval hash still matches the clues; if today's edition is missing or still pending, the page
says so and shows the last approved edition with its date. A failed day never shows sample data as if
it were today's.

## Hosting

Static build, no backend. `npm run build` writes `dist/`, which is what GitHub Pages serves from
`docs/` on this repo. Nothing on the page needs a server or a key.

## What is real and what is sample

**Real:** the daily pipeline and the edition of 1 January 2027 generated from that day's published
stories; the grid, timer, clue selection, letter entry, hints, reveals, the source line that replaces
the clue in place while the clock pauses, the event log, the device record, the advice rules, the
day-7 check and its retention maths, the faculty approve/reject lock with the content hash, the owner
dashboard maths and its receipt floor, the CSV, the share toggle, the payload preview.

**Sample, and labelled as such in the app:** the eight clues and their source lines ("Sample feed"),
the batch totals behind the dashboard, and the six-to-eight days of history behind the day-7 check
(loaded by a button, never silently).

**Not built:** server, accounts, institute onboarding, payments. The dashboard reads a stored sample
batch instead of a database. The archive, the per-topic drill and a separate revision screen are not
built yet.

**Not for the pilot:** student accounts, named leaderboards, achievements, section picking, a level
test, streaks, notifications, a mobile app, cross-device sync, payments, a token admin page, or any
per-student server row.

## Structure

```
src/App.tsx      screens and navigation
src/Puzzle.tsx   the grid, timer, letter entry, event log
src/content.ts   demo edition, sample batch, sample history
src/logic.ts     types, aggregation, retention, advice rules, content hash, payload
src/kit.tsx      storage hook (localStorage here; the hosted demo swaps this one file)
src/style.css    all styling
```

`src/kit.tsx` holds the storage hook: browser local storage here, and the same interface on any host.

## Next

1. Archive of past editions, a per-topic drill, and the revision queue as its own screen.
2. A real backend for the unnamed session summaries.
3. A 14-day pilot with one institute, instrumented from day one.
4. Hashed answers: the build still ships clue answers in the bundle, so a source read hands over the
   grid. Hashing them stops a casual read, not a determined one, and it costs the student the "the
   answer was X" line after a miss unless the fact line carries the learning instead. That trade is
   open, and it is the last item on the review list that is not yet applied.
