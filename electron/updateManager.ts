/**
 * Auto-update policy for the desktop app.
 *
 * electron-updater does the mechanics (check the feed, download the differential NSIS
 * installer, run it). This module decides WHEN that install may happen, which is the
 * part that matters on a shop floor: a counter PC lives in the tray for weeks, so
 * "install on next quit" alone means "never", and a restart in the middle of a bill is
 * a lost sale.
 *
 * ── Three tiers, decided on the counter ──────────────────────────────────────
 *
 * Every release carries a MINIMUM: the oldest version a counter may keep running
 * (`minimumCounterVersion` in package.json, which release-electron.ts writes into
 * latest.yml as `vendor.minimumCounterVersion`). The office raises it for a release
 * that touches everyone — a migration, a common API, sync, sign-in — and leaves it for
 * one that only touches a module or a screen. The counter compares its OWN version, so
 * one that skipped releases is still caught by a floor raised while it was away.
 *
 *   quiet   This counter is at or above the minimum. The update downloads and unpacks
 *           in the background and a small card offers "Restart now". It never installs
 *           by itself — not when the PC is idle, not on quit. Staff may skip it for
 *           good; the next urgent update carries it in.
 *
 *   urgent  This counter is below the minimum. A blocking prompt with a countdown:
 *           installs the moment the cart is empty and the cashier's hands are off the
 *           keyboard, and at the end of the countdown regardless. A release published
 *           before the minimum existed falls back to `[urgent]` on its notes' first line.
 *
 *   schema  The counter itself has found its replica halted on schema drift (the sync
 *           worker sends `{ type: "drift" }`, see syncManager.ts). Billing on a replica
 *           counter is already paused by ReplicaReadyGate, and only a new build clears
 *           it — so this is the shortest countdown of all, and it also triggers a check
 *           at once rather than waiting out the 30-minute timer.
 *
 * "Busy" has two inputs. The renderer reports whether the POS cart holds lines
 * (`update:set-busy`, fed from the POS draft store), and the OS reports how long since
 * the last key or mouse input (`powerMonitor.getSystemIdleTime`) — which covers every
 * other screen without instrumenting each form.
 *
 * ── Feed ────────────────────────────────────────────────────────────────────
 * Production: a private GitHub releases-only repo, `GITHUB_DOWNLOAD_UPDATE_REPO` +
 * `GITHUB_DOWNLOAD_UPDATE_PAT_TOKEN`, both baked into counter.env (see
 * scripts/counterEnv.ts for why a baked read-only token is acceptable there).
 *
 * `UPDATE_FEED_URL` overrides it with a `generic` provider (any HTTPS/HTTP folder that
 * holds latest.yml + the installer). This is how the whole flow is tested without a
 * GitHub release: in dev it also switches the updater on, which electron-updater
 * otherwise refuses outside a packaged app. `UPDATE_DRY_RUN=1` logs the install decision
 * instead of running the installer, so the fake feed never needs a real installer.
 */

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { app, BrowserWindow, powerMonitor } from "electron";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { autoUpdater } = require("electron-updater") as typeof import("electron-updater");
import type { UpdateDownloadedEvent, UpdateInfo } from "electron-updater";
import { beginSwap, isStaging, stageUpdate } from "./stagedUpdate";
import { writeJsonAtomic } from "./stateFile";
import { compareVersions, isAppVersion } from "./versionCompare";

export type UpdateTier = "quiet" | "urgent" | "schema";
export type UpdatePhase = "idle" | "checking" | "downloading" | "ready" | "installing" | "error";

/** What the renderer sees. Pushed on every change and available on demand. */
export interface UpdateState {
    phase: UpdatePhase;
    /** The version being fetched or waiting to install; null when there is none. */
    version: string | null;
    tier: UpdateTier;
    /** Download progress, 0–100, while `phase` is "downloading". */
    percent: number | null;
    /** Epoch ms after which an urgent/schema update installs regardless. Null for quiet. */
    deadlineAt: number | null;
    /** Last failure, kept for the tray/log; the UI does not show it. */
    error: string | null;
    /** Where the update comes from, for the log and a support call. */
    feed: string | null;
    /**
     * The program folder cannot be written by this Windows user (an all-users install in
     * Program Files). The silent installer would need a UAC prompt nobody answers, fail
     * quietly, and the counter would find the same version again and again. So nothing
     * installs on its own; the prompt asks for an administrator instead.
     */
    needsAdmin: boolean;
}

const CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** First check waits for the login page and the warm-up requests to settle. */
const FIRST_CHECK_DELAY_MS = 20 * 1000;
/** How often a ready update re-asks "is it safe now?". */
const SAFE_POLL_MS = 15 * 1000;

// The test knobs below are read when used, never at module load: on a packaged
// counter main.ts loads the machine's .env AFTER its imports have run, so a
// top-level read would see them empty (see the note above main.ts's imports).

/** For urgent/schema tiers: only "hands off the keyboard", not "gone for a while". */
const urgentIdleSeconds = () => Number(process.env.UPDATE_URGENT_IDLE_SECONDS) || 60;

/** Grace before an urgent/schema update installs even while someone is working. */
function graceMs(tier: UpdateTier): number | null {
    if (tier === "urgent") return (Number(process.env.UPDATE_URGENT_GRACE_MINUTES) || 30) * 60 * 1000;
    if (tier === "schema") return (Number(process.env.UPDATE_SCHEMA_GRACE_MINUTES) || 5) * 60 * 1000;
    return null;
}

const isDryRun = () => process.env.UPDATE_DRY_RUN === "1";

const state: UpdateState = {
    phase: "idle",
    version: null,
    tier: "quiet",
    percent: null,
    deadlineAt: null,
    error: null,
    feed: null,
    needsAdmin: false,
};

let configured = false;
let cartBusy = false;
let schemaDrift = false;
let releaseNotes = "";
/** The release's floor; null when its latest.yml predates the field. */
let minimumVersion: string | null = null;
let safeTimer: NodeJS.Timeout | null = null;
let checkTimer: NodeJS.Timeout | null = null;
/** The screen the app boots on. Nothing is entered there, so a restart costs nothing. */
let landingPage = "/staff/login";

export function getUpdateState(): UpdateState {
    return { ...state };
}

/**
 * Main-process listeners on the same state the renderer gets. The tray uses this:
 * its menu is built in the main process, so it cannot listen on the IPC channel.
 */
const stateListeners = new Set<(state: UpdateState) => void>();

export function onUpdateState(listener: (state: UpdateState) => void): () => void {
    stateListeners.add(listener);
    return () => stateListeners.delete(listener);
}

function broadcast(): void {
    for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send("update:state", getUpdateState());
    }
    const snapshot = getUpdateState();
    for (const listener of stateListeners) {
        try {
            listener(snapshot);
        } catch (err) {
            console.error("[Updater] A state listener threw:", err);
        }
    }
}

function patch(next: Partial<UpdateState>): void {
    Object.assign(state, next);
    broadcast();
}

function notesText(info: UpdateInfo): string {
    const n = info.releaseNotes;
    if (!n) return "";
    if (typeof n === "string") return n;
    return n.map((r) => r.note ?? "").join("\n");
}

function minimumFrom(info: UpdateInfo): string | null {
    const v = (info as UpdateInfo & { vendor?: { minimumCounterVersion?: unknown } }).vendor?.minimumCounterVersion;
    return isAppVersion(v) ? v.trim() : null;
}

/**
 * The tier is re-derived whenever either input changes: the minimum arrives with the
 * update, drift can be found later (or clear, if the office re-runs a migration).
 */
function currentTier(): UpdateTier {
    if (schemaDrift) return "schema";
    if (minimumVersion) return compareVersions(app.getVersion(), minimumVersion) < 0 ? "urgent" : "quiet";
    // Only the first line: the commit log appended below the notes is not ours to word.
    return /\[urgent\]/i.test(releaseNotes.split("\n", 1)[0] ?? "") ? "urgent" : "quiet";
}

