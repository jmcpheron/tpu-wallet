import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { billPath, cardPlacements, type BifoldLayout, type TriMesh } from '../core/index.ts';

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
      (mesh.material as THREE.Material).dispose();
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
