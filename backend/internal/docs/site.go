package docs

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"cat-doc/backend/internal/catalog"
	"gopkg.in/yaml.v3"
)

type NavNode struct {
	Title    string    `json:"title"`
	Path     string    `json:"path,omitempty"`
	Children []NavNode `json:"children,omitempty"`
}

type Site struct {
	Name   string    `json:"name,omitempty"`
	Root   string    `json:"root"`
	Nav    []NavNode `json:"nav"`
	Config string    `json:"config"`
}

var includePattern = regexp.MustCompile(`\{%\s*include\s+["']([^"']+)["']\s*%\}`)

func SiteForEntity(root string, entity catalog.Entity) (Site, error) {
	if entity.DocsDir == "" {
		return Site{}, fmt.Errorf("entity has no local documentation directory")
	}
	basePath, err := safePath(root, filepath.Dir(filepath.Join(root, filepath.FromSlash(entity.SourcePath))), entity.DocsDir)
	if err != nil {
		return Site{}, err
	}
	return loadSite(root, basePath)
}

func SiteForPage(root, page string) (Site, error) {
	base := filepath.Dir(page)
	for {
		configPath := filepath.Join(base, "mkdocs.yml")
		if _, err := os.Stat(configPath); err == nil {
			return loadSite(root, base)
		}
		if base == root || filepath.Dir(base) == base {
			break
		}
		base = filepath.Dir(base)
	}
	return Site{Root: ".", Nav: []NavNode{}, Config: ""}, nil
}

func loadSite(root, base string) (Site, error) {
	configPath := filepath.Join(base, "mkdocs.yml")
	data, err := os.ReadFile(configPath)
	if err != nil {
		return Site{}, err
	}
	var document yaml.Node
	if err := yaml.Unmarshal(data, &document); err != nil {
		return Site{}, err
	}
	if len(document.Content) == 0 {
		return Site{}, fmt.Errorf("documentation configuration is empty: %s", configPath)
	}
	rootNode := document.Content[0]
	docsDir := scalarValue(mappingValue(rootNode, "docs_dir"))
	if docsDir == "" {
		docsDir = "docs"
	}
	docsRoot, err := safePath(root, base, docsDir)
	if err != nil {
		return Site{}, err
	}
	if info, err := os.Stat(docsRoot); err != nil || !info.IsDir() {
		return Site{}, fmt.Errorf("documentation docs_dir does not exist: %s", docsRoot)
	}
	nav := parseNav(mappingValue(rootNode, "nav"))
	if len(nav) == 0 {
		nav, err = discoverNav(docsRoot, docsRoot)
		if err != nil {
			return Site{}, err
		}
	}
	return Site{Name: scalarValue(mappingValue(rootNode, "site_name")), Root: relativePath(root, docsRoot), Nav: nav, Config: relativePath(root, configPath)}, nil
}

func parseNav(node *yaml.Node) []NavNode {
	if node == nil || node.Kind != yaml.SequenceNode {
		return nil
	}
	result := make([]NavNode, 0, len(node.Content))
	for _, item := range node.Content {
		if item.Kind == yaml.ScalarNode {
			path := scalarValue(item)
			result = append(result, NavNode{Title: titleFromPath(path), Path: filepath.ToSlash(path)})
			continue
		}
		if item.Kind != yaml.MappingNode || len(item.Content) < 2 {
			continue
		}
		for index := 0; index+1 < len(item.Content); index += 2 {
			title := scalarValue(item.Content[index])
			value := item.Content[index+1]
			node := NavNode{Title: title}
			if value.Kind == yaml.ScalarNode {
				node.Path = filepath.ToSlash(scalarValue(value))
			} else {
				node.Children = parseNav(value)
			}
			result = append(result, node)
		}
	}
	return result
}

func discoverNav(root, current string) ([]NavNode, error) {
	entries, err := os.ReadDir(current)
	if err != nil {
		return nil, err
	}
	result := make([]NavNode, 0)
	for _, entry := range entries {
		if entry.IsDir() {
			children, err := discoverNav(root, filepath.Join(current, entry.Name()))
			if err != nil {
				return nil, err
			}
			if len(children) > 0 {
				result = append(result, NavNode{Title: entry.Name(), Children: children})
			}
			continue
		}
		if strings.EqualFold(filepath.Ext(entry.Name()), ".md") {
			rel, _ := filepath.Rel(root, filepath.Join(current, entry.Name()))
			result = append(result, NavNode{Title: titleFromPath(entry.Name()), Path: filepath.ToSlash(rel)})
		}
	}
	return result, nil
}

// FileReader reads a documentation file by its path relative to the documentation root.
type FileReader func(relative string) ([]byte, error)

// pageSource holds the expanded Markdown of a page and the files it was built from.
type pageSource struct {
	path    string
	content string
	sources []string
}

// diskReader reads files of the current working tree.
func diskReader(root string) FileReader {
	return func(relative string) ([]byte, error) {
		return os.ReadFile(filepath.Join(root, filepath.FromSlash(relative)))
	}
}

// RenderPage renders the current version of a documentation page.
func RenderPage(root, relative string) (string, string, error) {
	return RenderPageWith(root, relative, nil)
}

