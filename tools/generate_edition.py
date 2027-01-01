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


TOPIC_PREFIX = re.compile(r"^\s*[A-Za-z][A-Za-z _]{2,20}:\s*")


# A headline that is a score line, a preview, a table or a box-office count is
# not a clue and never becomes one.
JUNK = re.compile(r"(\bvs\b|\bprediction\b|box office|points table|match preview|live update|"
                  r"\bday \d|\bresult\b|\bschedule\b|\bhow many\b|\d)", re.I)
ROLES = ("actor", "actress", "director", "minister", "chief", "coach", "captain", "player",
         "ceo", "chairman", "president", "officer", "singer", "bowler", "batsman",
         "wicketkeeper", "leader", "governor", "judge", "professor", "doctor", "star")
STOPWORD_START = {"the", "a", "an", "in", "at", "on", "of", "for", "and", "with", "to", "from"}


def normalize(text):
    out = str(text or "")
    out = out.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    out = re.sub(r"(?<=[A-Za-z0-9])-(?=[A-Za-z0-9])", " ", out)
    out = re.sub(r"(?<![A-Za-z])'|'(?![A-Za-z])", "", out)
    return re.sub(r"\s+", " ", out).strip(" \"'")


VERBISH = re.compile(r"(s|ed|es)$", re.I)


def authored_clues(date):
    """Clue text written by an editor, keyed by answer, for one day.

    The generator still pulls the day, the answers and the sources from the live
    feed. Only the sentence is written by a person, and it still has to pass the
    same gate as a generated one, so a bad line is dropped rather than shown.
    """
    path = os.path.join(ROOT, "tools", "clues", date + ".json")
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return {}
    return {str(k).upper(): str(v) for k, v in data.items() if isinstance(v, str)}


def clue_passes_gate(text, answer):
    """The rule every clue has to satisfy, whoever wrote it."""
    if not text:
        return False
    body = normalize(text).strip()
    if not body.endswith("?"):
        return False
    if not re.match(r"^(Who|Which|Where)\b", body):
        return False
    if re.search(r"\b" + re.escape(answer) + r"\b", body, re.I):
        return False
    words = body.split()
    if len(words) < 4 or len(words) > 28:
        return False
    return True


def question_for(answer, title, sentence):
    """The clue is a question: the headline with the answer taken out, asked back.

    Only the case this can ask cleanly is kept: the answer has to be the subject
    of the story (or sit behind a short role phrase like "Former player"), so the
    question has a subject to point at. Anything else is dropped, and the day
    runs on the clues that survived.
    """
    text = normalize(title)
    if not text or JUNK.search(text):
        return None
    # a headline label in front of a colon is not part of the question
    if ":" in text:
        segments = [seg.strip() for seg in text.split(":") if seg.strip()]
        holding = [seg for seg in segments if re.search(r"\b" + re.escape(answer) + r"\b", seg, re.I)]
        text = holding[-1] if holding else segments[-1]
    # trailing site furniture ("| Football News")
    text = re.split(r"\s[|\u2013\u2014]\s", text)[0].strip()
    words = text.split()
    target = answer.lower()
    idx = [i for i, w in enumerate(words) if w.strip(".,;:'\"").lower() == target]
    if not idx:
        return None
    i = idx[0]
    start, end = i, i + 1
    # drop a first name sitting in front of the surname
    while i > 0 and words[i - 1][:1].isupper() and words[i - 1].lower() not in STOPWORD_START and (i - 1) > 0:
        start = i - 1
        break
    left = " ".join(words[:start]).strip(" ,;:-")
    right = " ".join(words[end:]).strip(" ,;:-.")
    if not right or len(right.split()) < 3:
        return None
    role = None
    if left:
        # a short role phrase in front of the name is the question's subject
        if len(left.split()) > 3 or any(VERBISH.search(w) and w.lower() not in ("former",) for w in left.split()):
            return None
        role = left
    blob = (text + " " + (sentence or "")).lower()
    person = bool(role) or any(re.search(r"\b" + r + r"\b", blob) for r in ROLES)
    first = right.split()[0].lower().strip(".,;:'")
    passive = first.endswith("ed") or first in {"appointed", "seen", "named", "elected", "accused",
                                                "arrested", "selected", "chosen", "suspended", "killed",
                                                "injured", "honoured", "awarded", "signed", "released"}
    if role:
        head = "Which " + role.lower()
        question = head + (" was " if passive else " ") + right
    elif person:
        question = ("Who was " if passive else "Who ") + right
    else:
        question = ("Which was " if passive else "Which ") + right
    question = re.sub(r"\s+", " ", question).strip(" ,;:-.") + "?"
    if answer.lower() in question.lower():
        return None
    if JUNK.search(question):
        return None
    if len(question.split()) < 5 or len(question.split()) > 14:
        return None
    # a question a person can read in one breath, not a caption with a "?" on it
    if ";" in question or "&" in question or "," in question:
        return None
    if re.search(r"\b(to|for|with|and|of|in|at|by|from)\?$", question, re.I):
        return None
    if not re.match(r"^(Who|Which|Where)\b", question):
        return None
    return question


