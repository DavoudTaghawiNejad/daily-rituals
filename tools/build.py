#!/usr/bin/env python3
"""Check database/rituals.sqlite and write site/data/data.js from it.

Usage: python3 tools/build.py          check and write
       python3 tools/build.py --check  check only
Needs only the Python standard library.
"""
import unicodedata
import json
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DAY = 1440
DAY_START = 240  # timetables run from 04:00 to 04:00


def by_last_name(p):
    """Last name, then first name; capitals, accents and apostrophes do not matter."""
    plain = lambda t: "".join(c for c in unicodedata.normalize("NFD", t).lower() if c.isalnum() or c == " ")
    return plain(p["sort_name"]), plain(p["name"])


def clock(m):
    return f"{m // 60 % 24}:{m % 60:02d}"


def rows(db, sql, *args):
    return [dict(r) for r in db.execute(sql, args)]


def lay_out(blocks):
    """Place blocks on one 04:00-to-04:00 day; return pieces and minutes without data."""
    owner = [None] * DAY
    clashes = set()
    for i, b in enumerate(blocks):
        if b["end_min"] - b["start_min"] > DAY:
            raise ValueError(f"longer than 24 hours: {b['label']}")
        for m in range(b["start_min"], b["end_min"]):
            k = (m - DAY_START) % DAY
            if owner[k] is not None:
                clashes.add((owner[k], i))
            owner[k] = i
    return owner, clashes


def missing(fact, routines, counts):
    """True if the timetables are good enough to say that this habit is not there."""
    routines = [r["blocks"] for r in routines if r["blocks"]]
    if not routines:
        return False
    for blocks in routines:
        nights = [b for b in blocks if b["activity"] == "sleep"]
        night = max(nights, key=lambda b: b["end"] - b["start"], default=None)
        work = sorted((b["start"] - (night["end"] if night else DAY_START)) % DAY for b in blocks if counts.get(b["activity"]) == "work")
        length = {(b["start"] - (night["end"] if night else DAY_START)) % DAY: b["end"] - b["start"] for b in blocks}
        if fact in ("early_riser", "late_riser", "early_bed", "late_bed"):
            if not night:
                return False
            basis, sure = night["basis"] or "", not night["estimated"]
            if fact.endswith("riser"):
                wake = night["end"] % DAY
                if not (sure or basis.startswith(("Getting up is stated", "Waking"))):
                    return False
                if wake < 420 if fact == "early_riser" else wake >= 540:
                    return False
            else:
                bed = (night["start"] - 720) % DAY  # minutes after noon
                if not (sure or basis.startswith(("Bedtime is stated", "Bedtime was"))):
                    return False
                if bed <= 600 if fact == "early_bed" else bed >= 720:
                    return False
        if fact == "night_worker" and any(b["activity"] == "creative" and b["end"] - b["start"] >= 90 and (b["end"] > 1320 or b["start"] < 180) for b in blocks):
            return False
        if fact in ("long_break", "break_60") and any(y - x - length[x] >= (120 if fact == "long_break" else 60) for x, y in zip(work, work[1:])):
            return False
        if fact in ("lunch_90", "lunch_120"):
            # Lunch is a meal that begins between 10:30 and 15:00. Estimated lengths count, like the rest of the timetable.
            # The timetable only says no if it covers 12:00 to 14:00 and its lunch, or else any vague time then, is shorter.
            covered = {m for b in blocks for m in range(b["start"], b["end"]) for m in (m % DAY,)}
            if not all(m in covered for m in range(720, 840)):
                return False
            need = 90 if fact == "lunch_90" else 120
            meals = [b for b in blocks if 630 <= b["start"] % DAY < 900 and b["activity"] == "meal"]
            # The lunch decides it; without one, time left vague at midday could hide a long lunch.
            if any(b["end"] - b["start"] >= need for b in meals or
                   [b for b in blocks if 630 <= b["start"] % DAY < 900 and b["activity"] == "nonwork"]):
                return False
        if fact in ("family", "friends") and any(b["company"] == fact for b in blocks):
            return False
        if fact == "social_break" and work:
            # friends, or physical activity with anyone (family included), between two stretches of work
            first, last = work[0], work[-1] + length[work[-1]]
            if any(first < (b["start"] - (night["end"] if night else DAY_START)) % DAY < last
                   and counts.get(b["activity"]) != "work"
                   and (b["company"] == "friends" or b["activity"] == "social"
                        or (b["company"] and (b["activity"] == "exercise" or re.search(r"\bwalk", b["label"], re.I))))
                   for b in blocks):
                return False
        if fact in ("nap", "walk") and any(re.search(rf"\b{fact}", b["label"], re.I) for b in blocks):
            return False
    return True


