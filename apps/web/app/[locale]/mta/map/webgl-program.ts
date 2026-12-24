export type NumericBuffer = Float32Array<ArrayBuffer>;

export interface ShaderProgram {
  readonly bind: (matrix: Readonly<Float32Array>, values: Readonly<Record<string, number>>) => void;
}

const bytesPerNumber = 4;

export function createShaderProgram<ContextType extends WebGL2RenderingContext>(
  gl: Readonly<ContextType>,
  vertexSource: string,
  fragmentSource: string,
): ShaderProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) continue;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true && !gl.isContextLost())
    throw new Error(gl.getProgramInfoLog(program) ?? "A railway shader failed to link");
  const matrixLocation = gl.getUniformLocation(program, "u_matrix");
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    bind(matrix, values) {
      gl.useProgram(program);
      gl.uniformMatrix4fv(matrixLocation, false, matrix);
      for (const [name, value] of Object.entries(values)) {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
        gl.uniform1f(locations.get(name) ?? null, value);
      }
    },
  };
}

export function createStaticBuffer<
  ContextType extends WebGL2RenderingContext,
  DataType extends NumericBuffer,
>(gl: Readonly<ContextType>, data: Readonly<DataType>): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
}

export function setVertexAttributes<ContextType extends WebGL2RenderingContext>(
  gl: Readonly<ContextType>,
  sizes: readonly number[],
  firstLocation: number,
  divisor: number,
): void {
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
