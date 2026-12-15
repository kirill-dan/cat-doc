package search

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"cat-doc/backend/internal/catalog"
)

// writeFile creates a file with its folders.
func writeFile(t *testing.T, root, relative, content string) {
	t.Helper()
	full := filepath.Join(root, filepath.FromSlash(relative))
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestSearchFiltersBySystemBeforeLimits(t *testing.T) {
	root := t.TempDir()
	writeFile(t, root, "alpha/catdoc.yaml", "kind: System\nmetadata:\n  name: alpha\n")
	writeFile(t, root, "beta/catdoc.yaml", "kind: System\nmetadata:\n  name: beta\n")
	// More matching pages in beta than the document limit, so a limit applied before the
	// system filter would leave no alpha results.
	for index := 0; index < maxDocumentResults+5; index++ {
		name := fmt.Sprintf("beta-service-%02d", index)
		writeFile(t, root, "beta/"+name+"/catdoc.yaml", "kind: Component\nmetadata:\n  name: "+name+"\ncatdoc:\n  docs_dir: .\n")
		writeFile(t, root, "beta/"+name+"/mkdocs.yml", "site_name: x\ndocs_dir: docs\n")
		writeFile(t, root, "beta/"+name+"/docs/index.md", "# Settlement settlement settlement\n")
	}
	writeFile(t, root, "alpha/ledger/catdoc.yaml", "kind: Component\nmetadata:\n  name: ledger\ncatdoc:\n  docs_dir: .\n")
	writeFile(t, root, "alpha/ledger/mkdocs.yml", "site_name: ledger\ndocs_dir: docs\n")
	writeFile(t, root, "alpha/ledger/docs/index.md", "# Ledger\n\nSettlement rules.\n")

	catalogIndex, err := catalog.Scan(root)
	if err != nil {
		t.Fatal(err)
	}
	index := NewIndex(root, catalogIndex)

	scoped, err := index.Search(context.Background(), "settlement", "alpha")
	if err != nil {
		t.Fatal(err)
	}
	if len(scoped) != 1 || scoped[0].EntityRef != "component:alpha/ledger" {
		t.Errorf("system alpha results = %+v, want only the ledger page", scoped)
	}

	all, err := index.Search(context.Background(), "settlement", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != maxDocumentResults {
		t.Errorf("results without a system = %d, want the limit %d", len(all), maxDocumentResults)
	}
}
