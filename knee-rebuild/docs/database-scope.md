# The database behind the app: scope

Written Dec 31, 2026, from `dev` at `475981e`. This is a scope, not a build: no code, table or setting has changed. Sections 1 and 2 are enough to decide on. The rest is the working behind them. Claims this round could not confirm are marked **unverified**. Facts read through a web search, because the company's own page couldn't be opened from here, are marked **(search)**.

## 1. The short answer

- **Use Neon Postgres, which accounts are already built on.** Two new tables, one new column, one new server function, and no company beyond the Neon that accounts already need. Expected cost is $0 a month for Shawn and 10 testers.
- **Keep dated copies of each person's log in it.** The phone keeps the scorebook; the server keeps a photocopy from each of the last 30 days one was sent. The phone's log stays the real one, and the app works offline exactly as it does today.
- **A copy is the file Export JSON already makes.** It comes back through the Import that's already there, with the same checks. The riskiest job, writing into a phone's log, stays with code that exists and is tested.
- **Copies are sealed, and nothing is sent until the person agrees.** The database shows who and when, never what. Opening a copy takes a key that Vercel holds and Neon never sees.

Three limits to know before deciding:

- **It doesn't join two logs.** Safari, the home-screen app and the iPhone app each keep their own log, and each gets its own copies. That departs from the November plan's sketch of sync, and section 6 says why.
- **It can't reach the iPhone app yet.** That app calls no server (PROGRAM-QUESTIONS 290). Copies can't protect a log kept there until it has a way to sign in, which is milestone M-N1.
- **It will miss most of this program.** The 12 weeks end on Jan 24, and the new address and accounts have to come first (section 9).

**Until Settings shows a first copy, Shawn's log is on one phone, and Export JSON is the only thing protecting it.**

## 2. Decisions for Shawn

Only 1 and 2 hold up the first build. 3, 5 and 6 can wait until testers are near, and 4 until you want Strava.

1. **Copies, or one joined log?**
   - **Recommended: copies.** They protect each log and leave two logs as two. Log on two phones and you'll have two half logs, and a red flag raised on one won't stop the other, which goes on prescribing.
   - A joined log fixes that. It takes 1.2 to 1.8 times the code (going by the prototypes), it changes a phone's log without a tap, and its rule for red flags isn't written yet. Choose it if you or a tester really will log on two devices. It can also come later, but two half logs made before then may have to be settled by picking one.
   - **Or neither yet.** Until a tester starts, exporting after each session does the same job. The risk is the day you forget.
2. **Where will your own log live once the iPhone trial ends?**
   - **Recommended:** keep logging in the web app and build copies first. The cost is typing in your runs, and no alert when a rest ends with the phone locked. Only the iPhone app does those two.
   - If you'd rather move to the iPhone app, M-N1 comes first, or the copies will guard a log you've stopped using. That's about four times the work before your first copy. Until then, keep exporting, and keep iCloud Backup on: Apple says it includes an app's data, so that log may be in it (**untested**).
3. **Do you still want to hold testers' logs?** You said yes on Nov 8.
   - What's new is that the tidy alternative looks closed: each tester's copies in their own iCloud, with you holding none. Apple's review rules say an app "may not store personal health information in iCloud" (guideline 5.1.3), and an outside TestFlight build is reviewed against them. What's left is holding sealed copies, or holding nothing and asking testers to export.
   - **Recommended:** hold them, after the professional conversation. Your own account comes first in the build, so a "no" from that conversation wastes nothing.
   - **Against:** you'd be keeping up to ten people's health records, and a leak could mean having to tell them.
4. **Strava.** Its policy says Strava data may be kept no longer than seven days **(search)**. The app saves an imported run for good, with or without copies.
   - **Recommended:** don't connect Strava in production until that policy has been read in full. You'd give up nothing you have today: runs are typed in, or read from Apple Health in the iPhone app.
   - Leaving Strava's runs out of copies is possible, but a log brought back would be missing miles the engine counts.
5. **When a tester leaves.**
   - **Recommended:** delete the account and its copies the same day, with a new `npm run accounts -- delete <id>`. Revoking alone keeps the copies, because a revoke can be undone. A delete can't, though their phone still has the log.
   - A tester who just goes quiet keeps their copies until you delete the account. How long that may go on is a question for the professional.
6. **Two trims to your Nov 8 admin choice.** You asked for a way for testers to share data when something breaks, and for error counts.
   - **Recommended:** keep the sharing, as a file. The tester exports and sends it, and there's no viewer to build. That file is the whole log, unsealed, and no delete button reaches it, so you delete it once the problem is fixed. The privacy note promises that nothing goes to an AI, so the file can't go to Claude unless the tester says it can. A log with Strava runs in it isn't sent at all.
   - **Recommended:** skip the error counts. Your list will already show when someone's copies have stopped, or wouldn't come back. What you'd miss is the app failing in some other way. If you want them, they're one more column.

**Settled here unless you say otherwise:**

- Neon's free plan, in N. Virginia.
- The newest 30 copies of each log, one a day. A finished session, a saved run and a morning check are sent right away, and anything else at most every half hour.
- A sealing key of its own (`LOG_COPY_KEY`), saved in your password manager, because Vercel won't show it again.
- A tester's invite code stops working a week after its first use. Today it works until it's replaced. The cost is yours: after that week, a new phone, a cleared browser or a sign-out needs a new code from you, and a new code signs them out everywhere else.

## 3. What is there now

