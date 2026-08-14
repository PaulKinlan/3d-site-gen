# 3D Site Gen

Generate a navigable 3D experience from simple source content — a sitemap, the
links on a page, or a markdown outline. In the spirit of
[3d-io-demo-26](https://github.com/PaulKinlan/3d-io-demo-26) (a procedural
Three.js childhood bedroom), but generated on the fly: sections become rooms,
links become portals (doorways), headings become plaques. No external 3D models.

## How it maps source → scene

| Source | Scene |
|---|---|
| sitemap (`{path,title,children}`) | hub + one room per child |
| list of links (`<a href>` tags) | hub + one room per unique target |
| markdown outline (`## headings`) | hub + one room per section, body as plaques |

The generator (`generate.ts`) normalises any of these into a `Scene` JSON
(`version 1`, areas with portals + plaques). The viewer (`public/viewer.js`)
renders any scene JSON with Three.js: orbit camera, clickable doorway portals,
text plaques, hash deep-links (`#area-id`).

## Run

```sh
# generate a scene from a sitemap / links / markdown
deno task gen links scenes/sample-links.json --out scenes/out.json
deno task gen sitemap scenes/sample-sitemap.json
deno task gen markdown scenes/sample-outline.md

# serve the viewer
deno task serve   # http://127.0.0.1:8000
```

## Viewer controls

- drag to orbit, scroll to zoom
- click a yellow doorway to travel to that area
- `#area-id` deep-links navigate on load + on `hashchange`

## Structure

- `src/scene.ts` — the scene model + generators (sitemap/links/markdown)
- `generate.ts` — CLI pipeline: source → scene JSON
- `public/viewer.js` — Three.js renderer (procedural boxes/sprites, no models)
- `public/index.html` — demo with sample + aifoc.us + sitemap fixtures
- `scenes/` — pre-generated fixtures
- `test/scene_test.ts` — generator tests
