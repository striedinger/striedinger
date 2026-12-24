export const trackVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_center;
layout(location = 1) in vec2 a_normal;
layout(location = 2) in float a_along;
layout(location = 3) in vec2 a_lane;
uniform mat4 u_matrix;
uniform float u_width;
uniform float u_spread;
out float v_along;
out float v_side;
out float v_platform;
void main() {
  float lane = abs(a_lane.x);
  v_platform = step(2.5, lane);
  float outer = lane == 2.0 || lane == 4.0 ? 1.23 * u_spread : 0.0;
  float offset = 0.62 + outer + v_platform * 1.12;
  float halfWidth = mix(0.56, 0.42, v_platform);
  v_side = a_lane.y * halfWidth * sign(a_lane.x);
  v_along = a_along / u_width;
  vec2 position = a_center + a_normal * (sign(a_lane.x) * offset + a_lane.y * halfWidth) * u_width;
  gl_Position = u_matrix * vec4(position, 0.0, 1.0);
}`;

export const trackFragmentShader = `#version 300 es
precision highp float;
in float v_along;
in float v_side;
in float v_platform;
uniform float u_dark;
uniform float u_alpha;
out vec4 color;
void main() {
  float pixel = max(fwidth(v_side), 0.0001);
  float across = abs(v_side);
  vec3 ballast = mix(vec3(0.90, 0.91, 0.92), vec3(0.17, 0.18, 0.20), u_dark);
  vec3 tie = mix(vec3(0.76, 0.73, 0.70), vec3(0.26, 0.26, 0.27), u_dark);
  vec3 rail = mix(vec3(0.54, 0.57, 0.61), vec3(0.55, 0.59, 0.64), u_dark);
  float spacing = v_along * 2.6;
  float blur = max(fwidth(spacing), 0.0001);
  float wave = abs(fract(spacing) - 0.5);
  float ties = smoothstep(0.27 + blur, 0.27 - blur, wave) * smoothstep(0.48 + pixel, 0.48 - pixel, across);
  ties = mix(ties, 0.5, smoothstep(0.3, 0.8, blur));
  vec3 track = mix(ballast, tie, ties * 0.85);
  track = mix(track, rail, smoothstep(0.035 + pixel, 0.035, abs(across - 0.33)));
  vec3 slab = mix(vec3(0.93, 0.92, 0.90), vec3(0.34, 0.35, 0.38), u_dark);
  slab = mix(slab, vec3(0.98, 0.78, 0.12), smoothstep(-0.33 + pixel, -0.33, v_side));
  slab *= 1.0 - 0.18 * smoothstep(0.36, 0.42, v_side);
  float edge = mix(smoothstep(0.56, 0.56 - 2.0 * pixel, across), 1.0, v_platform);
  float alpha = u_alpha * edge;
  color = vec4(mix(track, slab, v_platform) * alpha, alpha);
}`;

export const groundVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
layout(location = 2) in vec4 a_place;
layout(location = 3) in vec4 a_paint;
uniform mat4 u_matrix;
uniform float u_width;
uniform float u_aspect;
uniform float u_beam;
out vec2 v_point;
out vec3 v_color;
out float v_selected;
void main() {
  v_color = a_paint.rgb;
  float flags = a_paint.a;
  v_selected = step(3.5, flags);
  float first = mod(flags, 2.0);
  float grow = mix(0.55, 1.0, v_selected);
  vec2 size = vec2(0.5 + grow, 0.5 * u_aspect + grow);
  vec2 point = a_corner * size;
  if (u_beam > 0.5) {
    point = vec2(a_corner.x * 1.5, 0.5 * u_aspect + (a_corner.y * 0.5 + 0.5) * 5.0) * first;
  }
  v_point = point;
  vec2 forward = a_place.zw;
  vec2 right = vec2(-forward.y, forward.x);
  vec2 position = a_place.xy + (right * point.x + forward * point.y) * u_width;
  gl_Position = u_matrix * vec4(position, 0.0, 1.0);
}`;

