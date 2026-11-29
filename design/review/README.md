# Review rounds (UI revamp)

How a UI change is shown to the maintainer (docs/UI-RULES.md, milestone "UI revamp"): before / after screenshots
of every affected screen at 1024×768, full size and in a small panel, on a private review page where they pin notes.

- `page.html`: the review page's source (images not committed; they live on the published page). Each screen is
  an entry in `VIEWS` (id, round, name, hint, `shots: { before, after }`, `pins: { after: [[x%, y%, title, text]] }`).
  Notes are saved in the page's database (collection `notes`: view, side, x, y, text, at), so the agent can read them.
  Pins: small, beside the control (never on it); "Hide my pins" switch; older rounds behind a toggle.
- `instruments.mjs`: adds each instrument and screenshots the four panels and the Device panel at full size.
  `node instruments.mjs <devtools-port> <url> <out-prefix> <new|old>` (`old` = the UI before the badge, with
  "+ Add instrument" in the header). Toasts are hidden with a style, never removed (removing a React node crashes React).
- `panels.mjs`: badge, pickers, Piano roll, ☰ menu shots. `measure.mjs`: sizes of the Device panel's pieces.
- `logserve.py`: static server with COOP/COEP and a POST `./log` endpoint, for the browser tests.

Screen size: `SIZE=1920x1080 node design/review/instruments.mjs …` (default 1024×768; the headless browser can be any size).

Run: build (`npm run build -w apps/harness`), serve the repo root (`python3 spikes/serve.py 8791`), start headless
Chromium on the Pi with `/usr/lib/chromium/chromium --headless=new --disable-gpu --remote-debugging-port=9333
--user-data-dir=<tmp> about:blank`, then `node design/review/instruments.mjs 9333
"http://localhost:8791/apps/harness/dist/index.html?seednow&room=<random>" <out> new`.
For "before" shots: `git checkout <old commit> -- packages apps`, build, shoot, `git checkout HEAD -- packages apps`, build.
