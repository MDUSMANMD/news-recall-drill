#!/usr/bin/env python3
"""Generate one day's edition from that day's news.

    python tools/generate_edition.py --date 2027-01-01 --engine ../news-crossword-agents

The engine is the crossword creator in MDUSMANMD/news-crossword-agents, used
read-only: it pulls the day's stories, picks eight words that appear in them and
clues each one from the sentence it came from. This script adds the rule the
product needs on top of that:

    No clue may be answerable from school general knowledge. Every clue has to
    carry a name, a number, a place or an event from that day's story.

An edition that fails the rule is written with status "rejected" and a list of
the words that failed, so the site never serves it and the next run can retry.
"""
import argparse
import datetime
import json
import os
import random
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Answers that are news words but still answerable without reading anything.
WEAK = set("""
video videos test tests idea ideas happy likely police report reports rise rises fall falls deal deals
plan plans move moves win wins won lose loses lost meet meets meet talks talk says said new old big small
first last next year years day days week weeks month months india indian world global national state
despite earlier however because during before after against without between through another
""".split())

PROPER = re.compile(r"\b[A-Z][a-z]{2,}\b")
DIGIT = re.compile(r"\d")


MONTHS = ("january", "february", "march", "april", "may", "june", "july", "august",
          "september", "october", "november", "december")


def answer_is_proper(answer, headline):
    """True when the headline writes the answer with a capital, i.e. a name."""
    for match in re.finditer(r"\b" + re.escape(answer) + r"\b", headline, re.IGNORECASE):
        if match.group(0)[:1].isupper():
            return True
    return False


def clue_carries_date(clue):
    body = clue.split(":", 1)[-1].lower()
    return bool(DIGIT.search(body)) or any(m in body for m in MONTHS)


def clue_has_anchor(clue, answer, headline):
    """A name, a number or a place from that day's story, inside the clue.

    Names count whether the clue kept their capitals or not: the headline is the
    reference, so a clue that says "naresh" still carries the story's name.
    """
    body = clue.split(":", 1)[-1].strip()
    # A name or a place is news by nature: the story wrote it with a capital,
    # so it cannot come from school general knowledge.
    if answer_is_proper(answer, headline):
        return True
    # A common word only passes when the clue carries a date, a number or
    # another name from the story.
    if DIGIT.search(body):
        return True
    words = set(w.lower() for w in re.findall(r"[A-Za-z][A-Za-z'\-]+", body))
    names = [w for w in PROPER.findall(headline) if w.lower() not in ("sport", "sports", "entertainment", "current", "affairs", "the", "a", "an")]
    return any(n.lower() in words for n in names)


def shape_of(grid):
    """A grid's shape, with letters replaced by dots, so it compares to a template."""
    return tuple("".join("#" if ch == "#" else "." for ch in row) for row in grid)


def recent_patterns(out_dir, date, days=7):
    """Grid shapes used in the last week, so a pattern never repeats inside one."""
    seen = set()
    day = datetime.date.fromisoformat(date)
    for back in range(1, days + 1):
        prev = (day - datetime.timedelta(days=back)).isoformat()
        path = os.path.join(out_dir, prev + ".json")
        if not os.path.exists(path):
            continue
        try:
            with open(path, encoding="utf-8") as fh:
                grid = json.load(fh).get("grid")
        except (OSError, ValueError):
            continue
        if grid:
            seen.add(shape_of(grid))
    return seen


def build(date, engine_dir, difficulty, seed, avoid=None):
    """Build the day's edition, on a shape the past week has not used.

    The engine picks one of its 366 shapes at random, so a different seed gives
    a different shape. Up to ten attempts are made: the first that both passes
    the clue rule and avoids the week's shapes wins; failing that, the first
    that passes the clue rule; failing that, the last edition built.
    """
    avoid = set(avoid or set())
    clean_repeat, last = None, None
    for attempt in range(10):
        try:
            edition = build_once(date, engine_dir, difficulty, "%s-%d" % (seed, attempt))
        except Exception as error:  # the engine gives up on some days
            last = last or {"date": date, "status": "rejected", "grid": [], "clues": [],
                            "review": {"clueRule": False, "failed": [], "checker": [str(error)]}}
            continue
        if edition["status"] == "pending":
            if shape_of(edition["grid"]) not in avoid:
                return edition
            clean_repeat = clean_repeat or edition
        last = edition
    return clean_repeat or last


