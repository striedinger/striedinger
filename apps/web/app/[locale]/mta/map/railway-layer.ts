import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MapLibreMap,
} from "maplibre-gl";

import { mercatorOrigin, mercatorPerMeter, type LocalBounds } from "./local-space";
import { createTrackMesh, getTrackOpacity, type TrackRange } from "./railway-meshes";
import { trackFragmentShader, trackVertexShader } from "./railway-shaders";
import { getTrainScale } from "./train-placement";
import {
  createShaderProgram,
  createStaticBuffer,
  setVertexAttributes,
  type NumericBuffer,
} from "./webgl-program";

export interface RailwayView {
  readonly bounds: LocalBounds;
  readonly zoom: number;
  readonly isDark: boolean;
  readonly areTracksHidden: boolean;
}

type WebGLContext = WebGLRenderingContext | WebGL2RenderingContext;

export const railwayLayerId = "railway";

function createSceneMatrix(matrix: ArrayLike<number>): NumericBuffer {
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

function createTracks<ContextType extends WebGL2RenderingContext>(gl: Readonly<ContextType>) {
  const { vertices, ranges } = createTrackMesh();
  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  createStaticBuffer(gl, vertices);
  setVertexAttributes(gl, [2, 2, 1, 2], 0, 0);
  gl.bindVertexArray(null);
  return {
    array,
    ranges,
    program: createShaderProgram(gl, trackVertexShader, trackFragmentShader),
  };
}

function isRangeVisible(range: TrackRange, bounds: LocalBounds): boolean {
  return (
    range.bounds.east > bounds.west &&
    range.bounds.west < bounds.east &&
    range.bounds.south > bounds.north &&
    range.bounds.north < bounds.south
  );
}

export function createRailwayLayer(
  readView: () => RailwayView,
  onMatrix: (matrix: Readonly<Float32Array>) => void,
): CustomLayerInterface {
  let tracks: ReturnType<typeof createTracks> | null = null;

  return {
    id: railwayLayerId,
    type: "custom",
    renderingMode: "2d",
    onAdd<MapType extends MapLibreMap, ContextType extends WebGLContext>(
      _map: Readonly<MapType>,
      _gl: Readonly<ContextType>,
    ) {
      tracks = null;
    },
    render<ContextType extends WebGLContext, InputType extends CustomRenderMethodInput>(
      gl: Readonly<ContextType>,
      input: Readonly<InputType>,
    ) {
      const matrix = createSceneMatrix(input.defaultProjectionData.mainMatrix);
      onMatrix(matrix);
      const { zoom, bounds, isDark, areTracksHidden } = readView();
      const opacity = areTracksHidden ? 0 : getTrackOpacity(zoom);
      if (opacity === 0 || !(gl instanceof WebGL2RenderingContext)) return;
      tracks ??= createTracks(gl);
      const scale = getTrainScale(zoom);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      tracks.program.bind(matrix, {
        u_width: scale.widthMeters,
        u_dark: Number(isDark),
        u_spread: scale.trackDetail,
        u_alpha: opacity,
      });
      gl.bindVertexArray(tracks.array);
      for (const range of tracks.ranges)
        if (isRangeVisible(range, bounds)) gl.drawArrays(gl.TRIANGLES, range.first, range.count);
      gl.bindVertexArray(null);
    },
  };
}
