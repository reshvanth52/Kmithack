// app.js
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf8f8f8);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(10, 12, 10);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(devicePixelRatio);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// Lights
scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const light = new THREE.DirectionalLight(0xffffff, 0.7);
light.position.set(10, 20, 10);
light.castShadow = true;
scene.add(light);
scene.add(new THREE.GridHelper(30, 30));

// Materials
const wallMat = new THREE.MeshStandardMaterial({ color: 0xcccccc });
const floorMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5 });
const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000 });

function addEdges(mesh) {
  const edges = new THREE.EdgesGeometry(mesh.geometry);
  const line = new THREE.LineSegments(edges, edgeMat);
  mesh.add(line);
}

function addDoorMesh(x, z, width, height, wallAngle, cx, cz) {
  const depth = 0.12;
  const geom = new THREE.BoxGeometry(width, height, depth);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(x - cx, height/2, z - cz);
  mesh.rotation.y = wallAngle;
  mesh.userData.type = "door";
  scene.add(mesh);
  addEdges(mesh);
}

function addWindowMesh(x, z, width, height, wallAngle, cx, cz) {
  const depth = 0.05;
  const geom = new THREE.BoxGeometry(width, height, depth);
  const mat = new THREE.MeshStandardMaterial({ color: 0xa0d8ef, transparent: true, opacity: 0.45 });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(x - cx, height/2 + 0.8, z - cz);
  mesh.rotation.y = wallAngle;
  mesh.userData.type = "window";
  scene.add(mesh);
  addEdges(mesh);
}

// Single build function (handles openings)
function build(data) {
  const walls = data.walls || [];
  const rooms = data.rooms || [];
  const openings = data.openings || [];

  // keep for suggestions
  window.latestFloorplanForAI = { walls: walls, rooms: rooms };

  // Clear but preserve lights and helpers
  scene.children = scene.children.filter(o => o.type.includes('Light') || o.type === 'GridHelper');

  // Centering
  let xs = [], zs = [];
  walls.forEach(w => { xs.push(w.from[0], w.to[0]); zs.push(w.from[1], w.to[1]); });
  if (xs.length === 0) rooms.forEach(r => { xs.push(r.position[0], r.position[0]+r.width); zs.push(r.position[1], r.position[1]+r.depth); });
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;

  // Rooms floors
  rooms.forEach(r => {
    const geom = new THREE.PlaneGeometry(r.width, r.depth);
    const mesh = new THREE.Mesh(geom, floorMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(r.position[0] - cx, 0.01, r.position[1] - cz);
    mesh.receiveShadow = true;
    scene.add(mesh);
  });

  // Walls with openings splitting
  walls.forEach(w => {
    const x1 = w.from[0], z1 = w.from[1];
    const x2 = w.to[0], z2 = w.to[1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const wallVec = [x2 - x1, z2 - z1];
    const wallAngle = Math.atan2(z2 - z1, x2 - x1);
    const wallThickness = 0.1;

    // find openings intersecting this wall
    const hits = [];
    openings.forEach(op => {
      const px = op.cx, pz = op.cz;
      const dx = px - x1, dz = pz - z1;
      const dot = dx * wallVec[0] + dz * wallVec[1];
      const t = dot / (wallVec[0]*wallVec[0] + wallVec[1]*wallVec[1]);
      if (t < -0.2 || t > 1.2) return;
      const projx = x1 + wallVec[0]*t;
      const projz = z1 + wallVec[1]*t;
      const d = Math.hypot(px - projx, pz - projz);
      if (d < (op.width/2 + 0.2)) hits.push({op:op, t: Math.max(0, Math.min(1, t))});
    });

    hits.sort((a,b)=>a.t-b.t);

    // build segments
    let segments = [];
    let lastT = 0;
    hits.forEach(h => {
      const centerT = h.t;
      const half = (h.op.width / len) / 2 || 0.02;
      const startT = Math.max(0, centerT - half - 0.001);
      const endT = Math.min(1, centerT + half + 0.001);
      if (startT > lastT + 1e-6) segments.push({t0:lastT,t1:startT,opening:null});
      segments.push({t0:startT,t1:endT,opening:h.op});
      lastT = endT;
    });
    if (lastT < 1 - 1e-6) segments.push({t0:lastT,t1:1,opening:null});

    segments.forEach(seg=>{
      const segLen = (seg.t1 - seg.t0) * len;
      if (segLen < 0.01) return;
      const midT = (seg.t0 + seg.t1)/2;
      const cxw = x1 + wallVec[0]*midT;
      const czw = z1 + wallVec[1]*midT;
      const wallGeom = new THREE.BoxGeometry(segLen, 2.8, wallThickness);
      const wallMesh = new THREE.Mesh(wallGeom, wallMat);
      wallMesh.position.set(cxw - cx, 1.4, czw - cz);
      wallMesh.rotation.y = wallAngle;
      wallMesh.castShadow = wallMesh.receiveShadow = true;
      addEdges(wallMesh);
      scene.add(wallMesh);

      if (seg.opening) {
        const op = seg.opening;
        const [opx, opz] = [op.cx, op.cz];
        if (op.type === "door") addDoorMesh(opx, opz, op.width, op.height, wallAngle, cx, cz);
        else addWindowMesh(opx, opz, op.width, op.height, wallAngle, cx, cz);
      }
    });
  });
}

// Upload handler: posts to backend on 127.0.0.1:5000
document.getElementById("fileInput").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  document.getElementById("status").textContent = "Processing...";
  const form = new FormData();
  form.append("file", file);

  try {
    const res = await fetch("http://127.0.0.1:5000/extract", {
      method: "POST",
      body: form
    });
    if (!res.ok) {
      const text = await res.text();
      document.getElementById("status").textContent = "Server error: " + res.status;
      console.error("server response:", text);
      return;
    }
    const data = await res.json();
    build(data);
    document.getElementById("status").textContent = "Done!";
  } catch (err) {
    console.error(err);
    document.getElementById("status").textContent = "Network error";
  }
};

// Load sample (optional) - uses local floorplan.json if present
document.getElementById("loadSample").onclick = async () => {
  try {
    const r = await fetch("./floorplan.json?" + Date.now());
    if (!r.ok) { document.getElementById("status").textContent = "No sample"; return; }
    const j = await r.json();
    build(j);
    document.getElementById("status").textContent = "Loaded sample";
  } catch(e) { document.getElementById("status").textContent = "No sample"; }
};

// Clear scene (preserve lights & grid)
document.getElementById("clearScene").onclick = () => {
  scene.children = scene.children.filter(o => o.type.includes('Light') || o.type === 'GridHelper');
  document.getElementById("status").textContent = "Cleared";
};

// Resize & animate
window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

(function animate(){
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
})();
