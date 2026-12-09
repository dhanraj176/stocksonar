import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Checkbox, Field } from "./field";

function attr(html: string, tag: string, name: string): string | undefined {
  const element = html.match(new RegExp(`<${tag}\\b[^>]*>`))?.[0] ?? "";
  // Attribute names are case-insensitive in HTML (React may write autoComplete or autocomplete).
  return element.match(new RegExp(`\\s${name}="([^"]*)"`, "i"))?.[1];
}

describe("Field", () => {
  it("ties its label to its input", () => {
    const html = renderToStaticMarkup(<Field label="Email" name="email" />);

    const labelFor = attr(html, "label", "for");
    expect(labelFor).toBeTruthy();
    expect(attr(html, "input", "id")).toBe(labelFor);
    expect(html).toContain(">Email</label>");
  });

  it("passes input props through", () => {
    const html = renderToStaticMarkup(
      <Field label="Email" name="email" type="email" required autoComplete="email" />,
    );

    expect(attr(html, "input", "name")).toBe("email");
    expect(attr(html, "input", "type")).toBe("email");
    expect(attr(html, "input", "autoComplete")).toBe("email");
    expect(html).toMatch(/<input\b[^>]*\srequired=""/);
  });

  it("points aria-describedby at its hint", () => {
    const html = renderToStaticMarkup(<Field label="Password" name="password" hint="At least 8 characters." />);

    const describedBy = attr(html, "input", "aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain("At least 8 characters.");
  });

  it("has no aria-describedby without a hint", () => {
    const html = renderToStaticMarkup(<Field label="Email" name="email" />);

    expect(attr(html, "input", "aria-describedby")).toBeUndefined();
  });

  it("gives two fields different ids", () => {
    const html = renderToStaticMarkup(
      <>
        <Field label="Email" name="email" />
        <Field label="Password" name="password" />
      </>,
    );

    const ids = [...html.matchAll(/<input\b[^>]*\sid="([^"]*)"/g)].map((match) => match[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe("Checkbox", () => {
  it("wraps a checkbox input in its label", () => {
    const html = renderToStaticMarkup(<Checkbox label="Skip 2 failed rows" name="skip" value="on" />);

    expect(html).toMatch(/^<label\b[^>]*><input\b[^>]*\stype="checkbox"[^>]*\/>Skip 2 failed rows<\/label>$/);
    expect(attr(html, "input", "name")).toBe("skip");
  });
});
