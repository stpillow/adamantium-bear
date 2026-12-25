import type { CapacitorConfig } from '@capacitor/cli'

/*
 * The iPhone shell (M-N3, docs/ios-app.md): the same React build, bundled into the app by
 * `npm run ios:sync`. No `server.url`: the app never loads a page off the network.
 */
const config: CapacitorConfig = {
  appId: 'com.shawnpillow.knee',
  appName: 'Knee',
  webDir: 'dist-ios',
  backgroundColor: '#001A57',
  plugins: {
    // With the app open, the timer on screen says "Go"; the alert is for a locked phone or another app.
    LocalNotifications: { presentationOptions: [] },
  },
}

export default config
