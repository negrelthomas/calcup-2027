// The published schedule and rosters, read from the same data.js as the pages. Netlify bundles the
// functions again at every deploy, so the table duty sheet always follows the published schedule.
import "./duty-shim.mjs";
import "../data/data.js";
export const DATA = globalThis.window.CALCUP || {};
if (globalThis.window.__duty) delete globalThis.window;
