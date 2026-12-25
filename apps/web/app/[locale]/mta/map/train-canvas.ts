import type { Map as MapLibreMap } from "maplibre-gl";

import type { BusScale, PlacedBus } from "./bus-placement";
import type { PlacedFerry } from "./ferry-placement";
import type { LocalPoint } from "./local-space";
import type { SimulatedTrain } from "./train-simulator";

import { getRouteColor } from "../route-colors";
import { createBusLabelAtlas } from "./bus-labels";
import {
  busFragmentShader,
  busLabelFragmentShader,
  busLabelVertexShader,
  busVertexShader,
} from "./bus-shaders";
import { createFerryMesh } from "./ferry-mesh";
import {
  ferryFragmentShader,
  ferryVertexShader,
  wakeFragmentShader,
  wakeVertexShader,
} from "./ferry-shaders";
import { carVertexSize, createCarMesh } from "./railway-meshes";
import {
  bulletFragmentShader,
  bulletVertexShader,
  carFragmentShader,
  carVertexShader,
  dashFragmentShader,
  dashVertexShader,
  fadeFragmentShader,
  fadeVertexShader,
  groundFragmentShader,
  groundVertexShader,
} from "./railway-shaders";
import { createRouteAtlas, getRouteCell } from "./route-atlas";
import { getTrainShape, placeOnTrack, smoothStep, type TrainScale } from "./train-placement";
import {
  createShaderProgram,
  createStaticBuffer,
  setVertexAttributes,
  type NumericBuffer,
} from "./webgl-program";

export interface TrainFrame {
  readonly trains: readonly SimulatedTrain[];
  readonly matrix: Readonly<Float32Array>;
  readonly scale: TrainScale;
  readonly selectedTrainId: string | null;
  readonly buses: readonly PlacedBus[];
  readonly busScale: BusScale;
  readonly selectedBusId: string | null;
  readonly ferries: readonly PlacedFerry[];
  readonly selectedFerryId: string | null;
  readonly areTrainsUnderground: boolean;
  readonly zoom: number;
  readonly isDark: boolean;
}

const cornerVertices = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
const cornerCount = cornerVertices.length / 2;
const instanceSize = 9;
const highestPixelRatio = 2;
const undergroundOpacity = 0.42;
const ferryLabelPixels = 15;
const ferryLabelRisePixels = 19;
const firstCarFlag = 1;
const lastCarFlag = 2;
const selectedFlag = 4;

function readColorChannels(color: string): readonly [number, number, number] {
  const value = Number.parseInt(color.slice(1), 16);
  return [
    Math.floor(value / 65_536) / 255,
    (Math.floor(value / 256) % 256) / 255,
    (value % 256) / 255,
  ];
}

function createLabelTexture<
  ContextType extends WebGL2RenderingContext,
  SourceType extends HTMLCanvasElement,
>(gl: Readonly<ContextType>, source: Readonly<SourceType>) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  uploadLabels(gl, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return texture;
}

function uploadLabels<
  ContextType extends WebGL2RenderingContext,
  SourceType extends HTMLCanvasElement,
>(gl: Readonly<ContextType>, source: Readonly<SourceType>) {
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as HTMLCanvasElement);
  gl.generateMipmap(gl.TEXTURE_2D);
}

