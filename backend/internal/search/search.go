package search

import (
	"context"
	"fmt"
	"hash/fnv"
	"io/fs"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"unicode/utf8"

	"cat-doc/backend/internal/catalog"
	"cat-doc/backend/internal/docs"
)

const (
	maxEntityResults   = 8
	maxDocumentResults = 40
)

// Result is a single search hit. Entity hits point to a catalog entity; document hits point to
// a documentation page of an entity and, when possible, to the best matching heading.
type Result struct {
	Type      string `json:"type"`
	Title     string `json:"title"`
	EntityRef string `json:"entityRef"`
	Path      string `json:"path,omitempty"`
	Document  string `json:"document,omitempty"`
	Heading   string `json:"heading,omitempty"`
	Anchor    string `json:"anchor,omitempty"`
	Snippet   string `json:"snippet,omitempty"`
	Score     int    `json:"score"`
}

type section struct {
	heading      string
	anchor       string
	level        int
	text         string
	lowerHeading string
	lowerText    string
}

type document struct {
	path       string
	entityRef  string
	page       string
	title      string
	lowerTitle string
	lowerPath  string
	lowerAll   string
	sections   []section
}

// Index is an in-memory full-text index of the documentation pages listed in entity
// navigation. It is rebuilt automatically when Markdown files change on disk.
type Index struct {
	mu        sync.Mutex
	root      string
	catalog   *catalog.Catalog
	signature uint64
	documents []document
}

// NewIndex creates an index for the documentation root and catalog.
func NewIndex(root string, catalogIndex *catalog.Catalog) *Index {
	return &Index{root: root, catalog: catalogIndex}
}

// Search returns entities and documentation pages that contain every word of the query,
// ordered by relevance.
func (index *Index) Search(ctx context.Context, query string) ([]Result, error) {
	tokens := strings.Fields(normalize(query))
	if len(tokens) == 0 {
		return []Result{}, nil
	}
	documents, err := index.current(ctx)
	if err != nil {
		return nil, err
	}

	entityResults := index.searchEntities(tokens)
	documentResults := make([]Result, 0)
	for _, item := range documents {
		if result, ok := matchDocument(item, tokens); ok {
			documentResults = append(documentResults, result)
		}
	}
	sortResults(documentResults)
	if len(documentResults) > maxDocumentResults {
		documentResults = documentResults[:maxDocumentResults]
	}
	return append(entityResults, documentResults...), nil
}

func (index *Index) current(ctx context.Context) ([]document, error) {
	index.mu.Lock()
	defer index.mu.Unlock()
	signature, err := markdownSignature(ctx, index.root)
	if err != nil {
		return nil, err
	}
	if signature != index.signature || index.documents == nil {
		index.documents = index.build()
		index.signature = signature
	}
	return index.documents, nil
}

func (index *Index) build() []document {
	documents := make([]document, 0)
	seen := make(map[string]bool)
	for _, entity := range index.catalog.Entities {
		if entity.DocsDir == "" {
			continue
		}
		site, err := docs.SiteForEntity(index.root, entity)
		if err != nil {
			continue
		}
		for _, page := range flattenNav(site.Nav) {
			path := page.Path
			if site.Root != "." {
				path = site.Root + "/" + page.Path
			}
			if seen[path] {
				continue
			}
			seen[path] = true
			outline, err := docs.PageOutline(index.root, path)
			if err != nil {
				continue
			}
			title := outline.Title
			if title == "" {
				title = page.Title
			}
			item := document{path: path, entityRef: entity.Ref, page: page.Path, title: title, lowerTitle: normalize(title + " " + page.Title), lowerPath: normalize(path)}
			var all strings.Builder
			all.WriteString(item.lowerTitle + " " + item.lowerPath)
			for _, value := range outline.Sections {
				current := section{heading: value.Heading, anchor: value.Anchor, level: value.Level, text: value.Text, lowerHeading: normalize(value.Heading), lowerText: normalize(value.Text)}
				item.sections = append(item.sections, current)
				all.WriteString(" " + current.lowerHeading + " " + current.lowerText)
			}
			item.lowerAll = all.String()
			documents = append(documents, item)
		}
	}
	return documents
}

