// Declarative source → 3D scene normalisation shared by the CLI contract.

export type SourceKind = "sitemap" | "links" | "markdown";

export interface ScenePosition {
  x: number;
  y: number;
  z: number;
}

export interface SceneRoom {
  position: ScenePosition;
  width: number;
  depth: number;
  height: number;
}

export interface ScenePortal {
  id: string;
  label: string;
  targetArea: string;
  wall: "north" | "east" | "south" | "west";
  offset: number;
}

export interface ScenePlaque {
  id: string;
  heading: string;
  body: string;
  href?: string;
}

export interface SceneArea {
  id: string;
  label: string;
  kind: "hub" | "page" | "section";
  room: SceneRoom;
  portals: ScenePortal[];
  plaques: ScenePlaque[];
}

export interface Scene {
  version: 1;
  name: string;
  sourceKind: SourceKind;
  areas: SceneArea[];
}

export interface SitemapNode {
  path: string;
  title: string;
  description?: string;
  children?: SitemapNode[];
}

export interface LinkItem {
  href: string;
  text: string;
}

/** Parse JSON/tree or standard XML sitemap text into the normalised source shape. */
export function parseSitemapSource(raw: string): SitemapNode {
  const text = raw.trim();
  if (!text) throw new Error("Enter a sitemap before generating.");
  if (text.startsWith("<")) {
    const entries = [...text.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map((
      match,
    ) => decodeEntities(match[1].trim()));
    if (!entries.length) {
      throw new Error("The XML sitemap contains no <loc> entries.");
    }
    return {
      path: "/",
      title: "Sitemap",
      children: entries.map((path) => ({ path, title: titleFromPath(path) })),
    };
  }
  const parsed = JSON.parse(text) as
    | SitemapNode
    | Array<string | SitemapNode>
    | {
      urls?: Array<string | SitemapNode>;
    };
  if (Array.isArray(parsed)) {
    return {
      path: "/",
      title: "Sitemap",
      children: parsed.map((entry) =>
        typeof entry === "string"
          ? { path: entry, title: titleFromPath(entry) }
          : entry
      ),
    };
  }
  if ("urls" in parsed && Array.isArray(parsed.urls)) {
    return {
      path: "/",
      title: "Sitemap",
      children: parsed.urls.map((entry) =>
        typeof entry === "string"
          ? { path: entry, title: titleFromPath(entry) }
          : entry
      ),
    };
  }
  return parsed as SitemapNode;
}

/** Parse JSON, HTML anchors, Markdown links or one-link-per-line input. */
export function parseLinkSource(raw: string): LinkItem[] {
  const text = raw.trim();
  if (!text) throw new Error("Enter at least one link before generating.");
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text) as Array<string | LinkItem>;
      if (Array.isArray(parsed)) {
        return parsed.map((entry) =>
          typeof entry === "string"
            ? { href: entry, text: titleFromPath(entry) }
            : entry
        );
      }
    } catch {
      // A Markdown link also starts with "["; parse it below.
    }
  }
  const anchors = [
    ...text.matchAll(
      /<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    ),
  ]
    .map((match) => ({
      href: decodeEntities(match[1]),
      text: decodeEntities(match[2].replace(/<[^>]+>/g, "").trim()) || match[1],
    }));
  if (anchors.length) return anchors;
  const markdownLinks = [...text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((
    match,
  ) => ({ href: match[2].trim(), text: match[1].trim() }));
  if (markdownLinks.length) return markdownLinks;
  return text.split("\n").map((line) => line.trim()).filter(Boolean).map(
    (line) => {
      const [href, ...label] = line.split(/\s*[|\t]\s*/);
      return { href, text: label.join(" ").trim() || titleFromPath(href) };
    },
  );
}

type AreaDraft = Omit<SceneArea, "room">;

/** Flatten every sitemap node into a connected room graph. */
export function sceneFromSitemap(name: string, root: SitemapNode): Scene {
  const areas: AreaDraft[] = [];
  const used = new Set<string>(["hub"]);

  const visit = (
    node: SitemapNode,
    parentId: string | null,
    isRoot = false,
  ): string => {
    const id = isRoot ? "hub" : uniqueSlug(node.path || node.title, used);
    const area: AreaDraft = {
      id,
      label: node.title || node.path || (isRoot ? name : "Untitled page"),
      kind: isRoot ? "hub" : "page",
      portals: [],
      plaques: [{
        id: `${id}-overview`,
        heading: node.title || node.path || name,
        body: node.description?.trim() || `Path: ${node.path || "/"}`,
        ...(node.path ? { href: node.path } : {}),
      }],
    };
    areas.push(area);

    if (parentId) {
      connect(area, areas.find((candidate) => candidate.id === parentId)!);
    }
    for (const child of node.children ?? []) visit(child, id);
    return id;
  };

  visit(root, null, true);
  return finishScene(name || root.title || "Site", "sitemap", areas);
}

