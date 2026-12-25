export const busVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a_vertex;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 a_place;
layout(location = 3) in vec4 a_paint;
layout(location = 4) in float a_cell;
uniform mat4 u_matrix;
uniform float u_width;
uniform float u_aspect;
out vec3 v_point;
out vec3 v_normal;
out vec3 v_worldNormal;
out float v_cap;
flat out float v_cell;
void main() {
  v_cell = a_cell;
  v_cap = a_vertex.w;
  vec3 point = vec3(a_vertex.x, a_vertex.y * u_aspect, a_vertex.z);
  point.y -= sign(a_vertex.y) * max(point.z - 0.5, 0.0) * 0.12 * step(0.4, abs(a_vertex.y));
  v_point = point;
  v_normal = a_normal;
  vec2 forward = a_place.zw;
  vec2 right = vec2(-forward.y, forward.x);
  v_worldNormal = vec3(right * a_normal.x + forward * a_normal.y, a_normal.z);
  vec2 position = a_place.xy + (right * point.x + forward * point.y) * u_width;
  gl_Position = u_matrix * vec4(position, point.z * 1.06 * u_width, 1.0);
}`;

export const busFragmentShader = `#version 300 es
precision highp float;
in vec3 v_point;
in vec3 v_normal;
in vec3 v_worldNormal;
in float v_cap;
flat in float v_cell;
uniform sampler2D u_labels;
uniform float u_aspect;
uniform float u_detail;
uniform float u_dark;
out vec4 color;

float band(float value, float low, float high) {
  float blur = max(fwidth(value), 0.0001) * 0.7;
  return smoothstep(low - blur, low + blur, value) * smoothstep(high + blur, high - blur, value);
}

float disc(vec2 point, float radius) {
  float distance = length(point);
  float blur = max(fwidth(distance), 0.0001) * 0.7;
  return smoothstep(radius + blur, radius - blur, distance);
}

float readLabel(vec2 place) {
  vec2 cell = vec2(mod(floor(v_cell), 8.0), floor(floor(v_cell) / 8.0));
  vec2 size = vec2(128.0, 48.0) / 1024.0;
  float inside = step(max(abs(place.x), abs(place.y)), 1.0);
  vec2 local = clamp(place, -1.0, 1.0) * 0.5 + 0.5;
  return textureGrad(u_labels, (cell + local) * size, dFdx(place) * 0.5 * size, dFdy(place) * 0.5 * size).a * inside;
}

