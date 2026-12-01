package docs

import (
	"strings"
	"testing"
)

func TestRenderMarkdownRendersGFMTable(t *testing.T) {
	markdown := []byte("| Name | State |\n| --- | --- |\n| catalog-api | active |\n")
	rendered, err := renderMarkdown(markdown)
	if err != nil {
		t.Fatalf("renderMarkdown() returned an error: %v", err)
	}
	for _, expected := range []string{"<table>", "<th>Name</th>", "<td>catalog-api</td>"} {
		if !strings.Contains(string(rendered), expected) {
			t.Errorf("rendered Markdown does not contain %q: %s", expected, rendered)
		}
	}
}

func TestRenderMarkdownPreservesAndEscapesKrokiDiagram(t *testing.T) {
	markdown := []byte("```kroki-puml\nAlice -> Bob: <hello>\n\nBob --> Alice\n```")
	rendered, err := renderMarkdown(markdown)
	if err != nil {
		t.Fatalf("renderMarkdown() returned an error: %v", err)
	}
	output := string(rendered)
	for _, expected := range []string{
		`data-diagram-type="plantuml"`,
		`data-source="Alice -&gt; Bob: &lt;hello&gt;` + "\n\n" + `Bob --&gt; Alice"`,
	} {
		if !strings.Contains(output, expected) {
			t.Errorf("rendered Markdown does not contain %q: %s", expected, output)
		}
	}
	if strings.Contains(output, "CATDOCDIAGRAMPLACEHOLDER") {
		t.Errorf("rendered Markdown contains an unresolved diagram placeholder: %s", output)
	}
}
