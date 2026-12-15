package router

import (
	"io/fs"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"

	"cat-doc/backend/internal/catalog"
	"cat-doc/backend/internal/docs"
	"cat-doc/backend/internal/search"
)

// entityTabs are the tabs of an entity page. The web application hides a tab the entity does
// not have and moves to its first tab, so every tab address leads to the application.
var entityTabs = []string{"docs", "definition", "relations", "contents", "owned"}

// blockedExtensions are files that are never given out as attachments: Markdown sources, which
// are shown as rendered pages, configuration files and diagram sources, which pages show as SVG
// rendered by Kroki. Images are always allowed.
// Must match blockedExtensions in frontend/src/routes.ts.
var blockedExtensions = map[string]bool{
	".md":         true,
	".markdown":   true,
	".yaml":       true,
	".yml":        true,
	".env":        true,
	".toml":       true,
	".ini":        true,
	".conf":       true,
	".cfg":        true,
	".properties": true,
	".d2":         true,
	".puml":       true,
	".plantuml":   true,
	".pu":         true,
	".iuml":       true,
	".mmd":        true,
	".mermaid":    true,
	".dot":        true,
	".gv":         true,
}

// referencePattern finds addresses in src and href attributes of rendered HTML. Text of code
// blocks and diagram sources is HTML-escaped, so quotes there never match.
var referencePattern = regexp.MustCompile(`(?i)\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')`)

