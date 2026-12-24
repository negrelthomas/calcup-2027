// data.js assigns window.CALCUP. This gives it a window while it loads; duty-games.mjs removes it again.
globalThis.window = globalThis.window || { __duty: true };
