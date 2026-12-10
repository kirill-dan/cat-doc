package docs

import (
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
)

// Section is a part of a document that starts with a heading. The first section of a page
// may have no heading and contains the text before the first heading.
type Section struct {
	Heading string
	Anchor  string
	Level   int
	Text    string
}

// Outline is the searchable plain-text representation of a rendered Markdown page.
type Outline struct {
	Title    string
	Sections []Section
}

// PageOutline expands includes of a documentation page and splits it into plain-text sections.
// Heading anchors are produced by the same goldmark configuration as RenderPage, so they match
// the ids of the rendered HTML headings.
func PageOutline(root, relative string) (Outline, error) {
	page, err := loadPageSource(root, relative, nil)
	if err != nil {
		return Outline{}, err
	}
	content := krokiFencePattern.ReplaceAllString(page.content, "")
	source := []byte(content)
	markdownParser := goldmark.New(
		goldmark.WithExtensions(extension.GFM),
		goldmark.WithParserOptions(parser.WithAutoHeadingID(), parser.WithAttribute()),
	)
	document := markdownParser.Parser().Parse(text.NewReader(source), parser.WithContext(newParserContext()))

	outline := Outline{Sections: []Section{{}}}
	for node := document.FirstChild(); node != nil; node = node.NextSibling() {
		if heading, ok := node.(*ast.Heading); ok {
			headingText := strings.TrimSpace(plainText(heading, source))
			anchor := ""
			if id, found := heading.AttributeString("id"); found {
				switch value := id.(type) {
				case []byte:
					anchor = string(value)
				case string:
					anchor = value
				}
			}
			if heading.Level == 1 && outline.Title == "" {
				outline.Title = headingText
			}
			outline.Sections = append(outline.Sections, Section{Heading: headingText, Anchor: anchor, Level: heading.Level})
			continue
		}
		current := &outline.Sections[len(outline.Sections)-1]
		current.Text += plainText(node, source) + "\n"
	}
	for index := range outline.Sections {
		outline.Sections[index].Text = collapseSpaces(outline.Sections[index].Text)
	}
	return outline, nil
}

// plainText collects the visible text of a Markdown AST node, including code blocks and
// skipping raw HTML.
func plainText(node ast.Node, source []byte) string {
	var builder strings.Builder
	_ = ast.Walk(node, func(current ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			if current.Type() == ast.TypeBlock {
				builder.WriteByte('\n')
			}
			return ast.WalkContinue, nil
		}
		switch value := current.(type) {
		case *ast.HTMLBlock, *ast.RawHTML:
			return ast.WalkSkipChildren, nil
		case *ast.FencedCodeBlock, *ast.CodeBlock:
			lines := current.Lines()
			for index := 0; index < lines.Len(); index++ {
				segment := lines.At(index)
				builder.Write(segment.Value(source))
			}
			return ast.WalkSkipChildren, nil
		case *ast.Text:
			builder.Write(value.Segment.Value(source))
			if value.SoftLineBreak() || value.HardLineBreak() {
				builder.WriteByte(' ')
			}
		case *ast.String:
			builder.Write(value.Value)
		case *ast.AutoLink:
			builder.Write(value.URL(source))
		}
		return ast.WalkContinue, nil
	})
	return builder.String()
}

// collapseSpaces replaces runs of whitespace with single spaces.
func collapseSpaces(value string) string {
	return strings.Join(strings.Fields(value), " ")
}
