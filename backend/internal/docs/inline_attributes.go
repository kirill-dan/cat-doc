package docs

import (
	stdhtml "html"
	"regexp"
	"strings"
)

// attributeBlockPattern finds a "{ ... }" block in rendered HTML. Only blocks that follow an
// image or a link directly are used; every other block stays text.
var attributeBlockPattern = regexp.MustCompile(`\{([^{}<>\n]*)\}`)

// attributeTokenPattern matches one item of an attribute block: ".class", "#id", "key=value",
// `key="value"`, "key='value'" or a bare "key".
var attributeTokenPattern = regexp.MustCompile(`^\s*(?:([.#])([A-Za-z_][\w-]*)|([A-Za-z_][\w-]*)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"'{}]+)))?)`)

var imageTagEndPattern = regexp.MustCompile(`<img\b[^<>]*>$`)

type inlineAttribute struct {
	name  string
	value string
}

// applyInlineAttributes moves MkDocs attr_list blocks written right after an image or a link into
// the attributes of that element: ![Slide](a.jpg){ loading=lazy style="width: 100%" } and
// [Deck](a.pptx){ download }. Goldmark supports these blocks only on headings and prints them as
// text after images and links. Blocks in code are escaped by the renderer and never follow an
// <img> or </a> tag, so they stay unchanged.
func applyInlineAttributes(rendered string) string {
	matches := attributeBlockPattern.FindAllStringSubmatchIndex(rendered, -1)
	for index := len(matches) - 1; index >= 0; index-- {
		match := matches[index]
		start, end := match[0], match[1]
		attributes, ok := parseInlineAttributes(stdhtml.UnescapeString(rendered[match[2]:match[3]]))
		if !ok {
			continue
		}
		before := rendered[:start]
		if tag := imageTagEndPattern.FindStringIndex(before); tag != nil {
			updated := withAttributes(before[tag[0]:], attributes)
			rendered = before[:tag[0]] + updated + rendered[end:]
			continue
		}
		if strings.HasSuffix(before, "</a>") {
			open := strings.LastIndex(before, "<a ")
			if alternative := strings.LastIndex(before, "<a>"); alternative > open {
				open = alternative
			}
			if open < 0 {
				continue
			}
			closing := strings.Index(before[open:], ">")
			if closing < 0 {
				continue
			}
			tag := before[open : open+closing+1]
			rendered = before[:open] + withAttributes(tag, attributes) + before[open+closing+1:] + rendered[end:]
		}
	}
	return rendered
}

// parseInlineAttributes reads an attribute block. It returns false when the block contains
// anything else, so text such as "{ status: null }" is never treated as attributes.
func parseInlineAttributes(body string) ([]inlineAttribute, bool) {
	attributes := make([]inlineAttribute, 0)
	rest := body
	for strings.TrimSpace(rest) != "" {
		token := attributeTokenPattern.FindStringSubmatchIndex(rest)
		if token == nil {
			return nil, false
		}
		part := func(group int) string {
			if token[2*group] < 0 {
				return ""
			}
			return rest[token[2*group]:token[2*group+1]]
		}
		switch {
		case part(1) == ".":
			attributes = append(attributes, inlineAttribute{name: "class", value: part(2)})
		case part(1) == "#":
			attributes = append(attributes, inlineAttribute{name: "id", value: part(2)})
		default:
			attributes = append(attributes, inlineAttribute{name: strings.ToLower(part(3)), value: part(4) + part(5) + part(6)})
		}
		next := rest[token[1]:]
		if next != "" && !strings.HasPrefix(next, " ") && !strings.HasPrefix(next, "\t") {
			return nil, false
		}
		rest = next
	}
	return attributes, len(attributes) > 0
}

// withAttributes adds attributes to an opening tag. Classes are added to the existing class list;
// other attributes replace an attribute with the same name.
func withAttributes(tag string, attributes []inlineAttribute) string {
	selfClosing := strings.HasSuffix(tag, "/>")
	body := strings.TrimSuffix(strings.TrimSuffix(tag, "/>"), ">")
	body = strings.TrimRight(body, " ")
	classes := make([]string, 0)
	if existing := attributeValue(body, "class"); existing != "" {
		classes = append(classes, strings.Fields(stdhtml.UnescapeString(existing))...)
	}
	for _, attribute := range attributes {
		if attribute.name == "class" {
			classes = append(classes, attribute.value)
			continue
		}
		body = removeAttribute(body, attribute.name)
		body += " " + attribute.name + `="` + stdhtml.EscapeString(attribute.value) + `"`
	}
	if len(classes) > 0 {
		body = removeAttribute(body, "class")
		body += ` class="` + stdhtml.EscapeString(strings.Join(classes, " ")) + `"`
	}
	if selfClosing {
		return body + " />"
	}
	return body + ">"
}

// attributeValue returns the value of a double-quoted attribute in a tag.
func attributeValue(tag, name string) string {
	match := regexp.MustCompile(`\s` + regexp.QuoteMeta(name) + `="([^"]*)"`).FindStringSubmatch(tag)
	if match == nil {
		return ""
	}
	return match[1]
}

// removeAttribute removes an attribute from a tag, quoted or bare.
func removeAttribute(tag, name string) string {
	return regexp.MustCompile(`\s`+regexp.QuoteMeta(name)+`(?:="[^"]*"|='[^']*'|=[^\s>]+)?(?:\s|$)`).ReplaceAllStringFunc(tag, func(match string) string {
		if strings.HasSuffix(match, " ") || strings.HasSuffix(match, "\t") {
			return " "
		}
		return ""
	})
}
