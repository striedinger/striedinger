const shared = `#version 300 es
precision highp float;
uniform float u_time;
uniform float u_viewWidth;
uniform float u_viewHeight;
uniform float u_wind;
uniform float u_ratio;

float hash(float value) {
  return fract(sin(value * 12.9898 + 4.1414) * 43758.5453);
}

vec2 corner() {
  return vec2(float(gl_VertexID % 2), float(gl_VertexID / 2)) * 2.0 - 1.0;
}

void place(vec2 pixel) {
  gl_Position = vec4(pixel / vec2(u_viewWidth, u_viewHeight) * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
`;

export const rainVertexShader = `${shared}
out vec2 v_corner;
flat out float v_depth;
void main() {
  float id = float(gl_InstanceID);
  v_corner = corner();
  v_depth = hash(id);
  float size = mix(12.0, 30.0, v_depth) * u_ratio;
  float height = u_viewHeight + size * 2.0;
  float fall = hash(id + 0.37) * height + u_time * mix(650.0, 1250.0, v_depth) * u_ratio;
  float cycle = floor(fall / height);
  vec2 direction = normalize(vec2(u_wind * 0.055, 1.0));
  float y = mod(fall, height) - size;
  float x = (hash(id * 1.7 + mod(cycle, 97.0) * 7.3) * 1.6 - 0.3) * u_viewWidth + y * direction.x / direction.y;
  vec2 across = vec2(direction.y, -direction.x) * mix(0.7, 1.15, v_depth) * u_ratio;
  place(vec2(x, y) + direction * v_corner.y * size * 0.5 + across * v_corner.x);
}`;

export const rainFragmentShader = `#version 300 es
precision highp float;
in vec2 v_corner;
flat in float v_depth;
uniform float u_dark;
out vec4 color;
void main() {
  float fade = smoothstep(-1.0, 0.7, v_corner.y) * smoothstep(1.0, 0.85, v_corner.y);
  float alpha = fade * (1.0 - abs(v_corner.x) * 0.6) * mix(0.42, 0.80, v_depth);
  color = vec4(mix(vec3(0.27, 0.42, 0.60), vec3(0.72, 0.83, 0.96), u_dark), 1.0) * alpha;
}`;

export const snowVertexShader = `${shared}
out vec2 v_corner;
flat out float v_depth;
void main() {
  float id = float(gl_InstanceID);
  v_corner = corner();
  v_depth = hash(id);
  float size = mix(1.6, 4.2, v_depth * v_depth) * u_ratio;
  float height = u_viewHeight + size * 4.0;
  float fall = hash(id + 0.37) * height + u_time * mix(34.0, 88.0, v_depth) * u_ratio;
  float cycle = floor(fall / height);
  float y = mod(fall, height) - size * 2.0;
  float sway = sin(u_time * mix(0.5, 1.3, hash(id + 0.71)) + id) * 11.0 * u_ratio;
  float x = (hash(id * 1.7 + mod(cycle, 97.0) * 7.3) * 1.8 - 0.4) * u_viewWidth + sway + u_wind * 0.05 * y;
  place(vec2(x, y) + v_corner * (size + 1.0));
}`;

export const snowFragmentShader = `#version 300 es
precision highp float;
in vec2 v_corner;
flat in float v_depth;
uniform float u_dark;
out vec4 color;
void main() {
  float distance = length(v_corner);
  float flake = smoothstep(0.75, 0.35, distance) * mix(0.55, 0.95, v_depth);
  float rim = smoothstep(1.0, 0.55, distance) * 0.42 * (1.0 - u_dark);
  color = vec4(1.0) * flake + vec4(vec3(0.36, 0.48, 0.64) * rim, rim) * (1.0 - flake);
}`;
