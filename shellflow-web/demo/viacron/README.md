# Trying the Viacron upload locally

The Production page has an **Upload Viacron file** button. Production uploads Viacron's daily
"Total Production Breakdown" CSV, and each project's m² for that day goes into the Production
sheet (Cumulative Produced moves with it).

To try it you need projects whose short names match (and don't match) the file. This folder
gives you a script that adds 8 made-up demo projects to your **local** site, and two made-up
Viacron files built around them.

**Do this on your own computer only, never on a Vercel preview.** The previews and the live site
share one database, so anything saved on a preview also appears on the live site.

## What's in this folder

| File | What it is |
|---|---|
| `seed-viacron-demo.js` | Adds the 8 demo projects to the local site through the app's own flows, as BD (projects, lines, short names) and Planning (release to Production) |
| `Total_Production_Breakdown_20261204_090000.csv` | Made-up Viacron file, day 1 (the upload suggests 3 Dec as the production date) |
| `Total_Production_Breakdown_20261205_090000.csv` | Made-up Viacron file, day 2 (to see the remembered choices) |

All names and figures are made up. Rashid's real sample file (his email of 4 Dec 2026) can be
uploaded too, but don't commit it: this repository is public.

## Steps (for you or your Claude agent)

1. **Get the branch.** From the repository root:
   ```
   git fetch origin
   git checkout feature/viacron-upload
   git pull
   ```
2. **Install.** In `shellflow-web`:
   ```
   npm install
   npm install --no-save puppeteer-core
   ```
   (`--no-save` leaves `package.json` as it is. The script drives your installed Chrome or Edge;
   if it can't find it, set `CHROME_PATH` to the browser's path.)
3. **Check `.env`** in `shellflow-web` (copy `.env.example` to `.env` if there is none):
   - `DATABASE_URL=` and `POSTGRES_URL` must be **blank or absent**, so the data stays in
     `data/store.json` on your computer. The script refuses to run otherwise.
   - `DEMO_QUICK_LOGIN=true` (the script signs in with quick login).
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` set (only used the first time the server starts).
4. **Start the site** in `shellflow-web` and leave it running:
   ```
   npm run dev
   ```
   It serves http://localhost:3000.
5. **Add the demo projects**, in a second terminal in `shellflow-web`:
   ```
   node demo/viacron/seed-viacron-demo.js
   ```
   It takes about a minute and ends with "Saved and checked on the server" and the list of
   Production lines. Your existing local projects are kept. Running it again skips the projects
   that already exist.

## Trying it

1. Open http://localhost:3000, **Quick login → Production**, open the **Production** page.
2. Click **Upload Viacron file** and pick `Total_Production_Breakdown_20261204_090000.csv`.
3. Check the date (it suggests the day before the file's date), make the choices in the amber box,
   look at the preview, then **Save**.
4. Upload `Total_Production_Breakdown_20261205_090000.csv`: the choices from step 3 are remembered,
   so nothing needs choosing, and the blue box reminds you which short names still don't match.

What each demo project shows:

| MR11 project | Short name | In the upload |
|---|---|---|
| Harbour Point Residences | ITPL | Exact match, one line: everything goes on it |
| Megah Central Towers | MEG | Exact match, two streams: S1 → Stream 1, S2 → Stream 2 |
| Celestia Park Residences | TCP | S3 → Stream 3; MR11 has no Stream 5, so S5 asks for a line (one choice for all its units) |
| Arte Kepong | ARTEK | Two lines on Stream 1, so S1 asks which one (one choice for all its units); S2 goes by itself |
| Montaire Heights | MTR | Viacron says **MON**: amber box the first time, blue box after that |
| Quarter Life Suites | TFH | Viacron says **25H**: once it's picked, its S2 goes to Stream 2 |
| Sentosa Lakeside Villas | (none) | Shown as "(no short name yet)" in the project list |
| Kenanga Nagar Homes | KN | Matches, but Planning held it back: saved, marked "Not released to Production yet" |

The day-1 file also has short names MR11 doesn't track (STK1, RKL, PLR, BYV): pick
"Don't import", or click "leave out the other N".

How it matches: the short name is the part of `unit_ref` before the first "-"; S1 = Stream 1,
S2 = Stream 2 (assumed from Rashid's example, not yet confirmed by him).

## Undo

The script backs up your local data once, before it changes anything, to
`data/store.before-viacron-demo.json`. To go back: stop `npm run dev`, copy that file over
`data/store.json`, and start it again. (`data/` is not in git.)
