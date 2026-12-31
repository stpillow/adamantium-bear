# The iPhone app

The same app, wrapped by Capacitor 9 and bundled into an iPhone app, with two things the web app can't do: an alert when the rest is up with the phone locked, and reading Apple Health. This build is for Shawn's phone only (PROGRAM-QUESTIONS 290). The plan behind it is [domain-and-ios-plan.md](domain-and-ios-plan.md).

**Not yet built in Xcode or run on a phone.** It was written on Linux. The last section lists what only a phone can prove.

## What you need

- A Mac with **Xcode 27** and **Node 24 or later** (Capacitor 9's own requirements).
- Your iPhone (iOS 16 or later) and its cable.
- An Apple ID. A free one works for a trial; an app signed with it stops opening after about 7 days, until Xcode installs it again. The $99 a year program removes that and adds TestFlight.

## Put it on the phone

1. In the web app: **Settings, Export JSON**, and save the file to Files. Do it after your last session.
2. On the Mac, get the code. A plain clone opens another branch, so the second line matters:

   ```bash
   git clone https://github.com/stpillow/adamantium-bear.git
   ```

   ```bash
   cd adamantium-bear && git checkout dev && cd knee-rebuild
   ```

   ```bash
   npm ci
   ```

   ```bash
   npm run ios:sync
   ```

   ```bash
   npm run ios:open
   ```

3. In Xcode: click **App** in the left column, then **Signing & Capabilities**. Tick *Automatically manage signing* and choose your team (your name). The HealthKit capability is already in the list. If Xcode says the identifier `com.shawnpillow.knee` is taken, add a word to its end.
4. Plug in the phone, choose it at the top of the window, press **Run**. The first time, the phone asks for two things: Developer Mode (Settings, Privacy & Security) and trust in your certificate (Settings, General, VPN & Device Management).
5. On the app's first screen, **import the file** from step 1. Don't tap "Set up this phone": a fresh install with no imported log shows the program as written, with the engine off (PROGRAM-QUESTIONS 291).

To update later, in `knee-rebuild/`: `git pull`, `npm ci`, `npm run ios:sync`, then Run again. Installing over the app keeps its log; **deleting the app deletes the log**.

**While this is a trial, keep logging in the web app.** The two apps hold separate logs and nothing merges them. When the trial is over, export from the web app once more, import that file here (it replaces everything), and stop using the old icon.

## What is different from the web app

- **The rest alert** (`src/rules/restAlert.ts` decides when; `src/app/restAlert.ts` asks iOS). It sounds when the timer would read "Go", with the phone locked or another app in front. The first rest asks for permission. The next set or a new rest setting moves it; Skip, Finish, End, Reset and an import take it away. There is none after the session's last set. With the app open there is no banner: the timer is on screen. A Focus can silence it unless Knee is allowed in that Focus.
- **Apple Health, read on a tap** (`src/app/health.ts` reads; `src/rules/healthImport.ts` decides; PROGRAM-QUESTIONS 293 to 296). More, Import from Apple Health lists the runs, elliptical and rowing workouts from the days a run can be logged for; Log it opens the run logger with the day, miles, time and heart rate filled in, and max pain and effort still to rate. Progress, VO2 max, Check Apple Health offers the watch's newest estimate. Nothing is written to Health, and nothing is saved without a tap. iOS never tells an app that a read was refused: it looks like an empty Health.
- **Export** writes the file and opens iOS's share sheet through plugins (`src/app/shareFile.ts`), from Settings and from the screen that shows when the app has stopped. There is no download link in the app: a web view has nowhere to download to.
- **Words that are the app's own**: Settings says nothing about what a browser has promised to keep, and the screen for code that did not start says nothing about fetching or a connection (PROGRAM-QUESTIONS 266).
- **No server.** It never calls `/api`. Settings has no Account section and More has no Strava import; both wait for M-N1 and M-N2.
- **No service worker and no update prompt.** An update is a new install.

## How it is built

- `vite build --mode ios` writes `dist-ios/`; `cap sync ios` copies it into `ios/App/App/public` (not committed) and links the plugins. `ios/` is the Xcode project and is committed.
- `IS_IOS_APP` (`src/app/shell.ts`) is fixed at build time. The web build ships none of Capacitor; `e2e/ios.spec.ts` checks that.
- The page carries its own content security policy (`vite.config.ts`), since Vercel's header never reaches a bundled app. Its sources are the header's, directive for directive, with no inline styles; `e2e/ios.spec.ts` fails when the two part.
- `npm run ios:sync` asks Capacitor's CLI for its version first: on a Node older than 24 it stops there, before the build. The rest of the project is pinned to Node 22 (docs/ci.md), so on the Mac run `nvm use 24` for the two iPhone scripts.
- Nothing in `src/` uses a regular expression lookbehind, which WebKit before iOS 16.4 cannot read (`scripts/oldWebKit.test.ts`); the floor stays iOS 16.0.
- `e2e/ios.spec.ts` runs the iPhone build in Chromium through Capacitor's real iOS bridge script, with a stand-in for the Swift side.

## To check on the phone

Each of these is **unverified** until done:

- [ ] The app builds in Xcode and opens on Today after the import, with the same loads, week and gates as the web app
- [ ] Start a session, log a set, allow notifications, lock the phone: the alert sounds at the end of the rest
- [ ] Skip, the next set, Finish and End each leave no stray alert
- [ ] The alert sounds with another app in front, and with the ring switch on silent it at least shows and vibrates
- [ ] With notifications turned off for Knee, the runner says so under the timer
- [ ] Export JSON opens the share sheet, and the file saved to Files imports again
- [ ] Every screen looks as it does in the web app (the app's content security policy lost its allowance for inline styles on Dec 31; a screen with a missing colour or layout would be the sign)
- [ ] The log is still there after force-quitting the app, and after a second Run from Xcode
- [ ] More, Import from Apple Health: iOS asks to read workouts, distance and heart rate, and a recent watch run shows with the miles and time the Fitness app gives it
- [ ] Log it: average and max heart rate match the Fitness app's within a beat or two; after saving, the run reads "Looks already logged"
- [ ] Progress, VO2 max, Check Apple Health: the number and day match the Health app's
- [ ] The top and bottom of each screen clear the notch and the home bar; links to papers open in Safari