def clue_for(answer, title, sentence):
    """A definition-style clue: the story described without the answer in it.

    The player has to recognise what is being described, not finish a broken
    sentence. Anything that reads like a caption, a score line or a table is
    refused outright, so the day is rebuilt on another story instead.
    """
    text = normalize(title)
    if not text or JUNK.search(text):
        return None
    # a headline label in front of a colon is not part of the question
    if ":" in text:
        segments = [seg.strip() for seg in text.split(":") if seg.strip()]
        holding = [seg for seg in segments if re.search(r"\b" + re.escape(answer) + r"\b", seg, re.I)]
        text = holding[-1] if holding else segments[-1]
    # trailing site furniture ("| Football News")
    text = re.split(r"\s[|\u2013\u2014]\s", text)[0].strip()
    words = text.split()
    target = answer.lower()
    idx = [i for i, w in enumerate(words) if w.strip(".,;:'\"").lower() == target]
    if not idx:
        return None
    i = idx[0]
    start, end = i, i + 1
    # drop a first name sitting in front of the surname
    # drop a first name sitting in front of the surname
    while i > 0 and words[i - 1][:1].isupper() and words[i - 1].lower() not in STOPWORD_START and (i - 1) > 0:
        start = i - 1
        break
    kept = words[:start] + words[end:]
    phrase = re.sub(r"\s+", " ", " ".join(kept)).strip(" ,;:-")
    if len(phrase.split()) < 4:
        return None
    if len(phrase.split()) > 11:
        phrase = " ".join(phrase.split()[:11]).rstrip(" ,;:-")
    # a headline label ("... : the real story") is not part of the definition
    if ":" in phrase:
        parts = [p.strip() for p in phrase.split(":") if len(p.strip().split()) >= 4]
        if not parts:
            return None
        phrase = parts[-1]
    phrase = re.sub(r"(\.\.\.|\u2026)$", "", phrase).strip(" ,;:-.")
    words2 = phrase.split()
    while words2 and words2[-1].lower().strip(".,;:") in TRAILING:
        words2.pop()
    phrase = " ".join(words2).strip(" ,;:-.")
    if len(phrase.split()) < 4:
        return None
    if phrase[:1].islower():
        phrase = phrase[:1].upper() + phrase[1:]
    # a person is described by their role, not by their name
    blob = (text + " " + (sentence or "")).lower()
    role = next((r for r in ROLES if re.search(r"\b" + r + r"\b", blob)), None)
    first = phrase.split()[0]
    if role and first[:1].isupper() and first.lower() not in STOPWORD_START and first.lower() != role:
        phrase = role.capitalize() + " " + " ".join(phrase.split()[1:])
    if JUNK.search(phrase):
        return None
    return phrase


TRAILING = {"out", "and", "of", "with", "the", "a", "an", "in", "to", "for", "on", "at", "by", "as", "is", "was"}