def main():
    db = sqlite3.connect(f"file:{ROOT / 'database' / 'rituals.sqlite'}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    errors, warnings = [], []
    for r in db.execute("PRAGMA foreign_key_check"):
        errors.append(f"broken reference in table {r[0]}, row {r[1]}")

    activities = rows(db, "SELECT id,label,counts_as FROM activities ORDER BY position")
    counts = {a["id"]: a["counts_as"] for a in activities}
    fact_types = rows(db, "SELECT id,label,negative_label AS negative,grp AS 'group',definition,timetable_shows AS timetableShows"
                          " FROM fact_types WHERE is_filter=1 ORDER BY position")
    sources = {s["id"]: {"title": s["title"], "url": s["url"]} for s in rows(db, "SELECT * FROM sources ORDER BY id")}
    used = {r[0] for r in db.execute("SELECT DISTINCT source_id FROM facts WHERE source_id IS NOT NULL")}
    for s in sorted(set(sources) - used):
        warnings.append(f"source {s} is not used by any fact")
    for s, v in sources.items():
        if not re.match(r"https?://\S+$", v["url"]):
            errors.append(f"source {s} has no valid link")
    people = []
    for p in sorted(rows(db, "SELECT * FROM people"), key=by_last_name):
        name = p["name"]
        p["fields"] = [f["field"] for f in rows(db, "SELECT field FROM person_fields WHERE person_id=? ORDER BY position, field", p["id"])]
        if not p["fields"]:
            errors.append(f"{name}: has no field")
        p["facts"] = {f["fact_type"]: {"value": f["value"], "detail": f["detail"],
                                       **({"source": f["source_id"]} if f["source_id"] else {})}
                      for f in rows(db, "SELECT * FROM facts WHERE person_id=? ORDER BY fact_type", p["id"])}
        p["routines"] = []
        routines = rows(db, "SELECT * FROM routines WHERE person_id=? ORDER BY position", p["id"])
        if sum(r["is_typical"] for r in routines) != 1:
            errors.append(f"{name}: exactly one routine must be marked typical")
        for r in routines:
            blocks = rows(db, "SELECT start_min,end_min,activity,label,company,certainty,basis"
                              " FROM blocks WHERE routine_id=?", r["id"])
            blocks.sort(key=lambda b: (b["start_min"] - DAY_START) % DAY)
            totals = None
            if blocks:
                owner, clashes = lay_out(blocks)
                for a, b in sorted(clashes):
                    errors.append(f"{name}: '{blocks[a]['label']}' overlaps '{blocks[b]['label']}'")
                t = {"work": 0, "rest": 0, "sleep": 0, "family": 0, "friends": 0, "unknown": 0, "vague": 0}
                for i in owner:
                    if i is None:
                        t["unknown"] += 1
                        continue
                    if blocks[i]["activity"] == "nonwork":
                        t["vague"] += 1
                    kind = counts.get(blocks[i]["activity"])
                    if kind:
                        t[kind] += 1
                    if blocks[i]["company"]:
                        t[blocks[i]["company"]] += 1
                has_sleep = any(counts.get(b["activity"]) == "sleep" for b in blocks)
                totals = {"work": t["work"], "rest": t["rest"], "family": t["family"], "friends": t["friends"],
                          "awake": DAY - t["sleep"] if has_sleep else None, "unknown": t["unknown"], "vague": t["vague"]}
            elif not r["note"]:
                errors.append(f"{name}: routine '{r['label']}' has neither blocks nor a note")
            if blocks and r["is_typical"]:
                late = any(b["activity"] == "creative" and b["end_min"] - b["start_min"] >= 90
                           and (b["end_min"] > 1320 or b["start_min"] < 180)
                           for b in blocks)
                said = p["facts"].get("night_worker", {}).get("value")
                if said is not None and bool(said) != late and len(routines) == 1:
                    warnings.append(f"{name}: night-work fact and timetable disagree")
            p["routines"].append({"id": r["id"], "label": r["label"], "typical": bool(r["is_typical"]),
                                  "note": r["note"], "totals": totals,
                                  "blocks": [{"start": b["start_min"], "end": b["end_min"],
                                              "activity": b["activity"], "label": b["label"],
                                              "company": b["company"],
                                              "estimated": b["certainty"] == "estimated",
                                              "basis": b["basis"]} for b in blocks]})
        typical = next((r for r in p["routines"] if r["typical"]), None)
        wake = [b["end"] % DAY for b in typical["blocks"] if b["activity"] == "sleep"] if typical else []
        early = p["facts"].get("early_riser", {}).get("value")
        if early is not None and wake and bool(early) != any(60 <= w < 420 for w in wake):
            warnings.append(f"{name}: early-riser fact and timetable disagree")
        lunch90, lunch120 = (p["facts"].get(h, {}).get("value") for h in ("lunch_90", "lunch_120"))
        if lunch120 == 1 and lunch90 == 0:
            errors.append(f"{name}: a lunch of 2 h or more is also one of 1.5 h or more")
        if p["facts"].get("long_break", {}).get("value") == 1 and p["facts"].get("break_60", {}).get("value") == 0:
            errors.append(f"{name}: a break of 2 h or more is also one of 1 h or more")
        p["assumed"] = [f["id"] for f in fact_types if f["timetableShows"] and f["id"] not in p["facts"] and missing(f["id"], p["routines"], counts)]
        people.append(p)

    for w in warnings:
        print("Warning:", w)
    for e in errors:
        print("Error:", e)
    if errors:
        sys.exit("Nothing written. Correct the errors in the database and run this again.")
    # People without any timetable are left out of the site completely; their rows stay in the database.
    hidden = [p for p in people if not any(r["blocks"] for r in p["routines"])]
    people = [p for p in people if p not in hidden]
    used = {f["source"] for p in people for f in p["facts"].values() if "source" in f}
    sources = {k: v for k, v in sources.items() if k in used}
    if "--check" not in sys.argv:
        data = {"dayStart": DAY_START, "activities": activities, "factTypes": fact_types, "sources": sources, "people": people}
        out = ROOT / "site" / "data" / "data.js"
        out.write_text("// Generated by tools/build.py from database/rituals.sqlite. Do not edit by hand.\n"
                       "window.RITUALS = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n",
                       encoding="utf-8")
        print(f"Wrote {out.relative_to(ROOT)}")
    print(f"{len(people)} people, {sum(len(p['routines']) for p in people)} routines, "
          f"{sum(len(r['blocks']) for p in people for r in p['routines'])} blocks, "
          f"{sum(len(p['facts']) for p in people)} facts, {len(sources)} sources; "
          f"{len(hidden)} people without a timetable left out: no errors.")


if __name__ == "__main__":
    main()
