// Package main runs the Cat Doc backend.
//
// Author: Kirill Danilevsky <k.danilevsky@gmail.com>
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"cat-doc/backend/internal/history"
	"cat-doc/backend/internal/router"
	"gopkg.in/yaml.v3"
)

type config struct {
	Documentation string `yaml:"documentation"`
	KrokiURL      string `yaml:"kroki_url"`
	BackendPort   int    `yaml:"backend_port"`
	FrontendPort  int    `yaml:"frontend_port"`
}

var appVersion = "dev"

func main() {
	cfg := loadConfig()
	root, err := ensureDocumentationRoot(cfg.Documentation)
	if err != nil {
		log.Fatal(err)
	}
	repository := history.Open(root)
	if !repository.Available() {
		log.Printf("documentation history is unavailable: %s is not inside a git repository or git is not installed", root)
	}

	controller := router.New(router.Options{Root: root, DistDir: "frontend/dist"})
	registerCatalogAPI(controller, root)
	registerPageAPI(controller, root, repository)
	registerDiagramAPI(controller, cfg.KrokiURL)
	controller.Reload()
	go controller.Watch(context.Background())

	address := os.Getenv("CATDOC_ADDRESS")
	if address == "" {
		address = fmt.Sprintf(":%d", cfg.BackendPort)
	}
	log.Printf("Cat Doc listening on %s", address)
	log.Fatal(http.ListenAndServe(address, controller))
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
