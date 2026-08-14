// viewer.js — renders any Scene JSON as a navigable Three.js scene.
// Rooms (areas) are laid out around a central hub; each area is a glowing
// box with plaques (text sprites) and portals (doorways) you click to travel.
// No external 3D models — everything is procedural boxes/sprites/planes.

import * as THREE from "https://esm.sh/three@0.160.0";

let scene, camera, renderer, raycaster, pointer;
let currentAreaId = "hub";
let sceneData = null;
const plaqueMeshes = [];
const portalMeshes = [];
let controls = null;

const AREA_RADIUS = 18;
const AREA_COLORS = [0x4a6fa5, 0x6b4a8a, 0x2f7d6d, 0xa5663f, 0x8a5a3a, 0x3f7aa5, 0x7d5a8a];

function makeTextSprite(text, size = 0.9, color = "#e8e8e8") {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  canvas.width = 512;
  canvas.height = 128;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `bold ${Math.round(size * 40)}px monospace`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  wrapText(ctx, text, 256, 64, 28);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(8, 2, 1);
  return sprite;
}

function wrapText(ctx, text, x, y, maxWidth) {
  const words = text.split(" ");
  let line = "";
  let lineY = y - 40;
  const lines = [];
  for (const w of words) {
    const test = line + w + " ";
    if (ctx.measureText(test).width > maxWidth * 2) {
      lines.push(line.trim());
      line = w + " ";
    } else line = test;
  }
  lines.push(line.trim());
  for (const l of lines.slice(0, 3)) {
    ctx.fillText(l, x, lineY);
    lineY += 30;
  }
}

function areaPosition(index, total) {
  const angle = (index / Math.max(total, 1)) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(angle) * AREA_RADIUS, 0, Math.sin(angle) * AREA_RADIUS);
}

function clearDynamic() {
  for (const m of plaqueMeshes) scene.remove(m);
  for (const m of portalMeshes) scene.remove(m);
  plaqueMeshes.length = 0;
  portalMeshes.length = 0;
}

function buildArea(area) {
  // The room itself: a translucent box on the floor.
  const color = AREA_COLORS[areaIndex(area.id) % AREA_COLORS.length];
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(5, 4, 5),
    new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.25 }),
  );
  const pos = areaPosition(areaIndex(area.id), sceneData.areas.length);
  box.position.copy(pos);
  box.position.y = 2;
  scene.add(box);
  plaqueMeshes.push(box);

  // The area label.
  const label = makeTextSprite(area.label, 1.1, "#ffffff");
  label.position.set(pos.x, 5.2, pos.z);
  scene.add(label);
  plaqueMeshes.push(label);

  // Plaques (content).
  let i = 0;
  for (const plaque of area.plaques) {
    const s = makeTextSprite(`${plaque.heading} — ${plaque.body.slice(0, 80)}`, 0.7, "#cfe6ff");
    s.position.set(pos.x, 3.2 - i * 1.4, pos.z + 2.8);
    scene.add(s);
    plaqueMeshes.push(s);
    i++;
  }

  // Portals (doorways to other areas).
  let j = 0;
  for (const portal of area.portals) {
    const doorway = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 3.6),
      new THREE.MeshBasicMaterial({ color: 0xffcc44, side: THREE.DoubleSide }),
    );
    doorway.position.set(pos.x + 2.8, 2, pos.z + j * 2.5 - area.portals.length * 0.5);
    doorway.userData = { portalId: portal.id, targetArea: portal.targetArea, label: portal.label };
    scene.add(doorway);
    portalMeshes.push(doorway);

    const cap = makeTextSprite(portal.label, 0.5, "#ffcc44");
    cap.position.copy(doorway.position);
    cap.position.y += 2.4;
    scene.add(cap);
    plaqueMeshes.push(cap);
    j++;
  }
}

function areaIndex(id) {
  return sceneData.areas.findIndex((a) => a.id === id);
}

function navigateTo(areaId) {
  currentAreaId = areaId;
  const target = sceneData.areas.find((a) => a.id === areaId);
  if (!target) return;
  const pos = areaPosition(areaIndex(areaId), sceneData.areas.length);
  controls.target.copy(pos);
  camera.position.set(pos.x + 8, 7, pos.z + 8);
  controls.update();
  document.getElementById("status").textContent = `You are in: ${target.label}`;
  updateHash(areaId);
}

function updateHash(id) {
  if (history.replaceState) history.replaceState(null, "", `#${id}`);
}

function onClick(event) {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(portalMeshes, false);
  if (hits.length > 0) {
    const u = hits[0].object.userData;
    navigateTo(u.targetArea);
  }
}

export async function init(containerId, sceneSource) {
  sceneData = sceneSource;
  const container = document.getElementById(containerId);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101018);
  scene.fog = new THREE.Fog(0x101018, 10, 60);

  camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 200);
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  // Lights.
  scene.add(new THREE.AmbientLight(0x334455, 1.2));
  const dir = new THREE.DirectionalLight(0xffffff, 1.5);
  dir.position.set(10, 20, 10);
  scene.add(dir);

  // Floor grid.
  const grid = new THREE.GridHelper(60, 60, 0x223344, 0x111122);
  scene.add(grid);

  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();

  // Orbit controls (procedural, no external OrbitControls dependency).
  const { OrbitControls } = await import("https://esm.sh/three@0.160.0/examples/jsm/controls/OrbitControls.js");
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 2, 0);

  // Build all areas once (portals + plaques live in the scene; navigation
  // moves the camera to the target area).
  clearDynamic();
  for (const area of sceneData.areas) buildArea(area);

  // A "hub" marker in the centre.
  const hub = makeTextSprite(sceneData.name, 1.4, "#88ffcc");
  hub.position.set(0, 1, 0);
  scene.add(hub);

  renderer.domElement.addEventListener("click", onClick);

  // Hash deep-link: #area-id navigates on load.
  const initial = location.hash.slice(1);
  if (initial && sceneData.areas.some((a) => a.id === initial)) navigateTo(initial);
  else navigateTo("hub");

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener("hashchange", () => {
    const id = location.hash.slice(1);
    if (id && sceneData.areas.some((a) => a.id === id)) navigateTo(id);
  });
  window.addEventListener("resize", () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });

  return { navigateTo, sceneData };
}
