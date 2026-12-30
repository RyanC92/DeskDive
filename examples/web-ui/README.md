# Web UI example

A local web UI for DeskDive, driven entirely through the public CLI
(`deskdive` commands). Nothing here touches DeskDive internals: the Node
backend spawns `deskdive.exe` with argv arrays (no shell), and the
frontend is a standard React app.

Features:

- **Chat** — one-shot typed prompts (`deskdive run --text-only --prompt …`)
  with elapsed timing, Cancel, and a conversation history.
- **Voice** — live `deskdive run` session (mic on; `--text-only` is never
  used here because it forces `speech = "disabled"`).
- **Session** — `deskdive session status|pause|resume|stop|reset`.
- **Providers** — `provider list|test|add|remove`, `provider route`.
- **Doctor** — parsed `deskdive doctor --json` checklist.
- **Settings** — providers/routes save through DeskDive's own CLI;
  scalar settings patch `deskdive.toml` keys from a strict allowlist
  after a timestamped backup, re-validated with `deskdive config show`,
  rolled back on rejection. API keys are never shown.

## Layout

```
examples/web-ui/
  server.js                 Node backend (stdlib only, 127.0.0.1:8787)
  src/                      React frontend (App.jsx, styles.css, main.jsx)
  index.html, vite.config.js, package.json
  deskdive-ui-tray.ps1      Windows hidden tray host (see below)
  install-autostart.ps1     Startup + Desktop shortcuts (hidden)
  uninstall-autostart.ps1   Remove those shortcuts
  start-ui.cmd              Launches the tray host (no console window)
```

## Run (Windows example)

```
npm install
npm run build
start-ui.cmd
```

Then open http://127.0.0.1:8787/

`start-ui.cmd` starts the hidden tray host, which launches the server
detached (no console window), health-checks `/api/health`, and puts a
**DeskDive UI** icon in the system tray (double-click to open;
right-click: Open / Restart server / Quit).

### Launch at startup

```
powershell -ExecutionPolicy Bypass -File install-autostart.ps1
powershell -ExecutionPolicy Bypass -File uninstall-autostart.ps1
```

Both shortcuts target the tray host with `-WindowStyle Hidden`, so
neither a cmd nor a PowerShell window appears at logon. The tray glyph
is drawn at runtime; place a `deskdive-ui.ico` beside
`deskdive-ui-tray.ps1` to override it.

Dev mode: `npm run dev` (Vite on 5173, proxies `/api` to 8787).
