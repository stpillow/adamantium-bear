# The database behind the app: scope

Written Dec 31, 2026, from a review of `dev` at `486ea38` (the iPhone app and its Apple Health reads included) and the hardening branch (PR 20) at `05bc437`. This is a scope, not a build: no code, table or setting has changed. Decisions waiting on Shawn are in section 8. Claims this round could not confirm are marked **unverified**. Facts read through a web search, because the vendor's own page couldn't be opened from here, are marked **(search)**.

## 1. The short answer

- **Use the database accounts were built for.** Neon Postgres, behind the app's own functions: two new tables, one new function, no new vendor. Expected cost is $0 a month for Shawn and 10 testers.
- **Put dated copies of each person's log in it.** The phone keeps the scorebook; the server keeps a photocopy from each of the last 30 days one was sent. The phone stays the primary copy, and the app works offline exactly as it does today.
- **A copy is the file Export JSON already makes.** It comes back through the same Import, with the same checks. The riskiest job, writing into a phone's log, stays with code that exists and is tested.
- **Copies are sealed, and nothing is sent until the person agrees.** The database shows who and when, never what. Opening a copy takes a key that Vercel holds and Neon never sees.

Three things to know before deciding:

- **It doesn't join two logs.** Safari, the home-screen app and the iPhone app each keep their own log, and each gets its own copies. That departs from the November plan's sketch of sync. Section 5 says why, and it's decision 1.
- **It can't reach the iPhone app yet.** That build calls no server (PROGRAM-QUESTIONS 290). If Shawn's own log moves there, copies do nothing for him until M-N1 (decision 2).
- **It will miss most of this program.** The 12 weeks end on Jan 24, and three other things have to land first (section 9).

**Until then Shawn's log is on one phone, and Export JSON is the only thing protecting it.**

## 2. What is there now

- **On the phone:** the whole log, in the browser's IndexedDB (16 tables, version 12): sessions, sets, morning checks, runs, heart rate, questionnaires, tests, gyms and settings. It's the only copy. As an exported file, twelve weeks of a busy log is about 230 KB and a year about 1 MB.
- **On the server:** nothing yet. Accounts are built, with four small tables (`accounts`, `auth_attempts`, `meta`, `schema_migrations`), but production still answers "not configured" for accounts and for Strava (checked Dec 31).
- **Between them:** nothing. The app says so in several places ("Nothing leaves this phone"), and those words have to change the day the first copy is sent.
- **One person can have several logs.** Safari, the home-screen app and the iPhone app each keep their own, and so do the old and new web addresses. One invite code signs in to all of the web ones as the same account.

## 3. What it has to do, and what it must not

**It has to:**

1. Bring a log back after a lost phone, cleared storage, a mistaken Reset or Import, or an update that damages it.
2. Delete everything about a person when they ask.
3. Tell Shawn who is covered and who isn't: the last copy's date and the app version. Nothing more (the Nov 8 decision that admin is operational only).

**It must not:**

1. Stand between the person and the app. No screen waits for it, and offline is normal.
2. Change a phone's log by itself. Only a tap on Import does that.
3. Lift a standing red flag.
4. Show one person's log to anyone else, Shawn included. Strava's runs least of all.
5. Send anything before the person has agreed.

## 4. The design

### The tables

| Table | One row for each | Holds | Health data | Kept |
|---|---|---|---|---|
| `accounts` (built) | person | name, role, a keyed hash of the invite code, dates | No | Until deleted |
| `auth_attempts`, `meta` (built) | try at a code; one check value | a hashed network address and a time | No | Tries, 24 hours |
| `logs` (**new**) | log that copies were turned on for | whose it is, which app it's in, which privacy note was agreed to and when, the app and schema versions, the last send's id | No | Until deleted |
| `log_copies` (**new**) | log and day | when it was taken, and the sealed log | **Yes, sealed** | The newest 30 for each log |

A *log* here is one unbroken record in one app on one phone. A Reset, an Import, or bringing back a copy starts a new one, so whatever was there before keeps its own copies.

The SQL is in the appendix. Every statement in it was run.

### How a copy gets there

