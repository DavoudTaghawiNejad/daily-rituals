#!/usr/bin/env python3
"""Check research/facts.tsv and add its new facts to database/rituals.sqlite."""
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OPPOSITE = {"early_riser": "late_riser", "late_riser": "early_riser",
            "early_bed": "late_bed", "late_bed": "early_bed"}
# A lunch of 2 h is also one of 1.5 h, a break of 2 h also one of 1 h, and the other way round for no.
IMPLIES = {("lunch_120", 1): ("lunch_90", 1), ("lunch_90", 0): ("lunch_120", 0),
           ("long_break", 1): ("break_60", 1), ("break_60", 0): ("long_break", 0)}
db = sqlite3.connect(ROOT / "database/rituals.sqlite")
db.execute("PRAGMA foreign_keys = ON")
people = {r[0] for r in db.execute("SELECT id FROM people")}
habits = {r[0] for r in db.execute("SELECT id FROM fact_types")}
sources = {r[0]: r[1:] for r in db.execute("SELECT id, title, url FROM sources")}
facts = {(r[0], r[1]): r[2:] for r in db.execute("SELECT person_id, fact_type, value, source_id FROM facts")}
errors, conflicts, added, known = [], [], 0, 0

for n, line in enumerate((ROOT / "research/facts.tsv").read_text(encoding="utf-8").splitlines(), 1):
    if not line.strip():
        continue
    c = [x.strip() for x in line.split("\t")]
    if len(c) != 8:
        errors.append(f"line {n}: {len(c)} columns instead of 8")
        continue
    person, habit, value, detail, source, title, url, where = c
    problems = [text for wrong, text in (
        (person not in people, f"unknown person {person}"),
        (habit not in habits, f"unknown habit {habit}"),
        (value not in ("0", "1"), "value must be 0 or 1"),
        (len(detail) > 60, f"detail has {len(detail)} characters, at most 60"),
        (detail.endswith("."), "detail ends with a full stop"),
        ("'" in detail, "use the typographic apostrophe in the detail"),
        (not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)+", source), f"bad source id {source}"),
        (not title, "source title is missing"),
        (not re.match(r"https?://\S+$", url), "link is missing or contains spaces"),
        (not where, "column 8 is empty: say where you found it"),
        (source in sources and sources[source] != (title, url), f"source {source} already has another title or link"),
    ) if wrong]
    if problems:
        errors += [f"line {n}: {p}" for p in problems]
        continue
    value = int(value)
    old = facts.get((person, habit))
    if old:
        known += 1
        if old[0] != value:
            conflicts.append(f"line {n}: {person} {habit} is {old[0]} in the database (source: {old[1] or 'the book'})")
        continue
    if habit in OPPOSITE and value and facts.get((person, OPPOSITE[habit]), (0,))[0]:
        conflicts.append(f"line {n}: {person} already has {OPPOSITE[habit]} = 1")
        continue
    if source not in sources:
        db.execute("INSERT INTO sources VALUES(?,?,?)", (source, title, url))
        sources[source] = (title, url)
    rows = [(habit, value, detail or None)]
    if habit in OPPOSITE and value and (person, OPPOSITE[habit]) not in facts:
        rows.append((OPPOSITE[habit], 0, None))
    implied = IMPLIES.get((habit, value))
    if implied and (person, implied[0]) not in facts:
        rows.append((implied[0], implied[1], detail or None))
    for h, v, d in rows:
        db.execute("INSERT INTO facts VALUES(?,?,?,?,?)", (person, h, v, d, source))
        facts[person, h] = (v, source)
        added += 1

for c in conflicts:
    print("Conflict, not added:", c)
if errors:
    db.rollback()
    print("\n".join(errors))
    sys.exit("Nothing added. Correct the lines and run this again.")
db.commit()
print(f"{added} facts added, {known} were already there, {len(conflicts)} conflicts.")
