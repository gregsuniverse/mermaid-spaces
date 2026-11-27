# Mermaid Spaces

A desktop workspace for Mermaid diagrams, code exploration, and portable shared
Spaces. Built with Tauri, Rust, React, CodeMirror, and Mermaid 12.4.

Community-maintained derivative of [Mermaid Desktop](https://github.com/skydiver/mermaidjs-desktop-client)
by Martín M. and contributors. Source is MIT licensed; see [LICENSE](LICENSE),
[NOTICE.md](NOTICE.md), and [third-party notices](THIRD_PARTY_NOTICES.md).

## Features

- Mermaid source editor with syntax highlighting, Find/Replace, and live preview.
- Fit width, fit viewport, actual-size zoom, drag-to-pan, and an icon-only scrolling
  mode control. Shift+scroll pans vertically; Ctrl+scroll pans horizontally.
- Minimap above the zoom controls when part of a diagram is
  off-screen. Click to center, drag the blue viewport to pan, or drag outside it
  to zoom into a rectangle. The region-selection icon enables drawing anywhere.
  Arrow keys pan; Enter centers the diagram; Escape cancels a selection.
  Use the map icon in the zoom toolbar to collapse or re-enable the minimap.
- Click supported diagram items to reveal and highlight their source line/block.
  The link icon at the editor’s top-right toggles following the item nearest the
  preview center during pan/zoom. This uses conservative ID/label matching;
  ambiguous elements leave the editor in place. Click navigation works even
  when automatic scroll sync is off.
- Independent preview light/dark toggle that preserves zoom and position.
- Click-to-add diagram notes; click a note to edit/delete it. Notes are saved as
  app-specific Mermaid comments and included in SVG/PNG exports. Other Mermaid
  renderers ignore these comments.
- Rectangle, arrow, and highlighter tools in a vertical toolbar below Notes.
  Hold Shift when starting a highlight for a straight line, or Ctrl for a filled
  rectangular area (a dotted outline appears only while dragging). Undo/redo
  buttons share the editor’s history; each annotation is a separate undo step.
  Right-click the preview to add a note, or right-click a note/drawing to remove it. Drawings are saved as
  app-specific Mermaid comments in the document and included in SVG/PNG exports;
  other Mermaid renderers ignore these annotations. Changes follow the normal
  save/autosave and undo workflow.
- SVG, PNG, 2× PNG, and Markdown-with-Mermaid-block export.
- New/Open/Save/Save As, recent files, optional autosave, and external-change
  detection. Recovery drafts use app-local storage, retain at most 10 entries,
  expire after seven days, and are removed after saving/discarding.
- Default `.mmd`/`.mermaid` viewer option under Settings → General. Linux can
  register the app directly; macOS/Windows show the operating-system steps.
- Collapsible Spaces tray with the selected Space name centered in the toolbar.
- Connect local folders, individual files, existing Git checkouts, or public
  HTTPS repositories. Remote repositories are shallow-cloned locally. Connect
  private repositories through existing local checkouts.
- AI assistant supporting Anthropic, OpenAI, OpenAI-compatible endpoints, and
  Ollama. Keys live in the OS keychain. The editor's floating wand enables when
  a provider is configured. Requests send the conversation and current diagram
  to the configured provider; source generation additionally sends selected code.
- Generate from code asks for diagram type, feature/module scope, and selected
  files, with a preview before sending. Context is bounded to 40 files / 100 KB.
  Dependencies, build outputs, symlinks and commonly named secret files are
  skipped. Inspect selected content before sending it to a provider.

## Spaces and initial sharing

Open the leftmost toolbar button to create/connect a Space.

**Local Space:** keep documents with a folder or codebase. Save here… creates new
files in `.mermaid-diagrams/`; ordinary Save updates the open file. Single-file
Spaces use a separate document folder in app storage. Existing names are not
silently overwritten. Removing a Space unregisters it and keeps its files.

**Synced-folder Space:** select a folder managed by Dropbox, iCloud Drive,
OneDrive, Google Drive, Box, or another sync client. Documents are saved locally
under `documents/`. The provider handles uploading, invitations and permissions.
The app labels saves locally; it does not claim that an upload has completed.
Source-code connections and absolute machine paths are not portable sharing data.

**Share Space… → Export ZIP:** review and select saved Mermaid/Markdown documents.
Generated documents are preselected; other documents must be chosen explicitly
for local code Spaces. The ZIP contains a portable `mermaid-space.json` manifest
and the selected text files, including embedded notes. Code files, API keys,
recovery drafts, caches and machine-specific metadata are excluded. Markdown's
own contents are shared, so review those documents. Save pending edits first.
Select a single diagram to share just that source as a ZIP.

**Import Space ZIP…:** choose an exported ZIP and a destination parent folder.
A new uniquely named folder is created and registered as a local or synced Space.
Imports validate paths, document types and the manifest, reject symlinks and
path traversal, and enforce 500 documents, 5 MB per document and 50 MB total.
Existing Spaces are not overwritten. Failed extraction removes its new folder;
failed exports remove their temporary archive.

This is file sharing and snapshot exchange. It does not provide live concurrent
editing, presence, provider sign-in, or provider invitations. External changes
are detected; resolve conflicts before overwriting another person's edits.

## Build prerequisites

- Node **22.19+** (the confirmed Mac build used **24.22.3**).
- pnpm **10** (`npm install -g pnpm@10`).
- Stable Rust and Cargo, installed with [rustup](https://rustup.rs/).
- Git for repository connections.
- [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm tauri dev
```

### Linux

On Fedora, install the system build libraries:

```bash
sudo dnf install webkit2gtk4.1-devel gtk3-devel librsvg2-devel openssl-devel \
  libappindicator-gtk3-devel patchelf
```

Build the frontend and executable without a platform installer:

```bash
pnpm build
cargo build --manifest-path src-tauri/Cargo.toml --release --locked \
  --features tauri/custom-protocol
./src-tauri/target/release/mermaidjs_desktop_client
```

The internal executable/library names remain compatible with the original test
installation. For an installer, explicitly select a supported Linux bundle type,
for example `pnpm tauri build --bundles rpm`. Installer packaging is separate
from the locally verified executable build. Default-viewer setup is available
under Settings → General once running from a permanent installation location.

### macOS

The declared minimum is **macOS 13.0**. Install Xcode Command Line Tools using
`xcode-select --install`, then install Node, pnpm 10, and Rust. Build from an
internal APFS folder (for example `~/Developer/mermaid-spaces`), not an external
exFAT volume: pnpm and Cargo require normal filesystem/symlink support.

```bash
bash scripts/build-macos.sh
open "src-tauri/target/release/bundle/macos/Mermaid Spaces.app"
```

The script checks tools, installs locked dependencies, runs frontend tests, and
builds a native `.app`. OS/tool versions and full output are saved in
`build-logs/` (ignored by Git). The native architecture is built by default:
Intel produces x86-64; Apple Silicon produces arm64. This is not a universal
bundle. Copy the app into Applications before configuring Finder defaults.
Signed/notarized public binaries are not supplied by this source repository.

#### Confirmed Mac build: 2026-11-27

The pre-rename desktop snapshot built successfully on **Intel macOS Ventura
13.7.8 (22H730)**, using **Xcode 15.2 / macOS SDK 14.2**, **Node 24.22.3**,
**pnpm 10.34.9**, and **Rust/Cargo 1.100.1**. The complete build log confirms
**187 frontend tests passed**, a release build in 9m27s, and a **21.46 MiB `.app`**.
Both Info.plist and Mach-O reported a 13.0 minimum. The app was launched and its
process observed running. A diagram generated/saved with that Mac app was also
retrieved and its Mermaid syntax validated.

An earlier attempt using Node 22.14 failed to start test workers: the locked
undici dependency needs Node 22.19+. This is why the prerequisite was raised.

The new branding, default-viewer option and sharing implementation were added
**after that Mac snapshot**. They require a new Mac build. A comprehensive Mac
smoke test and an Apple Silicon build remain pending; automated frontend tests
and a successful Intel launch do not establish all runtime features or every
macOS 13 installation's compatibility.

#### Mac smoke test

Check the native window/menus, file open/save/save-as/recents, rendering and
fit/zoom/pan, themes preserving position, Find/Replace contrast, notes and
exports, Spaces and hidden diagram-folder reopening, ZIP sharing/import,
autosave/recovery, and default-file handling. Test AI/provider keychain storage
and repository cloning using accounts/repositories you choose. Record macOS
version, architecture, exact failures and build-log filename.

### Validation status

| Platform | Evidence |
| --- | --- |
| Fedora 45 / KDE / x86-64 | Executable built and exercised locally |
| Ventura 13.7.8 / Intel | Pre-rename build/tests and launch confirmed; full smoke test pending |
| macOS / Apple Silicon | Not yet built or tested |
| Windows | Not yet built or tested |

The build and feature status above distinguishes historical Mac evidence from
current changes. Windows needs its own toolchain/build; select its bundle target
explicitly. Cross-platform source support is not a claim of tested installers.

## Development checks

```bash
pnpm typecheck
pnpm test
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib
```

MIT attribution and dependencies are described in NOTICE.md and
THIRD_PARTY_NOTICES.md. The original storage/keychain namespaces are retained for
upgrade compatibility; they are implementation identifiers, not the display name.

On KDE Wayland, the launcher filename must match the running window's app ID.
For the local `mermaid-spaces` command, use `mermaid-spaces.desktop` with
`StartupWMClass=mermaid-spaces` and `Icon=mermaid-spaces`, and install the icon
under that name. A mismatched launcher can show the correct menu icon but a
fallback icon and a separate taskbar entry after launch. Refresh KDE's cache
with `kbuildsycoca6 --noincremental` and re-pin the matching launcher.

The application icon source is `decision-path-navy-mint.svg`. Regenerate platform
icons with `pnpm exec tauri icon decision-path-navy-mint.svg`; the About image
uses the generated `128x128@2x.png`.