/**
 * Can this Windows user write into the program folder? Tried, not guessed: an admin
 * account running unelevated still cannot write to Program Files.
 */
function programFolderWritable(): boolean {
    const probe = path.join(path.dirname(app.getPath("exe")), `.write-test-${process.pid}`);
    try {
        fs.writeFileSync(probe, "");
        fs.rmSync(probe, { force: true });
        return true;
    } catch {
        return false;
    }
}

function applyTier(): void {
    const tier = currentTier();
    // A clean quit (tray → Quit, Windows shutting down) installs an update that has to go
    // in anyway; a quiet one waits for somebody to choose it. Never when it needs an
    // administrator: the silent installer would fail and the loop would start again.
    autoUpdater.autoInstallOnAppQuit = tier !== "quiet" && !state.needsAdmin;
    if (tier === state.tier && state.deadlineAt !== null) return;
    const grace = state.needsAdmin ? null : graceMs(tier);
    // A deadline only starts counting once the update is actually here to install.
    const deadlineAt = grace !== null && state.phase === "ready" ? Date.now() + grace : null;
    patch({ tier, deadlineAt });
}

/**
 * Called by syncManager when the worker halts on drift (true) or completes a cycle
 * again (false). Drift with no update in hand asks the feed straight away.
 */
export function noteSchemaDrift(drifted: boolean): void {
    if (schemaDrift === drifted) return;
    schemaDrift = drifted;
    if (!configured) return;
    applyTier();
    if (drifted && state.phase !== "ready" && state.phase !== "downloading") {
        console.log("[Updater] Replica halted on schema drift — checking for an update now.");
        void checkNow("schema drift");
    }
}

/** The POS cart's "has lines" flag, from the renderer. */
export function setCartBusy(busy: boolean): void {
    cartBusy = busy;
}

function onSafeScreen(): boolean {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win) return true;
    if (!win.isVisible() || win.isMinimized()) return true;
    try {
        return new URL(win.webContents.getURL()).pathname === landingPage;
    } catch {
        return false;
    }
}

/**
 * May an urgent/schema update restart the counter now? An empty cart AND (hands off for
 * urgentIdleSeconds() OR hidden / login screen) — the countdown on screen has already
 * told the cashier it is coming. A quiet update is never installed from here; only
 * "Restart now" installs it.
 */
function safeToInstall(): boolean {
    if (cartBusy || state.tier === "quiet" || state.needsAdmin) return false;
    return powerMonitor.getSystemIdleTime() >= urgentIdleSeconds() || onSafeScreen();
}

function stopSafePoll(): void {
    if (safeTimer) clearInterval(safeTimer);
    safeTimer = null;
}

function startSafePoll(): void {
    stopSafePoll();
    safeTimer = setInterval(() => {
        if (state.phase !== "ready") return stopSafePoll();
        const overdue = state.deadlineAt !== null && Date.now() >= state.deadlineAt;
        if (overdue) return install("countdown ended");
        // Holding a safe moment while the background unpack finishes trades a minute of
        // waiting for minutes of downtime: installing now would mean the installer
        // unpacking 627 MB with the till dead, when the same work is nearly done with it
        // alive. A deadline above has already overruled this.
        if (isStaging()) return;
        if (safeToInstall()) return install("safe moment");
    }, SAFE_POLL_MS);
}

/**
 * The window a counter sees while the update installs.
 *
 * Between `quitAndInstall` and the new version's first screen the app does not exist:
 * NSIS unpacks ~600 MB and copies it into place with nothing on the display. On a busy
 * till that blank stretch is indistinguishable from a crash, and somebody power-cycles
 * the PC in the middle of an install.
 *
 * The splash cannot be an Electron window — the binary it would run from is the one
 * NSIS is overwriting. It is a 24 KB WinForms executable instead (see
 * scripts/update-splash/), copied to the temp folder first so nothing holds a handle
 * inside the program folder, and started detached so it outlives this process.
 *
 * It closes when SENTINEL_FILE disappears, which the next version does on boot, and
 * gives up after its own timeout. Both matter: a splash left on top of the till would
 * be worse than the blank screen it replaces.
 */
