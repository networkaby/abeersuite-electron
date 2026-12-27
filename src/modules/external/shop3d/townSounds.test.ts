import assert from "node:assert/strict";
import { test } from "node:test";
import { findTownSounds, TOWN_SOUND_CATEGORIES, TOWN_SOUND_GAP, townSoundsFolder } from "./townSounds";

const folder = (files: Record<string, number>) => async (f: string) => files[f] ?? null;

test("the folder lies beside the version folders", () => {
    assert.equal(townSoundsFolder("https://3d.networkservice.in/0.9.0"), "https://3d.networkservice.in/town-sounds/");
    assert.equal(townSoundsFolder("http://localhost:3205/0.9.0"), "http://localhost:3205/town-sounds/");
});

test("finds the files by name, over gaps, and skips what is too large or doubled", async () => {
    const got = await findTownSounds(folder({ "toto-001.mp3": 5, "toto-019.aac": 0, "toto-039.m4a": 9, "any-002.mp3": 11e6, "any-003.mp3": 1, "any-003.aac": 1, "song.mp3": 1 }));
    assert.deepEqual(got, ["any-003.mp3", "toto-001.mp3", "toto-019.aac", "toto-039.m4a"]);
});

test("an empty folder is no problem and asks only once per number", async () => {
    let asked = 0;
    assert.deepEqual(await findTownSounds(async () => { asked++; return null; }), []);
    assert.equal(asked, TOWN_SOUND_CATEGORIES.length * TOWN_SOUND_GAP * 3);
});

test("no answer is an error, not an empty folder", async () => {
    await assert.rejects(findTownSounds(() => Promise.reject(new Error("offline"))));
});
