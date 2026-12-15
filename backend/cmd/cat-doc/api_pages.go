package main

import (
	"net/http"
	"strings"

	"cat-doc/backend/internal/docs"
	"cat-doc/backend/internal/history"
	"cat-doc/backend/internal/router"
)

type pageResponse struct {
	Path             string          `json:"path"`
	HTML             string          `json:"html"`
	HistoryAvailable bool            `json:"historyAvailable"`
	LastChange       *history.Commit `json:"lastChange,omitempty"`
	Dirty            bool            `json:"dirty,omitempty"`
	Revision         *history.Commit `json:"revision,omitempty"`
}

type historyResponse struct {
	Available bool             `json:"available"`
	Commits   []history.Commit `json:"commits"`
	Dirty     bool             `json:"dirty,omitempty"`
	Files     []string         `json:"files,omitempty"`
}

// registerPageAPI registers the documentation page methods: rendered page, page history and
// changes between versions.
func registerPageAPI(rt *router.Router, root string, repository *history.Repository) {
	rt.Handle(http.MethodGet, "/api/page/*", func(w http.ResponseWriter, r *http.Request, _ *router.Snapshot) {
		relative := strings.TrimPrefix(r.URL.Path, "/api/page/")
		revision := r.URL.Query().Get("rev")
		response := pageResponse{HistoryAvailable: repository.Available()}
		if revision != "" {
			read, err := repository.Reader(r.Context(), revision)
			if err != nil {
				http.Error(w, "document version not found", http.StatusNotFound)
				return
			}
			commit, err := repository.Commit(r.Context(), revision)
			if err != nil {
				http.Error(w, "document version not found", http.StatusNotFound)
				return
			}
			pagePath, pageHTML, err := docs.RenderPageWith(root, relative, docs.FileReader(read))
			if err != nil {
				http.Error(w, "document version not found", http.StatusNotFound)
				return
			}
			response.Path, response.HTML, response.Revision = pagePath, pageHTML, commit
			writeJSON(w, response)
			return
		}
		pagePath, pageHTML, err := docs.RenderPage(root, relative)
		if err != nil {
			http.Error(w, "document not found", http.StatusNotFound)
			return
		}
		response.Path, response.HTML = pagePath, pageHTML
		if repository.Available() {
			if sources, err := docs.PageSources(root, relative); err == nil {
				response.LastChange, _ = repository.LastChange(r.Context(), sources)
				response.Dirty, _ = repository.Dirty(r.Context(), sources)
			}
		}
		writeJSON(w, response)
	})
	rt.Handle(http.MethodGet, "/api/history", func(w http.ResponseWriter, r *http.Request, _ *router.Snapshot) {
		if !repository.Available() {
			writeJSON(w, historyResponse{Available: false, Commits: []history.Commit{}})
			return
		}
		sources, err := docs.PageSources(root, r.URL.Query().Get("path"))
		if err != nil {
			http.Error(w, "document not found", http.StatusNotFound)
			return
		}
		commits, err := repository.Log(r.Context(), sources, 200)
		if err != nil {
			http.Error(w, "could not read document history", http.StatusInternalServerError)
			return
		}
		dirty, _ := repository.Dirty(r.Context(), sources)
		writeJSON(w, historyResponse{Available: true, Commits: commits, Dirty: dirty, Files: sources})
	})
	rt.Handle(http.MethodGet, "/api/diff", func(w http.ResponseWriter, r *http.Request, _ *router.Snapshot) {
		query := r.URL.Query()
		from, to, commit := query.Get("from"), query.Get("to"), query.Get("commit")
		if !repository.Available() {
			http.Error(w, "documentation history is unavailable", http.StatusNotFound)
			return
		}
		if commit != "" {
			if !history.ValidRevision(commit) {
				http.Error(w, "invalid revision", http.StatusBadRequest)
				return
			}
			sources, err := docs.PageSources(root, query.Get("path"))
			if err != nil {
				http.Error(w, "document not found", http.StatusNotFound)
				return
			}
			diff, err := repository.CommitDiff(r.Context(), commit, sources)
			if err != nil {
				http.Error(w, "could not read document changes", http.StatusInternalServerError)
				return
			}
			writeJSON(w, map[string]string{"diff": diff})
			return
		}
		if !history.ValidRevision(from) || (to != "" && !history.ValidRevision(to)) {
			http.Error(w, "invalid revision", http.StatusBadRequest)
			return
		}
		sources, err := docs.PageSources(root, query.Get("path"))
		if err != nil {
			http.Error(w, "document not found", http.StatusNotFound)
			return
		}
		diff, err := repository.Diff(r.Context(), from, to, sources)
		if err != nil {
			http.Error(w, "could not compare document versions", http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]string{"diff": diff})
	})
}