export const groundFragmentShader = `#version 300 es
precision highp float;
in vec2 v_point;
in vec3 v_color;
in float v_selected;
uniform float u_aspect;
uniform float u_beam;
uniform float u_dark;
out vec4 color;
void main() {
  if (u_beam > 0.5) {
    float ahead = (v_point.y - 0.5 * u_aspect) / 5.0;
    float spread = mix(0.35, 1.5, ahead);
    float light = pow(1.0 - ahead, 1.6) * smoothstep(spread, 0.0, abs(v_point.x));
    float alpha = light * mix(0.0, 0.9, u_dark);
    color = vec4(vec3(1.0, 0.93, 0.72) * alpha, alpha * 0.4);
    return;
  }
  vec2 outside = max(abs(v_point) - vec2(0.38, 0.5 * u_aspect - 0.12), 0.0);
  float distance = length(outside);
  float shadow = smoothstep(0.62, 0.0, distance) * mix(0.32, 0.7, u_dark);
  float halo = smoothstep(0.95, 0.8, distance) * 0.45 * v_selected;
  vec3 tint = v_color * halo;
  color = vec4(tint * (1.0 - shadow), shadow + halo * (1.0 - shadow));
}`;

export const carVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a_vertex;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 a_place;
layout(location = 3) in vec4 a_paint;
uniform mat4 u_matrix;
uniform float u_width;
uniform float u_aspect;
out vec3 v_point;
out vec3 v_normal;
out vec3 v_worldNormal;
flat out vec3 v_color;
flat out float v_first;
flat out float v_last;
out float v_cap;
void main() {
  float flags = a_paint.a;
  v_first = mod(flags, 2.0);
  v_last = mod(floor(flags / 2.0), 2.0);
  v_color = a_paint.rgb;
  v_cap = a_vertex.w;
  vec3 point = vec3(a_vertex.x, a_vertex.y * u_aspect, a_vertex.z);
  float driver = max(v_first * step(0.4, a_vertex.y), v_last * step(a_vertex.y, -0.4));
  float lean = max(point.z - 0.44, 0.0) * 0.6 * driver;
  point.y -= sign(a_vertex.y) * lean;
  v_point = point;
  vec3 normal = a_normal;
  if (abs(a_vertex.w) > 0.5 && driver > 0.5) normal = normalize(vec3(0.0, a_vertex.w, 0.5));
  v_normal = normal;
  vec2 forward = a_place.zw;
  vec2 right = vec2(-forward.y, forward.x);
  v_worldNormal = vec3(right * normal.x + forward * normal.y, normal.z);
  vec2 position = a_place.xy + (right * point.x + forward * point.y) * u_width;
  gl_Position = u_matrix * vec4(position, point.z * u_width, 1.0);
}`;

export const carFragmentShader = `#version 300 es
precision highp float;
in vec3 v_point;
in vec3 v_normal;
in vec3 v_worldNormal;
flat in vec3 v_color;
flat in float v_first;
flat in float v_last;
in float v_cap;
uniform float u_aspect;
uniform float u_detail;
uniform float u_dark;
out vec4 color;

float band(float value, float low, float high) {
  float blur = max(fwidth(value), 0.0001) * 0.7;
  return smoothstep(low - blur, low + blur, value) * smoothstep(high + blur, high - blur, value);
}

