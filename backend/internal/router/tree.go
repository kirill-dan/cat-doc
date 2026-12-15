package router

import (
	"net/http"
	"strings"
)

// Kind tells the controller what a route serves.
type Kind int

const (
	// KindAPI is a backend method registered by an API module.
	KindAPI Kind = iota + 1
	// KindApp is an address of the web application: the home page, an entity, a tab or a
	// documentation page. The controller answers with the application page.
	KindApp
	// KindAsset is a file of the frontend build.
	KindAsset
	// KindAttachment is a file that a documentation page links to or shows: an image, a
	// presentation, a diagram source.
	KindAttachment
)

// String returns the name of the route kind used in /api/route answers and logs.
func (kind Kind) String() string {
	switch kind {
	case KindAPI:
		return "api"
	case KindApp:
		return "app"
	case KindAsset:
		return "asset"
	case KindAttachment:
		return "attachment"
	}
	return "none"
}

// HandlerFunc handles an API request with the catalog snapshot that was current when the
// request arrived, so one request never sees two different catalogs.
type HandlerFunc func(w http.ResponseWriter, r *http.Request, snapshot *Snapshot)

// route is the target of an address in the route table.
type route struct {
	kind Kind
	// handlers maps HTTP methods to API handlers.
	handlers map[string]HandlerFunc
	// file is the absolute path of an asset or an attachment.
	file string
	// base is the absolute documentation directory an attachment must stay inside.
	base string
}

// node is a node of the route tree. Every node is one path segment.
type node struct {
	children map[string]*node
	// rest matches all remaining segments; it is created by a "*" segment in an API pattern.
	rest  *node
	route *route
}

// insert adds a route for the segments. The first route added for an address wins, so API
// methods registered in code cannot be shadowed by a file or a page of the documentation.
func (n *node) insert(segments []string, target *route) {
	current := n
	for _, segment := range segments {
		if segment == "*" {
			if current.rest == nil {
				current.rest = &node{}
			}
			current = current.rest
			break
		}
		if current.children == nil {
			current.children = make(map[string]*node)
		}
		child, ok := current.children[segment]
		if !ok {
			child = &node{}
			current.children[segment] = child
		}
		current = child
	}
	if current.route == nil {
		current.route = target
		return
	}
	if current.route.kind == KindAPI && target.kind == KindAPI {
		for method, handler := range target.handlers {
			if _, exists := current.route.handlers[method]; !exists {
				current.route.handlers[method] = handler
			}
		}
	}
}

// lookup finds the route for the segments. A segment matches a child with the same name first
// and a child with the lowercase name next, because entity names in catalog addresses are
// case-insensitive. A "*" node matches when no exact path exists.
func (n *node) lookup(segments []string) *route {
	if len(segments) == 0 {
		if n.route != nil {
			return n.route
		}
		return nil
	}
	if child, ok := n.children[segments[0]]; ok {
		if found := child.lookup(segments[1:]); found != nil {
			return found
		}
	}
	if lower := strings.ToLower(segments[0]); lower != segments[0] {
		if child, ok := n.children[lower]; ok {
			if found := child.lookup(segments[1:]); found != nil {
				return found
			}
		}
	}
	if n.rest != nil {
		return n.rest.route
	}
	return nil
}

// splitPath turns a clean URL path into segments: "/" has none, "/catalog/a" has two.
func splitPath(path string) []string {
	trimmed := strings.Trim(path, "/")
	if trimmed == "" {
		return nil
	}
	return strings.Split(trimmed, "/")
}
