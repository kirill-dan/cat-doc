# Changelog

This changelog follows the application version in the root `VERSION` file. Dates below are commit dates, not release publication dates.

## 0.2.4

### 2026-12-10

- Readable heading anchors for non-Latin headings: letters of any alphabet stay in the anchor.

## 0.2.3

### 2026-12-08

- Support explicit heading anchors `{#id}` in Markdown pages, the page outline and search.
- Fixed the catalog tree: a click on the name of a collapsed selected entity expands it again.

## 0.2.2

### 2026-12-01

- Improved local startup by waiting for backend readiness and stopping processes that occupy the configured backend port.

## 0.2.1

### 2026-12-01

- Create the configured documentation directory automatically when it does not exist.

## 0.2.0

### 2026-11-30

- Added a persistent sidebar toggle and full-width documentation pages.

## 0.1.0

### 2026-11-28

- Added the initial Go API and React catalog browser.
- Rebuilt catalog navigation and added search, a relations graph, API contract viewing, themes and English, Russian and Ukrainian languages.
- Added document history, version viewing and text diffs.
- Improved history comparisons and light theme contrast.
- Made the catalog tree expand and scroll to the selected entity after navigation.
