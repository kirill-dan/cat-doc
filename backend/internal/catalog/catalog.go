package catalog

import (
	"errors"
	"io"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

// Scan reads every catdoc.yaml under root and builds the catalog.
//
// The system of an entity is taken from spec.system or, when it is not set, from the nearest
// directory above the entity that contains a System. The domain of a system is taken from
// spec.domain or from the nearest directory with a Domain. Entity names only have to be unique
// inside their system, so "kafka" or "wallet-api" may exist in several systems.
//
// A catdoc.yaml that cannot be read or parsed, or a directory that cannot be listed, does not stop
// the scan: the file is skipped and recorded in Problems, every other file is still read. Scan
// returns an error only when the documentation root itself cannot be read.
func Scan(root string) (*Catalog, error) {
	catalog := &Catalog{Entities: make([]Entity, 0), Problems: make([]Problem, 0), byRef: make(map[string]int)}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			if path == root {
				return walkErr
			}
			catalog.addProblem(root, path, walkErr)
			if entry != nil && entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.IsDir() {
			if path != root && strings.HasPrefix(entry.Name(), ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.Name() != "catdoc.yaml" && entry.Name() != "catdoc.yml" {
			return nil
		}
		entities, err := readEntities(root, path)
		if err != nil {
			catalog.addProblem(root, path, err)
			return nil
		}
		catalog.Entities = append(catalog.Entities, entities...)
		return nil
	})
	if err != nil {
		return nil, err
	}
	catalog.assignHierarchy()
	sort.Slice(catalog.Entities, func(i, j int) bool { return catalog.Entities[i].Path < catalog.Entities[j].Path })
	for index := range catalog.Entities {
		ref := catalog.Entities[index].Ref
		if previous, exists := catalog.byRef[ref]; exists {
			log.Printf("catalog: duplicate entity %s in %s and %s", ref, catalog.Entities[previous].SourcePath, catalog.Entities[index].SourcePath)
			continue
		}
		catalog.byRef[ref] = index
	}
	catalog.buildRelations()
	return catalog, nil
}

// addProblem records a file or directory that could not be read, with its path relative to the
// documentation root.
func (c *Catalog) addProblem(root, path string, err error) {
	relative, relErr := filepath.Rel(root, path)
	if relErr != nil {
		relative = path
	}
	log.Printf("catalog: skipped %s: %v", filepath.ToSlash(relative), err)
	c.Problems = append(c.Problems, Problem{Path: filepath.ToSlash(relative), Message: problemMessage(err)})
}

// problemMessage returns an error text without the absolute path of the documentation root, so
// the server layout is not shown to readers.
func problemMessage(err error) string {
	var pathErr *fs.PathError
	if errors.As(err, &pathErr) {
		return pathErr.Op + ": " + pathErr.Err.Error()
	}
	return err.Error()
}

func readEntities(root, path string) ([]Entity, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	entities := make([]Entity, 0)
	decoder := yaml.NewDecoder(file)
	for {
		var raw map[string]any
		if err := decoder.Decode(&raw); err != nil {
			if err == io.EOF {
				break
			}
			return nil, err
		}
		if len(raw) == 0 {
			continue
		}
		entity := entityFromMap(root, path, raw)
		if entity.Metadata.Name != "" && entity.Kind != "" {
			entities = append(entities, entity)
		}
	}
	return entities, nil
}

func entityFromMap(root, path string, raw map[string]any) Entity {
	metadata := mapValue(raw["metadata"])
	spec := mapValue(raw["spec"])
	namespace := stringValue(metadata["namespace"])
	if namespace == "" {
		namespace = "default"
	}
	annotations := make(map[string]string)
	for key, value := range mapValue(metadata["annotations"]) {
		annotations[key] = stringValue(value)
	}
	catdoc := mapValue(raw["catdoc"])
	links := make([]Link, 0)
	if values, ok := metadata["links"].([]any); ok {
		for _, value := range values {
			link := mapValue(value)
			links = append(links, Link{URL: stringValue(link["url"]), Title: stringValue(link["title"]), Icon: stringValue(link["icon"]), Type: stringValue(link["type"])})
		}
	}
	relative, _ := filepath.Rel(root, path)
	return Entity{
		Kind: stringValue(raw["kind"]),
		Metadata: Metadata{
			Name:        stringValue(metadata["name"]),
			Namespace:   namespace,
			Title:       stringValue(metadata["title"]),
			Description: stringValue(metadata["description"]),
			Annotations: annotations,
			Links:       links,
		},
		Spec:       spec,
		DocsDir:    stringValue(catdoc["docs_dir"]),
		SourcePath: filepath.ToSlash(relative),
		Relations:  make([]Relation, 0),
	}
}

// assignHierarchy sets the domain, system, reference and path of every entity.
func (c *Catalog) assignHierarchy() {
	systemDirs := make(map[string]string)
	domainDirs := make(map[string]string)
	for _, entity := range c.Entities {
		directory := filepath.ToSlash(filepath.Dir(entity.SourcePath))
		switch strings.ToLower(entity.Kind) {
		case "system":
			systemDirs[directory] = strings.ToLower(entity.Metadata.Name)
		case "domain":
			domainDirs[directory] = strings.ToLower(entity.Metadata.Name)
		}
	}

	systemDomains := make(map[string]string)
	for index := range c.Entities {
		entity := &c.Entities[index]
		if !strings.EqualFold(entity.Kind, "system") {
			continue
		}
		entity.Domain = referenceName(stringValue(entity.Spec["domain"]))
		if entity.Domain == "" {
			entity.Domain = nearestOwner(domainDirs, entity.SourcePath)
		}
		systemDomains[strings.ToLower(entity.Metadata.Name)] = entity.Domain
	}

	for index := range c.Entities {
		entity := &c.Entities[index]
		kind := strings.ToLower(entity.Kind)
		name := strings.ToLower(entity.Metadata.Name)
		switch kind {
		case "domain":
			entity.Ref = refKey(kind, "", name)
			entity.Path = name
		case "system":
			entity.Ref = refKey(kind, "", name)
			entity.Path = systemPath(name, entity.Domain)
		default:
			entity.System = referenceName(stringValue(entity.Spec["system"]))
			if entity.System == "" {
				entity.System = nearestOwner(systemDirs, entity.SourcePath)
			}
			if entity.System != "" {
				entity.Domain = systemDomains[entity.System]
				entity.Ref = refKey(kind, entity.System, name)
				entity.Path = systemPath(entity.System, entity.Domain) + "/" + kind + "/" + name
			} else {
				entity.Ref = refKey(kind, "", name)
				entity.Path = kind + "/" + name
			}
		}
	}
}

// systemPath returns the hierarchy path of a system.
func systemPath(system, domain string) string {
	if domain == "" {
		return "system/" + system
	}
	return domain + "/" + system
}

// nearestOwner finds the closest directory, starting with the directory of the file itself,
// that defines a system or domain.
func nearestOwner(owners map[string]string, sourcePath string) string {
	directory := filepath.ToSlash(filepath.Dir(sourcePath))
	for {
		if owner, ok := owners[directory]; ok {
			return owner
		}
		if directory == "." || directory == "/" || directory == "" {
			return ""
		}
		directory = filepath.ToSlash(filepath.Dir(directory))
	}
}

func (c *Catalog) buildRelations() {
	for index := range c.Entities {
		entity := &c.Entities[index]
		spec := entity.Spec
		c.addReference(index, "ownedBy", "ownerOf", spec["owner"], "group")
		if entity.System != "" {
			c.addReference(index, "partOf", "hasPart", "system:"+entity.System, "system")
		}
		if strings.EqualFold(entity.Kind, "system") && entity.Domain != "" {
			c.addReference(index, "partOf", "hasPart", "domain:"+entity.Domain, "domain")
		}
		c.addReference(index, "partOf", "hasPart", spec["subcomponentOf"], "component")
		c.addReference(index, "partOf", "hasPart", spec["subdomainOf"], "domain")
		c.addReference(index, "memberOf", "hasMember", spec["memberOf"], "group")
		c.addReference(index, "hasMember", "memberOf", spec["members"], "user")
		c.addReference(index, "childOf", "parentOf", spec["parent"], "group")
		c.addReference(index, "parentOf", "childOf", spec["children"], "group")
		c.addReference(index, "dependsOn", "dependencyOf", spec["dependsOn"], "")
		c.addReference(index, "dependencyOf", "dependsOn", spec["dependencyOf"], "")
		c.addReference(index, "providesApi", "apiProvidedBy", spec["providesApis"], "api")
		c.addReference(index, "consumesApi", "apiConsumedBy", spec["consumesApis"], "api")
	}
}

func (c *Catalog) addReference(sourceIndex int, relationType, inverseType string, value any, defaultKind string) {
	values := []any{value}
	if list, ok := value.([]any); ok {
		values = list
	}
	for _, item := range values {
		target := stringValue(item)
		if target == "" {
			continue
		}
		source := &c.Entities[sourceIndex]
		kind, scope, name := parseRef(target, defaultKind)
		targetIndex, found := c.resolve(kind, scope, name, source.System)
		targetRef := refKey(kind, scope, name)
		if found {
			targetRef = c.Entities[targetIndex].Ref
		} else if scope == "" && source.System != "" && kind != "system" && kind != "domain" {
			targetRef = refKey(kind, source.System, name)
		}
		appendRelation(source, Relation{Type: relationType, TargetRef: targetRef})
		if found && targetIndex != sourceIndex {
			appendRelation(&c.Entities[targetIndex], Relation{Type: inverseType, TargetRef: source.Ref})
		}
	}
}

// resolve finds an entity for a reference written in catdoc.yaml. A reference without a system
// is looked up in the system of the referring entity first and among entities outside systems
// next. A reference without a kind matches any kind. Names that still start with "system." are
// resolved inside that system.
func (c *Catalog) resolve(kind, scope, name, sourceSystem string) (int, bool) {
	candidates := make([][2]string, 0, 3)
	if scope != "" {
		candidates = append(candidates, [2]string{scope, name})
	} else {
		if sourceSystem != "" {
			candidates = append(candidates, [2]string{sourceSystem, name})
		}
		candidates = append(candidates, [2]string{"", name})
		if prefix, rest, ok := strings.Cut(name, "."); ok {
			if _, isSystem := c.byRef[refKey("system", "", prefix)]; isSystem {
				candidates = append(candidates, [2]string{prefix, rest})
			}
		}
	}
	for _, candidate := range candidates {
		if kind != "" {
			if index, ok := c.byRef[refKey(kind, candidate[0], candidate[1])]; ok {
				return index, true
			}
			continue
		}
		for index, entity := range c.Entities {
			if strings.EqualFold(entity.System, candidate[0]) && strings.EqualFold(entity.Metadata.Name, candidate[1]) {
				return index, true
			}
		}
	}
	return 0, false
}

// parseRef splits "kind:system/name", "kind:name" or "name" into parts. The legacy namespace
// "default" is treated as no system.
func parseRef(value, defaultKind string) (string, string, string) {
	value = strings.ToLower(strings.TrimSpace(value))
	kind := strings.ToLower(defaultKind)
	name := value
	if left, right, ok := strings.Cut(value, ":"); ok {
		kind = left
		name = right
	}
	scope := ""
	if left, right, ok := strings.Cut(name, "/"); ok {
		scope = left
		name = right
	}
	if scope == "default" {
		scope = ""
	}
	return kind, scope, name
}

// referenceName returns the bare name from a reference such as "system:demo-system".
func referenceName(value string) string {
	_, _, name := parseRef(value, "")
	return name
}

func refKey(kind, scope, name string) string {
	if scope == "" {
		return strings.ToLower(kind) + ":" + strings.ToLower(name)
	}
	return strings.ToLower(kind) + ":" + strings.ToLower(scope) + "/" + strings.ToLower(name)
}

func appendRelation(entity *Entity, relation Relation) {
	for _, existing := range entity.Relations {
		if existing == relation {
			return
		}
	}
	entity.Relations = append(entity.Relations, relation)
}

func mapValue(value any) map[string]any {
	if result, ok := value.(map[string]any); ok {
		return result
	}
	return map[string]any{}
}

func stringValue(value any) string {
	if result, ok := value.(string); ok {
		return result
	}
	return ""
}
