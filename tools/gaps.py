#!/usr/bin/env python3
"""List what is not known.

Usage: python3 tools/gaps.py            people with gaps, most first, without finished ones
       python3 tools/gaps.py ID [ID..]  everything about these people
       python3 tools/gaps.py --habits   gaps per habit
"""
import json
import signal
import sys
from pathlib import Path

if hasattr(signal, "SIGPIPE"):  # so that "| head" ends quietly
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
ROOT = Path(__file__).resolve().parent.parent
text = (ROOT / "site/data/data.js").read_text(encoding="utf-8")
data = json.loads(text.split("window.RITUALS = ", 1)[1].rstrip().rstrip(";"))
habits = [f["id"] for f in data["factTypes"]]
people = {p["id"]: p for p in data["people"]}


def open_habits(p):
    return [h for h in habits if h not in p["facts"] and h not in p["assumed"]]


def finished():
    log = ROOT / "research/people.tsv"
    lines = log.read_text(encoding="utf-8").splitlines() if log.exists() else []
    return {c[0] for c in (line.split("\t") for line in lines) if len(c) > 2 and c[2] == "finished"}


args = sys.argv[1:]
if args == ["--habits"]:
    for h in habits:
        print(f"{sum(h in open_habits(p) for p in people.values()):4}  {h}")
elif args:
    for i in args:
        p = people[i]
        print(f"\n{p['name']} ({p['born']}-{p['died'] or ''}), {p['profession']}\n{p['summary']}")
        for h, f in p["facts"].items():
            source = f", source {f['source']}" if "source" in f else ""
            print(f"  {'yes' if f['value'] else 'no '} {h}: {f['detail'] or '-'}{source}")
        print("  assumed no:", ", ".join(p["assumed"]) or "-")
        print("  OPEN:", ", ".join(open_habits(p)) or "-")
else:
    done = finished()
    for p in sorted(people.values(), key=lambda p: -len(open_habits(p))):
        if p["id"] not in done and open_habits(p):
            print(f"{len(open_habits(p)):3}  {p['id']:16} {p['name']}")
total = sum(len(open_habits(p)) for p in people.values())
print(f"\nNot known: {total} of {len(people) * len(habits)}")
