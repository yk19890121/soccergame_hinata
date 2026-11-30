/**
 * Dev-only turnaround viewer (open /character-lab.html with `npm run dev`).
 * Renders each character from front / side / back / three-quarter, like the reference sheets.
 *
 * Query params:
 *   kits=enemy,player,goalkeeper   which rows to draw (default: all three)
 *   anim=Idle|Run|Kick|...         pose from a clip instead of the bind pose
 *   t=0.3                          clip time in seconds
 *   scale=1.56                     model scale (default 1)
 *   tm=aces|neutral|agx|none       tone mapping (game currently uses aces)
 *   look=raw                       skip the colour-gain tweak
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyCharacterLook } from '../assets/characterLook';

const params = new URLSearchParams(location.search);
const kits = (params.get('kits') ?? 'enemy,player,goalkeeper').split(',');
const animName = params.get('anim');
const animTime = Number(params.get('t') ?? '0');
const modelScale = Number(params.get('scale') ?? '1');

const VIEWS = [
  { name: 'front', yaw: 0 },
  { name: 'side', yaw: -Math.PI / 2 },
  { name: 'back', yaw: Math.PI },
  { name: '3/4', yaw: Math.PI / 5 },
];

const CELL_W = 500;
const CELL_H = 640;
const width = CELL_W * VIEWS.length;
const height = CELL_H * kits.length;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(width, height);
renderer.setScissorTest(true);
const tm = params.get('tm') ?? 'aces';
renderer.toneMapping =
  tm === 'neutral' ? THREE.NeutralToneMapping : tm === 'agx' ? THREE.AgXToneMapping : tm === 'none' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf6f1ef);
const hemi = new THREE.HemisphereLight(0xffffff, 0xd8cfc8, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfffbeb, 1.5);
sun.position.set(4, 8, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -3;
sun.shadow.camera.right = 3;
sun.shadow.camera.top = 3;
sun.shadow.camera.bottom = -3;
scene.add(sun);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2),
  new THREE.ShadowMaterial({ opacity: 0.18 })
);
ground.receiveShadow = true;
scene.add(ground);

const loader = new GLTFLoader();
const load = (url: string) => new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((res, rej) => loader.load(url, res, undefined, rej));

async function main(): Promise<void> {
  const camera = new THREE.PerspectiveCamera(14, CELL_W / CELL_H, 1, 100);
  const stats: string[] = [];

  for (let row = 0; row < kits.length; row++) {
    const kit = kits[row];
    const gltf = await load(`./models/${kit}.glb`);
    const model = gltf.scene;
    model.scale.setScalar(modelScale);
    if (params.get('look') !== 'raw') applyCharacterLook(model);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        (o as THREE.Mesh).frustumCulled = false;
      }
    });
    const holder = new THREE.Group();
    holder.add(model);
    scene.add(holder);

    if (animName) {
      const clip = gltf.animations.find((c) => c.name === animName);
      if (clip) {
        const mixer = new THREE.AnimationMixer(model);
        mixer.clipAction(clip).play();
        mixer.setTime(animTime);
      }
    }
    stats.push(`${kit}: clips=${gltf.animations.map((c) => c.name).join('/')}`);

    const box = new THREE.Box3().setFromObject(model);
    const centerY = (box.min.y + box.max.y) / 2;
    const size = box.max.y - box.min.y;

    for (let col = 0; col < VIEWS.length; col++) {
      holder.rotation.y = VIEWS[col].yaw;
      const dist = (size * 1.18) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      camera.position.set(0, centerY + size * 0.06, dist);
      camera.lookAt(0, centerY, 0);
      const x = col * CELL_W;
      const y = (kits.length - 1 - row) * CELL_H;
      renderer.setViewport(x, y, CELL_W, CELL_H);
      renderer.setScissor(x, y, CELL_W, CELL_H);
      renderer.render(scene, camera);
    }
    scene.remove(holder);
  }
  document.title = 'ready';
  (window as unknown as { __labStats: string[] }).__labStats = stats;
}

void main();
