#!/usr/bin/env python3
"""Record a faculty approval on a generated edition.

    python tools/approve_edition.py --date 2027-01-01 --by "academic head"

The site serves an edition only when its status is "approved" and the approval's
content hash matches the edition it sits on. Edit a clue after approval and the
hash stops matching, so the edition goes back to pending.
"""
import argparse
import hashlib
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def edition_hash(edition):
    body = json.dumps([edition["date"]] + [[c["number"], c["dir"], c["answer"], c["clue"], c["source"]["headline"]] for c in edition["clues"]], sort_keys=True)
    return hashlib.sha256(body.encode("utf-8")).hexdigest()[:12]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", required=True)
    ap.add_argument("--by", default="editorial")
    ap.add_argument("--dir", default=os.path.join(ROOT, "public", "editions"))
    args = ap.parse_args()
    path = os.path.join(args.dir, args.date + ".json")
    with open(path, encoding="utf-8") as fh:
        edition = json.load(fh)
    if edition["review"]["failed"]:
        raise SystemExit("this edition failed the clue rule; fix it before approving")
    edition["status"] = "approved"
    edition["approval"] = {"by": args.by, "hash": edition_hash(edition), "at": edition["generatedAt"]}
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(edition, fh, indent=1)
    print(args.date, "approved", edition["approval"]["hash"])


if __name__ == "__main__":
    main()
