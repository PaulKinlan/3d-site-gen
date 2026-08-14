// scene.ts — the declarative scene model + the source→scene generator.
// Given simple source content (a sitemap, a list of links, or a markdown
// outline), produce a navigable 3D scene description the renderer consumes.

export interface ScenePortal {
  id: string;
  label: string;
  targetArea: string; // the area this portal navigates to
}

export interface ScenePlaque {
  id: string;
  heading: string;
  body: string;
}

export interface SceneArea {
  id: string;
  label: string;
  kind: "hub" | "page" | "section";
  portals: ScenePortal[];
  plaques: ScenePlaque[];
}

export interface Scene {
  version: 1;
  name: string;
  sourceKind: "sitemap" | "links" | "markdown";
  areas: SceneArea[];
}

// ---------- Source shapes ----------

export interface SitemapNode {
  path: string;
  title: string;
  children?: SitemapNode[];
}

export interface LinkItem {
  href: string;
  text: string;
}

// ---------- Normalisation ----------

/** A sitemap becomes a hub area whose sections are child areas + portals. */
export function sceneFromSitemap(name: string, root: SitemapNode): Scene {
  const areas: SceneArea[] = [];
  const hubPortals: ScenePortal[] = [];
  for (const child of root.children ?? []) {
    const id = slug(child.path);
    areas.push({
      id,
      label: child.title || child.path,
      kind: "section",
      plaques: [{ id: `${id}-p`, heading: child.title || child.path, body: `Path: ${child.path}` }],
      portals: [],
    });
    hubPortals.push({ id: `portal-${id}`, label: child.title || child.path, targetArea: id });
  }
  areas.unshift({
    id: "hub",
    label: name,
    kind: "hub",
    portals: hubPortals,
    plaques: [{ id: "hub-p", heading: name, body: "The site, laid out as rooms." }],
  });
  return { version: 1, name, sourceKind: "sitemap", areas };
}

/** A list of links becomes a hub with a portal per link target. */
export function sceneFromLinks(name: string, links: LinkItem[]): Scene {
  const areas: SceneArea[] = [];
  const hubPortals: ScenePortal[] = [];
  const areaIds = new Set<string>();
  const seenPortals = new Set<string>();
  for (const link of links) {
    const id = slug(link.href || "target");
    if (!areaIds.has(id)) {
      areaIds.add(id);
      areas.push({
        id,
        label: link.text || link.href,
        kind: "page",
        plaques: [{ id: `${id}-p`, heading: link.text || link.href, body: `Destination: ${link.href}` }],
        portals: [],
      });
    }
    const portalKey = id;
    if (!seenPortals.has(portalKey)) {
      seenPortals.add(portalKey);
      hubPortals.push({ id: `portal-${id}`, label: link.text || link.href, targetArea: id });
    }
  }
  areas.unshift({
    id: "hub",
    label: name,
    kind: "hub",
    portals: hubPortals,
    plaques: [{ id: "hub-p", heading: name, body: `${links.length} links, each a doorway.` }],
  });
  return { version: 1, name, sourceKind: "links", areas };
}

/** A markdown outline (## heading + paragraphs) becomes sections with plaques. */
export function sceneFromMarkdown(name: string, markdown: string): Scene {
  const areas: SceneArea[] = [];
  const hubPortals: ScenePortal[] = [];
  // Strip a leading `# ` title line so it doesn't leak into the first section.
  const body = markdown.replace(/^#\s+[^\n]*\n?/, "").trim();
  const sections = body.split(/^##\s+/m).filter((s) => s.trim().length > 0);
  for (const section of sections) {
    const lines = section.split("\n");
    const heading = lines[0].trim();
    const body = lines.slice(1).join(" ").trim().slice(0, 400) || "(no body)";
    const id = slug(heading || "section");
    areas.push({
      id,
      label: heading,
      kind: "section",
      plaques: [{ id: `${id}-p`, heading, body }],
      portals: [],
    });
    hubPortals.push({ id: `portal-${id}`, label: heading, targetArea: id });
  }
  areas.unshift({
    id: "hub",
    label: name,
    kind: "hub",
    portals: hubPortals,
    plaques: [{ id: "hub-p", heading: name, body: "The document, laid out as rooms." }],
  });
  return { version: 1, name, sourceKind: "markdown", areas };
}

// ---------- helpers ----------

function slug(value: string): string {
  return (value || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "untitled";
}

function dedupe(base: string, seen: Set<string>): { id: string; hadSeen: boolean } {
  let id = base;
  let i = 2;
  while (seen.has(id)) {
    id = `${base}-${i++}`;
  }
  const hadSeen = seen.has(id);
  seen.add(id);
  return { id, hadSeen };
}
