import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CARD, billPath, cardPlacements, type BifoldLayout, type IdLayout, type TriMesh } from '../core/index.ts';

export type ViewName = 'three-quarter' | 'top' | 'inside';

const CARD_TINTS = [0xf4f1ea, 0xdfe7ee, 0xf0e4d2, 0xe3eadf, 0xece0e6, 0xe6e6e6];
const BILL_COLOR = 0x9fbf9a;

/** Camera direction for each named view, as seen from the model. */
const VIEW_DIRECTIONS: Record<ViewName, THREE.Vector3> = {
  'three-quarter': new THREE.Vector3(1, -0.85, 0.8),
  top: new THREE.Vector3(0, -0.02, 1),
  inside: new THREE.Vector3(1, -0.28, 0.42),
};

/**
 * The 3D preview. Z is up and the model sits on the bed exactly as it prints.
 *
 * Renders only when something changes. A horizontal cutaway plane can be
 * lowered through the model; the cut face is capped using the stencil buffer
 * so walls read as solid rather than as hollow shells.
 */
export class Viewer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  private readonly controls: OrbitControls;

  private readonly cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6);
  private readonly material: THREE.MeshStandardMaterial;
  private readonly capMaterial: THREE.MeshStandardMaterial;
  private readonly model: THREE.Mesh;
  private readonly stencilBack: THREE.Mesh;
  private readonly stencilFront: THREE.Mesh;
  private readonly cap: THREE.Mesh;
  private readonly contents = new THREE.Group();
  private readonly bed = new THREE.Group();
  private readonly shadowLight: THREE.DirectionalLight;

  private bounds = new THREE.Box3(new THREE.Vector3(-8, -16, 0), new THREE.Vector3(97, 16, 80));
  private view: ViewName = 'three-quarter';
  private hasMesh = false;
  private frame = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.minDistance = 40;
    this.controls.maxDistance = 1500;

    // Lighting: soft sky/ground fill plus one key light that casts the shadow.
    const sky = new THREE.HemisphereLight(0xffffff, 0xa9a399, 1.5);
    sky.position.set(0, 0, 1);
    this.shadowLight = new THREE.DirectionalLight(0xffffff, 2.1);
    this.shadowLight.castShadow = true;
    this.shadowLight.shadow.mapSize.set(2048, 2048);
    this.shadowLight.shadow.bias = -0.0005;
    this.shadowLight.shadow.normalBias = 0.4;
    const fill = new THREE.DirectionalLight(0xffffff, 0.7);
    fill.position.set(-200, 160, 120);
    this.scene.add(sky, this.shadowLight, this.shadowLight.target, fill);

    this.material = new THREE.MeshStandardMaterial({
      color: 0x8a8e93,
      roughness: 0.68,
      metalness: 0,
      clippingPlanes: [this.cutPlane],
      clipShadows: true,
    });
    this.model = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.model.castShadow = true;
    this.model.receiveShadow = true;
    this.model.renderOrder = 6;

    // Stencil pass: count back faces up and front faces down below the cut.
    // Wherever the count is non-zero the cut passes through solid material.
    const stencil = (side: THREE.Side, op: THREE.StencilOp): THREE.Mesh => {
      const m = new THREE.MeshBasicMaterial({
        side,
        depthWrite: false,
        depthTest: false,
        colorWrite: false,
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilFail: op,
        stencilZFail: op,
        stencilZPass: op,
        clippingPlanes: [this.cutPlane],
      });
      const mesh = new THREE.Mesh(this.model.geometry, m);
      mesh.renderOrder = 1;
      return mesh;
    };
    this.stencilBack = stencil(THREE.BackSide, THREE.IncrementWrapStencilOp);
    this.stencilFront = stencil(THREE.FrontSide, THREE.DecrementWrapStencilOp);

    this.capMaterial = new THREE.MeshStandardMaterial({
      color: 0x8a8e93,
      roughness: 0.9,
      metalness: 0,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ReplaceStencilOp,
      stencilZFail: THREE.ReplaceStencilOp,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    this.cap = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), this.capMaterial);
    this.cap.renderOrder = 1.1;
    this.cap.onAfterRender = (renderer) => renderer.clearStencil();

    this.scene.add(this.model, this.stencilBack, this.stencilFront, this.cap, this.contents, this.bed);
    this.setCut(null);
    this.setColor('#8a8e93');
    this.buildBed();

    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.buildBed());
    this.resize();
  }

  setMesh(mesh: TriMesh): void {
    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    indexed.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    // Smooth across the hinge facets, keep real edges crisp.
    const geometry = toCreasedNormals(indexed, Math.PI / 7);
    indexed.dispose();
    geometry.computeBoundingBox();

    this.model.geometry.dispose();
    this.model.geometry = geometry;
    this.stencilBack.geometry = geometry;
    this.stencilFront.geometry = geometry;
    this.bounds = geometry.boundingBox!.clone();

    this.aimShadow();
    if (!this.hasMesh) {
      this.hasMesh = true;
      this.frameModel();
    }
    this.requestRender();
  }

  /** Show cards in the slots and a bill in the bill compartment, or clear them with null. */
  setContents(layout: BifoldLayout | null): void {
    for (const child of [...this.contents.children]) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.map?.dispose();
      material.dispose();
      this.contents.remove(child);
    }
    if (layout) {
      cardPlacements(layout).forEach((card, i) => {
        const material = new THREE.MeshStandardMaterial({
          color: CARD_TINTS[Math.floor(i / 2) % CARD_TINTS.length],
          roughness: 0.45,
          clippingPlanes: [this.cutPlane],
          clipShadows: true,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...card.size), material);
        mesh.position.set(...card.center);
        mesh.rotation.z = card.angle;
        mesh.castShadow = true;
        this.contents.add(mesh);
      });
      this.contents.add(this.billMesh(layout));
      if (layout.id) this.contents.add(this.idFaceMesh(layout, layout.id));
    }
    this.requestRender();
  }

  /** Opacity below 1 draws the wallet as translucent filament. */
  setColor(hex: string, opacity = 1): void {
    const translucent = opacity < 1;
    this.material.color.set(hex);
    this.material.opacity = opacity;
    // Without depth writes every wall adds its own layer of haze, so stacked
    // walls read denser than a single one, the way clear TPU does.
    this.material.depthWrite = !translucent;
    if (this.material.transparent !== translucent) {
      this.material.transparent = translucent;
      this.material.needsUpdate = true;
    }
    // The cut face is drawn a little lighter so it stands apart from the walls.
    this.capMaterial.color.set(hex).lerp(new THREE.Color(0xffffff), 0.28);
    this.requestRender();
  }

  /** Cut the model off above this height. Null shows all of it. */
  setCut(z: number | null): void {
    const cutting = z !== null;
    this.cutPlane.constant = cutting ? z : 1e6;
    this.cap.position.z = cutting ? z : 0;
    this.cap.visible = cutting;
    this.stencilBack.visible = cutting;
    this.stencilFront.visible = cutting;
    this.requestRender();
  }

  setBedVisible(visible: boolean): void {
    this.bed.visible = visible;
    this.requestRender();
  }

  setView(view: ViewName): void {
    this.view = view;
    this.frameModel();
  }

  /** Point the camera at the model from the current named view, at a distance that fits it. */
  frameModel(): void {
    const sphere = this.bounds.getBoundingSphere(new THREE.Sphere());
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const fitHeight = sphere.radius / Math.sin(fov / 2);
    const fitWidth = fitHeight / Math.min(1, this.camera.aspect);
    const distance = Math.max(fitHeight, fitWidth) * 1.02;
    const direction = VIEW_DIRECTIONS[this.view].clone().normalize();

    this.controls.target.copy(sphere.center);
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    this.camera.near = Math.max(1, distance / 100);
    this.camera.far = distance * 10;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.requestRender();
  }

  /**
   * A made-up ID printed on the card behind the ID window, so the preview
   * shows what each window reveals and what it hides.
   */
  private idFaceMesh(layout: BifoldLayout, id: IdLayout): THREE.Mesh {
    const upper = id.side === 'upper';
    // Cards come in pairs, upper half then lower, from the back slot forward.
    const card = cardPlacements(layout)[(layout.pockets.length - 1) * 2 + (upper ? 0 : 1)]!;
    const a = card.angle;
    // Seen from inside the wallet, the card's left-to-right runs away from the
    // fold on the upper half and toward it on the lower.
    const right = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(upper ? 1 : -1);
    const up = new THREE.Vector3(0, 0, 1);
    const normal = new THREE.Vector3().crossVectors(right, up);

    const texture = new THREE.CanvasTexture(drawSampleId(id));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.5,
      clippingPlanes: [this.cutPlane],
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD.length, CARD.height), material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(right, up, normal);
    mesh.matrix.setPosition(new THREE.Vector3(...card.center).addScaledVector(normal, CARD.thickness / 2 + 0.03));
    return mesh;
  }

  private billMesh(layout: BifoldLayout): THREE.Mesh {
    const { points, z0, z1 } = billPath(layout);
    const positions = new Float32Array(points.length * 6);
    const indices: number[] = [];
    points.forEach(([x, y], i) => {
      positions.set([x, y, z0, x, y, z1], i * 6);
      if (i > 0) {
        const a = (i - 1) * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: BILL_COLOR,
      roughness: 0.85,
      side: THREE.DoubleSide,
      clippingPlanes: [this.cutPlane],
    });
    return new THREE.Mesh(geometry, material);
  }

  /** A print-bed grid in 10 mm squares, with a plane underneath to catch the shadow. */
  private buildBed(): void {
    for (const child of [...this.bed.children]) {
      const obj = child as THREE.Mesh | THREE.LineSegments;
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
      this.bed.remove(child);
    }
    const styles = getComputedStyle(this.canvas);
    const colour = (name: string, fallback: string) => new THREE.Color(styles.getPropertyValue(name).trim() || fallback);

    const size = 260;
    const grid = new THREE.GridHelper(size, size / 10, colour('--bed-line-strong', '#b9b3a7'), colour('--bed-line', '#d3cec4'));
    grid.rotation.x = Math.PI / 2;
    grid.position.set(40, 0, -0.02);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.7;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.ShadowMaterial({ opacity: 0.16 }));
    floor.position.set(40, 0, -0.04);
    floor.receiveShadow = true;

    this.bed.add(grid, floor);
    this.requestRender();
  }

  /** Keep the shadow camera snug around the model so the shadow stays sharp. */
  private aimShadow(): void {
    const sphere = this.bounds.getBoundingSphere(new THREE.Sphere());
    const reach = sphere.radius * 1.3;
    const light = this.shadowLight;
    light.target.position.copy(sphere.center);
    light.position.copy(sphere.center).add(new THREE.Vector3(0.45, -0.6, 1).multiplyScalar(reach * 3));
    const cam = light.shadow.camera;
    cam.left = -reach;
    cam.right = reach;
    cam.top = reach;
    cam.bottom = -reach;
    cam.near = reach;
    cam.far = reach * 6;
    cam.updateProjectionMatrix();
  }

  private resize(): void {
    const host = this.canvas.parentElement ?? this.canvas;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }
}

