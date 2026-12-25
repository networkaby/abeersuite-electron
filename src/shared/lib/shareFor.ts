/**
 * One read shared by everyone who asks within `ms` of its start, or while it is still
 * running. After that the next caller WAITS for a fresh one — unlike `unstable_cache`,
 * which hands out the expired answer first and refreshes behind it, so it cannot be
 * used where an old answer is wrong. Per server instance; a failed read is never kept.
 * Everyone gets the same object: do not change it.
 */
export function shareFor<T>(ms: number, read: () => Promise<T>, now: () => number = Date.now): () => Promise<T> {
    let last: { at: number; running: boolean; answer: Promise<T> } | null = null;
    return () => {
        if (last && (last.running || now() - last.at < ms)) return last.answer;
        const mine = { at: now(), running: true, answer: read() };
        last = mine;
        mine.answer.then(
            () => { mine.running = false; },
            () => { if (last === mine) last = null; },
        );
        return mine.answer;
    };
}
