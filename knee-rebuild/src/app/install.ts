/*
 * Whether this page is open in an iPhone or iPad browser rather than from its home-screen icon, so
 * first run can say to add the icon before anything is set up. Only iOS and iPadOS browsers define
 * `navigator.standalone`, so nothing sniffs the user agent, and a phone that doesn't say gets no
 * guidance.
 */

export interface InstallEnv {
  standalone: boolean | undefined
  displayStandalone: boolean
}

function readEnv(): InstallEnv {
  try {
    return {
      standalone: (navigator as Navigator & { standalone?: boolean }).standalone,
      displayStandalone: window.matchMedia('(display-mode: standalone)').matches,
    }
  } catch {
    return { standalone: undefined, displayStandalone: false }
  }
}

export function inIosBrowser(env: InstallEnv = readEnv()): boolean {
  return env.standalone === false && !env.displayStandalone
}