void main() {
  vec3 navy = vec3(0.05, 0.31, 0.74);
  vec3 sky = vec3(0.42, 0.74, 0.96);
  vec3 gold = vec3(1.0, 0.78, 0.17);
  vec3 trim = vec3(0.07, 0.08, 0.10);
  vec3 glass = mix(vec3(0.15, 0.21, 0.28), vec3(1.0, 0.88, 0.62), u_dark * 0.85);
  vec3 base = navy;
  float glow = 0.0;
  float shine = 0.4;
  float across = abs(v_point.x);
  float height = v_point.z;

  if (abs(v_cap) > 0.99) {
    if (v_cap > 0.0) {
      float shield = band(height, 0.42, 0.88) * band(across, -1.0, 0.44);
      base = mix(base, vec3(0.13, 0.19, 0.26), shield);
      base = mix(base, trim, band(across, -1.0, 0.012) * shield);
      shine = mix(shine, 1.0, shield);
      float sign = band(height, 0.89, 1.05) * band(across, -1.0, 0.36);
      base = mix(base, trim, sign);
      float text = readLabel(vec2(-v_point.x / 0.30, (0.97 - height) / 0.115));
      base = mix(base, vec3(1.0, 0.66, 0.10), text * sign);
      base = mix(base, gold, band(height, 0.33, 0.37));
      base = mix(base, trim, band(height, -1.0, 0.13));
      float lamp = disc(vec2(across - 0.36, height - 0.24), 0.065);
      base = mix(base, vec3(1.0, 0.96, 0.80), lamp);
      glow = max(lamp, text * sign);
    } else {
      base = mix(base, trim, band(height, 0.62, 0.92) * band(across, -1.0, 0.36));
      base = mix(base, gold, band(height, 0.50, 0.54));
      base = mix(base, trim, band(height, -1.0, 0.13));
      float lamp = band(across, 0.35, 0.44) * band(height, 0.24, 0.44);
      base = mix(base, vec3(0.95, 0.12, 0.10), lamp);
      glow = lamp;
    }
  } else if (v_normal.z > 0.45) {
    base = vec3(0.93, 0.95, 0.97);
    float seam = abs(fract(v_point.y * 1.3) - 0.5);
    base *= 1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.03, seam)) * u_detail;
    float unit = band(v_point.y, -0.42 * u_aspect, -0.16 * u_aspect) * band(across, -1.0, 0.30);
    float grille = 0.5 + 0.5 * cos(v_point.y * 48.0);
    grille = mix(grille, 0.5, smoothstep(0.03, 0.09, fwidth(v_point.y)));
    base = mix(base, mix(vec3(0.60, 0.64, 0.69), vec3(0.77, 0.80, 0.84), grille), unit);
    float hatch = band(abs(v_point.y - 0.18 * u_aspect), -1.0, 0.16) * band(across, -1.0, 0.17);
    base = mix(base, vec3(0.80, 0.83, 0.87), hatch);
    base = mix(base, navy, smoothstep(0.36, 0.40, across));
  } else {
    float along = v_point.y / u_aspect;
    float sweep = along * 0.75 + (height - 0.3) * 0.35;
    base = mix(sky, navy, smoothstep(-0.10, -0.08, sweep));
    base = mix(base, gold, band(sweep, -0.125, -0.085) * u_detail);
    base = mix(base, trim, band(height, 0.50, 0.93));
    float bay = fract(along * 7.0 + 0.5);
    float pane = band(bay, 0.05, 0.95) * band(height, 0.54, 0.89) * band(along, -0.46, 0.47);
    base = mix(base, glass, pane);
    float side = step(0.0, v_point.x);
    float doorAlong = min(abs(along - 0.40), abs(along + 0.06));
    float door = band(doorAlong, -1.0, 0.045) * band(height, 0.13, 0.90) * side;
    base = mix(base, glass * mix(0.8, 1.0, u_dark), door);
    base = mix(base, trim, band(doorAlong, -1.0, 0.004) * door);
    float window = max(pane, door);
    glow = window * u_dark * 0.9;
    shine = mix(shine, 0.95, window);
    base = mix(base, trim, band(height, -1.0, 0.10));
    float wheelAlong = min(abs(v_point.y - 0.27 * u_aspect), abs(v_point.y + 0.29 * u_aspect));
    vec2 wheel = vec2(wheelAlong, height - 0.15);
    base = mix(base, vec3(0.03), disc(wheel, 0.20));
    base = mix(base, vec3(0.62, 0.65, 0.69), disc(wheel, 0.085));
    glow *= 1.0 - disc(wheel, 0.20);
  }
  base = mix(mix(navy, base, 0.6), base, u_detail);

  vec3 normal = normalize(v_worldNormal);
  vec3 sun = normalize(vec3(-0.45, -0.35, 0.82));
  float light = 0.64 + 0.48 * max(dot(normal, sun), 0.0);
  light *= mix(1.0, 0.72, u_dark);
  float sparkle = pow(max(dot(normal, normalize(sun + vec3(0.0, 0.2, 0.9))), 0.0), 28.0) * 0.2 * shine;
  float ground = mix(0.68, 1.0, smoothstep(0.02, 0.42, height));
  vec3 horizon = mix(vec3(0.78, 0.87, 0.97), vec3(0.16, 0.20, 0.30), u_dark);
  float reflection = shine * 0.28 * smoothstep(0.45, 1.05, height) * u_detail * (1.0 - step(0.45, v_normal.z));
  vec3 lit = mix(base * light * ground, horizon, reflection * (1.0 - glow)) + sparkle;
  color = vec4(mix(lit, base, glow), 1.0);
}`;

export const busLabelVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
layout(location = 2) in vec4 a_place;
layout(location = 3) in vec4 a_paint;
layout(location = 4) in float a_cell;
uniform mat4 u_matrix;
uniform float u_lift;
uniform float u_boatLift;
uniform float u_rise;
uniform float u_height;
uniform float u_viewWidth;
uniform float u_viewHeight;
out vec2 v_point;
flat out vec3 v_color;
flat out float v_cell;
flat out vec2 v_half;
void main() {
  v_color = a_paint.rgb;
  v_cell = floor(a_cell);
  v_half = vec2(fract(a_cell) * u_height * 128.0 / 48.0 * 0.5 + u_height * 0.32, u_height * 0.5);
  v_point = a_corner * (v_half + 3.0);
  vec4 center = u_matrix * vec4(a_place.xy, u_lift + a_paint.a * u_boatLift, 1.0);
  center.xy += (v_point * vec2(1.0, -1.0) + vec2(0.0, u_rise)) * 2.0 / vec2(u_viewWidth, u_viewHeight) * center.w;
  gl_Position = center;
}`;

export const busLabelFragmentShader = `#version 300 es
precision highp float;
in vec2 v_point;
flat in vec3 v_color;
flat in float v_cell;
flat in vec2 v_half;
uniform sampler2D u_labels;
uniform float u_height;
out vec4 color;
void main() {
  float radius = u_height * 0.32;
  vec2 corner = abs(v_point) - v_half + radius;
  float distance = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
  float outline = smoothstep(2.0, 1.0, distance);
  float body = smoothstep(0.5, -0.5, distance);
  vec2 cell = vec2(mod(v_cell, 8.0), floor(v_cell / 8.0));
  vec2 place = clamp(v_point / vec2(u_height * 128.0 / 48.0, u_height), -0.5, 0.5) + 0.5;
  float text = texture(u_labels, (cell + place) * vec2(128.0, 48.0) / 1024.0).a;
  float brightness = dot(v_color, vec3(0.299, 0.587, 0.114));
  vec3 ink = mix(vec3(1.0), vec3(0.08), smoothstep(0.62, 0.66, brightness));
  color = mix(vec4(1.0) * outline, vec4(mix(v_color, ink, text), 1.0), body);
}`;
