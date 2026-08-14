import { assert, assertEquals, assertThrows } from "jsr:@std/assert";
import {
  parseLinkSource,
  parseSitemapSource,
  sceneFromLinks,
  sceneFromMarkdown,
  sceneFromSitemap,
} from "../src/scene.ts";

Deno.test("links create unique rooms with reciprocal portals and geometry", () => {
  const scene = sceneFromLinks("Site", [
    { href: "/about", text: "About" },
    { href: "/post", text: "Post" },
    { href: "/post", text: "Duplicate label" },
  ]);
  assertEquals(scene.areas.length, 3);
  assertEquals(scene.areas[0].portals.length, 2);
  assertEquals(
    scene.areas.find((area) => area.id === "post")?.portals[0].targetArea,
    "hub",
  );
  assert(
    scene.areas.every((area) =>
      area.room.width >= 12 && area.room.height === 6
    ),
  );
  assertEquals(
    scene.areas.find((area) => area.id === "about")?.plaques[0].href,
    "/about",
  );
});

Deno.test("link-list parser accepts HTML, JSON, Markdown and plain lines", () => {
  assertEquals(parseLinkSource('<a href="/a">Alpha</a>')[0], {
    href: "/a",
    text: "Alpha",
  });
  assertEquals(
    parseLinkSource('[{"href":"/b","text":"Beta"}]')[0].text,
    "Beta",
  );
  assertEquals(parseLinkSource("[Gamma](/c)")[0], {
    href: "/c",
    text: "Gamma",
  });
  assertEquals(parseLinkSource("/d | Delta")[0], { href: "/d", text: "Delta" });
  assertThrows(() => parseLinkSource(""));
});

Deno.test("nested sitemap creates a room for every node and parent/child travel", () => {
  const scene = sceneFromSitemap("Site", {
    path: "/",
    title: "Root",
    children: [{
      path: "/docs",
      title: "Docs",
      children: [{ path: "/docs/api", title: "API" }],
    }],
  });
  assertEquals(scene.areas.map((area) => area.id), ["hub", "docs", "docs-api"]);
  assertEquals(
    scene.areas.find((area) => area.id === "docs")?.portals.map((portal) =>
      portal.targetArea
    ),
    ["hub", "docs-api"],
  );
  assertEquals(
    scene.areas.find((area) => area.id === "docs-api")?.plaques[0].body,
    "Path: /docs/api",
  );
});

Deno.test("sitemap parser accepts XML and flat JSON URL lists", () => {
  const xml = parseSitemapSource(
    "<urlset><url><loc>https://example.com/docs</loc></url><url><loc>https://example.com/about</loc></url></urlset>",
  );
  assertEquals(xml.children?.length, 2);
  assertEquals(xml.children?.[0].title, "Docs");
  const json = parseSitemapSource(
    '{"urls":["/one", {"path":"/two","title":"Second"}]}',
  );
  assertEquals(json.children?.[1].title, "Second");
});

Deno.test("markdown hierarchy becomes connected section rooms with plaque content", () => {
  const scene = sceneFromMarkdown(
    "Doc",
    "# Field Notes\n\nIntro text.\n\n## One\nbody one\n\n### Detail\nNested body\n\n## Two\nbody two",
  );
  assertEquals(scene.name, "Field Notes");
  assertEquals(scene.areas.length, 4);
  assertEquals(scene.areas[0].plaques[0].body, "Intro text.");
  assertEquals(
    scene.areas.find((area) => area.id === "one")?.portals.map((portal) =>
      portal.targetArea
    ),
    ["hub", "detail"],
  );
  assertEquals(
    scene.areas.find((area) => area.id === "detail")?.plaques[0].body,
    "Nested body",
  );
});
