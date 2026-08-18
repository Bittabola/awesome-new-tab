# Repository Review Findings

## Summary

The repository is small and easy to understand. The code uses safe DOM methods for bookmark titles. It does not load remote scripts.

This review found no confirmed release blocker. The icon-resolution pipeline has the most important security, privacy, and performance risks.

## Recommended Improvements

### 1. Restrict privileged network requests

**Priority:** High

The extension can fetch any URL because `manifest.json:7` grants `<all_urls>`.

A bookmarked site can supply icon URLs that point to local or private network services. The service worker fetches these URLs at `background.js:104-117` and `background.js:141-159`.

Two solutions are available:

1. Use only the Chrome `_favicon` API and remove `<all_urls>`.
2. Keep high-quality icons, but validate schemes, origins, redirects, response sizes, and time limits.

The first solution is safer and simpler.

### 2. Do not fetch the exact bookmark URL

**Priority:** High

`newtab.js:102` sends the complete bookmark URL to the service worker. `background.js:54` then fetches that URL.

A bookmark can contain a private query, token, or action URL. The extension can request that URL when the user opens a new tab.

Fetch only the site origin, such as `https://example.com/`. This change also improves privacy.

### 3. Load icons only when they become visible

**Priority:** Medium

`newtab.js:147-158` creates every tile immediately. Each cache miss starts network work at `newtab.js:101-113`.

A large bookmark collection can start hundreds of requests. Duplicate domains can also start duplicate requests.

Recommended changes:

- Load icons only for the active page.
- Keep one active request for each origin.
- Limit concurrent requests.
- Load the next page only when necessary.

### 4. Correct keyboard pagination

**Priority:** Medium

Hidden pages remain in the keyboard focus order. A user can press Tab and focus an invisible bookmark.

Set inactive pages to `inert` and `aria-hidden="true"`. Update these attributes during page changes.

Also add these functions:

- Left Arrow and Right Arrow navigation.
- `aria-current="page"` on the active dot.
- A section-specific label for each pagination group.
- Visible `:focus-visible` styles.

`CLAUDE.md` says that arrow-key navigation exists. The code only handles Ctrl/Cmd+R.

### 5. Make the layout responsive

**Priority:** Medium

The grid always uses ten columns and an 876-pixel width. See `newtab.css:61-96`.

Narrow windows and browser zoom can cause horizontal overflow.

Add breakpoints for ten, five, and three columns. Keep the JavaScript page size synchronized with the column count.

### 6. Add request limits

**Priority:** Medium

The service worker has no time or response-size limits. It buffers complete HTML, manifest, and image responses.

A slow or large response can use excessive memory or keep the service worker busy.

Add these controls:

- `AbortController` time limits.
- Maximum HTML and manifest sizes.
- A maximum icon size.
- Response-type checks before body conversion.

### 7. Correct icon URL resolution

**Priority:** Medium

Relative icon URLs use the site origin as their base at `background.js:104-117`.

For this page:

```text
https://example.com/docs/page
```

This icon path:

```text
icons/favicon.png
```

must resolve to:

```text
https://example.com/docs/icons/favicon.png
```

The current code resolves it under the site root. Use the final document URL from `response.url`.

### 8. Remove or correct the parent-domain fallback

**Priority:** Low

`background.js:12-18` assumes that the last two hostname parts form the parent domain.

For `app.example.co.uk`, it returns `co.uk`. It also gives incorrect results for IP addresses.

The simplest fix is to remove this fallback. A public-suffix library can correct the result, but it adds weight to this small extension.

### 9. Limit and prune the icon cache

**Priority:** Low

The cache has no expiry, byte limit, or cleanup process. See `newtab.js:24-38`.

Recommended changes:

- Key entries by origin instead of host.
- Remove entries for deleted bookmarks.
- Set a maximum number of entries or bytes.
- Check `chrome.runtime.lastError` after storage writes.

### 10. Improve small UI details

**Priority:** Low

Recommended changes:

- Show a message when the Bookmarks Bar is empty.
- Increase pagination-button hit areas.
- Add `prefers-reduced-motion` styles.
- Use a `<main>` element.
- Add a page `<h1>`.
- Use `<section>` elements for bookmark groups.

## Documentation Issue

`CLAUDE.md` describes a 10×3 grid with 30 tiles on each page. The implementation uses two rows and 20 tiles.

Update the document or restore the documented layout.

## Validation Notes

- `background.js` and `newtab.js` passed `node --check`.
- `manifest.json` is valid JSON.
- The repository had no uncommitted changes before this report was added.
- The repository has no automated tests.
- The review used static analysis only. Chrome runtime behavior was not tested.

Static scanners reported two apparent blockers. Both are false alarms in the current context:

- `newtab.js:196` assigns a constant empty string to `innerHTML`. It does not create an injection risk.
- `background.js:37` calls `new URL(origin)` after earlier URL validation.

## Suggested Order

1. Simplify or secure the icon-resolution pipeline.
2. Stop requests to exact bookmark URLs.
3. Add lazy loading and request deduplication.
4. Correct keyboard and responsive behavior.
5. Add cache limits and the smaller UI improvements.
