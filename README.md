# 3D Site Generator

Turn a sitemap, link list, or Markdown outline into a connected, navigable
Three.js experience. Every source item is normalised to Scene JSON, given room
geometry, rendered as a room with content plaques, and connected with visible
portal doorways.

The static app in `docs/` is the deployable build: GitHub Pages serves it from
`main`, and the same directory is the asset directory for Cloudflare Workers
Static Assets (see [Deployment](#deployment)). It performs generation in the
browser; source content is not uploaded.

## Prerequisites

- Node.js 22.18 or newer. The build, CLI, local server, and unit tests are
  TypeScript files that Node runs directly through built-in type stripping, so
  there is no compile step.
- Chrome or Chromium, only for the browser acceptance test. Set `CHROME_BIN`
  (or `CHROMIUM_PATH`/`CHROME_PATH`) if it is not in a standard location.

## Supported source input

| Source | Accepted forms | Mapping |
|---|---|---|
| Sitemap | nested JSON, `{ "urls": [...] }`, JSON arrays, standard XML `<urlset>` | every node/URL is a room; hierarchy creates two-way portals |
| Link list | HTML anchors, JSON arrays, Markdown links, one URL per line (`url | label`) | every unique target is a room connected to the hub |
| Markdown | `#` document title and `##`–`######` section hierarchy | every section is a room; prose becomes a plaque; nesting creates portals |

The normalised version-1 Scene JSON contains `areas`, and every area has a
`room` (`position`, `width`, `depth`, `height`), `portals`, and `plaques`.
Every portal produced by the sitemap, link, or Markdown normaliser has a
reciprocal return portal, and generation verifies that invariant before
returning a scene. There is no one-way/directed source syntax today.
Hand-authored Scene JSON loaded directly into the viewer is treated as an
explicit graph and is not rewritten, so such authored data may intentionally
omit a return. The viewer also hydrates older version-1 fixtures that do not yet
contain explicit room geometry.

## Browser app

```sh
npm install
npm run build          # rebuild docs/ from public/ and scenes/
npm run typecheck      # tsc --noEmit
npm test               # unit tests, then the browser acceptance test
npm run test:unit      # node:test unit tests only
npm run test:browser   # browser acceptance test only

npm run serve          # serves public/ on 127.0.0.1; PORT overrides 8000
# open http://127.0.0.1:8000
```

The viewer uses a vendored Three.js module, so the Pages build and browser tests
do not depend on a CDN.

### Controls

- **Orbit:** pointer drag rotates, wheel zooms, and arrow keys rotate.
- **Walk:** pointer drag looks, W/A/S/D or arrow keys move within room bounds,
  and the wheel moves forward/back.
- **Portals:** hover shows the destination; click travels and updates the area
  hash. The visible portal list supports Tab and Enter for keyboard navigation.
- **Deep links:** `#area-id` opens a generated area and follows hash changes.
- **No WebGL:** the complete plaque content and portal navigation remain usable
  as semantic HTML beside a clear fallback message.

## CLI

```sh
# file paths and http(s) URLs are accepted
npm run gen -- sitemap scenes/sample-sitemap.json --out scenes/out.json
npm run gen -- links links.html --out scenes/out.json
npm run gen -- markdown scenes/sample-outline.md --out scenes/out.json
```

`npm run gen -- …` is shorthand for `node generate.ts …`.

Without `--out`, JSON is written to stdout. The CLI and browser both import
`public/scene-generator.js`; source parsing, validation errors, and Scene JSON
therefore follow one runtime contract rather than parallel implementations.

## Dated real-site examples

The repository includes link-list, Markdown, and sitemap inputs derived from
public `aifoc.us` pages on 2026-08-14:

- `scenes/aifoc-us-links-2026-08-14.json`
- `scenes/aifoc-us-markdown-2026-08-14.md`
- `scenes/aifoc-us-sitemap-2026-08-14.json`

`scenes/aifoc-us-provenance-2026-08-14.md` records the retrieval date, live
homepage and sitemap URLs, selection method, and content boundary.

## Project structure

- `public/scene-generator.js` — environment-neutral normalisation contract
  imported by both the browser and CLI.
- `src/scene.ts` — TypeScript Scene interfaces and re-exports of the shared
  contract.
- `public/viewer.js` — Three.js room/plaque/portal renderer and controls.
- `public/app.js`, `public/index.html`, `public/styles.css` — generator UI and
  semantic fallback navigation.
- `build.ts` — reproducibly copies the app and fixtures to `docs/` for GitHub
  Pages and Cloudflare Workers.
- `generate.ts` — source → Scene JSON command-line tool.
- `serve.ts` — local static server for `public/` (127.0.0.1 only).
- `wrangler.jsonc` — Cloudflare Workers Static Assets configuration.
- `test/scene_test.ts` — deterministic normaliser/parser tests.
- `test/serve_test.ts` — local server content-type, 404, and path-traversal
  tests.
- `test/browser.test.mjs` — real Chromium/Playwright interaction acceptance.
- `test/screenshots/` — browser captures before generation, after 3D portal
  navigation, and in WebGL fallback mode.

## Validation

`npm test` runs the `node:test` unit tests and the browser acceptance suite. The
browser suite starts the local Node server on an isolated port and uses system
Chromium with SwiftShader. It submits all three source types, checks the generated room and
plaque data plus rendered geometry, exercises orbit and walk camera movement,
hovers/clicks a projected 3D portal, verifies area/hash/visible-room changes,
and tests portal navigation with WebGL unavailable.

Continuous integration (`.github/workflows/ci.yml`) runs the typecheck, the unit
tests, a rebuild that fails if `docs/` is out of date, a Wrangler dry-run
deploy, and the browser acceptance suite on every pull request and push to
`main`.

## Deployment

`npm run build` regenerates `docs/` from `public/` and `scenes/`. Commit the
result: CI fails when the committed `docs/` differs from a fresh build.

### Cloudflare Workers Static Assets

`wrangler.jsonc` describes an assets-only Worker named `3d-site-gen`. It has no
Worker script; Cloudflare serves the files in `docs/` directly.

```sh
npm run deploy:dry-run   # build, then validate and package without uploading
npx wrangler login       # once, or set CLOUDFLARE_API_TOKEN
npm run deploy           # build, then wrangler deploy
```

With `workers_dev` enabled, the site is published at
`https://3d-site-gen.<your-subdomain>.workers.dev`, where `<your-subdomain>` is
the workers.dev subdomain of the Cloudflare account you deploy to. Deployment is
a manual step; CI only performs the dry run and holds no Cloudflare
credentials.

### GitHub Pages

GitHub Pages serves the committed `docs/` directory from the `main` branch, so
merging a rebuilt `docs/` updates that copy without a separate deploy step.
