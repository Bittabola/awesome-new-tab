# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Chrome extension (Manifest v3) that replaces the new tab page with a bookmarks grid inspired by Safari's start page. Pure vanilla JS — no build system, no npm, no dependencies.

## Development

**No build step.** Load the project folder as an unpacked extension in `chrome://extensions/` with Developer Mode enabled. Edit files directly and reload the extension to see changes.

There are no tests, linter, or formatter configured.

## Architecture

### Files

- **manifest.json** — Manifest v3 config. Permissions: `bookmarks`, `favicon`, `storage`, `<all_urls>`.
- **background.js** — Service worker handling icon resolution via message passing.
- **newtab.html / newtab.js / newtab.css** — The new tab page UI.

### Icon Resolution Pipeline (background.js)

The service worker resolves high-quality favicons through a multi-strategy fallback chain:

1. Fetch page HTML → extract `<link>` icons (apple-touch-icon, rel="icon") via regex (no DOMParser in service workers)
2. Try site's `/manifest.json` → pick icons by purpose ("any" preferred over "maskable")
3. Fall back to Google Favicon API (`t0.gstatic.com/faviconV2`)
4. Retry with parent domain if subdomain fails

All fetched images are converted to data URLs for caching. The service worker communicates with newtab.js via `chrome.runtime.onMessage` / `sendMessage`.

### New Tab Page (newtab.js)

- IIFE-scoped, uses `.then()/.catch()` promise chains (no async/await)
- Reads Bookmarks Bar via `chrome.bookmarks.getTree()`
- 10×3 grid with pagination (30 tiles per page), navigable via arrow keys or dot indicators
- Shows low-res Chrome favicon placeholder immediately, then lazy-loads high-res icon from service worker
- Caches resolved icon data URLs to `chrome.storage.local` with 500ms debounced writes
- Ctrl/Cmd+R clears icon cache and forces re-resolution

### Styling (newtab.css)

- CSS custom properties for theming; automatic light/dark mode via `prefers-color-scheme`
- Grid layout: 70px tiles, 16px gap, 16px border radius
- Pagination uses `translateX` on a track element with cubic-bezier transitions
