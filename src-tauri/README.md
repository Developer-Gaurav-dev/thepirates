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
cargo tauri dev
```

Tauri starts Vite at http://localhost:5173 and opens the desktop window.

## Build Windows installers

```powershell
npm ci
cargo tauri build
```

Installers are emitted under `src-tauri/target/release/bundle/` (NSIS and MSI).

## Architecture

- UI: existing React 19 + Vite app in `src/`
- Desktop host: Rust + Tauri 2 in `src-tauri/`
- Existing backend: Vercel API routes and Supabase remain remote services
- No secrets are bundled into the desktop app. Configure server credentials in the hosted backend as before.

The first milestone is a desktop shell around the unchanged 2D web experience. Native menus, updater, OS-level media keys and deeper desktop integrations can be added as separate milestones after the shell is validated on Windows.
