# Custom command buttons

Proxmark Studio's **My buttons** page lets you save shortcuts for commands you use on Proxmark devices you own or are authorized to test.

## Features

- Add, edit, duplicate and delete buttons.
- Set a display name, one-line command, category, icon and color.
- Optionally ask for confirmation before each command (enabled by default).
- Run through the app's existing Proxmark client session and stream output into the page.
- Persist definitions locally in the app's WebView storage.
- Export and import a JSON backup.

## Storage and backup

Definitions are stored under `pm3-studio.quick-actions.v1` in local storage on the current app installation. They are not synchronized to GitHub or another device. Export a JSON backup before clearing app data or moving to another phone. Import replaces the current list after confirmation.

The JSON export uses schema version 1 and contains an `actions` array. The importer also accepts a bare array for compatibility. It validates each item, limits imports to 100 buttons and 1 MB, and only accepts a single command line per button.

## Command execution

A button invokes the same `executeStream` client path as the terminal. It does not open a second connection or send BLE frames directly. Only one custom command can run at a time. Commands are not executed automatically at startup.

The feature intentionally does not bundle commands for credential theft, unauthorized access, or bypassing authentication. Use the command field only for authorized diagnostics and testing. A confirmation prompt is enabled by default; disabling it is an explicit per-button choice.