- **On the phone:** the whole log, in the browser's own storage (IndexedDB, 16 tables): sessions, sets, morning checks, runs, heart rate, questionnaires, tests, gyms and settings. It's the only copy. As an exported file, twelve weeks of a busy log is about 340 KB and a year about 1.5 MB.
- **On the server:** accounts are built, with four small tables, but not switched on. Production answers "not configured" for accounts and for Strava (checked Dec 31).
- **Between them:** nothing. The app says so in several places ("Nothing leaves this phone"), and those words have to change the day the first copy is sent.

## 4. What it has to do, and what it must not

**It has to:**

1. Bring a log back after a lost phone, cleared storage, a mistaken Reset or Import, or an update that damages it.
2. Delete everything about a person when they ask.
3. Tell Shawn who is covered and who isn't: which app, which version, the last copy's date, whether it would come back, and the last check-in. Nothing from inside the log (the Nov 8 decision that admin is operational only).

**It must not:**

1. Stand between the person and the app. No screen waits for it, and offline is normal.
2. Change a phone's log by itself. Only the person's tap does that.
3. Lift a standing red flag.
4. Show one person's log to anyone else, Shawn included. Strava's runs least of all.
5. Send anything before the person has agreed.

## 5. The design

### The tables

| Table | One row for each | Holds | Kept |
|---|---|---|---|
| `accounts` (built) | person | name, role, a keyed hash of the invite code, dates. **New:** when the code was first used | Until deleted |
| `auth_attempts`, `meta` (built) | try at a code; one check value | a hashed network address and a time | Tries, for about a day. **New:** each send clears old ones. Today they wait until someone next types a code |
| `logs` (**new**) | log that copies were turned on for | whose it is, which app it's in, which privacy note was agreed to and when, the app and schema versions, the last send's id | Until deleted |
| `log_copies` (**new**) | log and day | when it was taken, whether Import would take it, and the sealed log | For each log, the newest 30, and the newest 30 Import would take. They're the same 30 unless something is damaged |

Only `log_copies` holds health data, and it's sealed. A name on this app's list may count as health information too, which is question 2 in the appendix.

A *log* here is one unbroken record in one app on one phone. A Reset, an Import, bringing back a copy, or turning copies on again starts a new one, so whatever was there before keeps its own copies.

The SQL is in the appendix. Every statement in it was run.

### How a copy gets there

1. The person reads the privacy note and taps **Keep copies**. The screen says whose name they go under ("Kept for Alex"). The server writes a `logs` row, which is the record of consent.
2. The phone reads its log the way Export does, zips it and sends it:
   - right after a session, a run or a morning check is saved, with any red flag the check raised;
   - when the app opens or comes back to the front: at once if one of those hasn't arrived yet, otherwise if something has changed and half an hour has passed;
   - once a day in any case, when the app is opened.
3. The server checks who is signed in, makes sure the zip opens to one of this app's files, seals it, and writes it as that day's copy, over any earlier one. Days turn over at 4 or 5 in the morning in New York, so Monday evening's session and Tuesday's morning check land in different copies.
4. Settings says when the last copy was taken. The export reminder on Today rests while copies that Import would take are arriving, and returns when they stop, so a silent failure doesn't stay silent.

Three rules keep copies from getting mixed up:

- **A late or lost send does no harm.** Sends work like a relay baton, and the server takes one only from the phone holding it. A late arrival can't replace a newer copy, and an answer lost on the gym's Wi-Fi costs nothing.
- **A phone restored from an old backup can't write over a newer phone's copies.** It's told that the server has a copy this phone didn't send, with its date. It can bring that copy back, or start a log of its own. Either way, any red flag or down period standing in the newest copy of any of that person's logs goes on this phone first.
- **A log belongs to the first account that signs in on that phone.** Nobody else signed in there can send it or turn copies on for it, so a borrowed phone can't file one person's knee under another person's name.

iOS gives a web app no way to send in the background, so a copy leaves only while the app is open. Finish and lock the phone at once, and that session may not go up until the app is next opened.

### How it comes back

Settings, Account lists the copies: which app, which day. Opening one leads to the Import screen that exists today, which says what the file holds and what it replaces, and waits for a tap. **Bring back a copy** goes on two other screens as well:

- **The one that says the app stopped.** An update that damages the settings leaves only that screen.
- **The first screen on a new phone,** where it asks for a code. After a tester's first week that has to be a new one from Shawn, and the screen says so. This one comes with testers (section 9, step 4). Until then, finish set-up on the new phone, sign in under Settings, Account, and bring the copy back from there.

What keeps it safe:

