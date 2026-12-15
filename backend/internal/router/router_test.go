package router

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// fixture builds a documentation root with one component and a frontend build.
func fixture(t *testing.T) (root, dist string) {
	t.Helper()
	base := t.TempDir()
	root = filepath.Join(base, "documentation")
	dist = filepath.Join(base, "dist")
	write(t, root, "demo/catdoc.yaml", "kind: Domain\nmetadata:\n  name: demo\n")
	write(t, root, "demo/shop/catdoc.yaml", "kind: System\nmetadata:\n  name: shop\nspec:\n  domain: demo\n")
	write(t, root, "demo/shop/orders/catdoc.yaml", "kind: Component\nmetadata:\n  name: orders\ncatdoc:\n  docs_dir: .\n")
	write(t, root, "demo/shop/orders/mkdocs.yml", "site_name: orders\ndocs_dir: docs\nnav:\n  - Home: index.md\n  - Guide: guide/index.md\n")
	write(t, root, "demo/shop/orders/docs/index.md", strings.Join([]string{
		"# Orders",
		"![Scheme](images/scheme.png)",
		"[Deck](files/deck.pptx) [Settings](files/settings.yaml) [Env](files/app.env)",
		"[Hidden](.private/notes.pdf) [Outside](../catdoc.yaml) [Guide](guide/index.md)",
		"[D2](diagrams/flow.d2) [PlantUML](diagrams/flow.puml) [Drawio](diagrams/flow.drawio)",
		`<img src="images/raw.svg">`,
		"```text",
		`<img src="images/in-code.png">`,
		"```",
	}, "\n"))
	write(t, root, "demo/shop/orders/docs/guide/index.md", "# Guide\n")
	write(t, root, "demo/shop/orders/docs/images/scheme.png", "png")
	write(t, root, "demo/shop/orders/docs/images/raw.svg", "<svg/>")
	write(t, root, "demo/shop/orders/docs/images/in-code.png", "png")
	write(t, root, "demo/shop/orders/docs/images/unused.png", "png")
	write(t, root, "demo/shop/orders/docs/files/deck.pptx", "pptx")
	write(t, root, "demo/shop/orders/docs/files/settings.yaml", "secret: 1")
	write(t, root, "demo/shop/orders/docs/files/app.env", "TOKEN=1")
	write(t, root, "demo/shop/orders/docs/.private/notes.pdf", "pdf")
	write(t, root, "demo/shop/orders/docs/diagrams/flow.d2", "a -> b")
	write(t, root, "demo/shop/orders/docs/diagrams/flow.puml", "@startuml\n@enduml")
	write(t, root, "demo/shop/orders/docs/diagrams/flow.drawio", "<mxfile/>")
	write(t, dist, "index.html", "<html>app</html>")
	write(t, dist, "assets/app.js", "console.log(1)")
	write(t, dist, "favicon.svg", "<svg/>")
	write(t, dist, ".vite/manifest.json", "{}")
	return root, dist
}

// write creates a file with its folders.
func write(t *testing.T, root, relative, content string) {
	t.Helper()
	full := filepath.Join(root, filepath.FromSlash(relative))
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

// newController creates a loaded controller with one API method.
func newController(t *testing.T, root, dist string) *Router {
	t.Helper()
	controller := New(Options{Root: root, DistDir: dist})
	controller.Handle(http.MethodGet, "/api/ping", func(w http.ResponseWriter, r *http.Request, snapshot *Snapshot) {
		_, _ = w.Write([]byte("pong " + snapshot.Catalog.Entities[0].Metadata.Name))
	})
	controller.Handle(http.MethodGet, "/api/page/*", func(w http.ResponseWriter, r *http.Request, _ *Snapshot) {
		_, _ = w.Write([]byte(strings.TrimPrefix(r.URL.Path, "/api/page/")))
	})
	controller.Reload()
	return controller
}

// request sends a request to the controller.
func request(controller *Router, method, target string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, target, nil)
	for key, value := range headers {
		req.Header.Set(key, value)
	}
	recorder := httptest.NewRecorder()
	controller.ServeHTTP(recorder, req)
	return recorder
}

func TestAttachmentsLinkedFromPagesAreServed(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	cases := map[string]string{
		"/catalog/demo/shop/component/orders/docs/images/scheme.png":    "inline",
		"/catalog/demo/shop/component/orders/docs/images/raw.svg":       "inline",
		"/catalog/demo/shop/component/orders/docs/files/deck.pptx":      "attachment",
		"/catalog/demo/shop/component/orders/docs/diagrams/flow.drawio": "attachment",
	}
	for target, disposition := range cases {
		response := request(controller, http.MethodGet, target, nil)
		if response.Code != http.StatusOK {
			t.Errorf("%s: status %d, want 200", target, response.Code)
			continue
		}
		if got := response.Header().Get("Content-Disposition"); !strings.HasPrefix(got, disposition) {
			t.Errorf("%s: Content-Disposition %q, want %s", target, got, disposition)
		}
		if response.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s: nosniff header is missing", target)
		}
	}
	if csp := request(controller, http.MethodGet, "/catalog/demo/shop/component/orders/docs/images/raw.svg", nil).Header().Get("Content-Security-Policy"); !strings.Contains(csp, "sandbox") {
		t.Errorf("SVG Content-Security-Policy = %q, want sandbox", csp)
	}
}

