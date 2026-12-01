// Package main runs the Cat Doc backend.
//
// Author: Kirill Danilevsky <k.danilevsky@gmail.com>
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"cat-doc/backend/internal/catalog"
	"cat-doc/backend/internal/docs"
	"cat-doc/backend/internal/history"
	"cat-doc/backend/internal/search"
	"gopkg.in/yaml.v3"
)

type config struct {
	Documentation string `yaml:"documentation"`
	KrokiURL      string `yaml:"kroki_url"`
	BackendPort   int    `yaml:"backend_port"`
	FrontendPort  int    `yaml:"frontend_port"`
}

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

type treeNode struct {
	Name     string     `json:"name"`
	Path     string     `json:"path"`
	Kind     string     `json:"kind"`
	Children []treeNode `json:"children,omitempty"`
}

var diagramTypePattern = regexp.MustCompile(`^[a-z0-9-]+$`)
var appVersion = "dev"

func main() {
	cfg := loadConfig()
	root, err := ensureDocumentationRoot(cfg.Documentation)
	if err != nil {
		log.Fatal(err)
	}
	catalogIndex, err := catalog.Scan(root)
	if err != nil {
		log.Fatalf("could not scan catalog: %v", err)
	}

	searchIndex := search.NewIndex(root, catalogIndex)
	repository := history.Open(root)
	if !repository.Available() {
		log.Printf("documentation history is unavailable: %s is not inside a git repository or git is not installed", root)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/version", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]string{"version": appVersion})
	})
	mux.HandleFunc("GET /api/catalog", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, catalogIndex)
	})
	mux.HandleFunc("GET /api/tree", func(w http.ResponseWriter, r *http.Request) {
		nodes, err := scanTree(root, root)
		if err != nil {
			http.Error(w, "could not scan documentation", http.StatusInternalServerError)
			return
		}
		writeJSON(w, nodes)
	})
	mux.HandleFunc("GET /api/docs/tree", func(w http.ResponseWriter, r *http.Request) {
		entity, ok := catalogIndex.Find(r.URL.Query().Get("entity"))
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
	mux.HandleFunc("GET /api/search", func(w http.ResponseWriter, r *http.Request) {
		results, err := searchIndex.Search(r.Context(), r.URL.Query().Get("q"))
		if err != nil {
			if r.Context().Err() != nil {
				return
			}
			http.Error(w, "could not search documentation files", http.StatusInternalServerError)
			return
		}
		writeJSON(w, results)
	})
	mux.HandleFunc("GET /api/page/", func(w http.ResponseWriter, r *http.Request) {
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
	mux.HandleFunc("GET /api/history", func(w http.ResponseWriter, r *http.Request) {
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
	mux.HandleFunc("GET /api/diff", func(w http.ResponseWriter, r *http.Request) {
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
	mux.HandleFunc("GET /api/definition", func(w http.ResponseWriter, r *http.Request) {
		entity, ok := catalogIndex.Find(r.URL.Query().Get("entity"))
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
	mux.HandleFunc("GET /api/file/", func(w http.ResponseWriter, r *http.Request) {
		relative := strings.TrimPrefix(r.URL.Path, "/api/file/")
		full, err := safeDocumentationPath(root, relative)
		if err != nil {
			http.Error(w, "file not found", http.StatusNotFound)
			return
		}
		http.ServeFile(w, r, full)
	})
	mux.HandleFunc("POST /api/diagram/", func(w http.ResponseWriter, r *http.Request) {
		diagramType := strings.TrimPrefix(r.URL.Path, "/api/diagram/")
		if !diagramTypePattern.MatchString(diagramType) {
			http.Error(w, "invalid diagram type", http.StatusBadRequest)
			return
		}
		proxyDiagram(w, r, cfg.KrokiURL, diagramType)
	})
	mux.Handle("/", frontendHandler("frontend/dist"))

	address := os.Getenv("CATDOC_ADDRESS")
	if address == "" {
		address = fmt.Sprintf(":%d", cfg.BackendPort)
	}
	log.Printf("Cat Doc listening on %s", address)
	log.Fatal(http.ListenAndServe(address, cors(mux)))
}

// ensureDocumentationRoot resolves the configured documentation path and creates it when missing.
//
// @param configuredPath configured documentation directory
// @returns resolved absolute documentation directory and any setup error
func ensureDocumentationRoot(configuredPath string) (string, error) {
	root, err := filepath.Abs(configuredPath)
	if err != nil {
		return "", fmt.Errorf("resolve documentation directory %q: %w", configuredPath, err)
	}
	if err := os.MkdirAll(root, 0o755); err != nil {
		return "", fmt.Errorf("create documentation directory %q: %w", root, err)
	}
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return "", fmt.Errorf("resolve documentation directory symlinks %q: %w", root, err)
	}
	return root, nil
}

func frontendHandler(distDir string) http.Handler {
	staticFiles := http.FileServer(http.Dir(distDir))
	distFS := os.DirFS(distDir)
	indexPath := filepath.Join(distDir, "index.html")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		relative := strings.TrimPrefix(r.URL.Path, "/")
		if relative == "" {
			http.ServeFile(w, r, indexPath)
			return
		}
		if !fs.ValidPath(relative) {
			http.NotFound(w, r)
			return
		}
		if _, err := fs.Stat(distFS, relative); err == nil {
			staticFiles.ServeHTTP(w, r)
			return
		}
		extension := filepath.Ext(relative)
		if extension != "" && !strings.EqualFold(extension, ".md") && !strings.Contains(r.Header.Get("Accept"), "text/html") {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, indexPath)
	})
}

func loadConfig() config {
	cfg := config{Documentation: "./documentation", KrokiURL: os.Getenv("KROKI_URL"), BackendPort: 8080, FrontendPort: 5173}
	if documentation := os.Getenv("CATDOC_DOCUMENTATION_DIR"); documentation != "" {
		cfg.Documentation = documentation
	}
	configPath := os.Getenv("CATDOC_CONFIG")
	if configPath == "" {
		configPath = "./config.yaml"
	}
	if data, err := os.ReadFile(configPath); err == nil {
		if err := yaml.Unmarshal(data, &cfg); err != nil {
			log.Fatalf("could not read config %s: %v", configPath, err)
		}
	}
	if documentation := os.Getenv("CATDOC_DOCUMENTATION_DIR"); documentation != "" {
		cfg.Documentation = documentation
	}
	if krokiURL := os.Getenv("KROKI_URL"); krokiURL != "" {
		cfg.KrokiURL = krokiURL
	}
	if cfg.BackendPort == 0 {
		cfg.BackendPort = 8080
	}
	if cfg.FrontendPort == 0 {
		cfg.FrontendPort = 5173
	}
	if cfg.KrokiURL == "" {
		cfg.KrokiURL = "http://localhost:8800"
	}
	return cfg
}

func scanTree(root, current string) ([]treeNode, error) {
	entries, err := os.ReadDir(current)
	if err != nil {
		return nil, err
	}
	nodes := make([]treeNode, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() && strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		fullPath := filepath.Join(current, entry.Name())
		relative, err := filepath.Rel(root, fullPath)
		if err != nil {
			return nil, err
		}
		node := treeNode{Name: entry.Name(), Path: filepath.ToSlash(relative), Kind: "file"}
		if entry.IsDir() {
			node.Kind = "directory"
			node.Children, err = scanTree(root, fullPath)
			if err != nil {
				return nil, err
			}
		} else if !strings.EqualFold(filepath.Ext(entry.Name()), ".md") {
			continue
		}
		nodes = append(nodes, node)
	}
	return nodes, nil
}

func safeDocumentationPath(root, relative string) (string, error) {
	clean := filepath.Clean(filepath.FromSlash(relative))
	if clean == "." || filepath.IsAbs(clean) || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("invalid path")
	}
	resolved, err := filepath.EvalSymlinks(filepath.Join(root, clean))
	if err != nil {
		return "", err
	}
	rel, err := filepath.Rel(root, resolved)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("invalid path")
	}
	return resolved, nil
}

func proxyDiagram(w http.ResponseWriter, r *http.Request, baseURL, diagramType string) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		http.Error(w, "could not read diagram", http.StatusBadRequest)
		return
	}
	request, err := http.NewRequestWithContext(r.Context(), http.MethodPost, strings.TrimRight(baseURL, "/")+"/"+diagramType+"/svg", strings.NewReader(string(body)))
	if err != nil {
		http.Error(w, "could not create Kroki request", http.StatusBadGateway)
		return
	}
	request.Header.Set("Content-Type", "text/plain; charset=utf-8")
	client := &http.Client{Timeout: 90 * time.Second}
	response, err := client.Do(request)
	if err != nil {
		http.Error(w, "Kroki request failed", http.StatusBadGateway)
		return
	}
	defer response.Body.Close()
	w.Header().Set("Content-Type", response.Header.Get("Content-Type"))
	w.WriteHeader(response.StatusCode)
	_, _ = io.Copy(w, response.Body)
}

// proxyDefinition downloads an external API contract declared in catdoc.yaml, so the browser
// can display it without depending on CORS headers of the remote server. The URL always comes
// from the catalog, never from the request.
func proxyDefinition(w http.ResponseWriter, r *http.Request, url string) {
	request, err := http.NewRequestWithContext(r.Context(), http.MethodGet, url, nil)
	if err != nil {
		http.Error(w, "API definition URL is invalid", http.StatusBadGateway)
		return
	}
	request.Header.Set("Accept", "application/json, application/yaml, text/yaml, text/plain, */*")
	client := &http.Client{Timeout: 30 * time.Second}
	response, err := client.Do(request)
	if err != nil {
		http.Error(w, "could not download API definition: "+err.Error(), http.StatusBadGateway)
		return
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode > 299 {
		http.Error(w, fmt.Sprintf("API definition server responded with %d", response.StatusCode), http.StatusBadGateway)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = io.Copy(w, io.LimitReader(response.Body, 20<<20))
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(value)
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
