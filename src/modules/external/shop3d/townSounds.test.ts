import assert from "node:assert/strict";
import { test } from "node:test";
import { askedSounds, findTownSounds, readTownTable, TOWN_SOUND_GAP, TOWN_SOUNDS_AT_ONCE, townSoundsFolder } from "./townSounds";

const folder = (files: Record<string, number>) => async (f: string) => files[f] ?? null;

test("the folder lies beside the version folders", () => {
    assert.equal(townSoundsFolder("https://3d.networkservice.in/0.9.0"), "https://3d.networkservice.in/town-sounds/");
    assert.equal(townSoundsFolder("http://localhost:3205/0.9.0"), "http://localhost:3205/town-sounds/");
});

test("finds the files by name, over gaps, and skips what is too large or doubled", async () => {
    const got = await findTownSounds(["any", "toto"], folder({ "toto-001.mp3": 5, "toto-019.aac": 0, "toto-039.m4a": 9, "any-002.mp3": 11e6, "any-003.mp3": 1, "any-003.aac": 1, "song.mp3": 1 }));
    assert.deepEqual(got, ["any-003.mp3", "toto-001.mp3", "toto-019.aac", "toto-039.m4a"]);
});

test("an empty folder is no problem and asks only once per number", async () => {
    let asked = 0;
    assert.deepEqual(await findTownSounds(["frog", "owl"], async () => { asked++; return null; }), []);
    assert.equal(asked, 2 * TOWN_SOUND_GAP * 3);
});

test("no answer is an error, not an empty folder", async () => {
    await assert.rejects(findTownSounds(["any"], () => Promise.reject(new Error("offline"))));
});

test("only names we know or the table has are looked for, and not too many", () => {
    assert.deepEqual(askedSounds("frog,owl,frog,bus,../x,,Frog", null), ["frog", "owl"]);
    assert.deepEqual(askedSounds("bus,frog", { sounds: { bus: {} } }), ["bus", "frog"]);
    assert.deepEqual(askedSounds(null, "nonsense"), []);
    assert.equal(askedSounds("any,toto,home,tv,radio,tea,shop,masjid,shiva,durga,kali,manasha,krishna,naam", null).length, TOWN_SOUNDS_AT_ONCE);
});

test("a table that is no JSON counts as none", () => {
    assert.deepEqual(readTownTable('\uFEFF{"version":2}'), { version: 2 });
    for (const text of [null, "", "{", "x".repeat(300_000)]) assert.equal(readTownTable(text), null);
});
