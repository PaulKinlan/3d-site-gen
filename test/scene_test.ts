// scene_test.ts — the generator maps source → scene deterministically.
import { assert, assertEquals } from "jsr:@std/assert";
import {
  sceneFromSitemap,
  sceneFromLinks,
  sceneFromMarkdown,
} from "../src/scene.ts";

Deno.test("sceneFromLinks: hub + one area per unique link target", () => {
  const scene = sceneFromLinks("Site", [
    { href: "/about", text: "About" },
    { href: "/post", text: "Post" },
    { href: "/post", text: "Post (dupe)" }, // dedupe
  ]);
  assertEquals(scene.areas[0].id, "hub");
  assertEquals(scene.areas.length, 3); // hub + about + post
  assertEquals(scene.areas[0].portals.length, 2); // deduped portals (about + post)
  assert(scene.areas.some((a) => a.id === "about"));
});

Deno.test("sceneFromSitemap: hub + child areas", () => {
  const scene = sceneFromSitemap("Site", {
    path: "/",
    title: "Root",
    children: [{ path: "/a", title: "A" }, { path: "/b", title: "B" }],
  });
  assertEquals(scene.areas.length, 3); // hub + A + B
  assertEquals(scene.areas[0].portals.length, 2);
});

Deno.test("sceneFromMarkdown: sections with plaques", () => {
  const scene = sceneFromMarkdown("Doc", "# T\n\n## One\nbody one\n\n## Two\nbody two");
  assertEquals(scene.areas.length, 3); // hub + One + Two
  assert(scene.areas.some((a) => a.plaques[0]?.heading === "One"));
});
