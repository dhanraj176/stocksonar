import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageTransition } from "./page-transition";

function rootClasses(html: string): string[] {
  return (html.match(/^<div\b[^>]*\sclass="([^"]*)"/)?.[1] ?? "").split(/\s+/);
}

describe("PageTransition", () => {
  it("renders its children inside the wrapper", () => {
    const html = renderToStaticMarkup(
      <PageTransition>
        <main>
          <h1>Title</h1>
          <p>Body</p>
        </main>
      </PageTransition>,
    );
    expect(html).toMatch(/^<div\b[^>]*><main><h1>Title<\/h1><p>Body<\/p><\/main><\/div>$/);
  });

  it("gives the wrapper the pop-in animation class and keeps it out of the layout", () => {
    const html = renderToStaticMarkup(
      <PageTransition>
        <p>Body</p>
      </PageTransition>,
    );
    expect(rootClasses(html)).toEqual(expect.arrayContaining(["pop-in-stagger", "contents"]));
  });
});
