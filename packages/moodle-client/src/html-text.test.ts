import { describe, expect, it } from "vitest";
import { htmlToText } from "./html-text.js";

describe("htmlToText", () => {
  it("reads the probed page body, link text kept and href dropped", () => {
    expect(htmlToText('<p>Page body <b>HTML</b> <a href="vscode://example/open">link</a></p>')).toBe("Page body HTML link");
  });
  it("drops script, style, head and comments", () => {
    const html = "<html><head><title>T</title></head><body><style>p{color:red}</style><p>Kept</p><script>alert(1)</script><!-- gone --></body></html>";
    expect(htmlToText(html)).toBe("Kept");
  });
  it("turns br, paragraphs, headings and list items into lines", () => {
    expect(htmlToText("<h2>Title</h2><p>One<br>Two</p><ul><li>a</li><li>b</li></ul>")).toBe("Title\nOne\nTwo\n- a\n- b");
  });
  it("decodes named and numeric entities", () => {
    expect(htmlToText("<p>&amp; &lt; &eacute; &#233; &#x2014; a&nbsp;b</p>")).toBe("& < é é — a b");
  });
  it("collapses runs of blank lines into one", () => {
    expect(htmlToText("<p>A</p><br><br><br><br><p>B</p>")).toBe("A\n\nB");
  });
  it("does not throw on an unclosed tag", () => {
    expect(() => htmlToText("<p>text <b")).not.toThrow();
    expect(htmlToText("<p>text <b")).toContain("text");
  });
});
