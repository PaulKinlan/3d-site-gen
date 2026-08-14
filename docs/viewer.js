import * as THREE from "./vendor/three.module.min.js";

const WALL_COLOR = 0x263449;
const FLOOR_COLOR = 0x172536;
const PORTAL_COLOR = 0xf5b642;
const PORTAL_HOVER_COLOR = 0x62f6d3;

export function createViewer(container, callbacks = {}) {
  let sceneData = null;
  let activeArea = null;
  let scene = null;
  let camera = null;
  let renderer = null;
  let activeGroup = null;
  let portalMeshes = [];
  let hoveredPortal = null;
  let mode = "orbit";
  let dragging = false;
  let pointerMoved = 0;
  let lastPointer = { x: 0, y: 0 };
  let animationFrame = 0;
  let resizeObserver = null;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const orbit = { target: new THREE.Vector3(0, 1.8, 0), radius: 11, theta: 0, phi: 1.08 };
  const walk = { position: new THREE.Vector3(0, 1.7, 4), yaw: 0, pitch: 0 };
  const forceFallback = new URLSearchParams(location.search).has("forceFallback");
  let webgl = false;

  function setupRenderer() {
    container.replaceChildren();
    if (forceFallback) return showFallback("WebGL was disabled for this session.");
    try {
      const probe = document.createElement("canvas");
      const context = probe.getContext("webgl2") || probe.getContext("webgl");
      if (!context) return showFallback("This browser cannot create a WebGL context.");

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x09111f);
      scene.fog = new THREE.Fog(0x09111f, 18, 42);
      camera = new THREE.PerspectiveCamera(58, 1, 0.1, 100);
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.id = "scene-canvas";
      renderer.domElement.tabIndex = 0;
      renderer.domElement.setAttribute("aria-label", "Interactive 3D room. Drag to look around, use the wheel to zoom, and use Enter on portal controls to travel.");
      container.append(renderer.domElement);
      scene.add(new THREE.HemisphereLight(0xb8d9ff, 0x142033, 2.1));
      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(3, 8, 6);
      scene.add(key);
      webgl = true;
      bindCanvasEvents();
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
      resize();
      animate();
    } catch (error) {
      console.warn("WebGL initialisation failed", error);
      showFallback("The 3D renderer could not start on this device.");
    }
  }

  function showFallback(message) {
    webgl = false;
    const fallback = document.createElement("section");
    fallback.id = "webgl-fallback";
    fallback.tabIndex = -1;
    fallback.innerHTML = `<h3>3D view unavailable</h3><p>${message} Use the room and portal controls beside the view to explore the complete scene.</p>`;
    container.append(fallback);
    callbacks.onFallback?.(message);
  }

  function setScene(nextScene, requestedArea) {
    sceneData = hydrateScene(nextScene);
    const hashArea = decodeURIComponent(location.hash.slice(1));
    const initial = requestedArea || (sceneData.areas.some((area) => area.id === hashArea) ? hashArea : "hub");
    navigateTo(initial, { updateHash: initial !== hashArea, resetCamera: true });
    return api;
  }

  function hydrateScene(input) {
    const columns = Math.max(1, Math.ceil(Math.sqrt(input.areas.length)));
    return {
      ...input,
      areas: input.areas.map((area, areaIndex) => {
        const width = Math.max(12, Math.min(24, 8 + area.portals.length * 2.6));
        return {
          ...area,
          room: area.room || {
            position: { x: (areaIndex % columns) * 30, y: 0, z: Math.floor(areaIndex / columns) * 30 },
            width,
            depth: 12,
            height: 6,
          },
          portals: area.portals.map((portal, portalIndex, portals) => ({
            ...portal,
            wall: portal.wall || (portal.label.startsWith("Back to ") ? "south" : "north"),
            offset: portal.offset ?? (portalIndex - (portals.length - 1) / 2) * 2.7,
          })),
        };
      }),
    };
  }

  function navigateTo(areaId, options = {}) {
    if (!sceneData) return false;
    const target = sceneData.areas.find((area) => area.id === areaId);
    if (!target) return false;
    clearPortalHover();
    activeArea = target;
    if (webgl) {
      buildRoom(target);
      if (options.resetCamera !== false) resetCamera();
    }
    if (options.updateHash !== false && location.hash !== `#${encodeURIComponent(areaId)}`) {
      history.pushState({ areaId }, "", `#${encodeURIComponent(areaId)}`);
    }
    callbacks.onNavigate?.(target, sceneData);
    document.dispatchEvent(new CustomEvent("scene-area-change", { detail: { areaId } }));
    return true;
  }

  function buildRoom(area) {
    if (activeGroup) {
      scene.remove(activeGroup);
      activeGroup.traverse(disposeObject);
    }
    activeGroup = new THREE.Group();
    activeGroup.name = `room-${area.id}`;
    scene.add(activeGroup);
    portalMeshes = [];

    const { width, depth, height } = area.room;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ color: FLOOR_COLOR, roughness: 0.78, metalness: 0.08 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.name = "floor";
    activeGroup.add(floor);

    const grid = new THREE.GridHelper(Math.max(width, depth), Math.ceil(Math.max(width, depth)), 0x55718c, 0x24394e);
    grid.position.y = 0.012;
    activeGroup.add(grid);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ color: 0x121d2c, side: THREE.DoubleSide, roughness: 1 }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = height;
    ceiling.name = "ceiling";
    activeGroup.add(ceiling);

    addWall(width, height, 0.18, 0, height / 2, -depth / 2, 0, "north-wall");
    addWall(width, height, 0.18, 0, height / 2, depth / 2, 0, "south-wall");
    addWall(depth, height, 0.18, -width / 2, height / 2, 0, Math.PI / 2, "west-wall");
    addWall(depth, height, 0.18, width / 2, height / 2, 0, Math.PI / 2, "east-wall");

    area.portals.forEach((portal, index) => addPortal(portal, index, area));
    area.plaques.forEach((plaque, index) => addPlaque(plaque, index, area));

    const roomTitle = makeLabelTexture(area.label, "ROOM", "#d8fff5", "#102433");
    const titleMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.25), new THREE.MeshBasicMaterial({ map: roomTitle, transparent: true }));
    titleMesh.position.set(0, Math.min(height - 0.8, 4.8), -depth / 2 + 0.12);
    titleMesh.name = "room-title";
    activeGroup.add(titleMesh);
  }

  function addWall(length, height, thickness, x, y, z, rotationY, name) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(length, height, thickness),
      new THREE.MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.92, metalness: 0.03, transparent: true, opacity: 0.82 }),
    );
    wall.position.set(x, y, z);
    wall.rotation.y = rotationY;
    wall.name = name;
    activeGroup.add(wall);
  }

  function addPortal(portal, index, area) {
    const { width, depth } = area.room;
    const isSouth = portal.wall === "south";
    const maxOffset = Math.max(0, width / 2 - 1.5);
    const x = THREE.MathUtils.clamp(portal.offset, -maxOffset, maxOffset);
    const z = isSouth ? depth / 2 - 0.13 : -depth / 2 + 0.13;
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = isSouth ? Math.PI : 0;
    group.name = portal.id;

    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x8da6b8, metalness: 0.6, roughness: 0.3 });
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.3, 0.2), frameMaterial);
    left.position.set(-1.12, 1.65, 0);
    const right = left.clone(); right.position.x = 1.12;
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.2), frameMaterial);
    top.position.set(0, 3.22, 0);
    group.add(left, right, top);

    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 3.05),
      new THREE.MeshBasicMaterial({ color: PORTAL_COLOR, transparent: true, opacity: 0.82, side: THREE.DoubleSide }),
    );
    surface.position.set(0, 1.58, 0.025);
    surface.userData = { ...portal, portalIndex: index };
    surface.name = `portal-surface-${portal.id}`;
    group.add(surface);

    const texture = makeLabelTexture(portal.label, "PORTAL", "#fff8dc", "#392a12");
    const label = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.72), new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }));
    label.position.set(0, 3.72, 0.03);
    group.add(label);
    activeGroup.add(group);
    portalMeshes.push(surface);
  }

  function addPlaque(plaque, index, area) {
    const texture = makePlaqueTexture(plaque.heading, plaque.body);
    const plaqueWidth = Math.min(5.4, area.room.depth - 1.4);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(plaqueWidth, 2.25),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6, metalness: 0.05 }),
    );
    mesh.position.set(-area.room.width / 2 + 0.11, 3.3 - index * 2.5, Math.min(2.5, -1.2 + index * 2.8));
    mesh.rotation.y = Math.PI / 2;
    mesh.name = `plaque-${plaque.id}`;
    mesh.userData = { plaqueId: plaque.id };
    activeGroup.add(mesh);
  }

  function makeLabelTexture(text, eyebrow, color, background) {
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 256;
    const context = canvas.getContext("2d");
    context.fillStyle = background; context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#62f6d3"; context.lineWidth = 8; context.strokeRect(8, 8, 752, 240);
    context.fillStyle = "#62f6d3"; context.font = "600 30px system-ui"; context.textAlign = "center";
    context.fillText(eyebrow, 384, 62);
    context.fillStyle = color; context.font = "700 48px system-ui";
    drawWrappedText(context, text, 384, 132, 680, 52, 2);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function makePlaqueTexture(heading, body) {
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 480;
    const context = canvas.getContext("2d");
    context.fillStyle = "#f1e8d1"; context.fillRect(0, 0, 1024, 480);
    context.strokeStyle = "#b58c4f"; context.lineWidth = 18; context.strokeRect(14, 14, 996, 452);
    context.fillStyle = "#172536"; context.textAlign = "left"; context.font = "700 56px system-ui";
    drawWrappedText(context, heading, 64, 86, 890, 62, 2, "left");
    context.font = "34px system-ui"; context.fillStyle = "#2c4054";
    drawWrappedText(context, body, 64, 220, 890, 45, 5, "left");
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function drawWrappedText(context, text, x, y, maxWidth, lineHeight, maxLines, align = "center") {
    context.textAlign = align;
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (context.measureText(candidate).width > maxWidth && line) { lines.push(line); line = word; } else line = candidate;
    }
    if (line) lines.push(line);
    lines.slice(0, maxLines).forEach((value, index) => {
      const lastVisible = index === maxLines - 1 && lines.length > maxLines ? `${value.replace(/[.,;:]?$/, "")}…` : value;
      context.fillText(lastVisible, x, y + index * lineHeight);
    });
  }

  function disposeObject(object) {
    object.geometry?.dispose?.();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      material?.map?.dispose?.();
      material?.dispose?.();
    }
  }

  function resetCamera() {
    orbit.radius = 11; orbit.theta = 0; orbit.phi = 1.08; orbit.target.set(0, 1.8, 0);
    walk.position.set(0, 1.7, 4); walk.yaw = 0; walk.pitch = 0;
    updateCamera();
  }

  function setMode(nextMode) {
    if (!["orbit", "walk"].includes(nextMode)) return;
    mode = nextMode;
    resetCamera();
    callbacks.onModeChange?.(mode);
  }

  function updateCamera() {
    if (!camera) return;
    if (mode === "orbit") {
      const sinPhi = Math.sin(orbit.phi);
      camera.position.set(
        orbit.target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
        orbit.target.y + orbit.radius * Math.cos(orbit.phi),
        orbit.target.z + orbit.radius * sinPhi * Math.cos(orbit.theta),
      );
      camera.lookAt(orbit.target);
    } else {
      camera.position.copy(walk.position);
      const direction = new THREE.Vector3(
        -Math.sin(walk.yaw) * Math.cos(walk.pitch),
        Math.sin(walk.pitch),
        -Math.cos(walk.yaw) * Math.cos(walk.pitch),
      );
      camera.lookAt(walk.position.clone().add(direction));
    }
  }

  function bindCanvasEvents() {
    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", (event) => {
      dragging = true; pointerMoved = 0; lastPointer = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId); canvas.focus();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (dragging) {
        const dx = event.clientX - lastPointer.x;
        const dy = event.clientY - lastPointer.y;
        pointerMoved += Math.abs(dx) + Math.abs(dy);
        if (mode === "orbit") {
          orbit.theta -= dx * 0.008;
          orbit.phi = THREE.MathUtils.clamp(orbit.phi + dy * 0.008, 0.25, Math.PI / 2 - 0.03);
        } else {
          walk.yaw += dx * 0.005;
          walk.pitch = THREE.MathUtils.clamp(walk.pitch - dy * 0.004, -0.9, 0.9);
        }
        lastPointer = { x: event.clientX, y: event.clientY };
        updateCamera();
      } else updateHover(event);
    });
    canvas.addEventListener("pointerup", (event) => {
      if (pointerMoved < 6) activatePortalAt(event);
      dragging = false;
      canvas.releasePointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointerleave", () => { if (!dragging) setHoveredPortal(null); });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      if (mode === "orbit") orbit.radius = THREE.MathUtils.clamp(orbit.radius + event.deltaY * 0.012, 4, 20);
      else moveWalk(event.deltaY > 0 ? "s" : "w", 0.5);
      updateCamera();
    }, { passive: false });
    canvas.addEventListener("keydown", onKeyDown);
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (mode === "walk" && ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
      event.preventDefault();
      moveWalk(({ arrowup: "w", arrowdown: "s", arrowleft: "a", arrowright: "d" })[key] || key, 0.65);
    } else if (mode === "orbit" && ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
      event.preventDefault();
      if (key === "arrowleft") orbit.theta += 0.15;
      if (key === "arrowright") orbit.theta -= 0.15;
      if (key === "arrowup") orbit.phi = Math.max(0.25, orbit.phi - 0.1);
      if (key === "arrowdown") orbit.phi = Math.min(1.53, orbit.phi + 0.1);
      updateCamera();
    }
  }

  function moveWalk(key, amount) {
    if (!activeArea) return;
    const forward = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw));
    const right = new THREE.Vector3(Math.cos(walk.yaw), 0, -Math.sin(walk.yaw));
    if (key === "w") walk.position.addScaledVector(forward, amount);
    if (key === "s") walk.position.addScaledVector(forward, -amount);
    if (key === "d") walk.position.addScaledVector(right, amount);
    if (key === "a") walk.position.addScaledVector(right, -amount);
    const margin = 0.75;
    walk.position.x = THREE.MathUtils.clamp(walk.position.x, -activeArea.room.width / 2 + margin, activeArea.room.width / 2 - margin);
    walk.position.z = THREE.MathUtils.clamp(walk.position.z, -activeArea.room.depth / 2 + margin, activeArea.room.depth / 2 - margin);
    updateCamera();
  }

  function intersectionsAt(event) {
    if (!camera || !renderer) return [];
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(portalMeshes, false);
  }

  function updateHover(event) {
    const hit = intersectionsAt(event)[0]?.object || null;
    setHoveredPortal(hit);
    if (hit) callbacks.onPortalHover?.(hit.userData, { x: event.clientX, y: event.clientY });
    else callbacks.onPortalHover?.(null);
  }

  function setHoveredPortal(mesh) {
    if (hoveredPortal === mesh) return;
    if (hoveredPortal) hoveredPortal.material.color.setHex(PORTAL_COLOR);
    hoveredPortal = mesh;
    if (hoveredPortal) hoveredPortal.material.color.setHex(PORTAL_HOVER_COLOR);
    if (renderer) renderer.domElement.style.cursor = mesh ? "pointer" : mode === "walk" ? "crosshair" : "grab";
  }

  function clearPortalHover() {
    setHoveredPortal(null);
    callbacks.onPortalHover?.(null);
  }

  function activatePortalAt(event) {
    const hit = intersectionsAt(event)[0]?.object;
    if (hit) navigateTo(hit.userData.targetArea);
  }

  function getPortalScreenPosition(portalId) {
    const mesh = portalMeshes.find((candidate) => candidate.userData.id === portalId) || portalMeshes[0];
    if (!mesh || !camera || !renderer) return null;
    const point = mesh.getWorldPosition(new THREE.Vector3()).project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (-point.y + 1) * rect.height / 2, id: mesh.userData.id };
  }

  function resize() {
    if (!renderer || !camera) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function animate() {
    animationFrame = requestAnimationFrame(animate);
    renderer?.render(scene, camera);
  }

  function getState() {
    const plaques = sceneData?.areas.reduce((total, area) => total + area.plaques.length, 0) || 0;
    const portals = sceneData?.areas.reduce((total, area) => total + area.portals.length, 0) || 0;
    return {
      webgl,
      mode,
      activeAreaId: activeArea?.id || null,
      areaCount: sceneData?.areas.length || 0,
      roomCount: sceneData?.areas.filter((area) => area.room?.width > 0 && area.room?.height > 0).length || 0,
      plaqueCount: plaques,
      portalCount: portals,
      activeGeometry: activeGroup ? {
        floors: activeGroup.getObjectByName("floor") ? 1 : 0,
        walls: ["north-wall", "south-wall", "west-wall", "east-wall"].filter((name) => activeGroup.getObjectByName(name)).length,
        portals: portalMeshes.length,
        plaques: activeArea?.plaques.length || 0,
      } : null,
      camera: camera ? { position: camera.position.toArray(), rotation: camera.rotation.toArray().slice(0, 3) } : null,
      sceneData,
    };
  }

  function destroy() {
    cancelAnimationFrame(animationFrame);
    resizeObserver?.disconnect();
    renderer?.dispose();
    container.replaceChildren();
  }

  const api = { setScene, navigateTo, setMode, resetCamera, getState, getPortalScreenPosition, destroy };
  setupRenderer();
  return api;
}

// Backwards-compatible entry point for existing embeds.
export async function init(containerId, sceneSource) {
  const viewer = createViewer(document.getElementById(containerId));
  viewer.setScene(sceneSource);
  return viewer;
}
