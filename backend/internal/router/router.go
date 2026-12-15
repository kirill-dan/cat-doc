// Package router is the single controller of Cat Doc. Every request goes through Router: it
// parses the address, finds it in the route table and calls the matching handler. The route
// table is built from data, not written in code: API modules register their methods, the
// catalog gives entity and documentation addresses, documentation pages give the attachments
// they link to, and the frontend build gives its files. Addresses that are not in the table get
// 404; no file is ever looked up on disk by the request path.
package router

import (
	"log"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"cat-doc/backend/internal/catalog"
	"cat-doc/backend/internal/search"
)

// Snapshot is one consistent state of the catalog, the search index and the route table. A new
// snapshot replaces the old one in a single atomic swap after the documentation changes.
type Snapshot struct {
	Catalog *catalog.Catalog
	// Problems lists catalog and documentation files that were skipped.
	Problems []catalog.Problem
	Search   *search.Index
	// Generation grows with every rebuild; it is used as the ETag of the catalog.
	Generation uint64
	table      *node
	appPage    []byte
}

// Options configures the controller.
type Options struct {
	// Root is the absolute documentation directory, with symlinks resolved.
	Root string
	// DistDir is the frontend build directory. Empty disables the web application.
	DistDir string
}

type apiRoute struct {
	method  string
	pattern string
	handler HandlerFunc
}

// Router is the controller that handles every request.
type Router struct {
	root       string
	distDir    string
	api        []apiRoute
	current    atomic.Pointer[Snapshot]
	reloadMu   sync.Mutex
	generation uint64
}

// New creates a controller. Register API methods with Handle and call Reload before serving.
func New(options Options) *Router {
	return &Router{root: options.Root, distDir: options.DistDir}
}

// Handle registers an API method. The pattern is a path whose last segment may be "*", which
// matches the rest of the address: "/api/page/*". Methods must be registered before Reload.
func (rt *Router) Handle(method, pattern string, handler HandlerFunc) {
	rt.api = append(rt.api, apiRoute{method: method, pattern: pattern, handler: handler})
}

// Reload rebuilds the catalog, the search index and the route table and swaps them in at once.
// Requests that are running keep the snapshot they started with.
func (rt *Router) Reload() *Snapshot {
	rt.reloadMu.Lock()
	defer rt.reloadMu.Unlock()
	started := time.Now()
	snapshot := rt.build()
	rt.generation++
	snapshot.Generation = rt.generation
	rt.current.Store(snapshot)
	log.Printf("catalog loaded: %d entities, %d problems, %s", len(snapshot.Catalog.Entities), len(snapshot.Problems), time.Since(started).Round(time.Millisecond))
	for _, problem := range snapshot.Problems {
		log.Printf("catalog problem: %s: %s", problem.Path, problem.Message)
	}
	return snapshot
}

// Current returns the snapshot in use.
func (rt *Router) Current() *Snapshot {
	return rt.current.Load()
}

// Resolve tells what an address is: "api", "app", "asset", "attachment" or "none". The Vite
// development server uses it to pass attachment downloads to the backend.
func (rt *Router) Resolve(address string) string {
	clean := path.Clean("/" + address)
	if found := rt.find(rt.Current(), splitPath(clean)); found != nil {
		return found.kind.String()
	}
	return "none"
}

