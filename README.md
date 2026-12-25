# Daily rituals

A static website that compares how remarkable people spent their 24 hours. It covers the people in [*Daily Rituals: How Artists Work*](https://www.masoncurrey.com/daily-rituals) by Mason Currey for whom the book gives a timetable.

| Path | What it is |
|---|---|
| `site/` | The website: Days (`index.html`), Habits (`people.html`) and Statistics (`statistics.html`). This is the only folder Apache should serve. |
| `database/rituals.sqlite` | All people, routines, time blocks and facts. Edit data here. |
| `database/schema.sql` | The structure of the database, for reference. |
| `tools/build.py` | Checks the database and writes `site/data/data.js`, the copy the page reads. |
| `tools/gaps.py` | Lists the people with the most habits still not known; with a person’s id, shows what is known, assumed and open for them. |
| `tools/add_facts.py` | Adds the new lines of `research/facts.tsv` to the database, checking each one first. |
| `RESEARCH.md` | How to research new facts: rules, which sources to use and avoid, and the file formats. |
| `research/` | The research behind facts from outside the book: `facts.tsv` (facts with their sources), `people.tsv` (who was searched, where and what is still open), `questions.tsv` (doubts and conflicts to decide), plus the restored list and notes on sources. |

The website needs no build step, database server or internet access to other hosts. `site/data/data.js` is committed, so a fresh clone is ready to serve.

The site has two pages: `index.html` with the timetables and `people.html` with one square per person.

## Links to a view

Every page keeps its selection in the address after `#`, separated by commas, and the “Share view” button (`site/js/share.js`) passes that address on. The words are ids from the database: `nap` for a habit, `not.nap` for its opposite, `field-writing`, `born-19`. The Days page adds the person’s id and `stretches-3`. Habits and Statistics use `and`, Habits also `show-unknown`. Statistics uses `+id` and `-id` for people added or left out by hand, and `open.` or `shut.` for chart cards. Changing an id breaks links that people have shared.

## Serve it with Apache

Clone the repository on the server, for example into `/var/www/daily-rituals`, and point a virtual host at its `site` folder. Pointing at `site` keeps `.git` and the database off the web.

```apache
<VirtualHost *:80>
    ServerName rituals.example.com
    DocumentRoot /var/www/daily-rituals/site
    <Directory /var/www/daily-rituals/site>
        Require all granted
    </Directory>
</VirtualHost>
```

On Debian and Ubuntu, save this in `/etc/apache2/sites-available/` with a `.conf` ending, enable it with `a2ensite`, then reload Apache. Add HTTPS the way you do for your other sites.

## Change the data

1. Edit `database/rituals.sqlite` with any SQLite editor.
2. Run `python3 tools/build.py`. It stops without writing if blocks overlap or something is missing.
3. Commit both the database and `site/data/data.js`, and push.
4. Run `git pull` on the server.

SQLite files show no readable differences on GitHub. `data.js` does, so review changes there.

## Rules for the data

- Times are minutes after midnight. A block that ends after midnight goes above 1440: 23:00 to 02:00 is 1380 to 1560.
- `certainty` is `stated` or `estimated`. An estimate needs a `basis` that says where it comes from. Where the book gives a range, the middle is used and the basis says so.
- `company` is `family` (relatives or a partner), `friends` (friends, guests or other company) or empty. Shared meals and walks keep their own activity and set `company`.
- Reading in one’s own field is work, not rest: a scientist reading a scientific book counts as other work.
- Physical activity with someone else, such as a walk with a friend or a game of tennis, counts as a socialising break when it falls between two stretches of work. This includes family: a walk with one’s wife counts, while a meal with the family does not.
- When the details of a gap are missing, use the activity `nonwork`, `sleep` or one of the work activities if the text around it supports that, and say why in `basis`.
- Leave time out when nothing supports even that. The page shows it as not known.
- Give a timetable only if it stands for a usual day, or for a period or season that shaped the person's work. If the book only describes one visit, event, stay or single date, leave the blocks out and say so in `note`.
- Routines without blocks are not drawn, and need a `note` that says what the book does tell. People without any blocks are left out of the site completely (`tools/build.py` skips them); their rows stay in the database.
- A person with several routines has exactly one marked `is_typical`. The hour comparison uses that one.
- Use 0 in `facts` only when the book says no, or describes something that rules the habit out. For example, someone who cooked and cleaned does not have others running the household.
- No row in `facts` means not known, with one exception. If `timetable_shows` is 1 for the fact type, such as naps or walks, and the person has a timetable without it, the site counts it as no. `tools/build.py` works this out and lists it as `assumed`. It leaves out early and late rising and bedtimes that are only estimated, and anything that the timetable contradicts.
- A person can have several fields, one row each in `person_fields`; position 0 is the main one. Add a second field only for a substantial body of work in it, and name it in `profession`. Playwrights count as both Writing and Film and stage. Politics means having held political office or led a political movement; political writing, party membership or a lost election is not enough.
- Use your own words. Do not add passages or photos from the book.

The Bricolage Grotesque font is under the SIL Open Font License, included in `site/fonts/`.