1. The person reads the note and taps **Keep copies**. The phone makes up a random id for this log, and the server writes its `logs` row. That row is the record of consent.
2. When the app opens, when it comes back to the front, and when a session is finished, the phone reads its log the way Export does. If it has changed since the last copy, or a day has passed, the phone zips the whole thing and sends it, at most every five minutes.
3. The server checks who is signed in, makes sure the zip opens to one of this app's files, seals it, and writes it as that day's copy. A later copy the same day replaces it.
4. Settings says when the last copy was taken. The export reminder on Today rests while copies are arriving and returns when they stop, so a silent failure doesn't stay silent.

Sending the whole log each time is affordable. Zipped, twelve weeks is 29 KB and a year is 116 KB. Reading, checking and zipping twelve weeks takes about 0.05 seconds in desktop Chromium and 0.14 slowed sixfold; a year takes 0.43 slowed sixfold. None of that was timed on an iPhone.

**It works like a relay baton.** Each send carries a fresh id and names the phone's own recent sends. The server takes it only if the last copy it holds is one of those. So:

- an answer lost on the gym's Wi-Fi costs nothing;
- a copy that arrives late can't replace a newer one;
- a phone restored from an old backup can't overwrite a newer phone's copies. Its send is turned away, and it's offered a log of its own.

**A log belongs to the first account that signs in on that phone.** If someone else signs in there, nothing is sent, and copies can't be turned on until the log is reset or replaced. Otherwise a borrowed phone would file one person's knee under another person's name.

iOS gives a web app no way to do this in the background (no Background Sync in Safari), so a copy leaves only while the app is open. Finish, then lock the phone at once, and that session may not go up until the app is next opened.

### How it comes back

Settings, Account lists the copies: which app, which day. Opening one leads to the Import screen that exists today, which says what the file holds and what it replaces, and waits for a tap. On a new phone, the first screen gains a third choice, **Bring back a copy**, which asks for the invite code.

