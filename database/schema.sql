-- Structure of rituals.sqlite, for reference. Times are minutes after midnight.
-- A block that runs past midnight ends above 1440 (02:00 the next day = 1560).
CREATE TABLE people(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_name TEXT NOT NULL,
  born INTEGER, died INTEGER, profession TEXT NOT NULL,
  summary TEXT NOT NULL);
-- One row per field a person belongs to; position 0 is the main one.
CREATE TABLE person_fields(
  person_id TEXT NOT NULL REFERENCES people(id),
  field TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(person_id,field));
CREATE TABLE activities(
  id TEXT PRIMARY KEY, label TEXT NOT NULL, position INTEGER NOT NULL,
  counts_as TEXT CHECK(counts_as IN('work','rest','sleep')));
CREATE TABLE routines(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES people(id),
  position INTEGER NOT NULL, label TEXT NOT NULL,
  is_typical INTEGER NOT NULL DEFAULT 0 CHECK(is_typical IN(0,1)),
  note TEXT);
CREATE TABLE blocks(
  id INTEGER PRIMARY KEY, routine_id TEXT NOT NULL REFERENCES routines(id),
  start_min INTEGER NOT NULL CHECK(start_min BETWEEN 0 AND 1439),
  end_min INTEGER NOT NULL CHECK(end_min>start_min),
  activity TEXT NOT NULL REFERENCES activities(id),
  label TEXT NOT NULL,
  company TEXT CHECK(company IN('family','friends')), -- empty: alone, at work, or not mentioned
  certainty TEXT NOT NULL CHECK(certainty IN('stated','estimated')),
  basis TEXT,
  CHECK(certainty='stated' OR basis IS NOT NULL));
CREATE TABLE fact_types(
  id TEXT PRIMARY KEY, label TEXT NOT NULL, negative_label TEXT NOT NULL,
  grp TEXT NOT NULL, position INTEGER NOT NULL, definition TEXT,
  is_filter INTEGER NOT NULL DEFAULT 1 CHECK(is_filter IN(0,1)),
  -- 1: a timetable would show this habit, so it counts as no if a person's timetable does not
  timetable_shows INTEGER NOT NULL DEFAULT 0 CHECK(timetable_shows IN(0,1)));
-- No row for a person and fact type means: not known, or no if a timetable would show it (see timetable_shows).
-- Sources outside the book. A fact without source_id comes from the book.
CREATE TABLE sources(
  id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL);
CREATE TABLE facts(
  person_id TEXT NOT NULL REFERENCES people(id),
  fact_type TEXT NOT NULL REFERENCES fact_types(id),
  value INTEGER NOT NULL CHECK(value IN(0,1)), detail TEXT,
  source_id TEXT REFERENCES sources(id),
  PRIMARY KEY(person_id,fact_type));