/** Turn every unique link target into a room connected to the hub. */
export function sceneFromLinks(name: string, links: LinkItem[]): Scene {
  const hub: AreaDraft = {
    id: "hub",
    label: name,
    kind: "hub",
    portals: [],
    plaques: [{
      id: "hub-overview",
      heading: name,
      body: `${links.length} links mapped as connected rooms.`,
    }],
  };
  const areas: AreaDraft[] = [hub];
  const usedIds = new Set<string>(["hub"]);
  const targets = new Map<string, AreaDraft>();

  for (const link of links) {
    const href = link.href.trim();
    if (!href) continue;
    const key = canonicalHref(href);
    let area = targets.get(key);
    if (!area) {
      const id = uniqueSlug(href, usedIds);
      area = {
        id,
        label: link.text.trim() || href,
        kind: "page",
        portals: [],
        plaques: [{
          id: `${id}-overview`,
          heading: link.text.trim() || href,
          body: `Destination: ${href}`,
          href,
        }],
      };
      targets.set(key, area);
      areas.push(area);
      connect(hub, area);
    }
  }
  return finishScene(name || "Link collection", "links", areas);
}

/** Convert markdown heading hierarchy and content into connected section rooms. */
export function sceneFromMarkdown(name: string, markdown: string): Scene {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const title = lines.find((line) => /^#\s+/.test(line))?.replace(/^#\s+/, "")
    .trim();
  const sceneName = title || name || "Document";
  const hub: AreaDraft = {
    id: "hub",
    label: sceneName,
    kind: "hub",
    portals: [],
    plaques: [{
      id: "hub-overview",
      heading: sceneName,
      body: "Document sections mapped as connected rooms.",
    }],
  };
  const areas: AreaDraft[] = [hub];
  const usedIds = new Set<string>(["hub"]);
  const stack: Array<{ level: number; area: AreaDraft }> = [{
    level: 1,
    area: hub,
  }];
  let current = hub;
  let body: string[] = [];

  const flush = () => {
    const text = cleanMarkdown(body.join("\n"));
    if (!text) return;
    if (current === hub) current.plaques[0].body = text.slice(0, 800);
    else current.plaques[0].body = text.slice(0, 800);
    body = [];
  };

  for (const line of lines) {
    const match = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (!match) {
      body.push(line);
      continue;
    }
    const level = match[1].length;
    const heading = match[2].replace(/\s+#+$/, "").trim();
    if (level === 1) {
      if (heading !== title) body.push(heading);
      continue;
    }
    flush();
    const id = uniqueSlug(heading, usedIds);
    const area: AreaDraft = {
      id,
      label: heading,
      kind: "section",
      portals: [],
      plaques: [{ id: `${id}-content`, heading, body: "(no content)" }],
    };
    while (stack.length > 1 && stack.at(-1)!.level >= level) stack.pop();
    const parent = stack.at(-1)?.area ?? hub;
    connect(parent, area);
    areas.push(area);
    stack.push({ level, area });
    current = area;
  }
  flush();
  return finishScene(sceneName, "markdown", areas);
}

function connect(parent: AreaDraft, child: AreaDraft): void {
  parent.portals.push({
    id: `portal-${parent.id}-to-${child.id}`,
    label: child.label,
    targetArea: child.id,
    wall: "north",
    offset: 0,
  });
  child.portals.push({
    id: `portal-${child.id}-to-${parent.id}`,
    label: `Back to ${parent.label}`,
    targetArea: parent.id,
    wall: "south",
    offset: 0,
  });
}

function finishScene(
  name: string,
  sourceKind: SourceKind,
  drafts: AreaDraft[],
): Scene {
  const columns = Math.max(1, Math.ceil(Math.sqrt(drafts.length)));
  const areas = drafts.map((draft, index): SceneArea => {
    const width = Math.max(12, Math.min(24, 8 + draft.portals.length * 2.6));
    const room: SceneRoom = {
      position: {
        x: (index % columns) * 30,
        y: 0,
        z: Math.floor(index / columns) * 30,
      },
      width,
      depth: 12,
      height: 6,
    };
    const portals = draft.portals.map((portal, portalIndex, all) => ({
      ...portal,
      wall:
        portalIndex === all.length - 1 && portal.label.startsWith("Back to ")
          ? "south" as const
          : "north" as const,
      offset: (portalIndex - (all.length - 1) / 2) * 2.7,
    }));
    return { ...draft, room, portals };
  });
  return { version: 1, name, sourceKind, areas };
}

function cleanMarkdown(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, "Code example")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalHref(href: string): string {
  return href.replace(/\/$/, "") || "/";
}

function titleFromPath(path: string): string {
  try {
    const url = new URL(path, "https://example.invalid");
    const segment = url.pathname.split("/").filter(Boolean).at(-1) ||
      url.hostname || "Home";
    return decodeURIComponent(segment).replace(/[-_]+/g, " ").replace(
      /\b\w/g,
      (character) => character.toUpperCase(),
    );
  } catch {
    return path;
  }
}

function decodeEntities(value: string): string {
  return value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(
    /&gt;/g,
    ">",
  ).replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function uniqueSlug(value: string, seen: Set<string>): string {
  const base = slug(value);
  let id = base;
  let suffix = 2;
  while (seen.has(id)) id = `${base}-${suffix++}`;
  seen.add(id);
  return id;
}

function slug(value: string): string {
  return (value || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "untitled";
}