void main() {
  vec3 steel = vec3(0.87, 0.89, 0.91);
  vec3 glass = mix(vec3(0.10, 0.14, 0.19), vec3(1.0, 0.86, 0.58), u_dark * 0.85);
  vec3 base = steel;
  float glow = 0.0;
  float shine = 0.35;
  float along = v_point.y / u_aspect + 0.5;
  float across = abs(v_point.x);
  float driver = v_cap > 0.0 ? v_first : v_last;

  if (abs(v_cap) > 0.99) {
    base = mix(vec3(0.42, 0.44, 0.47), v_color, driver);
    if (driver > 0.5) {
      float facing = max(step(0.0, v_cap), u_detail);
      float mask = band(v_point.z, 0.46, 1.03) * band(across, -0.1, 0.40);
      base = mix(base, vec3(0.05, 0.06, 0.08), mask * facing);
      float pane = band(v_point.z, 0.56, 0.95) * band(across, 0.03, 0.35);
      base = mix(base, vec3(0.20, 0.27, 0.35), pane * facing);
      shine = mix(shine, 1.0, pane);
      float lamp = band(v_point.z, 0.27, 0.40) * band(across, 0.22, 0.39);
      vec3 lampColor = v_cap > 0.0 ? vec3(1.0, 0.96, 0.78) : vec3(1.0, 0.16, 0.12);
      base = mix(base, lampColor, lamp);
      glow = lamp;
    }
  } else if (v_normal.z > 0.45) {
    float ribs = 0.5 + 0.5 * cos(v_point.x * 88.0);
    ribs = mix(ribs, 0.5, smoothstep(0.02, 0.06, fwidth(v_point.x)));
    base = mix(steel * 0.93, steel * 1.08, ribs);
    float unitAlong = abs(abs(v_point.y) - u_aspect * 0.25);
    float unit = band(unitAlong, -1.0, 0.42) * band(across, -1.0, 0.23);
    float grille = 0.5 + 0.5 * cos(v_point.y * 52.0);
    grille = mix(grille, 0.5, smoothstep(0.03, 0.09, fwidth(v_point.y)));
    base = mix(base, mix(vec3(0.42, 0.45, 0.49), vec3(0.62, 0.65, 0.69), grille), unit);
    float hatch = band(abs(v_point.y), -1.0, 0.13) * band(across, -1.0, 0.13);
    base = mix(base, vec3(0.62, 0.65, 0.69), hatch);
    base = mix(base, v_color, smoothstep(0.27, 0.30, across));
    base = mix(mix(v_color, vec3(1.0), band(across, -1.0, 0.09) * 0.35), base, u_detail);
  } else {
    float ribs = 0.5 + 0.5 * cos(v_point.z * 110.0);
    ribs = mix(ribs, 0.5, smoothstep(0.015, 0.05, fwidth(v_point.z)));
    base = steel * mix(0.90, 1.04, ribs);
    base = mix(base, v_color, band(v_point.z, 0.28, 0.44));
    float bay = fract(along * 4.0);
    float door = band(bay, 0.36, 0.64) * band(v_point.z, 0.16, 0.92);
    base = mix(base, steel * 0.86, door);
    float leaf = abs(abs(bay - 0.5) - 0.07);
    float doorPane = band(leaf, -1.0, 0.04) * band(v_point.z, 0.52, 0.82);
    float pane = (1.0 - band(bay, 0.32, 0.68)) * band(v_point.z, 0.54, 0.82) * band(along, 0.03, 0.97);
    float window = max(pane, doorPane);
    base = mix(base, glass, window);
    glow = window * u_dark * 0.9;
    shine = mix(shine, 0.9, window);
    base = mix(base, vec3(0.16, 0.17, 0.19), band(v_point.z, -1.0, 0.13));
    base = mix(v_color, base, u_detail);
  }

  vec3 normal = normalize(v_worldNormal);
  vec3 sun = normalize(vec3(-0.45, -0.35, 0.82));
  float light = 0.60 + 0.50 * max(dot(normal, sun), 0.0);
  light *= mix(1.0, 0.72, u_dark);
  float sparkle = pow(max(dot(normal, normalize(sun + vec3(0.0, 0.2, 0.9))), 0.0), 28.0) * 0.22 * shine;
  color = vec4(mix(base * light + sparkle, base, glow), 1.0);
}`;
