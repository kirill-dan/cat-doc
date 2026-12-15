package docs

import (
	"bytes"
	"fmt"
	stdhtml "html"
	"regexp"
	"strconv"
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	goldhtml "github.com/yuin/goldmark/renderer/html"
)

var (
	krokiFencePattern  = regexp.MustCompile("(?m)^ {0,3}```kroki-([a-zA-Z0-9_-]+)[ \\t]*\\r?\\n([\\s\\S]*?)^ {0,3}```[ \\t]*$")
	diagramPlaceholder = regexp.MustCompile(`(?:<p>)?CATDOCDIAGRAMPLACEHOLDER(\d+)END(?:</p>)?`)
)

// renderMarkdown converts Markdown to HTML. Kroki diagram fences are replaced with
// placeholders before parsing and restored after rendering, so the diagram source never
// passes through the Markdown parser. Embedding the source as an HTML block before parsing
// breaks on blank lines: CommonMark ends an HTML block at the first blank line and parses the
// rest of the diagram source as Markdown, which corrupts the text sent to Kroki.
func renderMarkdown(markdown []byte) ([]byte, error) {
	diagrams := make([]string, 0)
	prepared := krokiFencePattern.ReplaceAllStringFunc(string(markdown), func(block string) string {
		parts := krokiFencePattern.FindStringSubmatch(block)
		if len(parts) != 3 {
			return block
		}
		diagramType := strings.ToLower(parts[1])
		if diagramType == "puml" {
			diagramType = "plantuml"
		}
		source := strings.TrimSuffix(strings.ReplaceAll(parts[2], "\r\n", "\n"), "\n")
		diagrams = append(diagrams, fmt.Sprintf(`<div class="catdoc-diagram" data-diagram-type="%s" data-source="%s"></div>`,
			stdhtml.EscapeString(diagramType), stdhtml.EscapeString(source)))
		return fmt.Sprintf("\n\nCATDOCDIAGRAMPLACEHOLDER%dEND\n\n", len(diagrams)-1)
	})
	markdownParser := goldmark.New(
		goldmark.WithExtensions(extension.GFM),
		goldmark.WithParserOptions(parser.WithAutoHeadingID(), parser.WithAttribute()),
		goldmark.WithRendererOptions(goldhtml.WithUnsafe()),
	)
	var rendered bytes.Buffer
	if err := markdownParser.Convert([]byte(prepared), &rendered, parser.WithContext(newParserContext())); err != nil {
		return nil, err
	}
	result := diagramPlaceholder.ReplaceAllStringFunc(applyInlineAttributes(rendered.String()), func(match string) string {
		index, err := strconv.Atoi(diagramPlaceholder.FindStringSubmatch(match)[1])
		if err != nil || index < 0 || index >= len(diagrams) {
			return match
		}
		return diagrams[index]
	})
	return []byte(result), nil
}
