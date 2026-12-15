package docs

import (
	"os"
	"path/filepath"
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

func TestRenderMarkdownUsesExplicitHeadingID(t *testing.T) {
	markdown := []byte("### Фактическая сумма {#final-amount}\n")
	rendered, err := renderMarkdown(markdown)
	if err != nil {
		t.Fatalf("renderMarkdown() returned an error: %v", err)
	}
	expected := `<h3 id="final-amount">Фактическая сумма</h3>`
	if !strings.Contains(string(rendered), expected) {
		t.Errorf("rendered Markdown does not contain %q: %s", expected, rendered)
	}
}

func TestPageOutlineUsesExplicitHeadingID(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "page.md"), []byte("# Page\n\n### Фактическая сумма {#final-amount}\n\nText\n"), 0o644); err != nil {
		t.Fatalf("os.WriteFile() returned an error: %v", err)
	}
	outline, err := PageOutline(root, "page.md")
	if err != nil {
		t.Fatalf("PageOutline() returned an error: %v", err)
	}
	section := outline.Sections[len(outline.Sections)-1]
	if section.Heading != "Фактическая сумма" || section.Anchor != "final-amount" {
		t.Errorf("unexpected section heading %q and anchor %q", section.Heading, section.Anchor)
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

func TestRenderMarkdownGeneratesReadableHeadingAnchors(t *testing.T) {
	markdown := []byte("## Успешный процессинг для бэкенда\n\n## Internal API\n\n## Internal API\n\n## Статусы {#statuses}\n\n## Пример `manifest.json`\n")
	rendered, err := renderMarkdown(markdown)
	if err != nil {
		t.Fatalf("renderMarkdown() returned an error: %v", err)
	}
	output := string(rendered)
	for _, expected := range []string{
		`id="успешный-процессинг-для-бэкенда"`,
		`id="internal-api"`,
		`id="internal-api-1"`,
		`id="statuses"`,
		`id="пример-manifestjson"`,
	} {
		if !strings.Contains(output, expected) {
			t.Errorf("rendered Markdown does not contain %q: %s", expected, output)
		}
	}
}

func TestRenderMarkdownAppliesInlineAttributes(t *testing.T) {
	markdown := []byte(strings.Join([]string{
		`![Slide 1](assets/slide-01.jpg){ loading=lazy style="display: block; width: 100%;" }`,
		"",
		"Source: [deck.pptx](deck.pptx){ download }",
		"",
		"[Guide](guide.md){ .button .wide #start-guide target=_blank }",
		"",
		"Response `{ transactionOrderUid: null }` and text { status: null }.",
		"",
		"```json",
		`![x](y.png){ loading=lazy }`,
		"```",
	}, "\n"))
	rendered, err := renderMarkdown(markdown)
	if err != nil {
		t.Fatalf("renderMarkdown() returned an error: %v", err)
	}
	html := string(rendered)
	for _, expected := range []string{
		`<img src="assets/slide-01.jpg" alt="Slide 1" loading="lazy" style="display: block; width: 100%;">`,
		`<a href="deck.pptx" download="">deck.pptx</a>`,
		`<a href="guide.md" id="start-guide" target="_blank" class="button wide">Guide</a>`,
		`<code>{ transactionOrderUid: null }</code>`,
		`text { status: null }.`,
		`![x](y.png){ loading=lazy }`,
	} {
		if !strings.Contains(html, expected) {
			t.Errorf("rendered Markdown does not contain %q:\n%s", expected, html)
		}
	}
	if strings.Contains(html, "</a>{") || strings.Contains(html, "\">{") {
		t.Errorf("an attribute block stayed as text:\n%s", html)
	}
}
