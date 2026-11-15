# Grand Line Desktop

The Windows desktop shell wraps the existing Grand Line React/Vite application using Tauri 2 and Rust. The existing web application, Supabase authentication, catalogue, profiles, watchlists and API integrations remain the source of truth; this branch adds a native desktop host without forking the product UI.

## Windows prerequisites

- Windows 10 or 11
- Node.js 22.12+ and npm
- Rust stable with the MSVC toolchain
- Microsoft C++ Build Tools (Desktop development with C++)
- Microsoft Edge WebView2 Runtime

## Run in development

From the repository root:

```powershell
npm ci
cargo install tauri-cli --version "^2"
npm run tauri:dev
```

Tauri starts Vite at http://localhost:5173 and opens the desktop window.

## Build Windows installers

```powershell
npm ci
cargo install tauri-cli --version "^2"
npm run tauri:build
```

Installers are emitted under `src-tauri/target/release/bundle/` (NSIS and MSI).

## Native Rust commands

The desktop host currently exposes these Tauri commands to the frontend:

- `desktop_info` — returns the app name, package version, operating system and architecture
- `minimize_window` — minimizes the native window
- `toggle_maximize` — toggles maximized/restored state
- `close_window` — closes the native window

The frontend bridge is in `src/lib/desktop.js`. It reports web mode when the app is opened in a normal browser.

## Architecture

- UI: existing React 19 + Vite app in `src/`
- Desktop host: Rust + Tauri 2 in `src-tauri/`
- Existing backend: Vercel API routes and Supabase remain remote services
- No secrets are bundled into the desktop app. Configure server credentials in the hosted backend as before.

The first milestone keeps the existing 2D interface intact. Native menus, updater, OS-level media keys and deeper desktop integrations can be added after the desktop shell is validated on Windows.