// schemePattern matches addresses with a scheme such as https: or mailto:.
var schemePattern = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9+.-]*:`)

// Downloadable reports whether a file may be given out as an attachment: it has an extension,
// the extension is not blocked and no part of the path is hidden.
func Downloadable(relative string) bool {
	for _, segment := range strings.Split(filepath.ToSlash(relative), "/") {
		if segment == "" || strings.HasPrefix(segment, ".") {
			return false
		}
	}
	extension := strings.ToLower(path.Ext(relative))
	return extension != "" && !blockedExtensions[extension]
}

// PageSlug converts a documentation page path to the slug used in its address, as the web
// application does: "merchants/index.md" becomes "merchants" and "index.md" becomes "".
func PageSlug(page string) string {
	slug := page
	if strings.HasSuffix(strings.ToLower(slug), ".md") {
		slug = slug[:len(slug)-3]
	}
	if strings.EqualFold(slug, "index") {
		slug = ""
	} else if strings.HasSuffix(strings.ToLower(slug), "/index") {
		slug = slug[:len(slug)-6]
	}
	return strings.TrimRight(slug, "/")
}

// build reads the catalog and the documentation and builds a new snapshot with the route table.
// It never fails: unreadable files are skipped and reported in the snapshot problems.
func (rt *Router) build() *Snapshot {
	catalogIndex, err := catalog.Scan(rt.root)
	if err != nil {
		catalogIndex = &catalog.Catalog{Entities: []catalog.Entity{}, Problems: []catalog.Problem{{Path: ".", Message: rt.withoutRoot(err.Error())}}}
	}
	snapshot := &Snapshot{
		Catalog: catalogIndex,
		Search:  search.NewIndex(rt.root, catalogIndex),
		table:   &node{},
	}
	for _, api := range rt.api {
		snapshot.table.insert(splitPath(api.pattern), &route{kind: KindAPI, handlers: map[string]HandlerFunc{api.method: api.handler}})
	}
	snapshot.table.insert(nil, &route{kind: KindApp})
	rt.addBuildFiles(snapshot)

	references := make(map[string][]string)
	for _, entity := range catalogIndex.Entities {
		base := append([]string{"catalog"}, splitPath(entity.Path)...)
		snapshot.table.insert(base, &route{kind: KindApp})
		for _, tab := range entityTabs {
			snapshot.table.insert(append(clone(base), tab), &route{kind: KindApp})
		}
		if entity.DocsDir != "" {
			rt.addDocumentation(snapshot, entity, append(clone(base), "docs"), references)
		}
	}
	snapshot.Problems = append(snapshot.Problems, catalogIndex.Problems...)
	return snapshot
}

// addBuildFiles adds every file of the frontend build as an asset and keeps index.html as the
// application page. Hidden files and folders, such as Vite's .vite metadata, are skipped.
func (rt *Router) addBuildFiles(snapshot *Snapshot) {
	if rt.distDir == "" {
		return
	}
	if data, err := os.ReadFile(filepath.Join(rt.distDir, "index.html")); err == nil {
		snapshot.appPage = data
	}
	_ = filepath.WalkDir(rt.distDir, func(current string, entry fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if current != rt.distDir && strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.IsDir() || entry.Name() == "index.html" && filepath.Dir(current) == rt.distDir {
			return nil
		}
		relative, err := filepath.Rel(rt.distDir, current)
		if err != nil {
			return nil
		}
		snapshot.table.insert(splitPath(filepath.ToSlash(relative)), &route{kind: KindAsset, file: current})
		return nil
	})
}

// addDocumentation adds the documentation pages of an entity and the attachments its pages
// link to. references caches the attachments of each page, because several entities may share
// one documentation folder.
func (rt *Router) addDocumentation(snapshot *Snapshot, entity catalog.Entity, base []string, references map[string][]string) {
	site, err := docs.SiteForEntity(rt.root, entity)
	if err != nil {
		snapshot.Problems = append(snapshot.Problems, catalog.Problem{Path: entity.SourcePath, Message: "documentation of " + entity.Ref + ": " + rt.withoutRoot(err.Error())})
		return
	}
	docsRoot := filepath.Join(rt.root, filepath.FromSlash(site.Root))
	pages := make([]string, 0)
	_ = filepath.WalkDir(docsRoot, func(current string, entry fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if current != docsRoot && strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if !entry.IsDir() && strings.EqualFold(filepath.Ext(entry.Name()), ".md") {
			relative, err := filepath.Rel(docsRoot, current)
			if err == nil {
				pages = append(pages, filepath.ToSlash(relative))
			}
		}
		return nil
	})
	for _, page := range pages {
		snapshot.table.insert(append(clone(base), splitPath(PageSlug(page))...), &route{kind: KindApp})
	}
	for _, page := range pages {
		pagePath := page
		if site.Root != "." {
			pagePath = site.Root + "/" + page
		}
		attachments, cached := references[pagePath]
		if !cached {
			attachments = rt.pageAttachments(pagePath)
			references[pagePath] = attachments
		}
		for _, attachment := range attachments {
			inside := attachment
			if site.Root != "." {
				if !strings.HasPrefix(attachment, site.Root+"/") {
					continue
				}
				inside = strings.TrimPrefix(attachment, site.Root+"/")
			}
			snapshot.table.insert(append(clone(base), splitPath(inside)...), &route{
				kind: KindAttachment,
				file: filepath.Join(rt.root, filepath.FromSlash(attachment)),
				base: docsRoot,
			})
		}
	}
}

// pageAttachments renders a page and returns the files it links to or shows, as paths relative
// to the documentation root. Links to other pages, external addresses, anchors and files that
// may not be given out are left out.
func (rt *Router) pageAttachments(pagePath string) []string {
	_, html, err := docs.RenderPage(rt.root, pagePath)
	if err != nil {
		return nil
	}
	result := make([]string, 0)
	seen := make(map[string]bool)
	for _, match := range referencePattern.FindAllStringSubmatch(html, -1) {
		target := match[1]
		if target == "" {
			target = match[2]
		}
		resolved, ok := resolveReference(pagePath, target)
		if !ok || seen[resolved] {
			continue
		}
		seen[resolved] = true
		result = append(result, resolved)
	}
	return result
}

// resolveReference resolves a relative address from a page to a file path relative to the
// documentation root, the way a browser resolves it against the page path.
func resolveReference(pagePath, target string) (string, bool) {
	target = strings.TrimSpace(htmlUnescape(target))
	if target == "" || strings.HasPrefix(target, "#") || strings.HasPrefix(target, "/") || schemePattern.MatchString(target) {
		return "", false
	}
	if index := strings.IndexAny(target, "?#"); index >= 0 {
		target = target[:index]
	}
	decoded, err := url.PathUnescape(target)
	if err != nil {
		decoded = target
	}
	resolved := path.Clean(path.Join(path.Dir(pagePath), decoded))
	if resolved == ".." || strings.HasPrefix(resolved, "../") || !Downloadable(resolved) {
		return "", false
	}
	return resolved, true
}

// htmlUnescape decodes the entities goldmark writes into attribute values.
func htmlUnescape(value string) string {
	return strings.NewReplacer("&amp;", "&", "&quot;", `"`, "&#39;", "'", "&lt;", "<", "&gt;", ">").Replace(value)
}

// withoutRoot removes the absolute documentation root from an error text, so problem messages
// show paths relative to the documentation folder.
func (rt *Router) withoutRoot(message string) string {
	return strings.ReplaceAll(message, rt.root+string(filepath.Separator), "")
}

// clone copies a segment list, so appending to it never changes the original.
func clone(segments []string) []string {
	return append([]string(nil), segments...)
}
