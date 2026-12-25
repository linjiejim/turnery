// Self-update from GitHub Releases, one of two ways, chosen once from the running app's own signature:
//
// - Signed by a team: Electron's autoUpdater (Squirrel.Mac) reads this platform's turnery-feed-*.json.
//   It downloads a delta from the running version when the feed offers one, the full zip otherwise
//   (or when the delta fails), resumes interrupted downloads, installs only a bundle whose signature
//   satisfies the running app's, and puts it in place when Turnery quits. It doesn't say how far the
//   download is: the share shown comes from the file it downloads into (update/squirrel-progress.ts). Such an app never falls back
//   to the second way: that would let an update in without the signature check.
// - Ad hoc or unsigned (the 0.14.x copies out there, local builds): turnery-update.json names the
//   version and, per platform, a zip of Turnery.app with its size, SHA-256 and a signature from
//   Turnery's own key. It is downloaded in the background (Chromium's network stack, so the system
//   proxy applies), checked, unpacked next to the installed app, and swapped in when Turnery quits.
//
// Either way the window offers 重启 once the update is ready. Checks run shortly after launch and every
// few hours, unless 自动检查更新 is off in the app menu.
//
// A release can also require an update: the feed or the manifest names a minimum version, signed with
// Turnery's key (manifest.ts `requiredMinimum`). Every check reads it from what it fetched anyway; when the
// running version is below it, the status carries `required`, the download starts as usual, a failure stays
// in the status (the window offers to try again, through restart()), and main.ts stops the agents' tools
// until Turnery restarts on the new version. With 自动检查更新 off nothing checks on its own, so nothing is
// required until the person checks.
import { app, autoUpdater, net } from "electron"
import { execFile } from "node:child_process"
import { rm } from "node:fs/promises"
import path from "node:path"
import type { Notice, RequiredUpdate, UpdateStatus } from "../../../app/src/desktop/core/protocol"
import { HOME, readSettings, writeSettings } from "../engine/home"
import { feedUrl, feedVersion, signatureKind } from "../update/feed"
import { feedSizes, watchDownload } from "../update/squirrel-progress"
import { bundleOf, cannotReplace, clearStaging, download, stagingDir, swapBundles, unpack } from "../update/install"
import { AFTER_INSTALL, installUnderWay, noteReady, reopenAfter } from "../update/installing"
import { assetFor, compareVersions, parseManifest, platformKey, requiredMinimum } from "../update/manifest"
import { UPDATE_PUBLIC_KEY, UPDATE_URL } from "../update/public-key"
import { tm } from "./lang"

/**
 * Whether the bundle carries a team signature (so Squirrel.Mac updates it). Rejects when codesign's answer
 * is neither yes nor no (it didn't run, the bundle moved): a signed copy must not be taken for an unsigned one.
 */
function signedByTeam(bundle: string) {
  return new Promise<boolean>((resolve, reject) =>
    // `codesign -dv` writes to stderr, and exits non-zero for unsigned code (still readable as "not signed").
    execFile("/usr/bin/codesign", ["-dv", bundle], (err, _stdout, stderr) => {
      const kind = signatureKind(String(stderr ?? ""))
      if (kind) resolve(kind === "team")
      else reject(new Error(tm(`读不出这份 Turnery 的签名：${reason(err ?? stderr)}`, `Couldn’t read this Turnery’s signature: ${reason(err ?? stderr)}`)))
    }),
  )
}

const FIRST_CHECK = 15_000
const EVERY = 6 * 60 * 60 * 1000
/** 重启: how long the window says what is about to happen before it closes. */
const TOLD_MS = 2500

/** Turnery's own start options, handed on when it opens again. */
const isOurs = (a: string) => a === "--from-agent" || a === "--headless"
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e))

export type Updater = ReturnType<typeof createUpdater>