function createRenderer<ContextType extends WebGL2RenderingContext>(gl: Readonly<ContextType>) {
  const carMesh = createCarMesh();
  const ferryMesh = createFerryMesh();
  const instances = gl.createBuffer();

  function createInstancedArray<MeshType extends NumericBuffer>(
    mesh: Readonly<MeshType>,
    sizes: readonly number[],
  ) {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    createStaticBuffer(gl, mesh);
    setVertexAttributes(gl, sizes, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    setVertexAttributes(gl, [4, 4, 1], 2, 1);
    return array;
  }

  const cornerArray = createInstancedArray(cornerVertices, [2]);
  const carArray = createInstancedArray(carMesh, [4, 3]);
  const ferryArray = createInstancedArray(ferryMesh, [4, 3]);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const busLabels = createBusLabelAtlas();
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthFunc(gl.LEQUAL);
  return {
    cornerArray,
    carArray,
    ferryArray,
    ferryVertexCount: ferryMesh.length / carVertexSize,
    wake: createShaderProgram(gl, wakeVertexShader, wakeFragmentShader),
    ferry: createShaderProgram(gl, ferryVertexShader, ferryFragmentShader),
    busLabels,
    busTexture: createLabelTexture(gl, busLabels.canvas),
    routeTexture: createLabelTexture(gl, createRouteAtlas()),
    carVertexCount: carMesh.length / carVertexSize,
    fade: createShaderProgram(gl, fadeVertexShader, fadeFragmentShader),
    dash: createShaderProgram(gl, dashVertexShader, dashFragmentShader),
    ground: createShaderProgram(gl, groundVertexShader, groundFragmentShader),
    car: createShaderProgram(gl, carVertexShader, carFragmentShader),
    bullet: createShaderProgram(gl, bulletVertexShader, bulletFragmentShader),
    bus: createShaderProgram(gl, busVertexShader, busFragmentShader),
    busLabel: createShaderProgram(gl, busLabelVertexShader, busLabelFragmentShader),
  };
}

export function createTrainCanvas<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
): { readonly paint: (frame: TrainFrame) => void; readonly remove: () => void } {
  const canvas = document.createElement("canvas");
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  map.getCanvasContainer().append(canvas);
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  let renderer = gl ? createRenderer(gl) : null;
  let values = new Float32Array(1_024 * instanceSize);
  let valueCount = 0;

  function handleContextLoss<EventType extends Event>(event: Readonly<EventType>) {
    event.preventDefault();
    renderer = null;
  }

  function handleContextRestore() {
    if (gl) renderer = createRenderer(gl);
  }

  canvas.addEventListener("webglcontextlost", handleContextLoss);
  canvas.addEventListener("webglcontextrestored", handleContextRestore);

  function pushInstance(
    center: LocalPoint,
    forward: LocalPoint,
    color: string,
    flags: number,
    cell: number,
  ) {
    if (valueCount + instanceSize > values.length) {
      const grown = new Float32Array(values.length * 2);
      grown.set(values);
      values = grown;
    }
    const [red, green, blue] = readColorChannels(color);
    values[valueCount] = center[0];
    values[valueCount + 1] = center[1];
    values[valueCount + 2] = forward[0];
    values[valueCount + 3] = forward[1];
    values[valueCount + 4] = red;
    values[valueCount + 5] = green;
    values[valueCount + 6] = blue;
    values[valueCount + 7] = flags;
    values[valueCount + 8] = cell;
    valueCount += instanceSize;
  }

  function addInstance(
    train: SimulatedTrain,
    leadMeters: number,
    rearMeters: number,
    scale: TrainScale,
    flags: number,
  ) {
    const lead = placeOnTrack(train, leadMeters, scale);
    const rear = placeOnTrack(train, rearMeters, scale);
    if (!lead || !rear) return;
    const { route } = train.train;
    const deltaX = lead[0] - rear[0];
    const deltaY = lead[1] - rear[1];
    const length = Math.hypot(deltaX, deltaY) || 1;
    pushInstance(
      [(lead[0] + rear[0]) / 2, (lead[1] + rear[1]) / 2],
      [deltaX / length, deltaY / length],
      getRouteColor(route),
      flags,
      getRouteCell(route),
    );
  }

  function uploadInstances(): number {
    gl?.bufferData(gl.ARRAY_BUFFER, values.subarray(0, valueCount), gl.DYNAMIC_DRAW);
    const count = valueCount / instanceSize;
    valueCount = 0;
    return count;
  }

  function resizeCanvas(): number {
    const { clientWidth: width, clientHeight: height } = map.getCanvas();
    const ratio = Math.min(window.devicePixelRatio, highestPixelRatio);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    return ratio;
  }

  function paintDashes({ trains, matrix, scale, selectedTrainId }: TrainFrame) {
    if (!gl || !renderer) return;
    for (const train of trains) {
      const reach = getTrainShape(train.train.route, scale).lengthMeters / 2;
      addInstance(
        train,
        reach,
        -reach,
        scale,
        train.train.id === selectedTrainId ? selectedFlag : 0,
      );
    }
    const count = uploadInstances();
    renderer.dash.bind(matrix, {
      u_pixel: scale.metersPerPixel,
      u_width: scale.width,
      u_length: scale.width * scale.carAspect,
    });
    gl.bindVertexArray(renderer.cornerArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, count);
  }

  function paintCars({ trains, matrix, scale, selectedTrainId, isDark }: TrainFrame) {
    if (!gl || !renderer) return;
    for (const train of trains) {
      const shape = getTrainShape(train.train.route, scale);
      const selection = train.train.id === selectedTrainId ? selectedFlag : 0;
      for (let car = 0; car < shape.carCount; car += 1) {
        const front = shape.lengthMeters / 2 - car * shape.carPitchMeters;
        addInstance(
          train,
          front - shape.carMeters * 0.15,
          front - shape.carMeters * 0.85,
          scale,
          selection +
            (car === 0 ? firstCarFlag : 0) +
            (car === shape.carCount - 1 ? lastCarFlag : 0),
        );
      }
    }
    const carCount = uploadInstances();
    const shared = {
      u_width: scale.widthMeters,
      u_aspect: scale.carAspect,
      u_dark: Number(isDark),
    };
    gl.bindVertexArray(renderer.cornerArray);
    for (const beam of isDark ? [0, 1] : [0]) {
      renderer.ground.bind(matrix, { ...shared, u_beam: beam });
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, carCount);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    renderer.car.bind(matrix, { ...shared, u_detail: smoothStep(11, 13.5, scale.width) });
    gl.bindVertexArray(renderer.carArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, renderer.carVertexCount, carCount);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
  }

  function paintBullets({ trains, matrix, scale }: TrainFrame, pixelRatio: number) {
    if (!gl || !renderer) return;
    for (const train of trains) {
      const shape = getTrainShape(train.train.route, scale);
      const middleCar = Math.floor(shape.carCount / 2);
      const center = (shape.lengthMeters - shape.carMeters) / 2 - middleCar * shape.carPitchMeters;
      addInstance(train, center + 1, center - 1, scale, 0);
    }
    const count = uploadInstances();
    renderer.bullet.bind(matrix, {
      u_lift: scale.widthMeters * 1.9,
      u_radius: Math.max(8.5, scale.width * 0.55) * pixelRatio,
      u_viewWidth: canvas.width,
      u_viewHeight: canvas.height,
    });
    gl.bindVertexArray(renderer.cornerArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, count);
  }

  function fadeTrains(matrix: Readonly<Float32Array>) {
    if (!gl || !renderer) return;
    gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
    renderer.fade.bind(matrix, { u_opacity: undergroundOpacity });
    gl.bindVertexArray(renderer.cornerArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }

  function paintBuses(
    { buses, matrix, busScale, selectedBusId, isDark }: TrainFrame,
    ratio: number,
  ) {
    if (!gl || !renderer || buses.length === 0) return;
    for (const bus of buses)
      pushInstance(
        bus.center,
        bus.forward,
        bus.color,
        firstCarFlag + lastCarFlag + (bus.id === selectedBusId ? selectedFlag : 0),
        busScale.isDetailed ? renderer.busLabels.readCell(bus.route) : 0,
      );
    const count = uploadInstances();
    gl.bindVertexArray(renderer.cornerArray);
    if (!busScale.isDetailed) {
      renderer.dash.bind(matrix, {
        u_pixel: busScale.metersPerPixel,
        u_width: busScale.width,
        u_length: busScale.width * busScale.aspect * 0.75,
      });
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, count);
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, renderer.busTexture);
    if (renderer.busLabels.takeChange()) uploadLabels(gl, renderer.busLabels.canvas);
    const shared = {
      u_width: busScale.widthMeters,
      u_aspect: busScale.aspect,
      u_dark: Number(isDark),
    };
    for (const beam of isDark ? [0, 1] : [0]) {
      renderer.ground.bind(matrix, { ...shared, u_beam: beam });
      gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, count);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    renderer.bus.bind(matrix, { ...shared, u_detail: smoothStep(8, 11, busScale.width) });
    gl.bindVertexArray(renderer.carArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, renderer.carVertexCount, count);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    paintLabels(
      matrix,
      {
        u_lift: busScale.widthMeters * 2.1,
        u_boatLift: 0,
        u_rise: 0,
        u_height: Math.max(13, busScale.width * 0.85) * ratio,
      },
      count,
    );
  }

  function paintFerries(
    { ferries, matrix, zoom, selectedFerryId, isDark }: TrainFrame,
    ratio: number,
  ) {
    if (!gl || !renderer || ferries.length === 0) return;
    for (const ferry of ferries)
      pushInstance(
        ferry.center,
        [ferry.forward[0] * ferry.widthMeters, ferry.forward[1] * ferry.widthMeters],
        ferry.color,
        (ferry.kind === "staten-island" ? firstCarFlag : 0) +
          (ferry.id === selectedFerryId ? selectedFlag : 0),
        ferry.speed,
      );
    let count = uploadInstances();
    const shared = { u_dark: Number(isDark), u_detail: smoothStep(12.5, 14.5, zoom) };
    renderer.wake.bind(matrix, shared);
    gl.bindVertexArray(renderer.cornerArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, count);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    renderer.ferry.bind(matrix, shared);
    gl.bindVertexArray(renderer.ferryArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, renderer.ferryVertexCount, count);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    for (const ferry of ferries)
      if (ferry.hasLabel)
        pushInstance(
          ferry.center,
          ferry.forward,
          ferry.color,
          ferry.widthMeters,
          renderer.busLabels.readCell(ferry.route),
        );
    count = uploadInstances();
    gl.bindTexture(gl.TEXTURE_2D, renderer.busTexture);
    if (renderer.busLabels.takeChange()) uploadLabels(gl, renderer.busLabels.canvas);
    paintLabels(
      matrix,
      {
        u_lift: 0,
        u_boatLift: 1.1,
        u_rise: ferryLabelRisePixels * ratio,
        u_height: ferryLabelPixels * ratio,
      },
      count,
    );
    gl.bindTexture(gl.TEXTURE_2D, renderer.routeTexture);
  }

  function paintLabels(
    matrix: Readonly<Float32Array>,
    placement: Readonly<Record<"u_lift" | "u_boatLift" | "u_rise" | "u_height", number>>,
    count: number,
  ) {
    if (!gl || !renderer) return;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    renderer.busLabel.bind(matrix, {
      ...placement,
      u_viewWidth: canvas.width,
      u_viewHeight: canvas.height,
    });
    gl.bindVertexArray(renderer.cornerArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, cornerCount, count);
  }

  return {
    paint(frame) {
      if (!gl || !renderer) return;
      const pixelRatio = resizeCanvas();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, renderer.routeTexture);
      const areTrainsFaded = frame.areTrainsUnderground && frame.trains.length > 0;
      if (!areTrainsFaded) paintFerries(frame, pixelRatio);
      if (frame.scale.isDetailed) paintCars(frame);
      else paintDashes(frame);
      if (areTrainsFaded) {
        fadeTrains(frame.matrix);
        paintFerries(frame, pixelRatio);
      }
      if (frame.scale.isDetailed) paintBullets(frame, pixelRatio);
      paintBuses(frame, pixelRatio);
    },
    remove() {
      canvas.removeEventListener("webglcontextlost", handleContextLoss);
      canvas.removeEventListener("webglcontextrestored", handleContextRestore);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
