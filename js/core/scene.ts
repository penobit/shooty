import * as THREE from 'three';
import { getQuality, registerRenderTargets } from '../settings/quality.ts';

// Sun direction (shared with lighting.js so shadows and sky glow agree).
export const SUN_DIR = new THREE.Vector3(20, 40, 15).normalize();

// Muted dusk palette. Fog colour matches the horizon so distant geometry blends into the sky.
const HORIZON_HEX = 0x8f7a6c;
const ZENITH_HEX = 0x1d2b48;
const GROUND_HEX = 0x1b1d22;
export const FOG_COLOR = HORIZON_HEX;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uScale;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, h));
    col = mix(uGround, col, smoothstep(-0.04, 0.03, h));
    float s = max(dot(d, uSunDir), 0.0);
    col += uSunColor * (0.35 * pow(s, 6.0) + 1.6 * pow(s, 350.0));
    gl_FragColor = vec4(col * uScale, 1.0);
    #include <colorspace_fragment>
  }
`;

// Gradient sky dome. Used both as the visible sky and (smaller, dimmed) as the
// image-based-lighting source so metals and wet-looking surfaces reflect a sky.
function makeSky(radius: number, scale: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uHorizon: { value: new THREE.Color(HORIZON_HEX) },
      uZenith: { value: new THREE.Color(ZENITH_HEX) },
      uGround: { value: new THREE.Color(GROUND_HEX) },
      uSunDir: { value: SUN_DIR },
      uSunColor: { value: new THREE.Color(0xffb878) },
      uScale: { value: scale },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

export const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.014);
scene.add(makeSky(200, 1.0));

export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 400);

// Antialiasing is fixed at creation, so the saved quality preset is read here.
// Pixel ratio and shadow settings are applied by applyQuality() (see registerRenderTargets below).
export const renderer = new THREE.WebGLRenderer({
  antialias: getQuality().antialias,
  powerPreference: 'high-performance',
});
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

// Image-based lighting: prefilter the (dimmed) sky dome into a PMREM environment.
// three r160 has no scene.environmentIntensity, so the strength is set by the dome scale.
{
  const envScene = new THREE.Scene();
  envScene.add(makeSky(50, 0.55));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(envScene, 0.02, 0.1, 100).texture;
  pmrem.dispose();
  // Hands the renderer/scene and env map to the quality system, which applies the preset.
  registerRenderTargets({ renderer, scene, envTexture });
}