const SENTINEL_FILE = path.join(os.tmpdir(), "abeersuite-update-in-progress.flag");
const SPLASH_EXE_NAME = "AbeerSuiteUpdateSplash.exe";
/** Long enough for a slow counter to unpack, short enough to never look stuck. */
const SPLASH_TIMEOUT_SECONDS = 900;

function showUpdateSplash(version: string | null): void {
    if (process.platform !== "win32") return;
    const source = path.join(process.resourcesPath, SPLASH_EXE_NAME);
    if (!fs.existsSync(source)) {
        // Dev runs and any build made before the splash existed.
        console.log("[Updater] No update splash in resources — installing without one.");
        return;
    }

    try {
        // Copy out of the program folder: that folder is about to be replaced.
        const staged = path.join(os.tmpdir(), SPLASH_EXE_NAME);
        fs.copyFileSync(source, staged);
        fs.writeFileSync(SENTINEL_FILE, String(Date.now()), "utf8");

        const child = spawn(staged, [version ?? "", SENTINEL_FILE, String(SPLASH_TIMEOUT_SECONDS)], {
            detached: true,
            stdio: "ignore",
            windowsHide: false,
        });
        child.unref();
        console.log("[Updater] Update splash started.");
    } catch (err) {
        // A missing splash is cosmetic; a blocked update is not. Never rethrow.
        console.warn("[Updater] Could not start the update splash:", err);
        clearUpdateSplash();
    }
}

/**
 * Tells a splash left over from the update we just came back from that it can go.
 * Called once the new version has a window on screen — see electron/main.ts.
 *
 * Safe to call on every boot: almost always there is no sentinel to remove.
 */
export function clearUpdateSplash(): void {
    try {
        fs.rmSync(SENTINEL_FILE, { force: true });
    } catch (err) {
        console.warn("[Updater] Could not clear the update splash sentinel:", err);
    }
}

/**
 * Runs the downloaded installer silently and relaunches. `isSilent` keeps the NSIS
 * wizard off the screen; `isForceRunAfter` brings the app back — a counter that went
 * down for an update must come back on its own, there may be nobody there to start it.
 *
 * Silent is load-bearing, not a preference: electron-builder only auto-relaunches on
 * the ${Silent} path, and with perMachine:false a visible run would stop on an
 * "install for me / for all users" chooser and again on a Finish button — a counter
 * dead until somebody walks over. The splash above is what fills the screen instead.
 */
export function install(reason: string): void {
    if (state.phase !== "ready") return;
    console.log(`[Updater] Installing ${state.version} (${reason}).`);
    stopSafePoll();
    patch({ phase: "installing" });
    if (isDryRun()) {
        console.log("[Updater] UPDATE_DRY_RUN=1 — would run the installer now; staying up.");
        return;
    }
    // No splash for the visible installer: it would sit over the UAC prompt and the wizard.
    if (!state.needsAdmin) showUpdateSplash(state.version);

    if (state.needsAdmin) {
        // Asked for by a person at the counter ("Install as administrator"), so run the
        // installer VISIBLY: its UAC prompt has someone to answer it. The app comes back
        // through the installer's own Finish/run-after-finish.
        try {
            autoUpdater.autoInstallOnAppQuit = false;
            autoUpdater.quitAndInstall(false, true);
        } catch (err) {
            console.error("[Updater] quitAndInstall (visible) failed:", err);
            patch({ phase: "ready", error: String(err) });
        }
        return;
    }

    // ── The fast path ────────────────────────────────────────────────────────
    // If stagedUpdate.ts has already unpacked this version beside the program folder,
    // the restart costs two renames instead of a 627 MB unpack. The helper it starts
    // waits for this process to exit, swaps the folders and starts the new build, so
    // there is nothing left for electron-updater to do — and autoInstallOnAppQuit must
    // be turned off before quitting, or the installer would run over the swap.
    if (state.version && beginSwap(state.version)) {
        autoUpdater.autoInstallOnAppQuit = false;
        app.quit();
        return;
    }

    try {
        autoUpdater.quitAndInstall(true, true);
    } catch (err) {
        console.error("[Updater] quitAndInstall failed:", err);
        // The app is staying up after all, so the splash must not.
        clearUpdateSplash();
        patch({ phase: "ready", error: String(err) });
        startSafePoll();
    }
}