func (index *Index) searchEntities(tokens []string) []Result {
	results := make([]Result, 0)
	for _, entity := range index.catalog.Entities {
		name := normalize(entity.Metadata.Name)
		details := normalize(entity.Metadata.Title + " " + entity.Metadata.Description)
		specType, _ := entity.Spec["type"].(string)
		haystack := name + " " + details + " " + normalize(entity.Kind+" "+specType)
		score := 0
		matched := true
		for _, token := range tokens {
			if !strings.Contains(haystack, token) {
				matched = false
				break
			}
			if strings.Contains(name, token) {
				score += 40
				if strings.HasPrefix(name, token) || strings.Contains(name, "."+token) || strings.Contains(name, "-"+token) {
					score += 20
				}
			} else {
				score += 10
			}
		}
		if !matched {
			continue
		}
		if name == strings.Join(tokens, " ") {
			score += 100
		}
		title := entity.Metadata.Title
		if title == "" {
			title = entity.Metadata.Name
		}
		results = append(results, Result{Type: "entity", Title: title, EntityRef: entity.Ref, Snippet: entity.Metadata.Description, Score: score})
	}
	sortResults(results)
	if len(results) > maxEntityResults {
		results = results[:maxEntityResults]
	}
	return results
}

func matchDocument(item document, tokens []string) (Result, bool) {
	for _, token := range tokens {
		if !strings.Contains(item.lowerAll, token) {
			return Result{}, false
		}
	}
	score := 0
	for _, token := range tokens {
		if strings.Contains(item.lowerTitle, token) {
			score += 30
		}
		if strings.Contains(item.lowerPath, token) {
			score += 8
		}
	}
	bestIndex, bestMatched, bestScore := -1, 0, 0
	for sectionIndex, current := range item.sections {
		matched, sectionScore := 0, 0
		for _, token := range tokens {
			inHeading := strings.Contains(current.lowerHeading, token)
			count := strings.Count(current.lowerText, token)
			if inHeading || count > 0 {
				matched++
			}
			if inHeading {
				sectionScore += 15
			}
			sectionScore += min(count, 5) * 2
		}
		if matched > bestMatched || (matched == bestMatched && sectionScore > bestScore) {
			bestIndex, bestMatched, bestScore = sectionIndex, matched, sectionScore
		}
	}
	result := Result{Type: "document", Title: item.title, EntityRef: item.entityRef, Path: item.path, Document: item.page}
	if bestIndex >= 0 {
		best := item.sections[bestIndex]
		score += bestScore + bestMatched*5
		if best.level > 1 {
			result.Heading = best.heading
			result.Anchor = best.anchor
		}
		result.Snippet = snippet(best.text, best.lowerText, tokens)
	}
	result.Score = score
	return result, true
}

func snippet(original, lower string, tokens []string) string {
	position := -1
	for _, token := range tokens {
		if found := strings.Index(lower, token); found >= 0 && (position < 0 || found < position) {
			position = found
		}
	}
	runes := []rune(original)
	start := 0
	if position >= 0 {
		start = utf8.RuneCountInString(lower[:position]) - 70
	}
	if start < 0 {
		start = 0
	}
	end := start + 220
	if end > len(runes) {
		end = len(runes)
	}
	value := strings.TrimSpace(string(runes[start:end]))
	if start > 0 {
		value = "…" + value
	}
	if end < len(runes) {
		value += "…"
	}
	return value
}

func sortResults(results []Result) {
	sort.SliceStable(results, func(i, j int) bool {
		if results[i].Score != results[j].Score {
			return results[i].Score > results[j].Score
		}
		return results[i].Title < results[j].Title
	})
}

func flattenNav(nodes []docs.NavNode) []docs.NavNode {
	result := make([]docs.NavNode, 0)
	for _, node := range nodes {
		if node.Path != "" && strings.EqualFold(filepath.Ext(node.Path), ".md") {
			result = append(result, node)
		}
		result = append(result, flattenNav(node.Children)...)
	}
	return result
}

// markdownSignature hashes paths, sizes and modification times of documentation files, so
// the index is rebuilt only after a change on disk.
func markdownSignature(ctx context.Context, root string) (uint64, error) {
	hash := fnv.New64a()
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			if path != root && strings.HasPrefix(entry.Name(), ".") {
				return filepath.SkipDir
			}
			return nil
		}
		extension := strings.ToLower(filepath.Ext(entry.Name()))
		if extension != ".md" && extension != ".yml" && extension != ".yaml" {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		_, _ = fmt.Fprintf(hash, "%s|%d|%d\n", path, info.Size(), info.ModTime().UnixNano())
		return nil
	})
	return hash.Sum64(), err
}

// normalize lowercases text and treats «ё» as «е», so Russian queries match both spellings.
func normalize(value string) string {
	return strings.ReplaceAll(strings.ToLower(value), "ё", "е")
}
