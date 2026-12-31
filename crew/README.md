# Crew tab

Shows the journal's agents as 3D people in an office. `crew.js` (next to `index.html`) is the tab; this folder is the office.

- Marcus, Adrian, Elena and Julian show the last result they already saved. Their buttons run the same checks as the other tabs, at the same AI cost.
- Sofia shows the newest high-impact story from Market News.
- Victor (loss limits) and Grace (last 7 days) are arithmetic in `crew.js`. No AI, nothing leaves the browser.
- Opening the tab only reads saved results. The office files load the first time the tab is opened, not with the journal.

`office.js` is built from `office.src.js`: `npm i three esbuild && npx esbuild crew/office.src.js --bundle --minify --format=iife --outfile=crew/office.js`

The people come from Microsoft Rocketbox (MIT), see `people/LICENSES.txt`.

Test: `node --test crew.test.js`
