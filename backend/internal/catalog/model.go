package catalog

import "strings"

// Entity is a catalog entry read from catdoc.yaml.
//
// Ref uniquely identifies the entity. Entities that belong to a system are scoped by it:
// "component:demo-system/catalog-api". Entities outside systems are global: "domain:demo-domain",
// "system:demo-system", "user:alex". Path is the position of the entity in the catalog hierarchy
// and is used for page addresses: "demo-domain/demo-system/component/catalog-api".
type Entity struct {
	Kind       string         `json:"kind"`
	Ref        string         `json:"ref"`
	Path       string         `json:"path"`
	Domain     string         `json:"domain,omitempty"`
	System     string         `json:"system,omitempty"`
	Metadata   Metadata       `json:"metadata"`
	Spec       map[string]any `json:"spec,omitempty"`
	DocsDir    string         `json:"docsDir,omitempty"`
	SourcePath string         `json:"sourcePath"`
	Relations  []Relation     `json:"relations,omitempty"`
}

type Metadata struct {
	Name        string            `json:"name"`
	Namespace   string            `json:"namespace"`
	Title       string            `json:"title,omitempty"`
	Description string            `json:"description,omitempty"`
	Annotations map[string]string `json:"annotations,omitempty"`
	Links       []Link            `json:"links,omitempty"`
}

type Link struct {
	URL   string `json:"url"`
	Title string `json:"title,omitempty"`
	Icon  string `json:"icon,omitempty"`
	Type  string `json:"type,omitempty"`
}

type Relation struct {
	Type      string `json:"type"`
	TargetRef string `json:"targetRef"`
}

// Problem is a catalog file that was skipped because it could not be read or parsed. Path is
// relative to the documentation root.
type Problem struct {
	Path    string `json:"path"`
	Message string `json:"message"`
}

type Catalog struct {
	Entities []Entity  `json:"entities"`
	Problems []Problem `json:"problems"`
	byRef    map[string]int
}

// Find returns an entity by its reference. Besides canonical references it accepts the legacy
// form "kind:namespace/name" and names that still carry a "system." prefix.
func (c *Catalog) Find(ref string) (Entity, bool) {
	if index, ok := c.byRef[strings.ToLower(strings.TrimSpace(ref))]; ok {
		return c.Entities[index], true
	}
	kind, scope, name := parseRef(ref, "")
	if index, ok := c.resolve(kind, scope, name, ""); ok {
		return c.Entities[index], true
	}
	return Entity{}, false
}