- **A red flag stays up.** An older copy by itself would drop a flag raised after it (shown with the app's own Import). So the phone first reads the red flag, and any standing down period, out of the newest copy of every log that person has, even one Import would refuse, and keeps them on. Where that can't be read, it asks the copy before, and the screen says a red flag may be missing. It says the same when the phone's own flag can't be read. The cost is a false alarm now and then: a flag cleared later, or a down period ended later, in another log comes back on and has to be cleared or ended again.
- **A copy that won't come back looks fine until the day it's needed.** Import refuses a whole file over one row the app can't read. So the phone puts each copy through Import's own check before sending it. One that fails still goes, because it beats having no copy (PROGRAM-QUESTIONS 125). But Settings and Shawn's list both mark it, and the newest 30 that would come back are kept as well, so it can't push out a good one from an earlier day.
- **Any copy can also be saved as a file.**

### Stopping, deleting, leaving

| What happens | On the phone | On the server |
|---|---|---|
| Turn copies off, sign out, or someone else signs in | Sending stops | Copies stay |
| Delete my copies | Sending stops. Another phone signed in as the same person learns it within a day of being opened | Every copy goes at once |
| Reset all data | The log goes; copies turn off | Copies stay, and the confirm says so |
| Import a file, or bring back a copy | The log is replaced; the app asks whether to keep copies of the new one | The old log's copies stay |
| The privacy note changes in a way that matters | Sending stops until the person reads the new one and agrees, which starts a new log | The server refuses anything agreed to under the old note. Earlier copies stay |
| Shawn revokes the account | Sending stops, and the person can't open or delete their copies | Copies stay, because a revoke can be undone (decision 5) |
| Delete my account (testers; Shawn's copies can go, his account stays) | Signed out; the log stays on the phone | The account and every copy go at once |

Deleting removes rows, never marks them. Settings can also delete one old log's copies and leave the rest. The race that matters, a copy landing while someone deletes, was run on a real Postgres in both orders and left nothing behind.

### Who can see what

- **The person:** their own copies, on any phone or browser where they're signed in.
- **Anyone who can open the app there, or who has a working code:** the same copies, and the delete buttons. That's why a tester's code stops working after a week, and why a lost phone needs a new code the same day.
- **Shawn:** each person's name and last check-in, and for each log the app, its version, the days copies were made and whether the newest would come back. No screen or command opens a copy. The honest limit: he makes the codes and runs the server, so he could. The privacy note says that.
- **Neon, and anyone who steals a copy of the database:** names, dates, versions and sealed text.
- **Vercel:** it holds the key and the database's password, and every log passes through it unsealed for a moment. Whoever gets into that project, or can put code on `main`, can reach everything, so those doors get locked before the first copy, which is Shawn's own (section 9, step 0).
- **Whoever gets `.env.accounts`,** the file on Shawn's Mac behind `npm run accounts`: everything too. With it they could sign in as anyone, and the app would open the copies for them. It gets guarded like the key.

### What could go wrong

| What | What happens |
|---|---|
| Neon is down or asleep | The app doesn't notice. The next open tries again |
| An update damages the log | Copies from the days before the update are still there. If Import would refuse the damaged ones, they can't push out the good ones. If it wouldn't notice, 30 newer copies replace them in about a month. What was logged earlier that same day is lost once a damaged copy has gone over it |
| Someone logs on two phones | Two logs, each with its own copies. Nothing is overwritten and nothing is joined. A red flag raised on one doesn't show on the other |
| The wrong person signed in first, or an account had to be made again | Sign in as the right person, export the log, and import the same file back on that phone. Every row stays, and the log becomes theirs (tested). Nobody should Reset. If copies had already gone up under the wrong name, that person deletes that log's copies in Settings, because the right person can't |
| The sealing key is lost | Old copies can't be opened. The phones still hold their logs, and each phone's next copy is sealed with the new key |
| The key, the database's password or a way into Vercel gets out | Treat every copy as read, tell the people whose copies they were, and change what leaked. For the key, the order matters. First, anyone whose log is only on the server (a lost phone, a mistaken Reset) brings it back. Then the key is changed and the app redeployed. Then everyone's old copies are deleted, because the old key still opens them (`npm run accounts -- delete-copies --all`). Each phone's next copy lands as usual |
| The Neon project is deleted, or its data lost | Every copy, account and agreement goes. The phones still hold their logs. A new code makes a new account, so each person signs in, exports, imports the same file, and taps Keep copies again. Nobody should Reset: the phone has the only log left |
| Neon is put back to an earlier hour | Phones carry on, and each one's next copy lands as usual. Anything turned on, deleted, revoked or given a new code since then is undone, so do it again |
| The free plan's monthly hours or transfer run out | Sign-in, copies and Strava stop until next month. The app carries on **(search)** |
| The free plan's storage fills | New copies fail, and sign-in can too, until space is freed. That one doesn't reset each month **(search)** |
| The app is rolled back a version | Older server code runs on the newer tables (tested). A copy made by a newer app is refused by an older one, in words, as a file is today |

## 6. Where this departs from the plan, and what else was considered

[docs/multiuser-and-release-plan.md](multiuser-and-release-plan.md) section 2 sketches sync in one sentence: "the server stores rows per (tester, table, key) with updated-at stamps", with the newest row winning. Shawn's own Nov 8 decision was "Server-synced accounts". Copies keep the part it spells out, a server that holds testers' data with the privacy work done. They don't give what "synced" may suggest, the same log on two phones, so that's decision 1.

What was found since argues against the newest row winning:

- **It can lift a red flag.** One settings row holds the red flag, the phase and the rest timer together. Change the rest timer on a phone that hasn't heard about the flag, and that phone's row is now the newest. The flag is gone from both.
- **One account can have several logs.** One code signs in both Safari and the home-screen app, and each is "the only writer and the primary copy of its own log" (CLAUDE.md). Both build the same ids, because a session's id is its date and template. So it doesn't merge two logs that started apart. It shuffles them like two decks.
- **Two smaller reasons,** about noticing what changed and about writing under an open screen, are in the appendix.

The two smaller ones can be worked around, and a prototype of joined rows that did so held through 17,500 random steps. But every phone in it started from the same log, and none had a red flag, so it says nothing about the first two. When a flag was added afterwards, a rest-timer change left it on neither phone, and the rule that would stop that hasn't been written.

| Option | What it gives | What it costs |
|---|---|---|
| **Dated copies** (recommended) | Each log back, from any of its last 30 copies. Only Import writes to a phone | Two logs stay two. The whole log goes up each time. One copy a day, so a mistake that gets sent replaces that day's good copy |
| Changed rows, one way up | The closest rival. It protects each log as well, sends about 1 KB, keeps every send for 90 days, and takes about half the room | About twice the code, and a second record on the phone of everything sent, which can drift from the log. With copies, no change can be missed. Two logs still stay two |
| Changed rows, both ways (the plan's sketch) | One log on two phones | 1.2 to 1.8 times the code, with the red-flag rule still to write. Another phone's rows change this log without a tap. No earlier days to go back to unless that's built too |
| A table for each kind of record | A server that can search, count and chart | Nothing asks for that. The log's layout changed eight times between Nov 2 and Nov 9, and the server would have had to change with it. The data would sit there readable |

**Copies don't close the door on joining.** Each one holds every row, so it can be built later. Two half logs made before then are the hard part: they can hold the same ids, and nothing says which row is newer.

## 7. Hosting, limits and cost

| | Expected for 11 people | What the plans allow |
|---|---|---|
| Stored | 20 MB at twelve weeks, 80 MB at a year (two logs each, 30 copies) | 1 GB (Neon free) **(search)** |
| Database awake | about 30 compute-hours a month, if each person lifts three times a week, runs twice, does every morning check and opens the app nine other times | 100 (Neon free) **(search)** |
| Read back out | under 5 MB a month | 5 GB (Neon free) **(search)** |
| One send | 29 KB at twelve weeks, 116 KB at a year | 4.5 MB (Vercel's documentation) |
| Cost | **$0** | |

- **When the free plan runs out it stops. It doesn't bill** **(search)**.
- **Pick N. Virginia when the Neon project is made.** That's where Vercel runs functions unless told otherwise, and a Neon project can't be moved later **(search)**. docs/accounts.md step 1 doesn't name a region yet, so this matters before accounts are switched on.
- **What ends "free":** at roughly 35 people the compute-hours run out first. And Vercel's Hobby plan is for personal, non-commercial use (Vercel's documentation), so charging anyone ends it too.
- **The database can be put back only six hours on the free plan (search).** (The 30 days in section 8 is how long Neon keeps older storage files for its own recovery.) That's acceptable because every phone still holds its own log. Only someone who lost a phone in the same few days as the database would lose anything.

## 8. Privacy and the law

Inputs to the professional conversation, not legal advice. The appendix has a draft of the privacy note and the questions to take along.

- **The gate stands, and it covers more than copies.** No tester gets a code or installs the app before that conversation (the plan, and docs/accounts.md), so no tester's copy is taken before it either. Until then the server takes copies from Shawn's account only, so the gate doesn't depend on a screen.
- **Why seal, when Neon already encrypts its disks (search).** The FTC's health breach rule turns on whether the data was "unsecured", and the federal guidance behind that word says to keep the key apart from the data ([HHS](https://www.hhs.gov/hipaa/for-professionals/breach-notification/guidance/index.html), **search**). Sealed text in Neon with the key in Vercel does that for anything stolen from Neon. It doesn't cover a break-in at Vercel or a stolen code.
- **Deletion.** Rows go at once. Neon may keep its own older storage for up to 30 days, with the copies still sealed but names and dates not **(search)**. Washington's health-data act wants deletion to reach backups within six months **(search)**.
- **Strava is a problem already, before any copies.** Besides the seven days, its policy wants the data deleted within 30 days when the person disconnects or asks **(search)**. A run imported from Strava stays in the log for good, and disconnecting removes nothing. Strava isn't connected in production, so nothing is out of line now (decision 4).
- **Apple Health** puts a run's day, miles, time and heart rate, and VO2 max, into the iPhone app's log, so they'd be in every copy that app sends. Two things come first:
  - Its permission sheet says "It stays on this phone", and that has to change.
  - Apple lets an app pass Health data to a third party only with the person's permission, and even then only "if they also provide a health or fitness service to the user". Neon and Vercel don't. Apple's page doesn't say whether a company that only stores or runs things counts, so that has to be settled.
- **Apple's account rule.** An app that "supports account creation" must offer deletion inside the app. Shawn makes the codes, so it may not apply, but a reviewer could read signing in that way (docs/domain-and-ios-plan.md section 4, **unverified**). "Delete my account" settles it, so it comes before the first outside TestFlight build.

## 9. Build order

Each step is its own PR to `dev`, after Shawn's go. Work on `dev` reaches the web app only when Shawn says "ship it" and taps Reload now. This is the order if he stays with the web app. If he moves to the iPhone app, step 2 comes before step 1.

0. **Before any of it. Most of it is Shawn's:**
   - now: check that two-step sign-in is on at Vercel and GitHub, look at who's on the Vercel team, and switch AI training off at Vercel (Team Settings, Data Preferences). On the Hobby plan it's on until someone turns it off **(search)**, and the privacy note promises that nothing is sent to an AI;
   - the new address live and the log moved to it (M-D1: the domain and its DNS record, then a check, a small PR that turns the moved notice on, and a release of `dev`). That release also carries PR 20, and without it a new code leaves the old phone signed in;
   - accounts switched on there (docs/accounts.md), with Neon in N. Virginia and two-step sign-in on it. That leaves `.env.accounts` on his Mac, to be guarded like the key.

   **Export after each session, from the app the log is in, until Settings shows the date of a first copy.** Nothing in this step protects the log by itself.
1. **M-U4a Copies, for Shawn's account only.** The two tables, `/api/sync`, the sealing, the send, the list, Bring back (in Settings and on the screen that says the app stopped), Delete my copies, the `delete-copies` command (one person's, or everyone's), and the words that go stale.
   - **Done when** a finished session is on the server without a tap; a second browser brings it back with the same week, loads and gates; an older copy brought back keeps a red flag raised since, even in a later log; and deleting leaves no row.
   - **Shawn's part:** make `LOG_COPY_KEY` (`openssl rand -base64 48`), save it in the password manager, and add it in Vercel for Production only. Then say "ship it", tap Reload now, and tap Keep copies.
2. **M-N1**, if the log moves to the iPhone app. Copies need nothing extra from the server for it. The Health wording and Apple's third-party rule (section 8) come first.
3. **The professional conversation, and previews closed.** Today a preview runs the full engine for anyone who opens it (PROGRAM-QUESTIONS 235). Either Vercel's protection covers them, or they get a second Neon project with made-up data and the `AUTH_*` settings.
4. **M-U4b Testers.** The note as a page, Bring back a copy on the first screen, Delete my account, the `delete` command, and the week's limit on codes.
5. **M-U5 The admin screen.** Invites, revocation and the tester list. The last copy's date comes from `log_copies`, the versions from `logs`.

For size: the accounts build (M-U2) was about 1,750 lines of code and 1,850 of tests. It was decided on Nov 8 and built by the evening of Nov 9, with a second pass in late December ([PR 20](https://github.com/stpillow/adamantium-bear/pull/20)). M-U4a should be about a third of it.

## 10. Out of scope

- The server reading, counting or charting anything in a log, and any AI reading one.
- Passwords, email, open sign-up.
- Photos. The photo plan keeps only the confirmed numbers, so copies stay small.

## 11. How this was checked

- **Run:** the tables, every statement and the phone's side of it, as throwaway code against the app's own database code and its own Import, and the races on a real Postgres 16. Then 3,000 made-up histories of 90 steps each, with lost and late answers, borrowed and cloned phones, resets, imports, deletes, changed notes, damaged rows and a database put back. They all held, and all nineteen mistakes planted on purpose were caught.
- **Reviewed three times to break it.** Six reviewers found 60 faults in the first version, three found 36 in the second, and two found 9 in what changed after that. Separate checkers tried to knock down every one. None fell: 78 were confirmed and 27 were partly right. All are fixed above, and the serious ones tested, among them a red flag that an older copy could still drop, a finished session that was held back, and bad copies that could push out good ones.
- **Not a vote:** the comparison in section 6 is one reader's. Four prototypes were built, and the panel meant to judge them was cut off by a usage limit.
- **Not run:** anything on an iPhone, on Neon or on Vercel, and none of the screens. The appendix lists what to check there first.

## Appendix

### A. The privacy note, a draft for Shawn and the professional to change

> If you turn this on, the app sends a copy of your log to its server when you finish a session, when you save a run or a morning check, and when you open the app. The copy holds everything you log: workouts, pain, morning checks (with any sleep or anti-inflammatory tags), questionnaires, tests, runs, heart rate, VO2 max, gyms, notes and settings. The app works the same without it.
>
> The newest 30 copies of each log are kept (up to 60 if some of them wouldn't go back in), so you can get your log back if you lose this phone. If you reset the app, import a file or start on another phone, the old log's copies stay until you delete them. Turning copies off, or no longer using the app, doesn't delete them. If you tell Shawn you're leaving, he deletes them the same day.
>
> Two companies in the US hold them. Neon stores them encrypted. It can read your name and the dates, but not what's inside. Vercel runs the server and holds the key, so it could open them. Shawn keeps a spare key.
>
> Shawn can see your name, when the app last checked in, which app and version you use, the days your copies were made, and whether the newest would go back in. Nothing in the app shows him your log. He made your code and runs the server, so he could open a copy if he set out to. He won't without asking you. If you send him a file to get help, he can read it. He won't give it to an AI unless you say he can, and he'll delete it when the problem is fixed.
>
> Your copies open on any phone or browser where you're signed in, so sign out of any that isn't yours. Your code opens them too, for a week after you first use it. Then it stops working. If you lose a phone, tell Shawn the same day: he'll give you a new code, which signs the old phone out and gets your log back. When you type a code, the server also keeps a scrambled form of your network address for about a day.
>
> You can delete your copies, or your account, in Settings whenever you're signed in. Or ask Shawn and he'll do it, even if he has closed your account. They go from the server at once, and from Neon's own storage within about 30 days. Your log stays on your phone either way. If copies ever leak, Shawn will tell you. Nothing is sold, used for ads or sent to an AI.

### B. Questions for the professional

1. Does the FTC's rule, or Washington's act, reach a free project run by one person for ten friends?
2. Do sealed copies count as secured when the company holding the key can also reach the database, and each person's name and dates sit beside them unsealed? Is a name on this app's list already health information **(search)**?
3. If something does leak, who has to be told, and how fast?
4. How long may a log be kept once its owner has stopped using the app?
5. Does the waiver need to mention the copies?
6. Is one tap enough to agree both to keeping a log and to passing it to Neon and Vercel? Do those companies' standard terms count as the contract Washington's act wants **(search)**?
7. Which states do the testers live in, and what does each one ask?

### C. The SQL

Migration version 3 (PR 20 took version 2):

```sql
CREATE TABLE IF NOT EXISTS logs (
  id uuid PRIMARY KEY,                      -- made up by the phone, new at every tap on Keep copies
  account_id text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  place text NOT NULL CHECK (place IN ('home-screen', 'browser', 'iphone-app')),
  note_version int NOT NULL CHECK (note_version > 0),
  agreed_at timestamptz NOT NULL,
  last_send uuid,                           -- the baton: the id of the last send taken. Empty until a copy lands
  schema_version int,
  app_build text
);
CREATE INDEX IF NOT EXISTS logs_account ON logs (account_id);
CREATE TABLE IF NOT EXISTS log_copies (
  log_id uuid NOT NULL REFERENCES logs (id) ON DELETE CASCADE,
  day date NOT NULL,                        -- turns over at 09:00 UTC, 4 or 5 am in New York
  taken_at timestamptz NOT NULL,            -- what the screens show, in the phone's own time zone
  restorable boolean NOT NULL,              -- whether Import would take it, by the phone's own check
  sealed text NOT NULL,
  PRIMARY KEY (log_id, day)
) WITH (                                    -- clear out overwritten copies before Neon sleeps
  autovacuum_vacuum_threshold = 5, autovacuum_vacuum_scale_factor = 0,
  toast.autovacuum_vacuum_threshold = 10, toast.autovacuum_vacuum_scale_factor = 0
);
```

Turning copies on, which is also the record of consent. A log that never got a copy doesn't count toward the 8. The 50 is only so a phone stuck in a loop can't fill the table:

```sql
-- $1 log  $2 account  $3 place  $4 the note's version  $5 now
INSERT INTO logs (id, account_id, place, note_version, agreed_at)
SELECT $1, $2, $3, $4, to_timestamp($5)
WHERE (SELECT count(*) FILTER (WHERE last_send IS NOT NULL) < 8 AND count(*) < 50 FROM logs WHERE account_id = $2)
ON CONFLICT (id) DO NOTHING
RETURNING id;
```

Taking a copy is one statement. It writes nothing if the log is gone, is another account's, was agreed to under an old note, or last heard from a phone this one doesn't know:

```sql
-- $1 log  $2 account  $3 this send's id  $4 now  $5 schema  $6 build  $7 sealed
-- $8 every send since the last one this phone knows arrived, that one included, and the hundred before it, comma-separated
-- $9 the oldest note still good  $10 whether Import would take it
WITH mine AS (
  UPDATE logs SET last_send = $3::uuid, schema_version = $5, app_build = $6
  WHERE id = $1 AND account_id = $2 AND note_version >= $9
    AND (last_send IS NULL OR last_send = $3::uuid OR last_send = ANY (string_to_array($8, ',')::uuid[]))
  RETURNING id
), copy AS (
  INSERT INTO log_copies (log_id, day, taken_at, restorable, sealed)
  SELECT id, (to_timestamp($4) AT TIME ZONE 'UTC' - interval '9 hours')::date, to_timestamp($4), $10, $7 FROM mine
  ON CONFLICT (log_id, day) DO UPDATE SET taken_at = excluded.taken_at, restorable = excluded.restorable, sealed = excluded.sealed
  RETURNING 1
)
SELECT count(*)::int AS n FROM copy;
```

If it wrote nothing, this says why. No row: the log is gone. Not `ours`: another phone has taken over. That comes first even when the note has changed too, so that this phone goes looking for a red flag it never heard about. Not `good`: the note is out of date. Both true: something changed in between, so the phone just tries again:

```sql
-- $1 log  $2 account  $3 the same list of sends  $4 the oldest note still good
SELECT last_send IS NULL OR last_send = ANY (string_to_array($3, ',')::uuid[]) AS ours, note_version >= $4 AS good
FROM logs WHERE id = $1 AND account_id = $2;
```

Keeping the newest 30, and the newest 30 Import would take. By count and never by age, so it can't empty a log:

```sql
DELETE FROM log_copies c USING logs l
WHERE l.id = c.log_id AND l.id = $1 AND l.account_id = $2
  AND c.day NOT IN (SELECT k.day FROM log_copies k WHERE k.log_id = $1 ORDER BY k.day DESC LIMIT 30)
  AND c.day NOT IN (SELECT k.day FROM log_copies k WHERE k.log_id = $1 AND k.restorable ORDER BY k.day DESC LIMIT 30);
```

What Settings lists, one copy, and the newest copy of every log (where a standing red flag is looked for):

```sql
SELECT l.id::text AS log, l.place, extract(epoch FROM l.agreed_at)::float8 AS agreed, c.day::text AS day,
       extract(epoch FROM c.taken_at)::float8 AS taken, c.restorable
FROM logs l LEFT JOIN log_copies c ON c.log_id = l.id
WHERE l.account_id = $1 ORDER BY l.agreed_at DESC, l.id, c.day DESC;

SELECT c.sealed FROM log_copies c JOIN logs l ON l.id = c.log_id
WHERE l.account_id = $1 AND l.id = $2 AND c.day = $3::date;

SELECT DISTINCT ON (l.id) l.id::text AS log, c.sealed
FROM logs l JOIN log_copies c ON c.log_id = l.id
WHERE l.account_id = $1 ORDER BY l.id, c.day DESC;
```

What the admin screen reads for each log. The sealed text is never in it. A log that has ended keeps its old date for good, so go by the newest date in each app, which comes first:

```sql
SELECT l.account_id AS account, l.place, l.schema_version, l.app_build, extract(epoch FROM c.taken_at)::float8 AS last_copy, c.restorable
FROM logs l LEFT JOIN LATERAL (SELECT taken_at, restorable FROM log_copies WHERE log_id = l.id ORDER BY day DESC LIMIT 1) c ON true
ORDER BY l.account_id, l.place, last_copy DESC NULLS LAST;
```

Deleting one log's copies or all of a person's; deleting a person (the copies go through the foreign keys); and the rewrite that follows either one, on its own:

```sql
DELETE FROM logs WHERE account_id = $1 AND ($2::uuid IS NULL OR id = $2::uuid);
DELETE FROM accounts WHERE id = $1 AND role <> 'admin';
VACUUM FULL accounts, logs, log_copies;
```

Deleting everyone's copies the day the key gets out. The `logs` rows stay, so each phone's next copy is taken as usual. `TRUNCATE` and not `DELETE`, because it waits for a copy that is landing, and it empties the table's files at once, so no rewrite is needed:

```sql
TRUNCATE log_copies;
```

### D. Notes for whoever builds it

**On the server:**

- **Write the missing guard first.** Nothing fails today if a new function forgets its session check, its same-origin check or its plain error answer.
- **Guards that will fail until edited:** `src/app/serverSide.guard.test.ts` (who may call `/api/`, who may read the environment, where SQL may live), `scripts/vercelConfig.test.ts`, and the test database's reset.
- **Guards that won't notice.** Nothing fails if `LOG_COPY_KEY` is left off the bundle check's two lists (`SERVER_ONLY` and `SECRET_VALUES` in `scripts/bundleCheck.lib.ts`) or the secret names in `serverSide.guard.test.ts`. Add it to all three by hand.
- **Seal with AES-GCM under a key made from `LOG_COPY_KEY`, the account and the log,** so a row moved to another account or log doesn't open.
- **Delete by deleting the `logs` row.** Marking a log stopped and deleting its copies in one statement left a copy behind when one was landing. The foreign key doesn't.
- **Once a delete has gone through, rewrite the tables, and don't let a failure there hide the delete.** A delete alone leaves the sealed text, the name and the code's hash in the tables' files until something overwrites them. The rewrite locks each table while it works: about 2 seconds for 77 MB of copies on a test Postgres, and 8 to 9 for 304 MB, which is where the server gives up on a statement. Whether Neon's driver will run it is **unverified**. If it won't, the note has to say that what's left in storage is cleared later, without promising 30 days.
- **Keep the clean-up settings on `log_copies`.** An overwritten copy stays on disk until Postgres clears it, and Postgres goes by counts that Neon forgets each time the database sleeps **(search)**. In a test that wiped the counts the same way, 14 MB of copies doubled to 32 MB within 18 sleeps on the default settings and held at 16 MB on these.
- **`/api/auth?action=me` also answers the account's id,** so the phone can tell whose log it holds.
- **Limits:** 8 logs with copies for each person, 500,000 characters for a zipped copy (over four years of a busy log), and nothing that unzips past Import's 10 MB. At 8 logs the app asks which old one's copies to delete, and says that nothing new is being kept until then. With everyone at 8 and a year in each, that's about 320 MB.
- **Clear old sign-in tries on every send** (`pruneAttempts`, which exists). Today only a typed code clears them, so they can sit for months, and the note says about a day.
- **Production only.** Previews never get the real database, or a branch of it, because a branch is a copy of everyone's rows. If step 3 of section 9 has to give them one, it's a second Neon project with made-up data.
- **The week's limit on a code (M-U4b)** is one more column on `accounts`: when the code was first used. `recode` clears it. It's for testers only, so Shawn's own code keeps working.

**On the phone:**

- **The phone's own record** is one more row in the settings table, beside the export stamp: the log's id, whose it is, the note's version, its sends, whether a session, a run or a check is still waiting to arrive, and a hash of the last export that did arrive. That hash leaves out the export's own time, and comparing it is how the phone knows something has changed (tested). Export leaves it out, and Reset and Import already clear it in the same step as the log, in older builds too, so the phone's storage needs no new version. Write it only once the phone is set up, because first run counts the rows in that table.
- **Every yes makes a new log id:** each tap on Keep copies, a retry included, and each new note. Reusing one let deleted copies come back.
- **A send names every send since the last one known to have arrived, that one included, and the hundred before it.** The first part is never cut short: 500 ids is about 19 KB, and when it was cut at 50, a phone was turned away from its own log after about 50 tries in a row with no answer. The hundred earlier ones are for a database put back to an earlier hour, which would turn the phone away without them. Shorten the list only when an answer arrives.
- **Read that record and the log, and save the new send's id, in one transaction. Save an answer in a transaction that reads the record again, and drop the answer if the record is gone, names another log or has a later send.** Otherwise an answer that lands after an Import, a Reset or a Delete puts the old record back, and the next send files the new log over the old one's copies.
- **Bring back reads first, then writes in one transaction.** Before touching the phone, bring each log's newest copy forward to today's version (`migrateForward`), and read its red flag and each of its down periods by themselves, with the rules Import uses (`redFlagOnImport`, `downPeriodsOnImport`). A red flag that isn't there counts as one that can't be read, because the schema would fill in one that's off. Where two down periods overlap, keep the one that runs latest. Then, in one transaction, put them on the phone with what it already has, and hand the chosen copy to `replaceAll`. If any of it fails, nothing has changed. A phone told that another has taken over does the first half too, before it starts a log of its own. One refused only over the note doesn't, because that could put back a flag it has since cleared.
- **Import's question can't trust what's on the phone.** It compares the file with the phone's rows as they're stored, and a damaged start date, red flag or down period can stop it before it asks. Read each by itself there, and leave out what won't read. On the screen that says the app stopped, work out whether a tester is using it as well, or the question says nothing about a red flag.
- **Delete my copies keeps the owner** in the record and forgets the rest. When it forgot the owner too, the next person to sign in could claim the log.
- **A send refused over the note needs its own words, in the first build too.** The new note comes with a new version, so they say to update the app first. Without them, the phone takes it for another phone having taken over.
- **Two tabs take turns** through the browser's lock (`navigator.locks`).
- **When a copy is due is a rule,** so it's a pure function in `src/rules/` with its tests, like every other decision.
- **Zipping needs iOS 16.4** (`CompressionStream`), and the iPhone app runs from 16.0. Check for it, and say so in words where it's missing.
- **`keepalive` can only help a send that has already started.** It holds about 64 KB, which covers the first 29 weeks or so. In Chromium, a page closed before the log was read and zipped sent nothing, with it or without it. On an iPhone it's unverified.

### E. What changes elsewhere

| Where | What changes |
|---|---|
| Words on screen | First run ("Nothing leaves this phone"); Settings, Account ("everything you log stays on this phone either way") and its signed-in note; the Reset confirm ("There is no undo"); the line beside Export ("the only copy off this phone"); the Apple Health screen and permission sheet. No test holds the first two to the truth, so nothing will remind the builder |
| Standing rules | PROMPT.md sections 2, 7 and 8 and CLAUDE.md: runtime calls gain `/api/sync` on the same own-origin terms. "The log never leaves the phone" (PROMPT.md) and "the log stays on the phone" (CLAUDE.md) become "the phone is the primary copy" |
| docs/accounts.md | "The log never leaves the phone"; the region in step 1; steps 12 and 15 (after a sign-out or a key change, a code past its week no longer works, so each tester needs a `recode`; and a line for the new key); "The server never holds: the log"; `last_app_version`, which stays empty because the version is on `logs` |
| Other docs | docs/integrations.md ("Imported runs stay on your phone"); the plan's section 2; PLAN.md's line that only testers, accounts and Strava need M-N1; docs/ios-app.md, which moves the log into the iPhone app once the trial ends (decision 2: copies can't reach it there before M-N1); docs/domain-and-ios-plan.md section 7, which makes Strava's API app during the move (decision 4 says wait) |
| PROGRAM-QUESTIONS | Entries 310 to 319 are set aside for this work. Recheck on the day |

### F. Two more reasons against the newest row winning

- **Nothing records when a row last changed, or that one was deleted.** Three ways to add that were tried on the app's 41 write functions. One missed 39 of the changes without an error, and one broke 38 of the writes. The third, a list of changes kept inside each write's own transaction, can catch them all once Reset and Import leave that list alone. But it needs a new database version on the phone, and a change made by an older build of the app gets past it. Comparing every row with what was last sent has neither gap, and by then the phone has read the whole log anyway.
- **A row can't land safely under an open screen.** Settings, Gates and the morning check save the whole settings row they last drew. In a test, a phase change that arrived in between was put back from 2 to 1. Saving a session has a smaller gap: it reads the row and writes it back in two steps, and a note that arrived between them was lost.

### G. To check on the first build (unverified this round)

- How long the read, the zip and the send take on Shawn's iPhone, and whether a send finishes when the phone is locked straight after Finish. In desktop Chromium the read and zip took about 0.05 seconds at twelve weeks, and 0.43 at a year slowed sixfold.
- How long Neon takes to wake, and whether that fits the server's 8-second limit.
- Whether the rewrite after a delete runs on Neon, and how long it takes.
- On Neon's dashboard after a month: compute-hours, and whether the space in use still matches the copies held.
- What name the Neon integration gives `DATABASE_URL`, and that it's on Production only.
- Whether the iPhone app's log is in the phone's backup.
- Strava's policy, read in full.

### H. Sources, read Dec 25 to 31, 2026

- **Apple:** [review guidelines](https://developer.apple.com/app-store/review/guidelines/), [Health data and privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy), [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), [what iCloud Backup includes](https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup).
- **Vercel's documentation:** [request size](https://vercel.com/docs/errors/function_payload_too_large), [sensitive variables](https://vercel.com/docs/environment-variables/managing-environment-variables), [regions](https://vercel.com/docs/project-configuration/vercel-ts), [Hobby plan](https://vercel.com/docs/plans/hobby). By search: [terms](https://vercel.com/legal/terms) and the [March 2026 change on AI training](https://vercel.com/changelog/updates-to-terms-of-service-march-2026).
- **Neon (search):** [plans](https://neon.com/docs/introduction/plans), [regions](https://neon.com/docs/introduction/regions), [changing a region](https://neon.com/faqs/change-project-region), [serverless driver](https://neon.com/docs/serverless/serverless-driver). Older Neon pages still say 0.5 GB; it became 1 GB on [Oct 2, 2026](https://neon.com/docs/changelog/2026-10-02).
- **Law (search):** [HHS guidance on securing data](https://www.hhs.gov/hipaa/for-professionals/breach-notification/guidance/index.html), the FTC's Health Breach Notification Rule ([16 CFR 318](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-318)), Washington's My Health My Data Act (RCW 19.373).
- **Strava (search):** its [API policy](https://www.strava.com/legal/api_policy), sections 5.5, 6.2 and 7.4. Developers on Strava's forum read the seven days as covering a person's own data too. No answer from Strava was found.
- **Browser support:** MDN's compatibility data, Dec 17, 2026. Safari on iPhone can zip since 16.4 and has no Background Sync.
