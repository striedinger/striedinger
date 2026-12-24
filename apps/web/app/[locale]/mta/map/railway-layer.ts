import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MapLibreMap,
} from "maplibre-gl";

import { mercatorOrigin, mercatorPerMeter } from "./local-space";
import {
  carVertexSize,
  createCarMesh,
  createTrackMesh,
  getTrackOpacity,
  trackVertexSize,
} from "./railway-meshes";
import {
  carFragmentShader,
  carVertexShader,
  groundFragmentShader,
  groundVertexShader,
  trackFragmentShader,
  trackVertexShader,
} from "./railway-shaders";
import { smoothStep, type TrainScale } from "./train-placement";

export interface RailwayScene {
  readonly cars: Float32Array<ArrayBuffer>;
  readonly scale: TrainScale;
  readonly zoom: number;
  readonly isDark: boolean;
}

type WebGLContext = WebGLRenderingContext | WebGL2RenderingContext;

export const railwayLayerId = "railway";
const carInstanceSize = 8;

const cornerVertices = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
const bytesPerNumber = 4;

function createSceneMatrix(matrix: ArrayLike<number>): Float32Array<ArrayBuffer> {
  const result = new Float32Array(16);
  const [originX, originY] = mercatorOrigin;
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 3; column += 1)
      result[column * 4 + row] = (matrix[column * 4 + row] ?? 0) * mercatorPerMeter;
    result[12 + row] =
      (matrix[row] ?? 0) * originX + (matrix[4 + row] ?? 0) * originY + (matrix[12 + row] ?? 0);
  }
  return result;
}

function createResources<ContextType extends WebGL2RenderingContext>(gl: Readonly<ContextType>) {
  function compileShader(type: GLenum, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }

  function createProgram(vertexSource: string, fragmentSource: string) {
    const program = gl.createProgram();
    for (const shader of [
      compileShader(gl.VERTEX_SHADER, vertexSource),
      compileShader(gl.FRAGMENT_SHADER, fragmentSource),
    ])
      if (shader) gl.attachShader(program, shader);
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true)
      throw new Error(gl.getProgramInfoLog(program) ?? "The railway shader failed to link");
    return program;
  }

  function createMesh<DataType extends Float32Array<ArrayBuffer>>(data: Readonly<DataType>) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  }

  function setAttributes(sizes: readonly number[], firstLocation: number, divisor: number) {
    const stride =
      sizes.reduce(function addSize(total, size) {
        return total + size;
      }, 0) * bytesPerNumber;
    let offset = 0;
    for (const [index, size] of sizes.entries()) {
      const location = firstLocation + index;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(location, divisor);
      offset += size * bytesPerNumber;
    }
  }

  const trackMesh = createTrackMesh();
  const carMesh = createCarMesh();
  const instances = gl.createBuffer();

  const trackArray = gl.createVertexArray();
  gl.bindVertexArray(trackArray);
  createMesh(trackMesh);
  setAttributes([2, 2, 1, 2], 0, 0);

  const groundArray = gl.createVertexArray();
  gl.bindVertexArray(groundArray);
  createMesh(cornerVertices);
  setAttributes([2], 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  setAttributes([4, 4], 2, 1);

  const carArray = gl.createVertexArray();
  gl.bindVertexArray(carArray);
  createMesh(carMesh);
  setAttributes([4, 3], 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  setAttributes([4, 4], 2, 1);
  gl.bindVertexArray(null);

  return {
    instances,
    track: {
      program: createProgram(trackVertexShader, trackFragmentShader),
      array: trackArray,
      count: trackMesh.length / trackVertexSize,
    },
    ground: {
      program: createProgram(groundVertexShader, groundFragmentShader),
      array: groundArray,
      count: cornerVertices.length / 2,
    },
    car: {
      program: createProgram(carVertexShader, carFragmentShader),
      array: carArray,
      count: carMesh.length / carVertexSize,
    },
  };
}

export function createRailwayLayer(readScene: () => RailwayScene | null): CustomLayerInterface {
  let resources: ReturnType<typeof createResources> | null = null;

  return {
    id: railwayLayerId,
    type: "custom",
    renderingMode: "2d",
    onAdd<MapType extends MapLibreMap, ContextType extends WebGLContext>(
      _map: Readonly<MapType>,
      gl: Readonly<ContextType>,
    ) {
      if (gl instanceof WebGL2RenderingContext) resources = createResources(gl);
    },
    render<ContextType extends WebGLContext, InputType extends CustomRenderMethodInput>(
      gl: Readonly<ContextType>,
      input: Readonly<InputType>,
    ) {
      const scene = readScene();
      if (!scene || !resources || !(gl instanceof WebGL2RenderingContext)) return;
      const context = gl;
      const { instances, track, ground, car } = resources;
      const matrix = createSceneMatrix(input.defaultProjectionData.mainMatrix);
      const { scale, zoom, cars } = scene;
      const carCount = cars.length / carInstanceSize;

      function bindProgram(program: WebGLProgram, values: Readonly<Record<string, number>>) {
        context.useProgram(program);
        context.uniformMatrix4fv(context.getUniformLocation(program, "u_matrix"), false, matrix);
        for (const [name, value] of Object.entries(values))
          context.uniform1f(context.getUniformLocation(program, name), value);
      }

      const shared = { u_width: scale.widthMeters, u_dark: Number(scene.isDark) };
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const trackOpacity = getTrackOpacity(zoom);
      if (trackOpacity > 0) {
        bindProgram(track.program, {
          ...shared,
          u_spread: scale.trackDetail,
          u_alpha: trackOpacity,
        });
        gl.bindVertexArray(track.array);
        gl.drawArrays(gl.TRIANGLES, 0, track.count);
      }

      if (carCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        gl.bufferData(gl.ARRAY_BUFFER, cars, gl.DYNAMIC_DRAW);
        gl.bindVertexArray(ground.array);
        for (const beam of scene.isDark ? [0, 1] : [0]) {
          bindProgram(ground.program, { ...shared, u_aspect: scale.carAspect, u_beam: beam });
          gl.drawArraysInstanced(gl.TRIANGLES, 0, ground.count, carCount);
        }
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.depthFunc(gl.LEQUAL);
        gl.depthRange(0, 1);
        gl.clearDepth(1);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.BLEND);
        bindProgram(car.program, {
          ...shared,
          u_aspect: scale.carAspect,
          u_detail: smoothStep(11, 13.5, scale.width),
        });
        gl.bindVertexArray(car.array);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, car.count, carCount);
      }
      gl.bindVertexArray(null);
    },
  };
}
