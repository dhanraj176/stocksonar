import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Badge } from "./badge";

describe("Badge", () => {
  it.each([
    ["success", "text-success"],
    ["danger", "text-danger"],
    ["muted", "text-muted"],
  ] as const)("names the %s tone in data-tone and uses its token color", (tone, colorClass) => {
    const html = renderToStaticMarkup(<Badge tone={tone}>Thesis weakened</Badge>);

    expect(html).toMatch(new RegExp(`^<span[^>]*\\sdata-tone="${tone}"`));
    expect(html).toContain(colorClass);
    expect(html).toContain(">Thesis weakened</span>");
  });

  it("uses only Ink & Paper token classes, never raw colors or gray scales", () => {
    const html = renderToStaticMarkup(<Badge tone="danger">x</Badge>);

    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|\b(gray|zinc|slate|neutral)-\d/i);
  });
});
