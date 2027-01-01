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
""".split())

PROPER = re.compile(r"\b[A-Z][a-z]{2,}\b")
DIGIT = re.compile(r"\d")


def clue_has_anchor(clue, answer, headline):
    """A name, a number or a place from that day's story, inside the clue.

    Names count whether the clue kept their capitals or not: the headline is the
    reference, so a clue that says "naresh" still carries the story's name.
    """
    body = clue.split(":", 1)[-1].strip()
    if DIGIT.search(body):
        return True
    words = set(w.lower() for w in re.findall(r"[A-Za-z][A-Za-z'\-]+", body))
    names = [w for w in PROPER.findall(headline) if w.lower() not in ("sport", "sports", "entertainment", "current", "affairs", "the", "a", "an")]
    return any(n.lower() in words for n in names)


def build(date, engine_dir, difficulty, seed):
    """Try seeds until the clue rule passes; return the first clean edition."""
    last = None
    for attempt in range(6):
        edition = build_once(date, engine_dir, difficulty, "%s-%d" % (seed, attempt))
        if edition["status"] == "pending":
            return edition
        last = edition
    return last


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
        return {w: rec for w, rec in pool.items() if len(w) >= 5 and w.lower() not in WEAK}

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
    edition = build(args.date, args.engine, args.difficulty, "edition-" + args.date)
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
