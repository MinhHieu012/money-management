import type { Browser, BrowserContext } from '@playwright/test'
import { test as base } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// The app keeps its data in the browser (IndexedDB), and every test gets a fresh browser
// profile. The flows build on each other's data, so what the app has saved is carried from
// one profile to the next: read back out after a test, put in before the following one.
// Only the data travels; preferences (language, theme) start empty in every profile, as
// they did when the tests were written.

type State = Awaited<ReturnType<BrowserContext['storageState']>>
type Origin = State['origins'][number]

// Playwright empties test-results at the start of a run, so every run starts with no data.
const DATA_FILE = join(__dirname, '..', 'test-results', 'app-data.json')

function savedData(): Origin[] {
  return existsSync(DATA_FILE) ? (JSON.parse(readFileSync(DATA_FILE, 'utf8')) as Origin[]) : []
}

/** Keeps what the app saved in this profile for the profiles that come after it. */
async function remember(context: BrowserContext) {
  const { origins } = await context.storageState({ indexedDB: true })
  const withData = origins.filter((origin) => origin.indexedDB?.length).map(({ origin, indexedDB }) => ({ origin, localStorage: [], indexedDB }))
  // A profile that never opened the app has nothing to say about the data.
  if (withData.length === 0) return
  mkdirSync(dirname(DATA_FILE), { recursive: true })
  writeFileSync(DATA_FILE, JSON.stringify(withData))
}

/** What a new profile starts with: the app's data so far, and the given saved preferences. */
function startingState(baseURL: string | undefined, preferences: Record<string, string> = {}): State {
  const localStorage = Object.entries(preferences).map(([name, value]) => ({ name, value }))
  const origins = savedData().map((origin) => ({ ...origin, localStorage }))
  if (origins.length === 0 && localStorage.length > 0 && baseURL) origins.push({ origin: baseURL, localStorage })
  return { cookies: [], origins }
}

interface ProfileOptions {
  baseURL: string | undefined
  locale?: string
  /** Saved preferences (localStorage) the profile already holds */
  preferences?: Record<string, string>
}

/**
 * A browser profile of its own, for tests that need a particular language or saved
 * preference. It sees the app's data so far, and hands on what it saved when it is closed.
 */
export async function openProfile(browser: Browser, { baseURL, locale, preferences }: ProfileOptions) {
  // Options left out fall back to the ones in playwright.config.ts (the Vietnamese locale);
  // passing `locale: undefined` would switch that default off.
  const context = await browser.newContext({ ...(locale ? { locale } : {}), storageState: startingState(baseURL, preferences) })
  const close = context.close.bind(context)
  context.close = async (options) => {
    await remember(context)
    await close(options)
  }
  return context
}

export const test = base.extend<{ carryData: void }>({
  // The profile of each test starts with the data the earlier tests left.
  storageState: async ({ baseURL }, use) => use(startingState(baseURL)),
  carryData: [
    async ({ context }, use) => {
      await use()
      await remember(context)
    },
    { auto: true },
  ],
})

export { expect } from '@playwright/test'
