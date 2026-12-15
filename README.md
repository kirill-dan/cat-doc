# Cat Doc

Cat Doc is a catalog of domains, systems and their services with an architecture documentation browser. The backend is written in Go and the frontend in React. The catalog and documentation are read directly from files, no database is required.

Author: Kirill Danilevsky, Кирилл Данилевский  
Email: [k.danilevsky@gmail.com](mailto:k.danilevsky@gmail.com)  
Website: [cleverman.org](https://cleverman.org)

Source code: [GitHub repository](https://github.com/kirill-dan/cat-doc)  
License: Open source under the [MIT License](LICENSE).
Change history: [CHANGELOG.md](CHANGELOG.md).

Russian version: [README.ru.md](README.ru.md).

## Contents

- [Quick start](#quick-start)
- [How the catalog works](#how-the-catalog-works)
- [Kinds and types of entities](#kinds-and-types-of-entities)
- [Creating entities](#creating-entities)
- [Relations between entities](#relations-between-entities)
- [Entity documentation](#entity-documentation)
- [Links in documentation](#links-in-documentation)
- [Document history](#document-history)
- [API contracts](#api-contracts)
- [User interface](#user-interface)
- [Configuration](#configuration)
- [HTTP API](#http-api)

## Quick start

```text
cat-doc/
├── backend/          Go: catalog, Markdown rendering, search, Kroki proxy
├── frontend/         React application
└── documentation/    catalog and documentation
```

1. Install Go and Node.js, then the frontend dependencies: `npm install` in `frontend/`.
2. Copy `config.example.yaml` to `config.yaml` and adjust the documentation directory, ports and Kroki URL if needed.
3. Start Kroki at the `kroki_url` address. Without Kroki pages open, but diagrams are not rendered.
4. Start the backend and frontend from the project root:

```sh
./start-local.sh
```

The script does not install dependencies or start containers. Use `Dockerfile` and the `docker-compose*.yaml` files to run in Docker.

## How the catalog works

The catalog is built from `catdoc.yaml` files. Each file contains one or more entities separated by `---`. The catalog hierarchy:

```text
Domain
└── System
    ├── Component (service, web application)
    ├── API (OpenAPI, AsyncAPI, GraphQL contract)
    └── Resource (PostgreSQL, Kafka, tables, topics)
```

Cat Doc determines system membership by itself:

- **An entity belongs to the system whose directory contains its `catdoc.yaml`.** Every entity inside `documentation/demo-domain/demo-system/` belongs to the `demo-system` system. The `spec.system` field sets the system explicitly and takes precedence over the directory.
- **A system belongs to the domain** from `spec.domain` or, when the field is not set, to the domain whose directory contains it.
- **Entities outside systems** (shared documentation, teams, users) live outside system directories. Components with `type: documentation` are shown in the "Documentation" section, groups and users in the "Teams" section.

Therefore an entity name (`metadata.name`) only has to be unique within its system and kind. Different systems can each have their own `kafka`, `postgres` or `inventory-api`. Do not add system or technology prefixes to names: write `catalog-api`, `activity_events`, `app.activity_logs`, not `demo-system.catalog-api` or `demo-system.kafka.activity_events`.

The backend does not need a restart after changes. It watches the documentation folder and, 300 ms after a change in `catdoc.yaml`, `mkdocs.yml`, a Markdown file or an attachment, rebuilds the catalog, the address table and the search index. When file system events do not arrive (Docker on WSL and macOS, network folders), a check every 10 seconds finds the changes. An open Cat Doc page requests the catalog every 15 seconds and when the tab becomes visible again.

A broken `catdoc.yaml` does not stop the backend. Entities from that file are left out of the catalog, the rest of the catalog works, and a notice above the page shows the file path relative to the documentation folder and the error text. A `mkdocs.yml` that cannot be read is shown the same way.

Recommended directory layout:

```text
documentation/
├── demo-domain/
│   ├── catdoc.yaml                  Domain demo-domain
│   └── demo-system/
│       ├── catdoc.yaml              System demo-system
│       ├── mkdocs.yml               system documentation
│       ├── docs/
│       ├── catalog-api/            service
│       │   ├── catdoc.yaml          Component catalog-api
│       │   ├── mkdocs.yml
│       │   └── docs/
│       └── shared/                  shared APIs and resources of the system
│           ├── api/catdoc.yaml
│           └── resources/
│               ├── kafka/catdoc.yaml
│               └── postgres/
│                   ├── catdoc.yaml
│                   └── app.activity_logs/
│                       ├── mkdocs.yml
│                       └── docs/
├── sample-guide/               shared documentation outside systems
│   ├── catdoc.yaml
│   ├── mkdocs.yml
│   └── docs/
└── team/                            groups and users
```

## Kinds and types of entities

The kind (`kind`) defines where an entity sits in the hierarchy, and the type (`spec.type`) defines the category in which the entity is shown in the menu, on the "Contents" tab and on the home page. A type missing from the tables below still works: the entity gets its own category named after the `spec.type` value.

### Kinds

| `kind` | Purpose | Where it is shown |
|---|---|---|
| `Domain` | Business area, groups systems | Top level of the menu and a panel on the home page |
| `System` | Product or platform, groups its services, APIs and resources | Inside a domain, a separate "Systems" section for systems without a domain |
| `Component` | Service, application, library, documentation | Inside a system by type; `documentation` components outside systems go to the "Documentation" section |
| `API` | Service contract | Inside a system in the "APIs" category by contract type |
| `Resource` | Storage, broker, table, topic, bucket | Inside a system in the "Resources" category: child resources under their parent, the rest by type |
| `Group` | Team or department | "Teams" section, members are nested in their group |
| `User` | Team member | Inside their group in the "Teams" section |

Entities of other kinds are also added to the catalog and shown in a category named after their kind.

### Component types (`kind: Component`)

| `spec.type` | Category |
|---|---|
| `service` | Services |
| `website` | Web applications |
| `mobile-app` | Mobile applications |
| `library` | Libraries |
| `tool` | Tools |
| `documentation` | Documentation |

### API types (`kind: API`)

| `spec.type` | What the "Contract" tab shows |
|---|---|
| `openapi` | Swagger UI with "Try it out" and the source file |
| `asyncapi` | Highlighted source file |
| `graphql` | Highlighted source file |
| `grpc` | Source file |

### Resource types (`kind: Resource`)

| `spec.type` | Purpose |
|---|---|
| `database` | Database server or cluster: PostgreSQL, ClickHouse, Aerospike |
| `database-table` | Table or group of tables |
| `database-set` | Data set inside a database, for example an Aerospike set |
| `broker` | Message broker: Kafka, RabbitMQ |
| `message-broker` | Broker topic or queue |
| `cache` | Cache: Redis, Memcached |
| `object-storage` | Object storage: S3, SeaweedFS |
| `object-storage-bucket` | Object storage bucket |

A resource that other resources refer to with `dependsOn` is a parent: the menu groups its child resources under a title taken from the parent `metadata.description`, for example "[Demo] Kafka" is shown as "Kafka".

### Group types (`kind: Group`)

| `spec.type` | Purpose |
|---|---|
| `team` | Team |
| `department` | Department |

## Creating entities

### `catdoc.yaml` fields

| Field | Purpose |
|---|---|
| `kind` | Entity kind: `Domain`, `System`, `Component`, `API`, `Resource`, `Group`, `User` |
| `metadata.name` | Name, unique within the system and kind |
| `metadata.title` | Display name. `name` is shown when it is missing |
| `metadata.description` | Short description for the menu, cards and search |
| `metadata.links` | External links: a list of `url` and `title` |
| `spec.type` | Type within the kind, see [Kinds and types of entities](#kinds-and-types-of-entities). Menu categories are built from it |
| `spec.owner` | Owner: a group or a user |
| `spec.system`, `spec.domain` | Explicit system or domain. Optional when the file lives in the system or domain directory |
| `spec.dependsOn`, `spec.providesApis`, `spec.consumesApis` | Relations, see [Relations between entities](#relations-between-entities) |
| `spec.definition.$text` | API contract: a file path relative to `catdoc.yaml` or a URL |
| `catdoc.docs_dir` | Directory with `mkdocs.yml` relative to `catdoc.yaml`. Without it the entity has no "Documentation" tab |

### Domain and system

```yaml
# documentation/demo-domain/catdoc.yaml
kind: Domain
metadata:
  name: demo-domain
  description: "Demo domain"
spec:
  owner: user:alex
```

```yaml
# documentation/demo-domain/demo-system/catdoc.yaml
kind: System
metadata:
  name: demo-system
  description: "Demo system"
catdoc:
  docs_dir: .
spec:
  owner: user:alex
  domain: demo-domain
```

### Component

```yaml
# documentation/demo-domain/demo-system/catalog-api/catdoc.yaml
kind: Component
metadata:
  name: catalog-api
  description: "[Demo] Catalog API"
spec:
  type: service
  owner: user:alex
  system: demo-system
  providesApis:
    - catalog-api
  dependsOn:
    - resource:app.activity_logs
    - resource:activity_events
catdoc:
  docs_dir: .
```

### API

```yaml
# documentation/demo-domain/demo-system/shared/api/catdoc.yaml
kind: API
metadata:
  name: catalog-api
  description: Demo Catalog API
spec:
  type: openapi
  owner: user:alex
  system: demo-system
  definition:
    $text: https://api.example.com/catalog/swagger.json
```

A component and an API may share a name: names are unique within a kind.

### Resources: parent and children

A parent resource describes a technology, child resources refer to it with `dependsOn`. The menu groups child resources under their parent, for example "PostgreSQL" and "Kafka".

```yaml
# documentation/demo-domain/demo-system/shared/resources/kafka/catdoc.yaml
kind: Resource
metadata:
  name: kafka
  description: "[Demo] Kafka"
spec:
  type: broker
  system: demo-system
---
kind: Resource
metadata:
  name: activity_events
  description: "Kafka topic"
spec:
  type: message-broker
  system: demo-system
  dependsOn:
    - resource:kafka
```

A PostgreSQL table with its own documentation:

```yaml
kind: Resource
metadata:
  name: app.activity_logs
  description: "Activity log tables"
catdoc:
  docs_dir: ./app.activity_logs
spec:
  type: database-table
  system: demo-system
  dependsOn:
    - resource:postgres
```

### Entities outside systems

```yaml
# documentation/sample-guide/catdoc.yaml
kind: Component
metadata:
  name: sample-guide
  description: "Additional wiki docs"
catdoc:
  docs_dir: .
spec:
  type: documentation
  owner: user:alex
```

Groups and users are described the same way, `spec.memberOf` of a user links it to a group.

## Relations between entities

Relations are set in `spec` and shown as a graph on the "Relations" tab. Cat Doc builds the inverse relations ("used by", "contains") automatically.

| Field | Relation | Default kind |
|---|---|---|
| `dependsOn` | depends on | any |
| `providesApis` | provides API | `api` |
| `consumesApis` | consumes API | `api` |
| `owner` | owner | `group` |
| `memberOf` | group member | `group` |
| `system`, `domain` | part of a system or domain | `system`, `domain` |

How to write a reference:

- **Same system - short name:** `resource:kafka`, `component:inventory-api`, `api:catalog-api`. Cat Doc first looks for the entity in the system of the entity that contains the reference.
- **Another system - with the system name:** `api:archive-system/directory-api`.
- **Entities outside systems - by name:** `user:alex`, `group:architecture-team`.
- **The kind can be omitted** when it equals the default kind from the table: `catalog-api` is enough in `providesApis`.

`hasPart` relations form the "Contents" tab: the systems of a domain, the services, APIs and resources of a system, the members of a group.

### Component structure

Shared APIs and resources physically live in the system `shared/` directory, but the menu and the component "Contents" tab show them inside the component they are related to:

- **Resources** - from the component `dependsOn`. Every technology (a resource without a parent: PostgreSQL, Kafka, Redis, Aerospike) is shown as its own node titled by the technology, and the node opens that resource. Tables, topics and sets always sit inside the node of their technology, even when there is only one. A technology without child resources is shown as a node without children.
- **APIs** - from the component `providesApis`, shown directly under the component.

A shared resource used by several components is shown under each of them. No separate ownership field is needed: the component `dependsOn` relation is enough. In the system "Resources" section the resource stays where it is registered.

## Entity documentation

Documentation is connected with `catdoc.docs_dir`. The directory must contain `mkdocs.yml`:

```yaml
site_name: catalog-api
docs_dir: docs
nav:
  - Common: index.md
  - Catalog API overview: catalog-api-overview.md
  - SDK:
      - Overview: sdk/index.md
      - Methods: sdk/methods.md
```

- `nav` sets the order and titles of documents in the menu. Without `nav` Cat Doc builds the menu from the files in `docs_dir`.
- Cat Doc does not run MkDocs and needs none of its plugins, but the format stays compatible: the documentation can still be built with `mkdocs build`.
- Markdown supports GFM: tables, task lists, strikethrough, autolinks. HTML inside Markdown works too.
- Specify a language for code blocks: ` ```yaml `, ` ```go `, ` ```sql `. The language is shown above the block, code is highlighted and the block has a "Copy" button.
- Images use relative paths (`![Diagram](images/flow.png)`). A click opens the image in a viewer with zoom and panning.

### Diagrams

Diagrams are stored in separate files and included with a `kroki-{type}` block and `{% include %}`:

````markdown
```kroki-d2
{% include "catalog-overview.d2" %}
```
````

- The `{% include %}` path is relative to `docs_dir` from `mkdocs.yml`. Paths starting with `./` or `../` are relative to the Markdown file.
- The type after `kroki-` is passed to Kroki: `d2`, `plantuml` (or `puml`), `mermaid` and other Kroki types. In this repository new diagrams are created in D2 only.
- The diagram source reaches Kroki unchanged, so blank lines and indentation inside D2 are safe. When Kroki returns an error, the page shows its text, a "Retry" button and the diagram source.

## Links in documentation

### Link to a document of another entity

Use the Cat Doc page address:

| Target | Address |
|---|---|
| Domain | `/catalog/{domain}` |
| System | `/catalog/{domain}/{system}` |
| System document | `/catalog/{domain}/{system}/docs/{page}` |
| Document of a system entity | `/catalog/{domain}/{system}/{kind}/{name}/docs/{page}` |
| Document of an entity outside systems | `/catalog/{kind}/{name}/docs/{page}` |
| API contract | `/catalog/{domain}/{system}/api/{name}/definition` |
| Contents and relations | `.../contents`, `.../relations` |

- `{kind}` is the lowercase kind: `component`, `api`, `resource`, `group`, `user`.
- `{page}` is the Markdown file path relative to `docs_dir` without `.md`. For `index.md` the page is omitted: `.../docs/`. For `sdk/index.md` use `.../docs/sdk/`.

Examples:

```markdown
[Catalog API overview](/catalog/demo-domain/demo-system/component/catalog-api/docs/catalog-api-overview/)
[Activity log table](/catalog/demo-domain/demo-system/resource/app.activity_logs/docs/)
[JSONb index](/catalog/component/sample-guide/docs/additional-info/jsonb-index/)
[Directory API contract](/catalog/demo-domain/archive-system/api/directory-api/definition)
```

### Link inside the documentation of the same entity

Use a relative path to the Markdown file, as in MkDocs:

```markdown
[SDK methods](sdk/methods.md)
[API overview](catalog-api-overview.md)
```

### Anchors

Append a heading `#anchor` to an address. An anchor is built from the letters and digits of a heading in any language, in lowercase: spaces, `-` and `_` become `-`, other characters are dropped, and repeated headings get the `-1`, `-2` suffixes. For example, the heading "Payment statuses" gets the `#payment-statuses` anchor. Copy the link with the `#` icon that appears when hovering a heading.

### Legacy addresses

Links in the legacy formats `/projects/...`, `/entities/{kind}/default/{name}/...` and the Backstage addresses `/catalog/default/{kind}/{name}/...` and `/docs/default/{kind}/{name}/...` still open: Cat Doc redirects them to the new addresses. Use only the `/catalog/...` format in new documents.

## Document history

Document history comes from the git repository that contains `documentation/`.

- **Last change.** The document shows the date and author of the last commit that changed the document or the files it includes (for example, D2 diagrams from `{% include %}`). When a file has changes that are not committed, an "Uncommitted changes" mark is shown.
- **History.** The "History" button opens the list of document versions: date, author, message and commit hash.
- **Viewing a version.** Any version can be opened: the page is rendered from the files of that commit, the address gets `?rev={hash}`, and the link to the version can be shared. The banner above the document returns to the current version.
- **What changed.** For every version the "What changed" button shows the changes made by that commit, as `git show`.
- **Comparison.** A version can be compared with the current state, or two selected versions can be compared with each other. The Markdown source and included files are compared as in `git diff`: added lines in green, removed lines in red, unified or side by side.

Requirements:

- The `.git` directory must be next to the documentation and `git` must be installed. `Dockerfile` puts `.git` into the image and installs `git`, so history also works in the container.
- The image must be built from a full clone. With a shallow clone (`git clone --depth`, `GIT_DEPTH` in GitLab CI) the image gets a truncated history and older versions are missing.
- Without git the documentation works as usual, just without history.

## API contracts

- `spec.definition.$text` points to a contract file relative to `catdoc.yaml` or to a URL. The backend downloads external contracts itself, so the browser is not blocked by CORS.
- For `type: openapi` the "Contract" tab shows Swagger UI with "Try it out" and a "Source file" switch. "Try it out" requests are sent by the browser directly to the server from the contract `servers`, and that server has to allow CORS.
- For `asyncapi`, `graphql` and other types the source file is shown with highlighting and a copy button.

## User interface

- **Left menu** - catalog tree: domains with their systems, categories inside systems (services, APIs by contract type, resources by parent) and entities, then the "Documentation" and "Teams" sections. A service expands to show its structure: APIs and used resources. The filter above the tree searches the whole catalog.
- **Home page** - catalog summary and a responsive grid of panels: domains with systems, shared documentation and teams.
- **Entity page** - properties (type, owner, system, domain, links; owner, system and domain are clickable) and tabs. Documentation uses three columns: document list, article and the "On this page" outline. On narrow screens the columns stack into one.
- **Entity tabs** - "Documentation", "Contents", "Contract" and "Relations". The document list can be collapsed.
- **Search** (`Ctrl+K`, `⌘K` or `/`) - over entity names, titles, sections and document text. Every word of the query must occur in a result. Search within the current system or the whole catalog. A result opens directly at the matching section.
- **Relations graph** - interactive, with relation type filters and depth. Clicking a node opens the entity.
- **Header** - search, font size, light, dark or system theme, interface language and the "About" dialog. Theme, font size and language are stored in the browser.
- **Interface language** - English (default), Russian and Ukrainian. The Cat Doc interface is translated, documents are shown in the language they are written in.

## Configuration

`config.yaml`:

```yaml
documentation: ./documentation
backend_port: 8088
frontend_port: 5177
kroki_url: http://localhost:8800
```

The `CATDOC_CONFIG`, `CATDOC_DOCUMENTATION_DIR`, `CATDOC_ADDRESS` and `KROKI_URL` environment variables override the matching settings. Vite reads `frontend_port` and `backend_port` from `config.yaml`, and `CATDOC_FRONTEND_PORT` and `CATDOC_BACKEND_PORT` override the ports.

## Addresses and attachments

One backend controller (`backend/internal/router`) handles every request. It parses the address and looks it up in the address table. The table is built from data, not from a list in code:

- **API** - methods registered by backend modules;
- **catalog** - addresses of entities and their tabs from `catdoc.yaml`;
- **documentation** - pages from the `docs_dir` of each entity and the files these pages link to;
- **interface build** - files from `frontend/dist`.

Addresses that are not in the table get 404. A file is never looked up on disk by the request path.

Attachments of a document (images, presentations, diagram sources, PDF) are available under the documentation address of the entity:

```text
/catalog/{domain}/{system}/{kind}/{name}/docs/{file path inside docs_dir}
```

- A file is available only when a documentation page of that entity links to it (`![...](...)`, `[...](...)`, `<img src>` or `<a href>`) and it lies inside `docs_dir`.
- `.md`, `.markdown`, `.yaml`, `.yml`, `.env`, `.toml`, `.ini`, `.conf`, `.cfg`, `.properties` files, diagram sources (`.d2`, `.puml`, `.plantuml`, `.pu`, `.iuml`, `.mmd`, `.mermaid`, `.dot`, `.gv`: pages show them as SVG) and hidden files and folders are never given out. Images are always given out. Links to such files are shown struck through and do not open.
- A page address, also one ending with `.md`, opens the Cat Doc page, not the Markdown source.
- An address with a trailing `/` is redirected (301) to the address without it.

## HTTP API

- `GET /api/catalog` - entities with domain, system, catalog path and relations, and `problems`: catalog files that could not be read. The answer has an `ETag`; without changes the backend answers 304.
- `GET /api/docs/tree?entity={ref}` - documentation navigation of an entity.
- `GET /api/page/{path}` - rendered Markdown page with expanded `include`s, date and author of the last change. With `?rev={hash}` it returns the page version from that commit.
- `GET /api/history?path={path}` - document versions: commits that changed the document or its included files.
- `GET /api/diff?path={path}&commit={hash}` - the changes one commit made to the document and its included files, as `git show`.
- `GET /api/diff?path={path}&from={hash}&to={hash}` - comparison of two versions in `git diff` format. Without `to` the version is compared with the current state.
- `GET /api/definition?entity={ref}` - API contract source; the backend downloads external contracts.
- `GET /api/search?q={query}&system={system}` - search over entities and documents. With `system` the results are limited to that system and to entities outside systems, and the result limit is applied after this filter. The index is kept in memory and rebuilt when files change.
- `GET /api/route?path={path}` - the kind of an address in the table: `api`, `app`, `asset`, `attachment` or `none`. The Vite development server uses it to pass attachments to the backend.
- `POST /api/diagram/{type}` - sends diagram source to Kroki and returns SVG.

`{ref}` is the entity identifier from `/api/catalog`: `component:demo-system/catalog-api` for a system entity, `system:demo-system` or `component:sample-guide` for entities outside systems.