// RenderPageWith renders a documentation page with files from the given reader, for example a
// past git revision. A nil reader reads the current working tree.
func RenderPageWith(root, relative string, read FileReader) (string, string, error) {
	source, err := loadPageSource(root, relative, read)
	if err != nil {
		return "", "", err
	}
	rendered, err := renderMarkdown([]byte(source.content))
	if err != nil {
		return "", "", err
	}
	return source.path, string(rendered), nil
}

// PageSources returns the page and every file it includes, relative to the documentation root.
// A change in any of them changes the rendered page.
func PageSources(root, relative string) ([]string, error) {
	source, err := loadPageSource(root, relative, nil)
	if err != nil {
		return nil, err
	}
	return source.sources, nil
}

// loadPageSource reads a page and expands its includes. With a nil reader files come from disk
// and paths are resolved through symlinks; with a reader paths are checked lexically, because the
// files may not exist in the working tree.
func loadPageSource(root, relative string, read FileReader) (pageSource, error) {
	resolve := func(base, rel string) (string, error) { return safePath(root, base, rel) }
	if read == nil {
		read = diskReader(root)
	} else {
		resolve = func(base, rel string) (string, error) { return lexicalPath(root, base, rel) }
	}
	page, err := resolve(root, relative)
	if err != nil {
		return pageSource{}, err
	}
	if !strings.EqualFold(filepath.Ext(page), ".md") {
		return pageSource{}, fmt.Errorf("invalid document path")
	}
	pagePath := relativePath(root, page)
	data, err := read(pagePath)
	if err != nil {
		return pageSource{}, err
	}
	site, err := SiteForPage(root, page)
	if err != nil {
		return pageSource{}, err
	}
	expander := includeExpander{root: root, docsRoot: filepath.Join(root, filepath.FromSlash(site.Root)), read: read, resolve: resolve, active: map[string]bool{}}
	content, err := expander.expand(page, string(data), 0)
	if err != nil {
		return pageSource{}, err
	}
	return pageSource{path: pagePath, content: content, sources: append([]string{pagePath}, expander.sources...)}, nil
}

// includeExpander expands {% include "..." %} directives and records the included files.
type includeExpander struct {
	root     string
	docsRoot string
	read     FileReader
	resolve  func(base, relative string) (string, error)
	active   map[string]bool
	sources  []string
}

func (e *includeExpander) expand(page, content string, depth int) (string, error) {
	if depth > 24 {
		return "", fmt.Errorf("include nesting is too deep")
	}
	var includeErr error
	content = includePattern.ReplaceAllStringFunc(content, func(match string) string {
		if includeErr != nil {
			return match
		}
		parts := includePattern.FindStringSubmatch(match)
		base := e.docsRoot
		if strings.HasPrefix(parts[1], "./") || strings.HasPrefix(parts[1], "../") {
			base = filepath.Dir(page)
		}
		fullPath, err := e.resolve(base, filepath.FromSlash(parts[1]))
		if err != nil {
			includeErr = err
			return match
		}
		if e.active[fullPath] {
			includeErr = fmt.Errorf("recursive include cycle at %s", filepath.ToSlash(fullPath))
			return match
		}
		relative := relativePath(e.root, fullPath)
		data, err := e.read(relative)
		if err != nil {
			includeErr = err
			return match
		}
		e.sources = appendUnique(e.sources, relative)
		e.active[fullPath] = true
		expanded, err := e.expand(fullPath, string(data), depth+1)
		delete(e.active, fullPath)
		if err != nil {
			includeErr = err
			return match
		}
		return expanded
	})
	if includeErr != nil {
		return "", includeErr
	}
	return content, nil
}

func appendUnique(values []string, value string) []string {
	for _, existing := range values {
		if existing == value {
			return values
		}
	}
	return append(values, value)
}

// lexicalPath joins and cleans a path and checks that it stays inside the documentation root
// without touching the file system.
func lexicalPath(root, base, relative string) (string, error) {
	if filepath.IsAbs(relative) {
		return "", fmt.Errorf("absolute documentation paths are not allowed")
	}
	full := filepath.Clean(filepath.Join(base, relative))
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("documentation path is outside the configured root")
	}
	return full, nil
}

func safePath(root, base, relative string) (string, error) {
	if filepath.IsAbs(relative) {
		return "", fmt.Errorf("absolute documentation paths are not allowed")
	}
	full, err := filepath.EvalSymlinks(filepath.Clean(filepath.Join(base, relative)))
	if err != nil {
		return "", err
	}
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return "", err
	}
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("documentation path is outside the configured root")
	}
	return full, nil
}

func mappingValue(node *yaml.Node, key string) *yaml.Node {
	if node == nil || node.Kind != yaml.MappingNode {
		return nil
	}
	for index := 0; index+1 < len(node.Content); index += 2 {
		if node.Content[index].Value == key {
			return node.Content[index+1]
		}
	}
	return nil
}

func scalarValue(node *yaml.Node) string {
	if node == nil || node.Kind != yaml.ScalarNode {
		return ""
	}
	return node.Value
}

func titleFromPath(path string) string {
	name := filepath.Base(path)
	if strings.EqualFold(name, "index.md") {
		return "Home"
	}
	return strings.TrimSuffix(name, filepath.Ext(name))
}

func relativePath(root, path string) string {
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return filepath.ToSlash(path)
	}
	return filepath.ToSlash(rel)
}
