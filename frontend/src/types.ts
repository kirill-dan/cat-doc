export type Relation = { type: string; targetRef: string };

export type Entity = {
  kind: string;
  ref: string;
  /** Position in the catalog hierarchy, for example "demo-domain/demo-system/component/catalog-api". */
  path: string;
  domain?: string;
  system?: string;
  metadata: { name: string; namespace: string; title?: string; description?: string; links?: { url: string; title?: string }[] };
  spec?: Record<string, unknown>;
  docsDir?: string;
  sourcePath: string;
  relations: Relation[];
};

export type NavNode = { title: string; path?: string; children?: NavNode[] };
export type Site = { name?: string; root: string; nav: NavNode[]; config: string };
export type Commit = { hash: string; short: string; author: string; date: string; subject: string };
export type Page = { path: string; html: string; historyAvailable: boolean; lastChange?: Commit; dirty?: boolean; revision?: Commit };
export type HistoryResponse = { available: boolean; commits: Commit[]; dirty?: boolean; files?: string[] };

export type SearchResult = {
  type: 'entity' | 'document';
  title: string;
  entityRef: string;
  path?: string;
  document?: string;
  heading?: string;
  anchor?: string;
  snippet?: string;
  score: number;
};

/** A catalog file that the server skipped because it could not be read or parsed. */
export type CatalogProblem = { path: string; message: string };

export type CatalogResponse = { entities: Entity[]; problems?: CatalogProblem[] };
