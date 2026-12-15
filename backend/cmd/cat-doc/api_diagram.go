package main

import (
	"net/http"
	"regexp"
	"strings"

	"cat-doc/backend/internal/router"
)

var diagramTypePattern = regexp.MustCompile(`^[a-z0-9-]+$`)

// registerDiagramAPI registers the method that renders diagrams through Kroki.
func registerDiagramAPI(rt *router.Router, krokiURL string) {
	rt.Handle(http.MethodPost, "/api/diagram/*", func(w http.ResponseWriter, r *http.Request, _ *router.Snapshot) {
		diagramType := strings.TrimPrefix(r.URL.Path, "/api/diagram/")
		if !diagramTypePattern.MatchString(diagramType) {
			http.Error(w, "invalid diagram type", http.StatusBadRequest)
			return
		}
		proxyDiagram(w, r, krokiURL, diagramType)
	})
}
