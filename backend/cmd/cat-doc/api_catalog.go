package main

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"cat-doc/backend/internal/catalog"
	"cat-doc/backend/internal/docs"
	"cat-doc/backend/internal/router"
)

type catalogResponse struct {
	Entities []catalog.Entity  `json:"entities"`
	Problems []catalog.Problem `json:"problems"`
}

// startedAt makes catalog ETags differ between server runs, because snapshot generations
// start from 1 again after a restart.
var startedAt = time.Now().UnixNano()

// registerCatalogAPI registers the catalog methods: version, catalog, documentation tree,
// search, API contract and address resolution.
func registerCatalogAPI(rt *router.Router, root string) {
	rt.Handle(http.MethodGet, "/api/version", func(w http.ResponseWriter, r *http.Request, _ *router.Snapshot) {
		writeJSON(w, map[string]string{"version": appVersion})
	})
	rt.Handle(http.MethodGet, "/api/catalog", func(w http.ResponseWriter, r *http.Request, snapshot *router.Snapshot) {
		tag := fmt.Sprintf(`"catalog-%d-%d"`, startedAt, snapshot.Generation)
		w.Header().Set("ETag", tag)
		w.Header().Set("Cache-Control", "no-cache")
		if r.Header.Get("If-None-Match") == tag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		problems := snapshot.Problems
		if problems == nil {
			problems = []catalog.Problem{}
		}
		writeJSON(w, catalogResponse{Entities: snapshot.Catalog.Entities, Problems: problems})
	})
	rt.Handle(http.MethodGet, "/api/docs/tree", func(w http.ResponseWriter, r *http.Request, snapshot *router.Snapshot) {
		entity, ok := snapshot.Catalog.Find(r.URL.Query().Get("entity"))
		if !ok {
			http.Error(w, "entity not found", http.StatusNotFound)
			return
		}
		site, err := docs.SiteForEntity(root, entity)
		if err != nil {
			http.Error(w, "documentation site not found", http.StatusNotFound)
			return
		}
		writeJSON(w, site)
	})
	rt.Handle(http.MethodGet, "/api/search", func(w http.ResponseWriter, r *http.Request, snapshot *router.Snapshot) {
		query := r.URL.Query()
		results, err := snapshot.Search.Search(r.Context(), query.Get("q"), query.Get("system"))
		if err != nil {
			if r.Context().Err() != nil {
				return
			}
			http.Error(w, "could not search documentation files", http.StatusInternalServerError)
			return
		}
		writeJSON(w, results)
	})
	rt.Handle(http.MethodGet, "/api/definition", func(w http.ResponseWriter, r *http.Request, snapshot *router.Snapshot) {
		entity, ok := snapshot.Catalog.Find(r.URL.Query().Get("entity"))
		if !ok || entity.Kind != "API" {
			http.Error(w, "API definition not found", http.StatusNotFound)
			return
		}
		definition, _ := entity.Spec["definition"].(map[string]any)
		relative, _ := definition["$text"].(string)
		if strings.HasPrefix(relative, "http://") || strings.HasPrefix(relative, "https://") {
			proxyDefinition(w, r, relative)
			return
		}
		if relative == "" || filepath.IsAbs(relative) {
			http.Error(w, "API definition source is invalid", http.StatusNotFound)
			return
		}
		source := filepath.Join(filepath.Dir(filepath.FromSlash(entity.SourcePath)), filepath.FromSlash(relative))
		fullPath, err := safeDocumentationPath(root, source)
		if err != nil {
			http.Error(w, "API definition source not found", http.StatusNotFound)
			return
		}
		content, err := os.ReadFile(fullPath)
		if err != nil {
			http.Error(w, "API definition source not found", http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write(content)
	})
	rt.Handle(http.MethodGet, "/api/route", func(w http.ResponseWriter, r *http.Request, _ *router.Snapshot) {
		writeJSON(w, map[string]string{"kind": rt.Resolve(r.URL.Query().Get("path"))})
	})
}
