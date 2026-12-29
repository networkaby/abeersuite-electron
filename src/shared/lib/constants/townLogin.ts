/** Login for the town's own website and its game (repo `abhayapuri-3d`, `live/`). Client-safe. */

/** The page where a player proves their mobile number. */
export const TOWN_LOGIN_PATH = "/town-login";
/** Websites a player may go back to with their pass. Never add one that is not ours: the pass signs them in. */
export const TOWN_SITES = ["https://town.networkservice.in"];
/** Only while developing: `npm run site -- --serve` in the 3D repo. */
export const TOWN_TEST_SITES = ["http://localhost:3220"];
/** The game's own server; it counts how many codes were sent for the game today. */
export const TOWN_SERVER = "https://3d-live.networkservice.in";
export const TOWN_TEST_SERVER = "http://localhost:3207";
/** Time to get back to the town with the pass. */
export const TOWN_PASS_TTL_MS = 5 * 60 * 1000;
/** Made by the town for each login and checked there, so nobody can log somebody into another account. */
export const TOWN_STATE = /^[\w-]{16,64}$/;
/** What the pass travels as, behind the "#": it never reaches a server's log. */
export const TOWN_PASS_KEY = "pass";