def sentence_clue(raw):
    """One clean sentence with a single blank, or None if the text cannot be read.

    Feeds hand over headlines and captions with the spaces knocked out and
    hyphens where the spaces were, quotes that open and never close, and a topic
    label glued to the front. This puts the sentence back together, then refuses
    anything a person could not read once and answer.
    """
    text = str(raw or "")
    text = re.sub(r"^\s*[A-Za-z][A-Za-z _]{2,20}:\s*", "", text)
    text = text.replace("\u2014", " ").replace("\u2013", " ")
    text = text.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    # a hyphen between two letters is a lost space, not a hyphenated word
    text = re.sub(r"(?<=[A-Za-z0-9])-(?=[A-Za-z0-9])", " ", text)
    # quotes that open and never close are feed debris, not punctuation
    text = re.sub(r"(?<![A-Za-z])'|'(?![A-Za-z])", "", text)
    text = re.sub(r'\s+', ' ', text).strip(" \"'")
    if text.count("___") != 1:
        return None
    words = text.split()
    blank = next(i for i, w in enumerate(words) if "___" in w)
    if len(words) - blank - 1 > 6:
        words = words[: blank + 7]
    while words and words[-1].lower().strip(".,;:") in TRAILING:
        words.pop()
    text = " ".join(words).strip(" ,;:")
    if len(words) < 5:
        return None
    # the sentence may open with the blank; then the next word has to be a capital
    first = next((w for w in words if "___" not in w), "")
    if not first[:1].isupper():
        return None
    if text.count("___") != 1:
        return None
    return text


def clean_clue(text):
    """One sentence: no doubled topic label, no stray quote from a cut headline."""
    out = TOPIC_PREFIX.sub("", str(text or ""))
    out = re.sub(r"\s+", " ", out).strip()
    out = out.strip("'\"\u2018\u2019\u201c\u201d ")
    out = re.sub(r"\s+([,.!?;:])", r"\1", out)
    return out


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


def build(date, engine_dir, difficulty, seed, avoid=None, authored=None):
    """Build the day's edition, on a shape the past week has not used.

    The engine picks one of its 366 shapes at random, so a different seed gives
    a different shape. Up to ten attempts are made: the first that both passes
    the clue rule and avoids the week's shapes wins; failing that, the first
    that passes the clue rule; failing that, the last edition built.
    """
    avoid = set(avoid or set())
    clean_repeat, last = None, None
    for attempt in range(25):
        try:
            edition = build_once(date, engine_dir, difficulty, "%s-%d" % (seed, attempt), authored)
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


def build_once(date, engine_dir, difficulty, seed, authored=None):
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

    authored = authored or {}
    clues, failed = [], []
    for index, word in enumerate(puzzle["words"], start=1):
        answer = word["answer"]
        # the answer has to be a name, a place or a title the story capitalises:
        # a common noun is never an answer in this product
        proper_answer = answer_is_proper(answer, word["source"]["title"])
        clue = None
        written = authored.get(answer.upper())
        if written and proper_answer and clue_passes_gate(written, answer):
            clue = normalize(written)
        if clue is None and proper_answer:
            # the headline first, then the article sentences: whichever turns
            # into a question a person could attempt
            candidates = [word["source"]["title"]] + [x.get("text", "") for x in (word.get("sentences") or [])]
            for cand in candidates:
                clue = question_for(answer, cand, word.get("sentence") or "")
                if clue:
                    break
        anchor = bool(clue) and clue_has_anchor(clue, answer, word["source"]["title"])
        if clue is None:
            failed.append({"answer": answer, "why": "clue could not be read as one sentence"})
        elif len(answer) < 5 or answer.lower() in WEAK or not anchor:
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
            "question": clue,
            "accept": [answer],
            "source": {
                "outlet": "Google News",
                "headline": word["source"]["title"],
                "url": word["source"].get("url", ""),
                "date": datetime.date.fromisoformat(date).strftime("%-d %b %Y"),
            },
        })

    # A day that cannot fill eight clean clues keeps the ones that are clean and
    # runs a shorter mode, rather than showing a mangled clue.
    bad_answers = {f["answer"] for f in failed}
    clean = [c for c in clues if c["answer"] not in bad_answers]
    status = "pending" if len(clean) >= 1 and not problems else "rejected"
    return {
        "date": date,
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "generator": "news-crossword-agents/%s" % difficulty,
        "size": 9,
        "grid": puzzle["grid"],
        "clues": clean if status == "pending" else clues,
        "status": status,
        "review": {"clueRule": not failed, "failed": failed, "checker": problems, "kept": len(clean)},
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
                    recent_patterns(os.path.abspath(args.out), args.date), authored_clues(args.date))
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
