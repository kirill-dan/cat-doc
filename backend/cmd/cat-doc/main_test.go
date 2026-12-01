package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestEnsureDocumentationRootCreatesMissingDirectory(t *testing.T) {
	parent := t.TempDir()
	configuredPath := filepath.Join(parent, "nested", "documentation")

	root, err := ensureDocumentationRoot(configuredPath)
	if err != nil {
		t.Fatalf("ensureDocumentationRoot() returned an error: %v", err)
	}

	if root != configuredPath {
		t.Errorf("ensureDocumentationRoot() = %q, want %q", root, configuredPath)
	}
	info, err := os.Stat(root)
	if err != nil {
		t.Fatalf("os.Stat() returned an error for the created directory: %v", err)
	}
	if !info.IsDir() {
		t.Errorf("created path %q is not a directory", root)
	}
}
