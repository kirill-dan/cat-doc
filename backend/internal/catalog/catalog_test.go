package catalog

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestScanBuildsHierarchyAndResolvesRelations(t *testing.T) {
	root := t.TempDir()
	writeCatalogFixture(t, root, "demo-domain/catdoc.yaml", `kind: Domain
metadata:
  name: demo-domain
`)
	writeCatalogFixture(t, root, "demo-domain/demo-system/catdoc.yaml", `kind: System
metadata:
  name: demo-system
spec:
  domain: demo-domain
`)
	writeCatalogFixture(t, root, "demo-domain/demo-system/shared/api/catdoc.yaml", `kind: API
metadata:
  name: catalog-api
spec:
  type: openapi
---
kind: Resource
metadata:
  name: kafka
spec:
  type: broker
---
kind: Resource
metadata:
  name: activity_events
spec:
  type: message-broker
  dependsOn:
    - resource:kafka
`)
	writeCatalogFixture(t, root, "demo-domain/demo-system/catalog-api/catdoc.yaml", `kind: Component
metadata:
  name: catalog-api
spec:
  type: service
  providesApis:
    - catalog-api
  dependsOn:
    - resource:activity_events
`)

	catalog, err := Scan(root)
	if err != nil {
		t.Fatalf("Scan() returned an error: %v", err)
	}
	component, found := catalog.Find("component:demo-system/catalog-api")
	if !found {
		t.Fatal("Find() did not find the component")
	}
	if component.Path != "demo-domain/demo-system/component/catalog-api" {
		t.Errorf("component path = %q, want %q", component.Path, "demo-domain/demo-system/component/catalog-api")
	}
	if component.Domain != "demo-domain" {
		t.Errorf("component domain = %q, want %q", component.Domain, "demo-domain")
	}
	if !hasCatalogRelation(component, "providesApi", "api:demo-system/catalog-api") {
		t.Error("component is missing its resolved providesApi relation")
	}
	if !hasCatalogRelation(component, "dependsOn", "resource:demo-system/activity_events") {
		t.Error("component is missing its resolved dependsOn relation")
	}
	api, found := catalog.Find("api:demo-system/catalog-api")
	if !found || !hasCatalogRelation(api, "apiProvidedBy", component.Ref) {
		t.Error("API is missing the inverse apiProvidedBy relation")
	}
	events, found := catalog.Find("resource:demo-system/activity_events")
	if !found || !hasCatalogRelation(events, "dependencyOf", component.Ref) {
		t.Error("resource is missing the inverse dependencyOf relation")
	}
}

func TestScanSkipsMalformedYAMLAndReportsProblem(t *testing.T) {
	root := t.TempDir()
	writeCatalogFixture(t, root, "broken/catdoc.yaml", "kind: [Component\nmetadata: {}\n")
	writeCatalogFixture(t, root, "good/catdoc.yaml", "kind: Component\nmetadata:\n  name: good-service\n")

	catalog, err := Scan(root)
	if err != nil {
		t.Fatalf("Scan() returned an error for one malformed file: %v", err)
	}
	if _, found := catalog.Find("component:good-service"); !found {
		t.Error("Scan() skipped a valid catalog file next to a malformed one")
	}
	if len(catalog.Problems) != 1 {
		t.Fatalf("Scan() problems = %v, want one problem", catalog.Problems)
	}
	problem := catalog.Problems[0]
	if problem.Path != "broken/catdoc.yaml" {
		t.Errorf("problem path = %q, want path relative to the documentation root", problem.Path)
	}
	if problem.Message == "" || strings.Contains(problem.Message, root) {
		t.Errorf("problem message = %q, want an error text without the absolute root", problem.Message)
	}
}

func writeCatalogFixture(t *testing.T, root, relativePath, contents string) {
	t.Helper()
	path := filepath.Join(root, filepath.FromSlash(relativePath))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("MkdirAll() failed: %v", err)
	}
	if err := os.WriteFile(path, []byte(contents), 0o600); err != nil {
		t.Fatalf("WriteFile() failed: %v", err)
	}
}

func hasCatalogRelation(entity Entity, relationType, targetRef string) bool {
	for _, relation := range entity.Relations {
		if relation.Type == relationType && relation.TargetRef == targetRef {
			return true
		}
	}
	return false
}
