/*
 * Where Jim's shared account center is (https://account.jimlin.me), and this site's id in it. The protocol, the
 * account service and the client core all live in jim-learn (https://github.com/linjiejim/jim-learn).
 *
 * Off unless the build sets VITE_ACCOUNT_BASE: then nothing here runs and the site stays local-only.
 */

/** This site in the account center's registry (jim-learn's courses.ts). */
export const APP_ID = "turnery"

let accountBaseOverride: string | null = null

/** Tests point the client at an account service of their own (pass "" to switch it off). */
export function setAccountBaseForTest(url: string | null) {
  accountBaseOverride = url
}

export function getAccountBase(): string {
  if (accountBaseOverride !== null) return accountBaseOverride.replace(/\/+$/, "")
  const configured = (import.meta.env.VITE_ACCOUNT_BASE as string | undefined)?.trim()
  return configured ? configured.replace(/\/+$/, "") : ""
}

export const isSyncEnabled = () => getAccountBase().length > 0

export const accountCenterUrl = () => `${getAccountBase()}/`