// ServeHTTP is the single entry point for every request.
func (rt *Router) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	snapshot := rt.Current()
	requested := r.URL.Path
	if requested == "" {
		requested = "/"
	}
	if !strings.HasPrefix(requested, "/") {
		http.NotFound(w, r)
		return
	}
	clean := path.Clean(requested)
	if clean != requested {
		// Trailing slashes, double slashes and dot segments are redirected to the clean address.
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			target := url.URL{Path: clean, RawQuery: r.URL.RawQuery}
			http.Redirect(w, r, target.String(), http.StatusMovedPermanently)
			return
		}
		http.NotFound(w, r)
		return
	}
	found := rt.find(snapshot, splitPath(clean))
	if found == nil {
		rt.notFound(w, r, snapshot)
		return
	}
	switch found.kind {
	case KindAPI:
		handler, ok := found.handlers[r.Method]
		if !ok {
			w.Header().Set("Allow", allowedMethods(found.handlers))
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		handler(w, r, snapshot)
	case KindApp:
		if !readOnly(r) {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		rt.serveApp(w, r, snapshot, http.StatusOK)
	case KindAsset:
		if !readOnly(r) {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		serveAsset(w, r, found.file)
	case KindAttachment:
		if !readOnly(r) {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		serveAttachment(w, r, found)
	default:
		rt.notFound(w, r, snapshot)
	}
}

// find looks an address up in the route table. Catalog addresses may also name a page by its
// file, "guide.md" or "guide/index.md", as the web application accepts; those are tried as the
// page slug when the exact address is not in the table.
func (rt *Router) find(snapshot *Snapshot, segments []string) *route {
	if snapshot == nil {
		return nil
	}
	if found := snapshot.table.lookup(segments); found != nil {
		return found
	}
	if len(segments) < 2 || segments[0] != "catalog" {
		return nil
	}
	normalized := splitPath(PageSlug(strings.Join(segments, "/")))
	if len(normalized) == len(segments) && strings.Join(normalized, "/") == strings.Join(segments, "/") {
		return nil
	}
	if found := snapshot.table.lookup(normalized); found != nil && found.kind == KindApp {
		return found
	}
	return nil
}

// notFound answers an unknown address. A browser that opens a page gets the web application
// with status 404, which shows its own "page not found" screen; other requests get plain 404.
func (rt *Router) notFound(w http.ResponseWriter, r *http.Request, snapshot *Snapshot) {
	if readOnly(r) && !strings.HasPrefix(r.URL.Path, "/api/") && strings.Contains(r.Header.Get("Accept"), "text/html") && snapshot != nil && snapshot.appPage != nil {
		rt.serveApp(w, r, snapshot, http.StatusNotFound)
		return
	}
	http.NotFound(w, r)
}

// serveApp writes the web application page.
func (rt *Router) serveApp(w http.ResponseWriter, r *http.Request, snapshot *Snapshot, status int) {
	if snapshot.appPage == nil {
		http.Error(w, "the frontend is not built: run npm run build in frontend", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		_, _ = w.Write(snapshot.appPage)
	}
}

// serveAsset writes a file of the frontend build. Files in assets/ have content hashes in their
// names and are cached for a year; other files are checked on every request.
func serveAsset(w http.ResponseWriter, r *http.Request, file string) {
	if strings.Contains(filepath.ToSlash(file), "/assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	serveContent(w, r, file, "")
}

// serveAttachment writes a file a documentation page links to. The file is checked again when
// it is served: it must still be allowed and must stay inside the documentation folder of its
// entity after symlinks are resolved.
func serveAttachment(w http.ResponseWriter, r *http.Request, target *route) {
	resolved, err := filepath.EvalSymlinks(target.file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	relative, err := filepath.Rel(target.base, resolved)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) || !Downloadable(relative) {
		http.NotFound(w, r)
		return
	}
	name := filepath.Base(resolved)
	contentType := contentTypeOf(name)
	disposition := "attachment"
	if strings.HasPrefix(contentType, "image/") || contentType == "application/pdf" {
		disposition = "inline"
	}
	w.Header().Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": name}))
	if strings.HasPrefix(contentType, "image/svg") {
		// An SVG opened on its own must not run scripts in the Cat Doc origin.
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
	}
	w.Header().Set("Cache-Control", "no-cache")
	serveContent(w, r, resolved, contentType)
}

// serveContent writes a regular file with range and conditional request support.
func serveContent(w http.ResponseWriter, r *http.Request, file, contentType string) {
	handle, err := os.Open(file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer handle.Close()
	info, err := handle.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	if contentType == "" {
		contentType = contentTypeOf(info.Name())
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, info.Name(), info.ModTime(), handle)
}

// contentTypeOf returns the MIME type of a file by its extension.
func contentTypeOf(name string) string {
	if contentType := mime.TypeByExtension(strings.ToLower(filepath.Ext(name))); contentType != "" {
		return contentType
	}
	return "application/octet-stream"
}

// readOnly reports whether the request only reads.
func readOnly(r *http.Request) bool {
	return r.Method == http.MethodGet || r.Method == http.MethodHead
}

// allowedMethods lists the methods of an API route for the Allow header.
func allowedMethods(handlers map[string]HandlerFunc) string {
	methods := make([]string, 0, len(handlers))
	for method := range handlers {
		methods = append(methods, method)
	}
	return strings.Join(methods, ", ")
}