export async function checkNow(reason: string): Promise<void> {
    if (!configured) return;
    if (state.phase === "downloading" || state.phase === "installing") return;
    // A ready QUIET update may sit unclicked for weeks, so keep asking: the next release
    // (an urgent one above all) must still reach this counter. A ready urgent/schema
    // update is already on its way in.
    if (state.phase === "ready" && state.tier !== "quiet") return;
    console.log(`[Updater] Checking for updates (${reason}).`);
    try {
        await autoUpdater.checkForUpdates();
    } catch (err) {
        // Already reported through the "error" event; nothing more to say here.
        void err;
    }
}

/**
 * The provider config electron-updater reads from disk.
 *
 * It is written to a file rather than passed with `setFeedURL()` because the updater
 * reads `updaterCacheDirName` from its on-disk config in the DOWNLOAD path regardless
 * of any feed set in code — and the packaged app ships no `resources/app-update.yml`
 * (package.json has no `publish` block; release-electron.ts injects one per target at
 * publish time, after the tree is packed). With `setFeedURL()` alone the check
 * succeeded and the download then failed with ENOENT on that file. JSON is valid YAML,
 * so the file needs no yaml writer.
 */
type FeedConfig =
    | { provider: "generic"; url: string; updaterCacheDirName: string }
    | { provider: "github"; owner: string; repo: string; private: true; token: string; updaterCacheDirName: string };

const CACHE_DIR_NAME = "abeersuite-electron-updater";

function resolveFeed(): FeedConfig | null {
    const override = (process.env.UPDATE_FEED_URL || "").trim();
    if (override) return { provider: "generic", url: override, updaterCacheDirName: CACHE_DIR_NAME };
    // GITHUB_DOWNLOAD_UPDATE_REPO ("owner/repo") deliberately points at a repo separate
    // from the source — a releases-only repo holds artifacts, no code — so the baked
    // read-only PAT exposes at most what every counter already has on disk. Either
    // missing, or a malformed repo string: skip checks rather than block boot.
    const token = process.env.GITHUB_DOWNLOAD_UPDATE_PAT_TOKEN;
    const [owner, repo] = (process.env.GITHUB_DOWNLOAD_UPDATE_REPO || "").split("/");
    if (!token || !owner || !repo) return null;
    return { provider: "github", owner, repo, private: true, token, updaterCacheDirName: CACHE_DIR_NAME };
}

function feedLabel(feed: FeedConfig): string {
    return feed.provider === "generic" ? `generic ${feed.url}` : `github ${feed.owner}/${feed.repo}`;
}

/** Same home and mode as sync-config.json: per-user, owner-only, never packaged. */
function writeFeedConfig(feed: FeedConfig): string {
    const file = path.join(app.getPath("userData"), "update-config.yml");
    writeJsonAtomic(file, feed, { mode: 0o600 });
    return file;
}

/**
 * Wires the updater. Safe to call once; a missing feed logs and returns, the app just
 * runs the version it has.
 */