func TestFilesThatMustNotBeDownloadedAreRejected(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	targets := []string{
		"/catalog/demo/shop/component/orders/docs/files/settings.yaml",
		"/catalog/demo/shop/component/orders/docs/files/app.env",
		"/catalog/demo/shop/component/orders/docs/.private/notes.pdf",
		"/catalog/demo/shop/component/orders/docs/diagrams/flow.d2",
		"/catalog/demo/shop/component/orders/docs/diagrams/flow.puml",
		"/catalog/demo/shop/component/orders/docs/images/unused.png",
		"/catalog/demo/shop/component/orders/docs/images/in-code.png",
		"/catalog/demo/shop/component/orders/catdoc.yaml",
		"/api/file/demo/shop/orders/catdoc.yaml",
		"/api/tree",
		"/demo/shop/orders/docs/images/scheme.png",
		"/.vite/manifest.json",
	}
	for _, target := range targets {
		response := request(controller, http.MethodGet, target, map[string]string{"Accept": "*/*"})
		if response.Code == http.StatusOK {
			t.Errorf("%s: status 200, want the file to be unavailable", target)
		}
		if body := response.Body.String(); strings.Contains(body, "secret") || strings.Contains(body, "TOKEN") || strings.Contains(body, "kind:") {
			t.Errorf("%s: response leaks file content: %q", target, body)
		}
	}
}

func TestAttachmentSymlinkOutsideDocumentationIsRejected(t *testing.T) {
	root, dist := fixture(t)
	outside := filepath.Join(filepath.Dir(root), "outside.pptx")
	write(t, filepath.Dir(root), "outside.pptx", "secret")
	link := filepath.Join(root, "demo/shop/orders/docs/files/linked.pptx")
	if err := os.Symlink(outside, link); err != nil {
		t.Skipf("symlinks are unavailable: %v", err)
	}
	write(t, root, "demo/shop/orders/docs/guide/index.md", "# Guide\n[Linked](../files/linked.pptx)\n")
	controller := newController(t, root, dist)
	response := request(controller, http.MethodGet, "/catalog/demo/shop/component/orders/docs/files/linked.pptx", nil)
	if response.Code != http.StatusNotFound {
		t.Errorf("symlink outside documentation: status %d, want 404", response.Code)
	}
}

func TestApplicationAddressesAndNotFound(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	html := map[string]string{"Accept": "text/html"}
	for _, target := range []string{
		"/",
		"/catalog/demo",
		"/catalog/demo/shop",
		"/catalog/demo/shop/component/orders",
		"/catalog/demo/shop/component/orders/relations",
		"/catalog/demo/shop/component/orders/docs",
		"/catalog/demo/shop/component/orders/docs/guide",
		"/catalog/demo/shop/component/orders/docs/guide/index.md",
		"/catalog/DEMO/shop/component/Orders/docs/guide",
	} {
		response := request(controller, http.MethodGet, target, html)
		if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), "app") {
			t.Errorf("%s: status %d, want the application page", target, response.Code)
		}
	}
	if source := request(controller, http.MethodGet, "/catalog/demo/shop/component/orders/docs/index.md", nil); strings.Contains(source.Body.String(), "# Orders") {
		t.Error("a page address returned the Markdown source")
	}
	missing := request(controller, http.MethodGet, "/catalog/demo/shop/component/missing", html)
	if missing.Code != http.StatusNotFound || !strings.Contains(missing.Body.String(), "app") {
		t.Errorf("unknown page: status %d body %q, want 404 with the application page", missing.Code, missing.Body.String())
	}
	if plain := request(controller, http.MethodGet, "/catalog/demo/shop/component/missing", nil); plain.Code != http.StatusNotFound || strings.Contains(plain.Body.String(), "app") {
		t.Errorf("unknown address without text/html: status %d, want plain 404", plain.Code)
	}
}

