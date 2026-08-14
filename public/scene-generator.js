// Environment-neutral source -> Scene JSON contract shared by the browser and CLI.
const SOURCE_KINDS = new Set(["sitemap", "links", "markdown"]);

export const examples = {
  sitemap: JSON.stringify({
    path: "/",
    title: "Knowledge Garden",
    description: "A connected map of the site.",
    children: [
      { path: "/guides", title: "Guides", children: [{ path: "/guides/webgl", title: "WebGL guide" }] },
      { path: "/about", title: "About" },
    ],
  }, null, 2),
  links: `<nav>\n  <a href="/about">About this project</a>\n  <a href="/articles/three-js">Building with Three.js</a>\n  <a href="https://example.com/contact">Contact</a>\n</nav>`,
  markdown: `# Field Notes\n\nA spatial notebook about the web.\n\n## The open web\n\nLinks turn separate documents into places you can explore.\n\n### Navigation\n\nPortals make those connections visible.\n\n## Experiments\n\nSmall prototypes reveal useful interaction patterns.`,
};

/** The single public normalisation entry point used by both runtimes. */
export function normalizeSource(kind, raw) {
  if (!SOURCE_KINDS.has(kind)) throw new Error(`Unsupported source type: ${kind}`);
  if (typeof raw !== "string") throw new Error("Source input must be text.");
  if (kind === "sitemap") {
    const root = parseSitemapSource(raw);
    return sceneFromSitemap(root.title || "Sitemap", root);
  }
  if (kind === "links") return sceneFromLinks("Link collection", parseLinkSource(raw).slice(0, 80));
  return sceneFromMarkdown("Document", raw);
}

/** Parse JSON/tree or standard XML sitemap text into the normalised source shape. */
export function parseSitemapSource(raw) {
  const text = raw.trim();
  if (!text) throw new Error("Enter a sitemap before generating.");
  if (text.startsWith("<")) {
    const entries = [...text.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)]
      .map((match) => decodeEntities(match[1].trim()))
      .filter(Boolean);
    if (!entries.length) throw new Error("The XML sitemap contains no <loc> entries.");
    return {
      path: "/",
      title: "Sitemap",
      children: entries.map((path) => ({ path, title: titleFromPath(path) })),
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("The sitemap must be valid JSON or XML.");
  }
  if (Array.isArray(parsed)) {
    return {
      path: "/",
      title: "Sitemap",
      children: parsed.map(normalizeSitemapEntry),
    };
  }
  if (!parsed || typeof parsed !== "object") throw new Error("The sitemap root must be an object.");
  if (Array.isArray(parsed.urls)) {
    return {
      path: "/",
      title: parsed.title || "Sitemap",
      description: parsed.description,
      children: parsed.urls.map(normalizeSitemapEntry),
    };
  }
  return parsed;
}

/** Parse JSON, HTML anchors, Markdown links or one-link-per-line input. */
export function parseLinkSource(raw) {
  const text = raw.trim();
  if (!text) throw new Error("Enter at least one link before generating.");
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed.map((entry) => typeof entry === "string" ? { href: entry, text: titleFromPath(entry) } : entry);
      }
    } catch {
      // Markdown links also begin with "["; continue with that parser.
    }
  }
  const anchors = [...text.matchAll(/<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({
      href: decodeEntities(match[1]),
      text: decodeEntities(match[2].replace(/<[^>]+>/g, "").trim()) || match[1],
    }));
  if (anchors.length) return anchors;
  const markdownLinks = [...text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)]
    .map((match) => ({ href: match[2].trim(), text: match[1].trim() }));
  if (markdownLinks.length) return markdownLinks;
  return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const [href, ...label] = line.split(/\s*[|\t]\s*/);
    return { href, text: label.join(" ").trim() || titleFromPath(href) };
  });
}

/** Flatten every sitemap node into a connected room graph. */
export function sceneFromSitemap(name, root) {
  const areas = [];
  const used = new Set(["hub"]);
  const visit = (node, parentId = null, isRoot = false) => {
    const id = isRoot ? "hub" : uniqueSlug(node.path || node.title, used);
    const label = node.title || node.path || (isRoot ? name : "Untitled page");
    const area = {
      id,
      label,
      kind: isRoot ? "hub" : "page",
      portals: [],
      plaques: [{
        id: `${id}-overview`,
        heading: node.title || node.path || name,
        body: String(node.description || `Path: ${node.path || "/"}`).trim(),
        ...(node.path ? { href: node.path } : {}),
      }],
    };
    areas.push(area);
    if (parentId) connect(areas.find((candidate) => candidate.id === parentId), area);
    for (const child of Array.isArray(node.children) ? node.children : []) visit(child, id);
  };
  visit(root, null, true);
  return finishScene(name || root.title || "Site", "sitemap", areas);
}

