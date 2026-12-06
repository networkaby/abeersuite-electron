import { BrowserWindow, Menu, session, type MenuItemConstructorOptions } from "electron";

/**
 * Spelling suggestions and a right-click menu for every app window.
 *
 * Electron already checks spelling and draws the red wavy line (on Windows it uses
 * the dictionary that ships with Windows), but it shows no right-click menu of its
 * own — so a cashier could see a word was wrong and had no way to fix it from the
 * suggestions, and right-click did nothing at all, not even Copy / Paste.
 */

/** Indian English first, US English as the fallback Windows almost always has. */
const PREFERRED_LANGUAGES = ["en-IN", "en-US"];

/** How many suggestions the menu offers for a misspelt word. */
const MAX_SUGGESTIONS = 5;

/**
 * Picks the spelling languages once, at start-up. Only languages this machine offers
 * are passed: an unknown code makes Electron throw. macOS ignores the call (it follows
 * the system setting), so a failure here is logged and never stops the app.
 */
export function setupSpellCheckLanguages(): void {
    try {
        const ses = session.defaultSession;
        const available = new Set(ses.availableSpellCheckerLanguages);
        const languages = PREFERRED_LANGUAGES.filter((l) => available.has(l));
        if (languages.length) ses.setSpellCheckerLanguages(languages);
    } catch (err) {
        console.warn("[SpellCheck] Could not set spelling languages:", err);
    }
}

/** Adds the right-click menu (suggestions + cut / copy / paste) to one window. */
export function attachSpellCheckMenu(win: BrowserWindow): void {
    const contents = win.webContents;
    contents.on("context-menu", (_event, params) => {
        const items: MenuItemConstructorOptions[] = [];

        if (params.misspelledWord) {
            const suggestions = params.dictionarySuggestions.slice(0, MAX_SUGGESTIONS);
            for (const word of suggestions) {
                items.push({ label: word, click: () => contents.replaceMisspelling(word) });
            }
            if (!suggestions.length) items.push({ label: "No suggestions", enabled: false });
            items.push(
                { type: "separator" },
                {
                    label: "Add to dictionary",
                    click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
                },
                { type: "separator" },
            );
        }

        if (params.isEditable) {
            const flags = params.editFlags;
            items.push(
                { role: "cut", enabled: flags.canCut },
                { role: "copy", enabled: flags.canCopy },
                { role: "paste", enabled: flags.canPaste },
                { type: "separator" },
                { role: "selectAll", enabled: flags.canSelectAll },
            );
        } else if (params.selectionText.trim()) {
            // Selected text on a page (a bill number, an address) — Copy only.
            items.push({ role: "copy" });
        }

        if (!items.length) return;
        Menu.buildFromTemplate(items).popup({ window: win });
    });
}
