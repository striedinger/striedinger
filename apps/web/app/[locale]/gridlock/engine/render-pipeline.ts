import {
  ACESFilmicToneMapping,
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

import type { ReadonlyValue } from "../../../../lib/values";
import type { CameraView } from "./chase-camera";

export type QualityLevel = "high" | "medium" | "low";

export interface QualitySettings {
  readonly pixelRatio: number;
  readonly shadows: boolean;
  readonly shadowSize: number;
  readonly bloom: boolean;
  readonly particleLimit: number;
}

const qualityPresets: Readonly<Record<QualityLevel, QualitySettings>> = {
  high: { pixelRatio: 2, shadows: true, shadowSize: 2048, bloom: true, particleLimit: 420 },
  medium: { pixelRatio: 1.5, shadows: true, shadowSize: 1024, bloom: true, particleLimit: 260 },
  low: { pixelRatio: 1, shadows: false, shadowSize: 512, bloom: false, particleLimit: 140 },
};

const sunDirection = new Vector3(-0.62, 0.32, 0.72).normalize();
const horizonColor = new Color("#ffb489");

const skyVertexShader = `
varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  vec4 world = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * world;
  gl_Position.z = gl_Position.w * 0.9999;
}
`;

const skyFragmentShader = `
uniform vec3 sunDirection;
varying vec3 vDirection;
void main() {
  float height = clamp(vDirection.y, -0.2, 1.0);
  vec3 zenith = vec3(0.09, 0.14, 0.32);
  vec3 middle = vec3(0.62, 0.36, 0.52);
  vec3 horizon = vec3(1.0, 0.62, 0.42);
  vec3 color = mix(horizon, middle, smoothstep(0.0, 0.22, height));
  color = mix(color, zenith, smoothstep(0.18, 0.75, height));
  float sun = max(dot(normalize(vDirection), sunDirection), 0.0);
  color += vec3(1.0, 0.55, 0.25) * pow(sun, 18.0) * 0.6;
  color += vec3(1.0, 0.85, 0.6) * pow(sun, 700.0) * 3.0;
  gl_FragColor = vec4(color, 1.0);
}
`;

export class RenderPipeline<Canvas extends HTMLCanvasElement> {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 0.5, 2400);
  readonly sun: DirectionalLight;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private settings: QualitySettings;
  private width = 1;
  private height = 1;

  constructor(canvas: ReadonlyValue<Canvas>, quality: QualityLevel) {
    this.settings = qualityPresets[quality];
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: quality !== "low",
      powerPreference: "high-performance",
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.fog = new Fog(horizonColor, 220, 1300);
    this.scene.background = horizonColor.clone();
    const sky = new Mesh(
      new SphereGeometry(2000, 32, 16),
      new ShaderMaterial({
        vertexShader: skyVertexShader,
        fragmentShader: skyFragmentShader,
        uniforms: { sunDirection: { value: sunDirection } },
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    this.camera.add(sky);
    this.scene.add(this.camera);
    this.scene.add(new HemisphereLight(0xb9c8ff, 0x6b5148, 1.1));
    this.sun = new DirectionalLight(0xffc48f, 2.1);
    this.sun.castShadow = this.settings.shadows;
    this.sun.shadow.mapSize.set(this.settings.shadowSize, this.settings.shadowSize);
    this.sun.shadow.camera.left = -90;
    this.sun.shadow.camera.right = 90;
    this.sun.shadow.camera.top = 90;
    this.sun.shadow.camera.bottom = -90;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 700;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);
    this.configureComposer();
  }

  get quality(): QualitySettings {
    return this.settings;
  }

  setQuality(quality: QualityLevel): void {
    this.settings = qualityPresets[quality];
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.sun.castShadow = this.settings.shadows;
    this.configureComposer();
    this.resize(this.width, this.height);
  }

  private configureComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    if (!this.settings.bloom) return;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new Vector2(256, 256), 0.38, 0.4, 0.92);
    composer.addPass(this.bloomPass);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const ratio = Math.min(window.devicePixelRatio, this.settings.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(this.width, this.height);
    this.bloomPass?.resolution.set(this.width / 2, this.height / 2);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  setView(view: CameraView): void {
    this.camera.position.set(view.x, view.y, view.z);
    this.camera.lookAt(view.targetX, view.targetY, view.targetZ);
    if (Math.abs(this.camera.fov - view.fov) > 0.01) {
      this.camera.fov = view.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  followShadows(x: number, z: number): void {
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + sunDirection.x * 400, sunDirection.y * 400, z + sunDirection.z * 400);
  }

  render(): void {
    if (this.composer === null) this.renderer.render(this.scene, this.camera);
    else this.composer.render();
  }

  dispose(): void {
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