export function setupAutoUpdater(opts: { isDev: boolean; landingPage: string }): void {
    if (configured) return;
    landingPage = opts.landingPage;

    if (opts.isDev && !process.env.UPDATE_FEED_URL) {
        console.log("[Updater] Dev build — set UPDATE_FEED_URL to exercise the updater.");
        return;
    }

    const feed = resolveFeed();
    if (!feed) {
        console.warn("[Updater] GITHUB_DOWNLOAD_UPDATE_PAT_TOKEN or GITHUB_DOWNLOAD_UPDATE_REPO not set — skipping update checks.");
        return;
    }

    try {
        autoUpdater.updateConfigPath = writeFeedConfig(feed);
        if (feed.provider === "generic") autoUpdater.forceDevUpdateConfig = true;
        autoUpdater.autoDownload = true;
        // applyTier() turns this on once the update in hand is urgent or schema.
        autoUpdater.autoInstallOnAppQuit = false;
        autoUpdater.allowDowngrade = false;
        autoUpdater.logger = {
            info: (m: unknown) => console.log(`[Updater] ${String(m)}`),
            warn: (m: unknown) => console.warn(`[Updater] ${String(m)}`),
            error: (m: unknown) => console.error(`[Updater] ${String(m)}`),
            debug: () => {},
        };
        configured = true;
        state.feed = feedLabel(feed);
        console.log(`[Updater] Feed: ${state.feed}${isDryRun() ? " (dry run)" : ""}.`);

        autoUpdater.on("checking-for-update", () => {
            if (state.phase === "idle" || state.phase === "error") patch({ phase: "checking", error: null });
        });
        autoUpdater.on("update-not-available", () => {
            if (state.phase === "checking") patch({ phase: "idle", version: null, percent: null });
        });
        autoUpdater.on("update-available", (info: UpdateInfo) => {
            // The re-check under a waiting quiet update finds that same version again;
            // electron-updater hands it back from its cache, so there is nothing new.
            if (state.phase === "ready" && info.version === state.version) return;
            releaseNotes = notesText(info);
            minimumVersion = minimumFrom(info);
            patch({ phase: "downloading", version: info.version, percent: 0, deadlineAt: null });
            applyTier();
            console.log(`[Updater] ${info.version} available (${state.tier}) — downloading in the background.`);
        });
        autoUpdater.on("download-progress", (p: { percent: number }) => {
            patch({ percent: Math.round(p.percent) });
        });
        autoUpdater.on("update-downloaded", (info: UpdateDownloadedEvent) => {
            if (state.phase === "ready" && info.version === state.version) return;
            releaseNotes = notesText(info) || releaseNotes;
            minimumVersion = minimumFrom(info) ?? minimumVersion;
            const needsAdmin = !isDryRun() && !programFolderWritable();
            patch({ phase: "ready", version: info.version, percent: 100, deadlineAt: null, needsAdmin });
            applyTier();
            if (needsAdmin) {
                console.warn(
                    `[Updater] ${info.version} downloaded, but ${path.dirname(app.getPath("exe"))} is not writable ` +
                        "by this Windows user — waiting for an administrator instead of installing silently.",
                );
                return;
            }
            console.log(
                `[Updater] ${info.version} downloaded (${state.tier}, minimum ${minimumVersion ?? "none"}) — ` +
                    (state.tier === "quiet" ? "waiting for Restart now." : "waiting for a safe moment."),
            );
            startSafePoll();
            // Unpack it NOW, with the counter still selling, so the restart has nothing
            // expensive left to do. Never awaited and never fatal: if this cannot run,
            // install() falls back to the installer and the update is merely slower.
            void stageUpdate(info.downloadedFile, info.version).catch((err) => {
                console.warn("[Updater] Could not stage the update — it will install the ordinary way:", err);
            });
        });
        autoUpdater.on("error", (err: Error) => {
            console.warn("[Updater] Error:", err?.message ?? err);
            // A failed re-check must not throw away an update already sitting on disk.
            if (state.phase === "ready" || state.phase === "installing") return;
            patch({ phase: "error", error: err?.message ?? String(err), percent: null });
        });

        setTimeout(() => void checkNow("startup"), FIRST_CHECK_DELAY_MS);
        checkTimer = setInterval(() => void checkNow("interval"), CHECK_INTERVAL_MS);
    } catch (err) {
        console.warn("[Updater] Failed to initialize auto-updater:", err);
    }
}

export function stopAutoUpdater(): void {
    stopSafePoll();
    if (checkTimer) clearInterval(checkTimer);
    checkTimer = null;
}
