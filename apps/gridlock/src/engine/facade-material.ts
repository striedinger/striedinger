import { MeshLambertMaterial, type Texture } from "three";

import type { ReadonlyValue } from "../lib/values";
import type { FacadeStyle } from "./city-textures";

const styleIndex: Readonly<Record<FacadeStyle, number>> = { brick: 0, glass: 1, stone: 2 };

const vertexHeader = `
varying float vFacadeHeight;
varying float vFacadeWall;
`;

const vertexBody = `
#include <begin_vertex>
vFacadeHeight = position.y;
vFacadeWall = 1.0 - step(0.5, abs(normal.y));
`;

const fragmentHeader = `
varying float vFacadeHeight;
varying float vFacadeWall;
float facadeHash(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
}
float facadeBox(vec2 local, vec2 low, vec2 high) {
  vec2 inside = step(low, local) * step(local, high);
  return inside.x * inside.y;
}
`;

const colorBody = `
#include <color_fragment>
vec2 facadeCell = vMapUv * 4.0;
vec2 facadeId = floor(facadeCell);
vec2 facadeLocal = fract(facadeCell);
float facadeSeed = facadeHash(facadeId);
#if FACADE_STYLE == 1
  vec2 facadeLow = vec2(0.03, 0.1);
  vec2 facadeHigh = vec2(0.97, 0.95);
#elif FACADE_STYLE == 0
  vec2 facadeLow = vec2(0.26, 0.22);
  vec2 facadeHigh = vec2(0.74, 0.84);
#else
  vec2 facadeLow = vec2(0.2, 0.2);
  vec2 facadeHigh = vec2(0.8, 0.86);
#endif
float facadeBlur = clamp(max(fwidth(facadeCell.x), fwidth(facadeCell.y)) * 4.0 - 0.4, 0.0, 1.0);
float facadeWindow = facadeBox(facadeLocal, facadeLow, facadeHigh) * vFacadeWall;
float facadeFrame = facadeBox(facadeLocal, facadeLow - 0.035, facadeHigh + 0.035) * vFacadeWall - facadeWindow;
float facadeSill = facadeBox(facadeLocal, vec2(facadeLow.x - 0.05, facadeLow.y - 0.09), vec2(facadeHigh.x + 0.05, facadeLow.y - 0.035)) * vFacadeWall;
float facadeMullion = facadeWindow * (1.0 - step(0.015, abs(facadeLocal.x - 0.5)));
float facadeCoverage = (facadeHigh.x - facadeLow.x) * (facadeHigh.y - facadeLow.y);
facadeWindow = mix(facadeWindow, facadeCoverage * vFacadeWall, facadeBlur);
facadeFrame *= 1.0 - facadeBlur;
facadeSill *= 1.0 - facadeBlur;
float facadeGround = mix(0.58, 1.0, smoothstep(0.0, 16.0, vFacadeHeight));
diffuseColor.rgb *= mix(1.0, facadeGround, vFacadeWall);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.33, 0.33) + diffuseColor.rgb * 0.15, 0.65 * (1.0 - vFacadeWall));
#if FACADE_STYLE != 1
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.84, 0.76), facadeSill);
#endif
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5, facadeFrame);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.05, 0.07), facadeWindow);
`;

const emissiveBody = `
#include <emissivemap_fragment>
vec3 facadeView = normalize(vViewPosition);
float facadeFresnel = pow(1.0 - abs(dot(normal, facadeView)), 2.0);
vec3 facadeSky = mix(vec3(0.13, 0.17, 0.27), vec3(0.98, 0.6, 0.45), clamp(facadeLocal.y * 0.45 + facadeFresnel * 0.7, 0.0, 1.0));
#if FACADE_STYLE == 1
  float facadeLitChance = 0.5;
  vec3 facadeLamp = mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.86, 0.62), step(0.75, fract(facadeSeed * 13.7)));
  float facadeReflect = 0.75;
#else
  float facadeLitChance = 0.36;
  vec3 facadeLamp = mix(vec3(1.0, 0.74, 0.42), vec3(1.0, 0.9, 0.72), fract(facadeSeed * 13.7));
  float facadeReflect = 0.5;
#endif
float facadeLit = step(1.0 - facadeLitChance, fract(facadeSeed * 3.17));
float facadeBlind = step(0.5, fract(facadeSeed * 7.31)) * step(1.0 - (0.2 + 0.6 * fract(facadeSeed * 5.3)), (facadeLocal.y - facadeLow.y) / (facadeHigh.y - facadeLow.y));
vec3 facadeRoom = facadeLamp * (0.7 + 0.4 * fract(facadeSeed * 9.1)) * mix(1.0, 0.3, facadeBlind);
vec3 facadeGlass = facadeSky * (0.25 + facadeReflect * facadeFresnel);
vec3 facadeGlow = mix(facadeGlass, facadeRoom, facadeLit);
vec3 facadeFar = mix(facadeSky * 0.3, facadeLamp * 0.9, facadeLitChance * 0.9);
facadeGlow = mix(facadeGlow, facadeFar, facadeBlur);
totalEmissiveRadiance += facadeGlow * facadeWindow * (1.0 - facadeMullion * (1.0 - facadeBlur));
`;

interface ShaderSource {
  vertexShader: string;
  fragmentShader: string;
}

function addWindows<Shader extends ShaderSource>(shader: ReadonlyValue<Shader>): void {
  Object.assign(shader, {
    vertexShader: vertexHeader + shader.vertexShader.replace("#include <begin_vertex>", vertexBody),
    fragmentShader:
      fragmentHeader +
      shader.fragmentShader
        .replace("#include <color_fragment>", colorBody)
        .replace("#include <emissivemap_fragment>", emissiveBody),
  });
}

export function createFacadeMaterial<Surface extends Texture>(
  style: FacadeStyle,
  wall: ReadonlyValue<Surface>,
): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ map: wall, vertexColors: true });
  material.defines = { FACADE_STYLE: styleIndex[style] };
  material.onBeforeCompile = addWindows;
  material.customProgramCacheKey = function cacheKey() {
    return `facade-${style}`;
  };
  return material;
}
