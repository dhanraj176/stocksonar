import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Notice, StatusMessage } from "./status-message";

function classesOf(html: string): string[] {
  return (html.match(/^<\w+\b[^>]*\sclass="([^"]*)"/)?.[1] ?? "").split(/\s+/);
}

describe("StatusMessage", () => {
  it("is a polite live region even when empty", () => {
    const html = renderToStaticMarkup(<StatusMessage>{null}</StatusMessage>);

    expect(html).toMatch(/^<p\b[^>]*\saria-live="polite"/);
    // Reserves a line so the form doesn't jump when a message appears.
    expect(classesOf(html)).toContain("min-h-5");
  });

  it("shows an error in the danger color", () => {
    const html = renderToStaticMarkup(<StatusMessage tone="error">Email or password is incorrect.</StatusMessage>);

    expect(html).toContain("Email or password is incorrect.");
    expect(classesOf(html)).toContain("text-danger");
  });

  it("shows a success message in the success color", () => {
    const html = renderToStaticMarkup(<StatusMessage tone="success">Invite created.</StatusMessage>);

    expect(html).toContain("Invite created.");
    expect(classesOf(html)).toContain("text-success");
  });

  it("uses no tone color by default", () => {
    const classes = classesOf(renderToStaticMarkup(<StatusMessage>Saved.</StatusMessage>));

    expect(classes).not.toContain("text-danger");
    expect(classes).not.toContain("text-success");
  });
});

describe("Notice", () => {
  it("is a bordered warning box that isn't a live region", () => {
    const html = renderToStaticMarkup(<Notice tone="warning">AAPL is 62% of your portfolio.</Notice>);

    expect(html).toContain("AAPL is 62% of your portfolio.");
    expect(html).not.toContain("aria-live");
    // The tone is asserted through data-tone, not a class name, so restyles don't break this test.
    expect(html).toMatch(/^<div\b[^>]*\sdata-tone="warning"/);
  });

  it.each(["error", "info"] as const)("marks the %s tone with data-tone", (tone) => {
    const html = renderToStaticMarkup(<Notice tone={tone}>Message.</Notice>);

    expect(html).toMatch(new RegExp(`^<div\\b[^>]*\\sdata-tone="${tone}"`));
  });
});