- **An older copy goes in on top of the newest one.** Import never lifts a red flag that is already on the phone. A new phone has none to protect, so an older copy by itself would lose a flag raised after it (shown with the app's own Import). Putting the newest copy in first and the older one over it, in one step, keeps the flag. It keeps a standing down period the same way. If the newest can't be read, the older goes in alone, and the screen says what may be missing.
- **A copy that won't come back is worse than none, because it looks fine.** Import refuses a whole file over one row the app can't read. So the phone puts each copy through Import's own check before sending it. One that fails still goes (PROGRAM-QUESTIONS 125: such a file beats no file), and Settings says so beside the date.
- **Any copy can also be saved as a file.**

### Stopping, deleting, leaving

| What happens | On the phone | On the server |
|---|---|---|
| Turn copies off | Sending stops | Copies stay until deleted |
| Delete my copies | Sending stops | Every copy goes at once |
| Reset all data | The log goes; copies turn off | Copies stay, and the confirm says so |
| Import a file, or bring back a copy | The log is replaced; the app asks whether to keep copies of the new one | The old log's copies stay |
| Sign out | Sending pauses | Copies stay |
| Someone else signs in on the phone | Nothing is sent | Nothing changes |
| The privacy note changes in a way that matters | Sending stops until the person reads the new one and agrees | Earlier copies stay |
| Shawn revokes the account | Sends are refused | Copies stay, because a revoke can be undone |
| Delete my account | Signed out; the log stays on the phone | The account and every copy go at once |

Deleting removes rows, never a "deleted" mark. The race that matters (a copy landing while someone deletes) was run on a real Postgres in both orders and left nothing behind.

### Who can see what

- **The person:** their own copies, signed in.
- **Anyone holding the person's invite code:** the same. Today a code opens a name and a role; from the first copy it opens a health log. The code is strong, but it works until it's replaced, and it sits in whatever message it was sent in. So once testers' copies start, a code should stop working a week after its first use, and a lost phone needs a fresh one (`recode`).
- **Shawn:** for each log, the date of the last copy and the app version. No screen or command opens a copy. The honest limit: he makes the codes and runs the server, so he could. The privacy note says that.
- **Neon:** names, dates, versions and sealed text.
- **Vercel:** runs the function and holds the key, so a log is readable in its memory for the moment it's being checked, sealed or opened.
- **Someone who steals the database:** what Neon sees.

### What could go wrong

| What | What happens |
|---|---|
| Neon is down or asleep | The app doesn't notice. The next open tries again |
| An update damages the log | Copies from the days before the update are still there |
| Two phones are both logged on | Two logs, each with its own copies. Nothing is overwritten, and nothing is joined |
| The sealing key is lost | Old copies can't be opened. The phones still hold their logs, and each phone's next copy is sealed with the new key |
| The Neon project is deleted | The same, and codes have to be minted again |
| The free plan's monthly limit runs out | Sign-in, copies and Strava stop until next month. The app carries on **(search)** |
| Copies were deleted from another phone | This phone learns it within a day of being opened, says so, and stops |
| Someone reaches 8 logs | The app asks which old log's copies to delete before starting another |
| The app is rolled back a version | Older server code runs on the newer tables (tested). A copy made by a newer app is refused by an older one, in words, as a file is today |

## 5. Where this departs from the plan, and what else was considered

[docs/multiuser-and-release-plan.md](multiuser-and-release-plan.md) section 2 sketches sync in one sentence: "the server stores rows per (tester, table, key) with updated-at stamps", with the newest row winning, on the grounds that each tester's log is "single-writer". It isn't one of the Nov 8 decisions, and all of those stand. But it was the plan, so the departure is written down here.

Four things found since argue against it:

- **The newest row winning can lift a red flag.** One settings row holds the red flag, the phase and the rest timer together. Change the rest timer on a phone that hasn't heard about the flag, and that phone's row is now the newest. The flag is gone from both.
- **One account can have several logs.** Since M-U2, one code signs in Safari and the home-screen app, each phone or browser is "the only writer and the primary copy of its own log" (CLAUDE.md), and they build the same ids (a session's id is its date and template). Newest-row-wins between logs that started apart doesn't merge them; it shuffles them like two decks.
- **Nothing records when a row last changed, or that one was deleted.** Two obvious ways to add that were tried against the 41 write statements in `src/db/repo.ts`. One missed 39 of the changes without an error, and the other broke 38 of the writes. What works is comparing every row with what was last sent, and by then the phone has read the whole log anyway.
- **A row can't land safely under an open screen.** Screens save the whole row they last drew. In a test, a phase change that arrived behind an open screen was put back from 2 to 1, and a session's note was lost.

All four can be worked around. A prototype of joined rows held through 17,500 random steps, by comparing rows instead of dating them, never dropping a flag, and bringing rows in only when the app next opens. The price is about twice the code and a server that writes into a phone's log. What it buys is one log on two phones, and the standing advice is to log in one place (docs/ios-app.md).

**Copies don't close that door.** Each one holds every row, so joining can be built on top of them later.

| Option | What it gives | What it costs |
|---|---|---|
| **Dated copies** (recommended) | Each log back, from any of its last 30 days. Import stays the only thing that writes to a phone | Two logs stay two. The whole log goes up each time |
| Changed rows, one way up | The same protection, sends of about 1 KB, and any of the last 90 days | About twice the code, a second record on the phone of everything sent, and a self-check without which one missed change quietly spoils the copy. Two logs still stay two |
| Changed rows, both ways (the plan's sketch) | One log on two phones | About twice the code, and the server writes into logs in use |
| The same copies in a file store, with only names and dates in Postgres | Room this doesn't need at 80 MB | Deleting a person becomes two jobs in two places, and either can fail |
| A hosted sync service | Joined logs without writing the sync | Another company holding health logs, and the app would have to be allowed to call it. Not tried |
| Each person's own iCloud | Shawn holds nothing | iPhone app only, and Apple's rules look closed to it (decision 3) |
| The iPhone's own backup | Nothing to build | Apple's list doesn't say whether a home-screen web app's log is in it **(search)**, and it brings back a whole phone, not one log from last Tuesday |
| Export, as today | Nothing to build, nothing held | It works only when someone remembers |

## 6. Hosting, limits and cost

Nothing new to sign up for beyond the Neon project that docs/accounts.md step 1 already creates.

| | Expected for 11 people | What the plans allow |
|---|---|---|
| Stored | 20 MB at twelve weeks, 80 MB at a year (two logs each, 30 copies) | 0.5 to 1 GB (Neon free; sources disagree) **(search)** |
| Database awake | about 28 compute-hours a month (four wakes a day each) | 100 (Neon free) **(search)** |
| Read back out | under 5 MB a month | 5 GB (Neon free) **(search)** |
| One send | 29 KB at twelve weeks, 116 KB at a year | 4.5 MB (Vercel's documentation) |
| Cost | **$0** | |

- **The most it can reach** is about 320 MB, with everyone at the limit of 8 logs and a year in each.
- **When the free plan runs out it stops, it doesn't bill** **(search)**.
- **Pick N. Virginia when the Neon project is made.** That's where Vercel runs functions unless told otherwise, and a Neon project can't be moved later **(search)**. docs/accounts.md step 1 doesn't name a region yet, so this matters before accounts are switched on.
- **Production only.** Previews get no database. If one is ever wanted, it's a second Neon project with made-up data, never a branch of this one, because a branch is a copy of everyone's rows.
- **What ends "free":** at roughly 40 people the awake-hours run out first. And Vercel's Hobby plan is for personal, non-commercial use (Vercel's documentation), so charging anyone ends it.
- **Neon's own history is thin on the free plan**, six hours **(search)**. That's acceptable because every phone still holds its own log. Only someone who lost a phone in the same few days as the database would lose anything.

## 7. Privacy and the law

Inputs to the professional conversation, not legal advice.

- **The gate stands.** No tester's copy is taken before that conversation (the plan, section 5). Until then the server takes copies from Shawn's account only, so the gate doesn't depend on a screen.
- **Why seal, when Neon already encrypts its disks (search).** The FTC's health breach rule turns on whether the data was "unsecured", and the federal guidance behind that word says the key should be kept apart from the data ([HHS](https://www.hhs.gov/hipaa/for-professionals/breach-notification/guidance/index.html), **search**). Sealed text in Neon and the key in Vercel is that arrangement.
- **Deletion.** Rows go at once. Neon may keep its own older storage, still sealed, for up to 30 days **(search)**, and the note says so. Washington's health-data act wants deletion to reach backups within six months **(search)**.
- **Strava is the open problem, and it's already in the design of the phone's log.** Its API policy says Strava data may be kept no longer than seven days **(search)**. A run imported from Strava is saved in the log for good, and would be in every copy. Strava isn't connected in production (checked Dec 31), so nothing is out of line now (decision 4).
- **Apple Health** (in `dev` since Dec 31) puts heart rate and VO2 max from the watch into the log, so they'd be in every copy the iPhone app sends. That app's permission sheet says "It stays on this phone", and PROGRAM-QUESTIONS 293 says the same. Both have to change first. Apple allows an app to pass Health data on only with the person's express permission, and wants a privacy policy in any app that reads it ([Apple](https://developer.apple.com/documentation/healthkit/protecting-user-privacy), **search**).
- **Apple** also wants in-app account deletion before an outside TestFlight build (docs/domain-and-ios-plan.md section 4). "Delete my account" settles it.

**Questions to take to the professional:**

1. Does the FTC's rule, or Washington's act, reach a free project run by one person for ten friends?
2. Do sealed copies with the key held elsewhere count as secured?
3. If something does leak, who has to be told, and how fast?
4. How long may a log be kept once its owner has stopped using the app?
5. Does the waiver need to mention the copies?

**The privacy note, a draft for Shawn and the professional to change:**

> If you turn this on, the app sends a copy of your log to its server when you open it and when you finish a session. The copy holds everything you log: workouts, pain, morning knee checks, questionnaires, tests, runs, heart rate, gyms, notes and settings. The newest 30 are kept, so you can get your log back if you lose this phone.
>
> Two companies in the US hold it: Neon stores it encrypted, and Vercel runs the server and holds the key. Shawn can see your name, when your last copy was made and which version of the app you use. Nothing in the app shows him your log. He made your code and runs the server, so he could open a copy if he set out to. He won't without asking you.
>
> Anyone with your invite code can open your copies, so keep it the way you'd keep a password.
>
> You can delete your copies, or your account, in Settings at any time. They go from the server at once, and from Neon's own storage within about 30 days. Your log stays on your phone either way. Nothing is sold, used for ads or sent to an AI.

## 8. Decisions for Shawn

1. **Copies, or one joined log?** Copies protect each log and don't join two. The case against them: log on two phones and you'll have two half logs, and joining them later is the bigger build you put off. **Recommended: copies.** Choose joining only if you or a tester really will log on two devices.
2. **Where will your own log live once the iPhone trial ends?** The iPhone app calls no server, so its log can't be copied until M-N1 (a way for that app to sign in), which is about the size of M-U2. PLAN.md says only testers, accounts and Strava need M-N1; copies do too. **Recommended:** if you're staying with the web app, build copies first. If you're moving, build M-N1 first, or the copies will guard a log you've stopped using.
3. **Do you still want to hold testers' logs?** You said yes on Nov 8, and that stands unless you change it. One new fact: the tidy alternative, where each tester's copies sit in their own iCloud and you hold none, looks closed. Apple's review rules say a health app "may not store personal health information in iCloud" ([guideline 5.1.3](https://developer.apple.com/app-store/review/guidelines/), **search**), and an outside TestFlight build is reviewed against them. What's left is holding sealed copies, or holding nothing and asking testers to export. **Recommended:** hold them, after the professional conversation. Your own account comes first in the build order, so a "no" from that conversation wastes nothing.
4. **Strava.** Leaving its runs out of copies is possible (each carries its Strava link), but a log brought back would then be missing miles the engine counts, and the phone would still keep them for good. **Recommended:** don't connect Strava in production until its policy has been read against a log that keeps runs.
5. **When a tester leaves.** **Recommended:** delete the account and its copies the same day (a new `npm run accounts -- delete <id>`). Revoking alone keeps the copies, because a revoke can be undone.
6. **The debug share.** The plan puts a viewer on the admin screen. **Recommended:** drop it. A tester who wants help exports the file and sends it, which is an opt-in that needs no code.

**Settled here unless you say otherwise:**

- Neon's free plan, in N. Virginia.
- 30 copies for each log, and at most one send every five minutes.
- A sealing key of its own (`LOG_COPY_KEY`), saved in your password manager, because Vercel won't show it again.
- A tester's invite code stops working a week after its first use. Today a code works until it's replaced.
- No telemetry.

## 9. Build order

Each is its own PR to `dev`, after Shawn's go.

0. **Before any of it,** in this order. Until they're done, **Export JSON after each session**.
   - PR 20 merged. Its migration is version 2, so this one is 3.
   - The new address live and the log moved (M-D1).
   - Accounts switched on (docs/accounts.md), with Neon in N. Virginia.
1. **M-U4a Copies, for Shawn's account only.** The two tables, `/api/sync`, the sealing, the send, the list and Bring back in Settings, Delete my copies, and the words that go stale.
   - Done when a finished session is on the server without a tap; a second browser brings it back with the same week, loads and gates; an older copy brought back keeps a red flag raised since; and deleting leaves no row.
2. **M-N1**, if the log moves to the iPhone app. Copies need nothing extra from it, as long as `/api/sync` uses the same session check as everything else.
3. **The professional conversation.**
4. **M-U4b Testers.** The note as a page, Bring back a copy on the first screen, Delete my account, the `delete` command, and the week's limit on codes.
5. **M-U5 The tester list.** Last copy and versions come straight from `logs`.

For size: M-U2 was about 1,800 lines of code and as many of tests. M-U4a should be about a third of that.

## 10. What changes elsewhere

| Where | What changes |
|---|---|
| Words on screen | First run ("Nothing leaves this phone"); Settings, Account ("everything you log stays on this phone either way") and its signed-in note; the Reset confirm ("There is no undo"); PR 20's line beside Export ("the only copy off this phone"); the Apple Health screen and permission sheet. No test holds the first two to the truth, so nothing will remind the builder |
| Standing rules | PROMPT.md sections 2, 7 and 8 and CLAUDE.md: runtime calls gain `/api/sync` on the same own-origin terms, and CLAUDE.md's "the log stays on the phone" becomes "the phone is the primary copy" |
| Docs | accounts.md ("The log never leaves the phone", the region in step 1, the new key), integrations.md ("Imported runs stay on your phone"), the plan's section 2, and the list of what needs M-N1 |
| Code that exists | `/api/auth?action=me` also answers the account's id, so the phone can tell whose log it holds |
| Guards that fail until edited | `src/app/serverSide.guard.test.ts` (who may call `/api/`, who may read the environment), `scripts/vercelConfig.test.ts`, the bundle check's list of secrets, and the test database's reset |
| Guards that won't notice | Nothing fails today if a new function forgets its session check, its same-origin check or its plain error answer. M-U4a writes that guard first |
| PROGRAM-QUESTIONS | Entries 310 to 319 are set aside for this work. Recheck on the day |

## 11. Out of scope

- Joining two logs, or editing one log from two phones.
- The server reading, counting or charting anything in a log. The admin screen stays operational.
- Any AI reading a log.
- Passwords, email, open sign-up.
- Photos. The photo plan keeps only the confirmed numbers, so copies stay small.
- Running the app from the server. The phone is the primary copy.

## 12. How this was checked

**Run, on throwaway copies of both branches:**

- **The tables and every statement**, through PR 20's own migration runner, on the Postgres the tests use: 14 checks, all passing. They include a twelve-week log sent, sealed, stored, opened and brought back whole through the app's own Import; a red flag kept through an older copy; and older server code working on the newer tables.
- **The races**, on a real Postgres 16 with separate connections: a copy landing while copies are deleted, while the account is deleted, and while a newer copy lands, in both orders, then 200 unstaged rounds. Nothing was left behind.
- **Random days:** 1,200 made-up histories of 90 steps each, with lost and late answers, cloned phones, borrowed phones, resets, imports and revokes. They all held. Earlier runs didn't, which is how the rule about whose log it is got its present form. Seven mistakes planted on purpose were all caught.
- **Four prototypes**, two of copies and two of rows. One designer was left free to choose and chose copies. A panel was meant to judge them and was cut off by a usage limit, so the comparison in section 5 is one reviewer's, not a vote.
- **Production**, asked on Dec 31: accounts and Strava are both off.

**Not run:** anything on an iPhone, on Neon or on Vercel, and none of the screens.

**To check on the first build (unverified this round):**

- How long the read, the zip and the send take on Shawn's iPhone, and whether a send finishes when the phone is locked straight after Finish.
- How long Neon takes to wake, and whether that fits the server's 8-second limit on a statement.
- Neon's free limits, on the dashboard: storage, compute-hours, and what happens at each.
- What name the Neon integration gives `DATABASE_URL`, and that it is on Production only.
- Strava's policy, read in full.

**Sources read, Dec 25 to 31, 2026:**

- **Vercel's documentation:** [request size](https://vercel.com/docs/errors/function_payload_too_large), [sensitive variables](https://vercel.com/docs/environment-variables/managing-environment-variables), [regions](https://vercel.com/docs/project-configuration/vercel-ts), [Hobby plan](https://vercel.com/docs/plans/hobby).
- **Neon (search):** [regions](https://neon.com/docs/introduction/regions), [changing a region](https://neon.com/faqs/change-project-region), [serverless driver](https://neon.com/docs/serverless/serverless-driver). The free plan's limits came from third-party pricing pages that don't agree on storage.
- **Apple (search):** [review guidelines](https://developer.apple.com/app-store/review/guidelines/), [Health data and privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy), [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), [what iCloud backs up](https://support.apple.com/en-us/108770).
- **Law (search):** [HHS guidance on securing data](https://www.hhs.gov/hipaa/for-professionals/breach-notification/guidance/index.html), the FTC's Health Breach Notification Rule ([16 CFR 318](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-318)), Washington's My Health My Data Act (RCW 19.373).
- **Strava (search):** its API policy, sections 5.5, 6.2 and 7.4.
- **Browser support:** MDN's compatibility data, Dec 17, 2026. Safari on iPhone can zip since 16.4 and has no Background Sync.

## Appendix: the SQL, and notes for the builder

Migration version 3:

```sql
CREATE TABLE IF NOT EXISTS logs (
  id uuid PRIMARY KEY,                      -- made up by the phone, new at every tap on Keep copies
  account_id text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  place text NOT NULL CHECK (place IN ('home-screen', 'browser', 'iphone-app')),
  note_version int NOT NULL CHECK (note_version > 0),
  agreed_at timestamptz NOT NULL,
  last_send uuid,                           -- the baton: the id of the last send taken
  schema_version int,
  app_build text
);
CREATE INDEX IF NOT EXISTS logs_account ON logs (account_id);
CREATE TABLE IF NOT EXISTS log_copies (
  log_id uuid NOT NULL REFERENCES logs (id) ON DELETE CASCADE,
  day date NOT NULL,                        -- the UTC day it was taken
  taken_at timestamptz NOT NULL,
  sealed text NOT NULL,
  PRIMARY KEY (log_id, day)
);
```

Taking a copy is one statement. It writes nothing if the log is gone, is another account's, or last heard from a phone this one doesn't know:

```sql
-- $1 log  $2 account  $3 this send's id  $4 now  $5 schema  $6 build  $7 sealed  $8 this phone's recent send ids, comma-separated
WITH mine AS (
  UPDATE logs SET last_send = $3::uuid, schema_version = $5, app_build = $6
  WHERE id = $1 AND account_id = $2
    AND (last_send IS NULL OR last_send = $3::uuid OR last_send = ANY (string_to_array($8, ',')::uuid[]))
  RETURNING id
), copy AS (
  INSERT INTO log_copies (log_id, day, taken_at, sealed)
  SELECT id, (to_timestamp($4) AT TIME ZONE 'UTC')::date, to_timestamp($4), $7 FROM mine
  ON CONFLICT (log_id, day) DO UPDATE SET taken_at = excluded.taken_at, sealed = excluded.sealed
  RETURNING 1
)
SELECT count(*)::int AS n FROM copy;
```

Keeping the newest 30, by count and never by age, so it can't empty a log:

```sql
DELETE FROM log_copies c USING logs l
WHERE l.id = c.log_id AND l.id = $1 AND l.account_id = $2
  AND c.day < (SELECT k.day FROM log_copies k WHERE k.log_id = $1 ORDER BY k.day DESC OFFSET 29 LIMIT 1);
```

Deleting copies, and deleting a person. The copies go through the foreign keys:

```sql
DELETE FROM logs WHERE account_id = $1 AND ($2::uuid IS NULL OR id = $2::uuid);
DELETE FROM accounts WHERE id = $1 AND role <> 'admin';
```

Things the runs taught, for whoever builds it:

- **Delete by deleting the `logs` row.** Marking a log stopped and deleting its copies in one statement left a copy behind when one was landing. The foreign key doesn't.
- **Every tap on Keep copies makes a new id,** a retry included. Reusing one let deleted copies come back.
- **The phone's own record** (the log's id, whose it is, the note's version, its recent sends) is one more row in the settings table, beside the export stamp. Export leaves it out, and Reset and Import already clear it in the same step as the log, in older builds too, so the phone's storage needs no new version. Write it only once the phone is set up, because first run counts the rows in that table.
- **Delete my copies keeps the owner** in that record and forgets the rest. When it forgot the owner too, the next person to sign in could claim the log.
- **The phone saves a send's id before sending, and acts only on the answer to its latest send.** Two tabs take turns through the browser's lock (`navigator.locks`).
- **When a copy is due is a rule,** so it's a pure function in `src/rules/` with its tests, like every other decision.
- **Seal with AES-GCM under a key made from `LOG_COPY_KEY`, the account and the log,** so a row moved to another account or log doesn't open.
- **Limits:** 8 logs for each person, 500,000 characters for a zipped copy (over four years of a busy log), and nothing that unzips past Import's 10 MB.
- **`keepalive` might let a send finish after the phone is locked.** It holds about 64 KB, which covers the first 29 weeks or so. It worked in Chromium; on an iPhone it's unverified.
