# Changelog

This changelog follows the application version in the root `VERSION` file. Dates below are commit dates, not release publication dates.

## 0.3.1

### 2026-12-21

- Headings in Markdown blocks of D2 diagrams use the fixed color `#0A0F25` instead of the document heading color.

## 0.3.0

### 2026-12-15

- Every request now goes through one backend controller with an address table built from the catalog, the documentation pages, the files they link to and the frontend build. Addresses outside the table get 404, and no file is looked up on disk by the request path.
- Removed `/api/file/` and `/api/tree`. Images and attachments of a document are served at `/catalog/{entity}/docs/{file}` only when a page of that entity links to them. Markdown sources, YAML and other configuration files, diagram sources and hidden files are never served; links to them are shown struck through.
- Removed CORS headers: the backend serves the interface and the API from one address.
- Addresses with a trailing slash are redirected to the address without it.
- The backend watches the documentation folder and rebuilds the catalog, the address table and the search index without a restart; open pages pick up catalog changes within 15 seconds.
- A broken `catdoc.yaml` or `mkdocs.yml` no longer stops the backend: the file is skipped and shown in a notice with its path and error.
- A failed relation graph, Swagger UI or page shows a notice with "Retry" and "Reload page" instead of a blank screen.
- Search filters by the current system on the server before limiting results.
- Search has a button that clears the query, and results show the entity type and, for resources, the parent resource such as the database of a table.
- Added the "Owned" tab for users and groups, user name, email and team, and member counts of groups.
- The relation graph turns on and lists only the relation groups the entity has, with their counts.
- Applied MkDocs attribute lists such as `{ loading=lazy }` and `{ download }` to images and links.
- The catalog menu width can be changed with the mouse or the arrow keys; a double click restores the default width.
- Tooltips appear instantly on hover and keyboard focus.
- Fixed the catalog menu jumping when an entity listed in several places, such as an API under its component, is opened from a page: the menu keeps the place next to the previous selection and no longer collapses branches it opened.
- Fixed alignment of entity properties, the document list, history entries and the relation graph scale.
- Type-checked `vite.config.ts` with Node types and switched it to asynchronous file access; denied install scripts of Swagger UI dependencies, updated `minimatch` to fix `npm audit` and removed React peer dependency warnings of Swagger UI dependencies, so `npm install` runs without warnings.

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
