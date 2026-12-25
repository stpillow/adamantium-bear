/**
 * Whether this build is the iPhone app (`vite build --mode ios`, bundled by Capacitor; docs/ios-app.md)
 * rather than the web app. A module that imports a Capacitor plugin tests `import.meta.env.MODE`
 * itself instead: the bundler drops the import from the web build only when the test is in the same
 * file (e2e/ios.spec.ts holds the web build to shipping none). The app has no server of its own to call: accounts and Strava
 * wait for M-N1 and M-N2.
 */
export const IS_IOS_APP: boolean = import.meta.env.MODE === 'ios'
