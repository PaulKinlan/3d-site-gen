import { examples, normalizeSource } from "./scene-generator.js";
import { createViewer } from "./viewer.js";

const form = document.querySelector("#source-form");
const kindInput = document.querySelector("#source-kind");
const sourceInput = document.querySelector("#source-input");
const error = document.querySelector("#form-error");
const summary = document.querySelector("#scene-summary");
const activeAreaTitle = document.querySelector("#active-area");
const plaqueList = document.querySelector("#plaque-list");
const portalList = document.querySelector("#portal-list");
const tooltip = document.querySelector("#portal-tooltip");
const modeOrbit = document.querySelector("#mode-orbit");
const modeWalk = document.querySelector("#mode-walk");
let currentScene = null;

const viewer = createViewer(document.querySelector("#viewer"), {
  onNavigate: renderActiveArea,
  onModeChange: updateModeButtons,
  onPortalHover(portal, point) {
    if (!portal) {
      tooltip.hidden = true;
      document.body.removeAttribute("data-hovered-portal");
      return;
    }
    tooltip.textContent = `Travel to ${portal.label}`;
    tooltip.style.left = `${Math.min(innerWidth - 250, point.x + 14)}px`;
    tooltip.style.top = `${Math.min(innerHeight - 70, point.y + 14)}px`;
    tooltip.hidden = false;
    document.body.dataset.hoveredPortal = portal.id;
  },
});

function loadExample() {
  sourceInput.value = examples[kindInput.value];
  sourceInput.focus();
}

function generate() {
  error.hidden = true;
  try {
    currentScene = normalizeSource(kindInput.value, sourceInput.value);
    viewer.setScene(currentScene);
    const plaques = currentScene.areas.reduce((count, area) => count + area.plaques.length, 0);
    const portals = currentScene.areas.reduce((count, area) => count + area.portals.length, 0);
    summary.textContent = `${currentScene.areas.length} rooms · ${portals} portals · ${plaques} plaques`;
    document.title = `${currentScene.name} — 3D Site Generator`;
  } catch (caught) {
    error.textContent = caught instanceof Error ? caught.message : "The source could not be generated.";
    error.hidden = false;
  }
}

function renderActiveArea(area, scene) {
  currentScene = scene;
  activeAreaTitle.textContent = area.label;
  activeAreaTitle.dataset.areaId = area.id;
  plaqueList.replaceChildren(...area.plaques.map((plaque) => {
    const article = document.createElement("article");
    article.className = "plaque";
    article.dataset.plaqueId = plaque.id;
    const heading = document.createElement("h4");
    heading.textContent = plaque.heading;
    const body = document.createElement("p");
    body.textContent = plaque.body;
    article.append(heading, body);
    if (plaque.href) {
      const link = document.createElement("a");
      link.href = plaque.href;
      link.textContent = plaque.href;
      link.rel = "noreferrer";
      article.append(link);
    }
    return article;
  }));

  if (area.portals.length) {
    portalList.replaceChildren(...area.portals.map((portal) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.testid = "portal-button";
      button.dataset.portalId = portal.id;
      button.dataset.targetArea = portal.targetArea;
      button.textContent = portal.label;
      button.addEventListener("click", () => viewer.navigateTo(portal.targetArea));
      item.append(button);
      return item;
    }));
  } else {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No outgoing portals from this room.";
    portalList.replaceChildren(empty);
  }
}

function updateModeButtons(mode) {
  modeOrbit.setAttribute("aria-pressed", String(mode === "orbit"));
  modeWalk.setAttribute("aria-pressed", String(mode === "walk"));
}

form.addEventListener("submit", (event) => { event.preventDefault(); generate(); });
kindInput.addEventListener("change", loadExample);
document.querySelector("#load-example").addEventListener("click", loadExample);
modeOrbit.addEventListener("click", () => viewer.setMode("orbit"));
modeWalk.addEventListener("click", () => viewer.setMode("walk"));
document.querySelector("#reset-camera").addEventListener("click", () => viewer.resetCamera());
window.addEventListener("hashchange", () => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (id) viewer.navigateTo(id, { updateHash: false, resetCamera: true });
});

sourceInput.value = examples.sitemap;
generate();

window.__site3d = {
  viewer,
  normalizeSource,
  getState: () => viewer.getState(),
  get scene() { return currentScene; },
};
