import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeSource as cliNormalizeSource,
  parseLinkSource,
  parseSitemapSource,
  type Scene,
  sceneFromLinks,
  sceneFromMarkdown,
  sceneFromSitemap,
} from "../src/scene.ts";
import { normalizeSource as browserNormalizeSource } from "../public/scene-generator.js";

/** Assert `fn` throws an `Error`, optionally with `message` in its text. */
function assertThrows(fn: () => unknown, message?: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof Error, "throws an Error instance");
    if (message !== undefined) {
      assert.ok(
        error.message.includes(message),
        `expected error message to include ${JSON.stringify(message)}, got ${
          JSON.stringify(error.message)
        }`,
      );
    }
    return true;
  });
}

test("CLI and browser use one normalization contract for output and errors", () => {
  assert.strictEqual(cliNormalizeSource, browserNormalizeSource);

  const vectors = [
    ["sitemap", '{"title":"Parity","urls":["/one","/two"]}'],
    ["links", '[{"href":"/one","text":"One"},"/two"]'],
    ["markdown", "# Parity\n\nIntro.\n\n## One\n\nBody."],
  ] as const;
  for (const [kind, input] of vectors) {
    assert.deepStrictEqual(
      cliNormalizeSource(kind, input),
      browserNormalizeSource(kind, input),
    );
  }

  const invalidVectors = [
    ["sitemap", "", "Enter a sitemap before generating."],
    ["sitemap", "not-json", "The sitemap must be valid JSON or XML."],
    ["sitemap", "42", "The sitemap root must be an object."],
    ["links", "", "Enter at least one link before generating."],
    ["unknown", "text", "Unsupported source type: unknown"],
  ] as const;
  for (const [kind, input, message] of invalidVectors) {
    for (const normalize of [cliNormalizeSource, browserNormalizeSource]) {
      assertThrows(() => normalize(kind, input), message);
    }
  }
});

test("links create unique rooms with reciprocal portals and geometry", () => {
  const scene = sceneFromLinks("Site", [
    { href: "/about", text: "About" },
    { href: "/post", text: "Post" },
    { href: "/post", text: "Duplicate label" },
  ]);
  assert.deepStrictEqual(scene.areas.length, 3);
  assert.deepStrictEqual(scene.areas[0].portals.length, 2);
  assert.deepStrictEqual(
    scene.areas.find((area) => area.id === "post")?.portals[0].targetArea,
    "hub",
  );
  assert(
    scene.areas.every((area) =>
      area.room.width >= 12 && area.room.height === 6
    ),
  );
  assert.deepStrictEqual(
    scene.areas.find((area) => area.id === "about")?.plaques[0].href,
    "/about",
  );
});

test("link-list parser accepts HTML, JSON, Markdown and plain lines", () => {
  assert.deepStrictEqual(parseLinkSource('<a href="/a">Alpha</a>')[0], {
    href: "/a",
    text: "Alpha",
  });
  assert.deepStrictEqual(
    parseLinkSource('[{"href":"/b","text":"Beta"}]')[0].text,
    "Beta",
  );
  assert.deepStrictEqual(parseLinkSource("[Gamma](/c)")[0], {
    href: "/c",
    text: "Gamma",
  });
  assert.deepStrictEqual(parseLinkSource("/d | Delta")[0], { href: "/d", text: "Delta" });
  assertThrows(() => parseLinkSource(""));
});

test("nested sitemap creates a room for every node and parent/child travel", () => {
  const scene = sceneFromSitemap("Site", {
    path: "/",
    title: "Root",
    children: [{
      path: "/docs",
      title: "Docs",
      children: [{ path: "/docs/api", title: "API" }],
    }],
  });
  assert.deepStrictEqual(scene.areas.map((area) => area.id), ["hub", "docs", "docs-api"]);
  assert.deepStrictEqual(
    scene.areas.find((area) => area.id === "docs")?.portals.map((portal) =>
      portal.targetArea
    ),
    ["hub", "docs-api"],
  );
  assert.deepStrictEqual(
    scene.areas.find((area) => area.id === "docs-api")?.plaques[0].body,
    "Path: /docs/api",
  );
});

test("sitemap parser accepts XML and flat JSON URL lists", () => {
  const xml = parseSitemapSource(
    "<urlset><url><loc>https://example.com/docs</loc></url><url><loc>https://example.com/about</loc></url></urlset>",
  );
  assert.deepStrictEqual(xml.children?.length, 2);
  assert.deepStrictEqual(xml.children?.[0].title, "Docs");
  const json = parseSitemapSource(
    '{"urls":["/one", {"path":"/two","title":"Second"}]}',
  );
  assert.deepStrictEqual(json.children?.[1].title, "Second");
});

test("every generated portal has a reciprocal return portal", () => {
  const scenes: Scene[] = [
    cliNormalizeSource("links", "/one | One\n/two | Two"),
    cliNormalizeSource(
      "sitemap",
      '{"path":"/","title":"Root","children":[{"path":"/one","title":"One","children":[{"path":"/one/two","title":"Two"}]}]}',
    ),
    cliNormalizeSource("markdown", "# Root\n\n## One\n\n### Two"),
  ];
  for (const scene of scenes) {
    for (const area of scene.areas) {
      for (const portal of area.portals) {
        const destination = scene.areas.find((candidate) =>
          candidate.id === portal.targetArea
        );
        assert(destination, `${portal.id} has a destination room`);
        assert(
          destination.portals.some((candidate) =>
            candidate.targetArea === area.id
          ),
          `${portal.id} has a reciprocal return portal`,
        );
      }
    }
  }
});

test("markdown hierarchy becomes connected section rooms with plaque content", () => {
  const scene = sceneFromMarkdown(
    "Doc",
    "# Field Notes\n\nIntro text.\n\n## One\nbody one\n\n### Detail\nNested body\n\n## Two\nbody two",
  );
  assert.deepStrictEqual(scene.name, "Field Notes");
  assert.deepStrictEqual(scene.areas.length, 4);
  assert.deepStrictEqual(scene.areas[0].plaques[0].body, "Intro text.");
  assert.deepStrictEqual(
    scene.areas.find((area) => area.id === "one")?.portals.map((portal) =>
      portal.targetArea
    ),
    ["hub", "detail"],
  );
  assert.deepStrictEqual(
    scene.areas.find((area) => area.id === "detail")?.plaques[0].body,
    "Nested body",
  );
});