/**
 * Draws a generic sample ID with its photo, eyes and name where the layout
 * says the real card has them. It copies no real document; it is only there to
 * be looked at through the window.
 */
function drawSampleId(id: IdLayout): HTMLCanvasElement {
  const scale = 12;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(CARD.length * scale);
  canvas.height = Math.round(CARD.height * scale);
  const g = canvas.getContext('2d')!;
  // Work in millimetres from the card's bottom left, like the layout does.
  g.setTransform(scale, 0, 0, -scale, 0, canvas.height);
  const text = (value: string, x: number, z: number, size: number, colour: string, weight = 600) => {
    g.save();
    g.translate(x, z);
    g.scale(1, -1);
    g.font = `${weight} ${size}px system-ui, sans-serif`;
    g.fillStyle = colour;
    g.fillText(value, 0, 0);
    g.restore();
  };

  const { photo, name, eyes } = id.face;
  const wash = g.createLinearGradient(0, 0, CARD.length, CARD.height);
  wash.addColorStop(0, '#f4f1e6');
  wash.addColorStop(1, '#dde9ee');
  g.fillStyle = wash;
  g.fillRect(0, 0, CARD.length, CARD.height);

  text('SAMPLE ID', 4.5, CARD.height - 6.6, 4.6, '#2c4f7c', 800);
  text('PREVIEW ONLY', 44, CARD.height - 6.2, 2.6, '#6c8198', 600);

  // Photo: backdrop, shoulders, hair, face, and eyes where the mask expects them.
  const cx = (eyes[0][0] + eyes[1][0]) / 2;
  const ez = eyes[0][1];
  const s = Math.max(4, eyes[1][0] - eyes[0][0]);
  g.save();
  g.beginPath();
  g.rect(photo.x0, photo.z0, photo.x1 - photo.x0, photo.z1 - photo.z0);
  g.clip();
  g.fillStyle = '#8ec3d6';
  g.fillRect(photo.x0, photo.z0, photo.x1 - photo.x0, photo.z1 - photo.z0);
  const blob = (x: number, z: number, rx: number, rz: number, colour: string) => {
    g.beginPath();
    g.ellipse(x, z, rx, rz, 0, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.fill();
  };
  blob(cx, photo.z0 - s * 0.2, s * 1.9, s * 1.25, '#39506b');
  blob(cx, ez - s * 1.05, s * 0.5, s * 0.9, '#d6a889');
  blob(cx, ez + s * 0.25, s * 1.16, s * 1.5, '#3b2a22');
  blob(cx, ez - s * 0.28, s * 0.95, s * 1.3, '#e3b796');
  for (const [x, z] of eyes) {
    blob(x, z, s * 0.2, s * 0.115, '#ffffff');
    blob(x, z, s * 0.1, s * 0.1, '#2a1c14');
  }
  g.beginPath();
  g.arc(cx, ez - s * 0.82, s * 0.42, Math.PI * 1.2, Math.PI * 1.8);
  g.lineWidth = s * 0.07;
  g.strokeStyle = '#a2473f';
  g.stroke();
  g.restore();

  // Name, with the address straight underneath it as on a real licence.
  const line = (name.z1 - name.z0) / 2;
  text('SAMPLE', name.x0 + 0.6, name.z0 + line + 0.4, line * 0.82, '#161616', 800);
  text('ALEX', name.x0 + 0.6, name.z0 + 0.4, line * 0.82, '#161616', 800);
  text('123 ANY STREET', name.x0 + 0.6, name.z0 - 2.1, 1.9, '#2b2b2b', 700);
  text('ANYTOWN, CA 00000', name.x0 + 0.6, name.z0 - 4.1, 1.9, '#2b2b2b', 700);
  text('ID  X0000000', name.x0 + 6, name.z1 + 5.2, 3, '#b3262b', 800);
  text('DOB  01/01/2000', name.x0 + 6, name.z1 + 1.6, 2.4, '#b3262b', 700);
  for (let i = 0; i < 3; i++) text(['CLASS  C', 'END  NONE', 'REST  NONE'][i]!, name.x0 + 0.6, name.z0 - 7 - i * 2.2, 1.8, '#3a4a5c', 600);

  // A signature under the photo.
  g.beginPath();
  g.moveTo(photo.x0 + 2, photo.z0 - 5);
  for (let i = 1; i <= 24; i++) g.lineTo(photo.x0 + 2 + i * 0.9, photo.z0 - 5 + Math.sin(i * 1.3) * 1.6 * Math.cos(i * 0.4));
  g.lineWidth = 0.3;
  g.strokeStyle = '#222';
  g.stroke();
  return canvas;
}
