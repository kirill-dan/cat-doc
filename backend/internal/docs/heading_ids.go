package docs

import (
	"fmt"
	"strings"
	"unicode"

	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/parser"
)

// headingIDs generates heading anchors that keep letters and digits of any alphabet, so
// headings in Cyrillic and other scripts get readable anchors. For Latin headings the result
// matches the default goldmark generator: letters are lowercased, spaces, "-" and "_" become
// "-", other characters are dropped and repeated anchors get the "-1", "-2" suffixes.
type headingIDs struct {
	values map[string]bool
}

// newHeadingIDs creates an anchor generator for a single document.
func newHeadingIDs() parser.IDs {
	return &headingIDs{values: map[string]bool{}}
}

// newParserContext creates a goldmark parser context that uses the heading anchor generator.
func newParserContext() parser.Context {
	return parser.NewContext(parser.WithIDs(newHeadingIDs()))
}

// Generate returns a unique anchor for the given heading text.
func (s *headingIDs) Generate(value []byte, kind ast.NodeKind) []byte {
	var builder strings.Builder
	for _, char := range strings.TrimSpace(string(value)) {
		switch {
		case unicode.IsLetter(char) || unicode.IsDigit(char):
			builder.WriteRune(unicode.ToLower(char))
		case unicode.IsSpace(char) || char == '-' || char == '_':
			builder.WriteRune('-')
		}
	}
	base := builder.String()
	if base == "" {
		if kind == ast.KindHeading {
			base = "heading"
		} else {
			base = "id"
		}
	}
	result := base
	for index := 1; s.values[result]; index++ {
		result = fmt.Sprintf("%s-%d", base, index)
	}
	s.values[result] = true
	return []byte(result)
}

// Put registers an explicit anchor so generated anchors do not repeat it.
func (s *headingIDs) Put(value []byte) {
	s.values[string(value)] = true
}