func TestTrailingSlashIsRedirected(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	response := request(controller, http.MethodGet, "/catalog/demo/shop/component/orders/docs/?rev=abc", nil)
	if response.Code != http.StatusMovedPermanently {
		t.Fatalf("status %d, want 301", response.Code)
	}
	if location := response.Header().Get("Location"); location != "/catalog/demo/shop/component/orders/docs?rev=abc" {
		t.Errorf("Location = %q", location)
	}
	if dots := request(controller, http.MethodGet, "/catalog/demo/../demo//shop", nil); dots.Header().Get("Location") != "/catalog/demo/shop" {
		t.Errorf("dot segments: Location = %q", dots.Header().Get("Location"))
	}
}

func TestBuildFilesAndAPI(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	asset := request(controller, http.MethodGet, "/assets/app.js", nil)
	if asset.Code != http.StatusOK || !strings.Contains(asset.Header().Get("Cache-Control"), "immutable") {
		t.Errorf("asset: status %d cache %q", asset.Code, asset.Header().Get("Cache-Control"))
	}
	if favicon := request(controller, http.MethodGet, "/favicon.svg", nil); favicon.Code != http.StatusOK {
		t.Errorf("favicon: status %d", favicon.Code)
	}
	if ping := request(controller, http.MethodGet, "/api/ping", nil); ping.Code != http.StatusOK || !strings.HasPrefix(ping.Body.String(), "pong") {
		t.Errorf("api: status %d body %q", ping.Code, ping.Body.String())
	}
	if page := request(controller, http.MethodGet, "/api/page/demo/shop/orders/docs/index.md", nil); page.Body.String() != "demo/shop/orders/docs/index.md" {
		t.Errorf("api wildcard: body %q", page.Body.String())
	}
	if post := request(controller, http.MethodPost, "/api/ping", nil); post.Code != http.StatusMethodNotAllowed {
		t.Errorf("api wrong method: status %d, want 405", post.Code)
	}
}

func TestNoCORSHeadersForOtherSites(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	preflight := request(controller, http.MethodOptions, "/api/ping", map[string]string{"Origin": "https://other.example.com", "Access-Control-Request-Method": "GET"})
	if preflight.Code < 400 || preflight.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("preflight from another site: status %d header %q", preflight.Code, preflight.Header().Get("Access-Control-Allow-Origin"))
	}
	if simple := request(controller, http.MethodGet, "/api/ping", map[string]string{"Origin": "https://other.example.com"}); simple.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("another site got Access-Control-Allow-Origin")
	}
}

func TestReloadAddsEntitiesAndReportsBrokenCatalogFiles(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	write(t, root, "demo/shop/billing/catdoc.yaml", "kind: Component\nmetadata:\n  name: billing\n")
	write(t, root, "demo/shop/broken/catdoc.yaml", "kind: [Component\n")
	snapshot := controller.Reload()
	if response := request(controller, http.MethodGet, "/catalog/demo/shop/component/billing", map[string]string{"Accept": "text/html"}); response.Code != http.StatusOK {
		t.Errorf("new entity after reload: status %d, want 200", response.Code)
	}
	if len(snapshot.Problems) != 1 || snapshot.Problems[0].Path != "demo/shop/broken/catdoc.yaml" {
		t.Errorf("problems = %v, want the broken file", snapshot.Problems)
	}
	if response := request(controller, http.MethodGet, "/catalog/demo/shop/component/orders/docs/files/deck.pptx", nil); response.Code != http.StatusOK {
		t.Errorf("other entities after a broken file: status %d, want 200", response.Code)
	}
}

func TestResolve(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	cases := map[string]string{
		"/catalog/demo/shop/component/orders/docs/files/deck.pptx":     "attachment",
		"/catalog/demo/shop/component/orders/docs/guide":               "app",
		"/catalog/demo/shop/component/orders/docs/files/settings.yaml": "none",
		"/assets/app.js": "asset",
	}
	for target, want := range cases {
		if got := controller.Resolve(target); got != want {
			t.Errorf("Resolve(%q) = %q, want %q", target, got, want)
		}
	}
}

func TestPageSlug(t *testing.T) {
	cases := map[string]string{"index.md": "", "guide.md": "guide", "guide/index.md": "guide", "a/b.MD": "a/b", "reindex.md": "reindex"}
	for page, want := range cases {
		if got := PageSlug(page); got != want {
			t.Errorf("PageSlug(%q) = %q, want %q", page, got, want)
		}
	}
}

func TestWatchReloadsAfterFilesChange(t *testing.T) {
	root, dist := fixture(t)
	controller := newController(t, root, dist)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go controller.Watch(ctx)
	time.Sleep(200 * time.Millisecond)
	write(t, root, "demo/shop/payments/catdoc.yaml", "kind: Component\nmetadata:\n  name: payments\n")
	deadline := time.Now().Add(5 * time.Second)
	for controller.Resolve("/catalog/demo/shop/component/payments") != "app" {
		if time.Now().After(deadline) {
			t.Fatal("a new entity did not appear without a restart")
		}
		time.Sleep(50 * time.Millisecond)
	}
}