/** Turn every unique link target into a room connected to the hub. */
export function sceneFromLinks(name, links) {
  const hub = {
    id: "hub",
    label: name,
    kind: "hub",
    portals: [],
    plaques: [{ id: "hub-overview", heading: name, body: `${links.length} links mapped as connected rooms.` }],
  };
  const areas = [hub];
  const targets = new Map();
  const used = new Set(["hub"]);
  for (const item of links) {
    const href = String(item?.href || "").trim();
    if (!href) continue;
    const key = canonicalHref(href);
    if (targets.has(key)) continue;
    const label = String(item.text || href).trim();
    const id = uniqueSlug(href, used);
    const area = {
      id,
      label,
      kind: "page",
      portals: [],
      plaques: [{ id: `${id}-overview`, heading: label, body: `Destination: ${href}`, href }],
    };
    targets.set(key, area);
    areas.push(area);
    connect(hub, area);
  }
  return finishScene(name || "Link collection", "links", areas);
}

/** Convert Markdown heading hierarchy and content into connected section rooms. */
export function sceneFromMarkdown(name, markdown) {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const title = lines.find((line) => /^#\s+/.test(line))?.replace(/^#\s+/, "").trim();
  const sceneName = title || name || "Document";
  const hub = {
    id: "hub",
    label: sceneName,
    kind: "hub",
    portals: [],
    plaques: [{ id: "hub-overview", heading: sceneName, body: "Document sections mapped as connected rooms." }],
  };
  const areas = [hub];
  const used = new Set(["hub"]);
  const stack = [{ level: 1, area: hub }];
  let current = hub;
  let body = [];
  const flush = () => {
    const text = cleanMarkdown(body.join("\n"));
    if (text) current.plaques[0].body = text.slice(0, 800);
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
    if (level === 1) continue;
    flush();
    const id = uniqueSlug(heading, used);
    const area = {
      id,
      label: heading,
      kind: "section",
      portals: [],
      plaques: [{ id: `${id}-content`, heading, body: "(no content)" }],
    };
    while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
    connect(stack.at(-1)?.area || hub, area);
    areas.push(area);
    stack.push({ level, area });
    current = area;
  }
  flush();
  return finishScene(sceneName, "markdown", areas);
}

function connect(parent, child) {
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

function finishScene(name, sourceKind, drafts) {
  if (!drafts.length) throw new Error("The source did not produce any areas.");
  assertReciprocalPortals(drafts);
  const columns = Math.max(1, Math.ceil(Math.sqrt(drafts.length)));
  const areas = drafts.map((area, index) => {
    const room = {
      position: { x: (index % columns) * 30, y: 0, z: Math.floor(index / columns) * 30 },
      width: Math.max(12, Math.min(24, 8 + area.portals.length * 2.6)),
      depth: 12,
      height: 6,
    };
    const portals = area.portals.map((portal, portalIndex, all) => ({
      ...portal,
      wall: portal.label.startsWith("Back to ") ? "south" : "north",
      offset: (portalIndex - (all.length - 1) / 2) * 2.7,
    }));
    return { ...area, room, portals };
  });
  return { version: 1, name, sourceKind, areas };
}

function assertReciprocalPortals(areas) {
  const byId = new Map(areas.map((area) => [area.id, area]));
  for (const area of areas) {
    for (const portal of area.portals) {
      const destination = byId.get(portal.targetArea);
      if (!destination) throw new Error(`Portal ${portal.id} targets a missing area: ${portal.targetArea}`);
      if (!destination.portals.some((candidate) => candidate.targetArea === area.id)) {
        throw new Error(`Portal ${portal.id} has no reciprocal return portal.`);
      }
    }
  }
}

function normalizeSitemapEntry(entry) {
  return typeof entry === "string" ? { path: entry, title: titleFromPath(entry) } : entry;
}

function cleanMarkdown(value) {
  return value.replace(/```[\s\S]*?```/g, "Code example")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalHref(href) {
  return href.replace(/\/$/, "") || "/";
}

function titleFromPath(path) {
  try {
    const url = new URL(path, "https://example.invalid");
    const segment = url.pathname.split("/").filter(Boolean).at(-1) || url.hostname || "Home";
    return decodeURIComponent(segment).replace(/[-_]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
  } catch {
    return path;
  }
}

function decodeEntities(value) {
  return value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function uniqueSlug(value, used) {
  const base = String(value || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "untitled";
  let id = base;
  let suffix = 2;
  while (used.has(id)) id = `${base}-${suffix++}`;
  used.add(id);
  return id;
}
