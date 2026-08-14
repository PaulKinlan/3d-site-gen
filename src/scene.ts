// TypeScript surface for the environment-neutral contract used by CLI and browser.
// Runtime implementation lives in public/scene-generator.js so both execute it.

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

import {
  normalizeSource as normalizeSourceRuntime,
  parseLinkSource as parseLinkSourceRuntime,
  parseSitemapSource as parseSitemapSourceRuntime,
  sceneFromLinks as sceneFromLinksRuntime,
  sceneFromMarkdown as sceneFromMarkdownRuntime,
  sceneFromSitemap as sceneFromSitemapRuntime,
} from "../public/scene-generator.js";

export const normalizeSource = normalizeSourceRuntime as unknown as (
  kind: SourceKind | string,
  raw: string,
) => Scene;
export const parseLinkSource = parseLinkSourceRuntime as unknown as (
  raw: string,
) => LinkItem[];
export const parseSitemapSource = parseSitemapSourceRuntime as unknown as (
  raw: string,
) => SitemapNode;
export const sceneFromLinks = sceneFromLinksRuntime as unknown as (
  name: string,
  links: LinkItem[],
) => Scene;
export const sceneFromMarkdown = sceneFromMarkdownRuntime as unknown as (
  name: string,
  markdown: string,
) => Scene;
export const sceneFromSitemap = sceneFromSitemapRuntime as unknown as (
  name: string,
  root: SitemapNode,
) => Scene;