export function createUpdater(hooks: { status: (s: UpdateStatus) => void; notice: (n: Notice) => void }) {
  const url = process.env.TURNERY_UPDATE_URL || UPDATE_URL
  const bundle = process.platform === "darwin" && app.isPackaged ? bundleOf(app.getPath("exe")) : null
  // Which way this copy updates: decided at the first check that can tell, then kept.
  let squirrel: Promise<boolean> | null = null
  const viaSquirrel = () =>
    (squirrel ??= (bundle ? signedByTeam(bundle) : Promise.resolve(false)).then(
      (yes) => {
        if (bundle) console.log(`[turnery] update: ${yes ? "Electron’s updater (team-signed)" : "Turnery’s own installer (not team-signed)"}`)
        return yes
      },
      (e) => {
        squirrel = null // ask again at the next check
        throw e
      },
    ))
  // An update ready for when Turnery quits: unpacked and checked by us (`app`), or held by Squirrel (null).
  let staged: { version: string; app: string | null } | null = null
  /** Where the update is, without `required` (added by `current`). */
  let status: UpdateStatus = { phase: "idle" }
  /** What the last feed or manifest read requires of this copy (kept until one says otherwise), and the version it offered. */
  let required: RequiredUpdate | null = null
  let offered = ""
  let running: Promise<void> | null = null
  /** The person asked (menu): every outcome gets a message, not only a finished download. */
  let asked = false
  let relaunch = false
  // Leftovers of the last update (the old bundle) go first; nothing downloads before that's done.
  // Only from `start()`, i.e. in the instance that holds the single-instance lock: a second
  // launch must not clear the folder under a download the running one has under way.
  let cleared: Promise<void> | null = null
  const clearOnce = () => (cleared ??= bundle && !cannotReplace(bundle) ? clearStaging(bundle).catch(() => {}) : Promise.resolve())

  const current = (): UpdateStatus => (required ? { ...status, required } : status)
  const set = (s: UpdateStatus) => {
    status = s
    hooks.status(current())
  }

  /**
   * The feed or manifest just read (`json`, announcing `version`) says whether this copy must update. Only
   * when it offers a newer version: a minimum with nothing to update to would stop the agents for good.
   */
  function readRequired(json: unknown, version: string) {
    const mine = app.getVersion()
    const found = compareVersions(version, mine) > 0 ? requiredMinimum(json, UPDATE_PUBLIC_KEY, mine) : null
    offered = version
    if (JSON.stringify(found) === JSON.stringify(required)) return
    required = found
    if (found) console.warn(`[turnery] update: this version (${mine}) must update to ${found.minimum} or later`)
    // `failed` is only ever shown with `required`.
    else if (status.phase === "failed") status = { phase: "idle" }
    hooks.status(current())
  }

  async function fetchManifest() {
    const res = await net.fetch(url, { signal: AbortSignal.timeout(30_000), cache: "no-store" })
    if (res.status === 404) return null // no release published yet
    if (!res.ok) throw new Error(tm(`读不到更新清单：HTTP ${res.status}`, `Couldn’t read the update list: HTTP ${res.status}`))
    const json: unknown = await res.json()
    const manifest = parseManifest(json)
    readRequired(json, manifest.version)
    return manifest
  }

  const upToDate = () => {
    if (asked) hooks.notice({ tone: "success", text: tm(`Turnery ${app.getVersion()} 已是最新版本`, `Turnery ${app.getVersion()} is up to date`) })
  }
  const downloaded = (version: string) => {
    set({ phase: "ready", version })
    if (asked) hooks.notice({ tone: "success", text: tm(`Turnery ${version} 已下载好，重启后生效`, `Turnery ${version} is downloaded; restart to use it`) })
  }

  // ---- Squirrel.Mac (team-signed builds) ----

  let fed = false
  let checking = false
  /** 重启 was clicked on an update Squirrel holds: an error now means it couldn't install. */
  let installing = false
  /**
   * One check through Squirrel: the version it downloaded and verified (from the release name it reports,
   * else `expected`), or null if it found none.
   */
  function squirrelCheck(expected: string) {
    if (!fed) {
      autoUpdater.setFeedURL({ url: feedUrl(platformKey()), serverType: "json" })
      // An "error" with no listener would throw in the main process. One during a check is the check's
      // (check() reports it); one outside a check is logged, and after 重启 it is also shown (by then the
      // windows are closed, so the notice falls back to a dialog). The update stays staged: Squirrel
      // remembers it downloaded this release (its ETag, or the delta's digest), so a new check would only
      // say there is nothing new, and 重启 is what can try again.
      autoUpdater.on("error", (e) => {
        if (checking) return
        console.warn("[turnery] update:", reason(e))
        if (!installing) return
        installing = false
        if (staged) set({ phase: "ready", version: staged.version })
        hooks.notice({
          tone: "error",
          text: tm(`重启更新失败：${reason(e)}。可以再点一次「重启以更新」，或者退出 Turnery 再打开。`, `Couldn’t restart to update: ${reason(e)}. Click “Restart to update” again, or quit Turnery and open it again.`),
        })
      })
      fed = true
    }
    checking = true
    return new Promise<string | null>((resolve, reject) => {
      const settle = (fn: () => void) => {
        checking = false
        autoUpdater.off("update-downloaded", ok)
        autoUpdater.off("update-not-available", none)
        autoUpdater.off("error", failed)
        fn()
      }
      // A release published between our read of the feed and Squirrel's: name what was downloaded.
      const ok = (_e: unknown, _notes: string, name: string) => settle(() => resolve(/(\d+\.\d+\.\d+)$/.exec(String(name ?? ""))?.[1] ?? expected))
      const none = () => settle(() => resolve(null))
      const failed = (e: Error) => settle(() => reject(e))
      autoUpdater.on("update-downloaded", ok)
      autoUpdater.on("update-not-available", none)
      autoUpdater.on("error", failed)
      autoUpdater.checkForUpdates()
    })
  }

  async function updateViaSquirrel() {
    // Read the feed ourselves first: Squirrel says nothing about the version until it is downloaded,
    // and the window shows which version is on its way (and whether it is required).
    const feed = feedUrl(platformKey())
    const res = await net.fetch(feed, { signal: AbortSignal.timeout(30_000), cache: "no-store" })
    if (res.status === 404) return upToDate() // no release with a feed yet
    if (!res.ok) throw new Error(tm(`读不到更新源：HTTP ${res.status}`, `Couldn’t read the update feed: HTTP ${res.status}`))
    const json: unknown = await res.json()
    const version = feedVersion(json)
    readRequired(json, version)
    if (compareVersions(version, app.getVersion()) <= 0) return upToDate()
    // After the feed: a copy that can't replace itself still learns that it must update (and why it can't).
    const why = cannotReplace(bundle)
    if (why) throw new Error(why)
    await clearOnce()
    set({ phase: "downloading", version, percent: null, asked })
    const stopWatching = watchDownload({
      dir: app.getPath("temp"),
      sizes: feedSizes(json, version, app.getVersion()),
      onShare: (percent) => set({ phase: "downloading", version, percent, asked }),
    })
    let got: string | null
    try {
      got = await squirrelCheck(version)
    } catch (e) {
      set({ phase: "idle" })
      throw e
    } finally {
      stopWatching()
    }
    if (!got) {
      set({ phase: "idle" })
      if (required) throw new Error(tm(`更新源里有 ${version}，但没有下载到`, `The update feed has ${version}, but nothing was downloaded`))
      return upToDate()
    }
    staged = { version: got, app: null }
    noteReady(HOME, got)
    downloaded(got)
  }

  // ---- Turnery's own installer (ad hoc and unsigned builds) ----

  async function update() {
    // An unpackaged run (no bundle) never reads a feed, so nothing is ever required of it.
    if (!bundle) throw new Error(cannotReplace(null) ?? "")
    if (await viaSquirrel()) return updateViaSquirrel()
    const manifest = await fetchManifest()
    if (!manifest || compareVersions(manifest.version, app.getVersion()) <= 0) return upToDate()
    const { version } = manifest
    const why = cannotReplace(bundle)
    if (why) throw new Error(why)
    const asset = assetFor(manifest, platformKey(), UPDATE_PUBLIC_KEY)
    await clearOnce()
    const dir = stagingDir(bundle!)
    const zip = path.join(dir, `Turnery-${version}.zip`)
    set({ phase: "downloading", version, percent: 0, asked })
    let shown = -1
    try {
      await download(
        (u, init) => net.fetch(u, { ...init, cache: "no-store" }),
        asset,
        zip,
        (bytes) => {
          const percent = Math.floor((bytes / asset.size) * 100)
          if (percent === shown) return
          shown = percent
          set({ phase: "downloading", version, percent, asked })
        },
      )
      const fresh = await unpack(zip, path.join(dir, "new"), version)
      await rm(zip, { force: true })
      staged = { version, app: fresh }
    } catch (e) {
      set({ phase: "idle" })
      throw e
    }
    downloaded(version)
  }

  function check(manual: boolean) {
    if (staged) {
      if (manual) hooks.notice({ tone: "info", text: tm(`Turnery ${staged.version} 已下载好，重启后生效`, `Turnery ${staged.version} is downloaded; restart to use it`) })
      return Promise.resolve()
    }
    if (manual) {
      asked = true
      // A background download already under way: show its progress from here on.
      if (status.phase === "downloading") set({ ...status, asked: true })
    }
    running ??= update()
      .catch((e) => {
        // While an update is required the window shows what went wrong, and offers to try again.
        if (required && !staged) {
          set({ phase: "failed", version: offered, error: reason(e) })
          console.warn("[turnery] update:", reason(e))
        } else if (asked) hooks.notice({ tone: "error", text: tm(`检查更新失败：${reason(e)}`, `Couldn’t check for updates: ${reason(e)}`) })
        else console.warn("[turnery] update:", reason(e))
      })
      .finally(() => {
        running = null
        asked = false
      })
    return running
  }

  let timers: NodeJS.Timeout[] = []
  function schedule() {
    for (const t of timers) clearTimeout(t)
    timers = []
    if (!bundle || !readSettings().autoUpdate) return
    const tick = () => void check(false)
    timers = [setTimeout(tick, FIRST_CHECK), setInterval(tick, EVERY)]
  }

  return {
    /** Only a packaged Turnery.app on macOS updates itself. */
    supported: Boolean(bundle),
    /**
     * Before anything is shown: true when the update the last Turnery left is being installed right now.
     * This one must quit at once then, or the install is called off; it opens again when that is done.
     * `files`: what it was started to open; `person`: somebody opened it (not an agent, headless).
     */
    stepAside(files: string[], person: boolean): boolean {
      if (!bundle || process.argv.includes(AFTER_INSTALL)) return false
      const install = installUnderWay(bundle, HOME, app.getVersion())
      if (!install) return false
      console.log(`[turnery] update: ${install.version} is being installed; opening again after that`)
      const args = [AFTER_INSTALL, ...process.argv.filter(isOurs)]
      const text = tm(`正在安装 Turnery ${install.version}，装好会自动打开。`, `Installing Turnery ${install.version}. It opens by itself when that’s done.`)
      reopenAfter({ pid: install.pid, bundle, files, args, behind: !person, ...(person ? { say: { text, ok: tm("好", "OK") } } : {}) })
      return true
    },
    /**
     * Turnery was opened (`argv`), or asked to open `files`, while this one is already quitting: it opens
     * again once this one is gone. It isn't told that an install is over: one may be starting right then.
     */
    openAgain(files: string[], argv: string[] = []) {
      if (bundle) reopenAfter({ pid: process.pid, bundle, files, args: argv.filter(isOurs), behind: argv.includes("--from-agent") })
    },
    status: current,
    /** The update this copy must take before its agent tools work again, or null. */
    required: () => required,
    check,
    get autoUpdate() {
      return readSettings().autoUpdate
    },
    setAutoUpdate(on: boolean) {
      writeSettings({ ...readSettings(), autoUpdate: on })
      schedule()
    },
    /** Once the app is ready (and holds the single-instance lock). */
    start() {
      void clearOnce()
      schedule()
    },
    /**
     * 重启: quit (which installs) and start the new version. Nothing downloaded yet while an update is
     * required (the download failed): try again instead, which is the window's 重新下载.
     */
    restart() {
      if (!staged) {
        if (required) void check(false)
        return
      }
      // Squirrel's ShipIt installs once Turnery has quit, then starts the new version. If that fails,
      // Squirrel says so through "error" (see squirrelCheck).
      if (staged.app === null) {
        if (installing) return // a second click while the windows close
        installing = true
        // Nothing is on screen while ShipIt works: say so first, or the person opens Turnery again too early.
        set({ phase: "installing", version: staged.version })
        setTimeout(() => autoUpdater.quitAndInstall(), TOLD_MS)
        return
      }
      relaunch = true
      app.quit()
    },
    /** Called while quitting: put the staged version in place (Squirrel does that itself, after the quit). */
    installOnQuit() {
      for (const t of timers) clearTimeout(t)
      if (!staged?.app || !bundle) return
      try {
        swapBundles(bundle, staged.app)
      } catch (e) {
        console.error("[turnery] update: could not install", reason(e))
      }
      staged = null
      // Starts whichever version is in place now: the new one, or the old one if the swap failed.
      if (relaunch) app.relaunch()
    },
  }
}