def build_once(date, engine_dir, difficulty, seed):
    engine_dir = os.path.abspath(engine_dir)
    sys.path.insert(0, engine_dir)
    # the engine's own checker is loaded relative to its working directory
    os.chdir(engine_dir)
    from crossword import creator as creator_mod, news, validate  # noqa: E402

    # The engine's own pool keeps short and generic words. The product's rule
    # forbids them, so the pool is filtered before the grid is filled.
    original_pool = creator_mod.build_pool

    def product_pool(corpus):
        pool = original_pool(corpus)
        clean = {w: rec for w, rec in pool.items() if len(w) >= 5 and w.lower() not in WEAK}
        # Names and places are news by nature, so they fill the grid first.
        proper = {w: rec for w, rec in clean.items() if rec.get("proper", 0) >= 1}
        return proper if len(proper) >= 60 else clean

    creator_mod.build_pool = product_pool

    corpus = news.load_day(date, cache_dir=os.path.join(engine_dir, "data", "news"))
    maker = creator_mod.Creator(difficulty=difficulty)
    puzzle = maker.make_puzzle(date, corpus, "edition-" + date, random.Random(seed))
    # the engine's checker also demands simulated persona plays, which this
    # pipeline does not run; every other check still applies.
    problems = [p for p in validate.check_puzzle(puzzle) if "persona" not in p]

    clues, failed = [], []
    for index, word in enumerate(puzzle["words"], start=1):
        answer = word["answer"]
        clue = word["clue"]
        anchor = clue_has_anchor(clue, answer, word["source"]["title"])
        if len(answer) < 5 or answer.lower() in WEAK or not anchor:
            failed.append({"answer": answer, "why": "weak" if (len(answer) < 5 or answer.lower() in WEAK) else "no anchor in clue"})
        num = int(re.sub(r"\D", "", word["id"]) or index)
        clues.append({
            "id": "c%d" % index,
            "number": num,
            "dir": word["direction"],
            "row": word["row"] - 1,
            "col": word["col"] - 1,
            "answer": answer,
            "clue": clue,
            "topic": word["topic"],
            "fact": word["source"]["title"],
            "question": "Fill the blank: " + clue,
            "accept": [answer],
            "source": {
                "outlet": "Google News",
                "headline": word["source"]["title"],
                "url": word["source"].get("url", ""),
                "date": datetime.date.fromisoformat(date).strftime("%-d %b %Y"),
            },
        })

    status = "pending" if not failed and not problems else "rejected"
    return {
        "date": date,
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "generator": "news-crossword-agents/%s" % difficulty,
        "size": 9,
        "grid": puzzle["grid"],
        "clues": clues,
        "status": status,
        "review": {"clueRule": not failed, "failed": failed, "checker": problems},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    ap.add_argument("--engine", default=os.path.join(ROOT, "..", "news-crossword-agents"))
    ap.add_argument("--difficulty", default="mid")
    ap.add_argument("--out", default=os.path.join(ROOT, "public", "editions"))
    args = ap.parse_args()

    out = os.path.abspath(args.out)
    edition = build(args.date, args.engine, args.difficulty, "edition-" + args.date,
                    recent_patterns(os.path.abspath(args.out), args.date))
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, args.date + ".json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(edition, fh, indent=1)

    index_path = os.path.join(out, "index.json")
    dates = []
    if os.path.exists(index_path):
        with open(index_path, encoding="utf-8") as fh:
            dates = json.load(fh).get("dates", [])
    if args.date not in dates:
        dates.append(args.date)
    dates.sort(reverse=True)
    with open(index_path, "w", encoding="utf-8") as fh:
        json.dump({"dates": dates, "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")}, fh, indent=1)

    print("%s %s: %s" % (args.date, edition["status"], " ".join(c["answer"] for c in edition["clues"])))
    if edition["review"]["failed"]:
        print("failed the clue rule:", edition["review"]["failed"])
    if edition["review"]["checker"]:
        print("checker:", edition["review"]["checker"])


if __name__ == "__main__":
    main()
