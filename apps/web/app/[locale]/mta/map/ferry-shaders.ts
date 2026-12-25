export const wakeVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
layout(location = 2) in vec4 a_place;
layout(location = 3) in vec4 a_paint;
layout(location = 4) in float a_cell;
uniform mat4 u_matrix;
out vec2 v_point;
flat out vec3 v_color;
flat out float v_speed;
flat out float v_selected;
flat out float v_aspect;
void main() {
  float flags = a_paint.a;
  v_color = a_paint.rgb;
  v_selected = step(3.5, flags);
  v_aspect = mix(3.1, 4.4, mod(flags, 2.0));
  v_speed = smoothstep(0.8, 9.0, a_cell);
  float tail = 1.3 + 7.0 * v_speed;
  float front = v_aspect * 0.5 + 1.1;
  float back = -v_aspect * 0.5 - tail;
  v_point = vec2(a_corner.x * (1.6 + 1.2 * v_speed), mix(back, front, a_corner.y * 0.5 + 0.5));
  vec2 right = vec2(-a_place.w, a_place.z);
  gl_Position = u_matrix * vec4(a_place.xy + right * v_point.x + a_place.zw * v_point.y, 0.0, 1.0);
}`;

export const wakeFragmentShader = `#version 300 es
precision highp float;
in vec2 v_point;
flat in vec3 v_color;
flat in float v_speed;
flat in float v_selected;
flat in float v_aspect;
uniform float u_dark;
uniform float u_detail;
out vec4 color;
void main() {
  float across = abs(v_point.x);
  float behind = -v_point.y - v_aspect * 0.5;
  float trail = clamp((behind + v_aspect * 0.8) / (v_aspect * 0.8 + 7.0 * v_speed + 0.01), 0.0, 1.0);
  float arm = 0.42 + 0.20 * max(behind + v_aspect * 0.8, 0.0);
  float spread = 0.10 + 0.05 * max(behind + v_aspect, 0.0);
  float wave = smoothstep(spread, 0.0, abs(across - arm)) * step(-v_aspect * 0.8, behind);
  float churn = smoothstep(0.42 + 0.03 * max(behind, 0.0), 0.05, across) * smoothstep(-0.4, 0.1, behind);
  float ripple = 0.82 + 0.18 * sin(behind * 4.2 + across * 3.0);
  float foam = max(wave * 0.75, churn * 0.9) * pow(1.0 - trail, 1.4) * v_speed * ripple;
  foam *= mix(0.9, 0.5, u_dark);
  float outside = length(max(vec2(across - 0.36, abs(v_point.y) - v_aspect * 0.5 + 0.35), 0.0));
  float shadow = smoothstep(0.5, 0.0, outside) * mix(0.28, 0.55, u_dark);
  float halo = smoothstep(0.85, 0.7, outside) * 0.55 * v_selected;
  float rim = smoothstep(0.30, 0.18, outside) * (1.0 - u_detail);
  vec4 water = vec4(vec3(0.02, 0.10, 0.18) * shadow, shadow);
  water = vec4(1.0) * rim + water * (1.0 - rim);
  water = vec4(v_color, 1.0) * halo + water * (1.0 - halo);
  color = vec4(foam) + water * (1.0 - foam);
}`;

export const ferryVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a_vertex;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec4 a_place;
layout(location = 3) in vec4 a_paint;
uniform mat4 u_matrix;
out vec3 v_point;
out vec3 v_normal;
out vec3 v_worldNormal;
flat out vec3 v_color;
flat out float v_part;
flat out float v_kind;
void main() {
  v_color = a_paint.rgb;
  v_kind = floor(a_vertex.w / 4.0);
  v_part = mod(a_vertex.w, 4.0);
  float aspect = mix(3.1, 4.4, v_kind);
  v_point = vec3(a_vertex.x, a_vertex.y * aspect, a_vertex.z);
  v_normal = a_normal;
  vec2 forward = a_place.zw;
  vec2 right = vec2(-forward.y, forward.x);
  v_worldNormal = vec3((right * a_normal.x + forward * a_normal.y) / length(forward), a_normal.z);
  float isShown = 1.0 - step(0.5, abs(v_kind - mod(a_paint.a, 2.0)));
  vec2 position = a_place.xy + right * v_point.x + forward * v_point.y;
  gl_Position = u_matrix * vec4(position, v_point.z * length(forward), 1.0) * isShown;
}`;

export const ferryFragmentShader = `#version 300 es
precision highp float;
in vec3 v_point;
in vec3 v_normal;
in vec3 v_worldNormal;
flat in vec3 v_color;
flat in float v_part;
flat in float v_kind;
uniform float u_dark;
uniform float u_detail;
out vec4 color;

float band(float value, float low, float high) {
  float blur = max(fwidth(value), 0.0001) * 0.7;
  return smoothstep(low - blur, low + blur, value) * smoothstep(high + blur, high - blur, value);
}

void main() {
  vec3 white = vec3(0.96, 0.97, 0.98);
  vec3 navy = vec3(0.06, 0.14, 0.27);
  vec3 glass = mix(vec3(0.13, 0.22, 0.31), vec3(1.0, 0.86, 0.58), u_dark * 0.9);
  float isTop = step(0.5, v_normal.z);
  float height = v_point.z;
  float along = mix(v_point.y, v_point.x, step(0.7, abs(v_normal.y)));
  vec3 body = mix(white, v_color, v_kind);
  vec3 base = body;
  float glow = 0.0;

  if (v_part < 0.5) {
    base = isTop > 0.5 ? mix(v_color, vec3(0.86, 0.88, 0.90), 0.12 + 0.5 * u_detail) : v_color;
    base = mix(base, navy, band(height, -1.0, 0.08) * (1.0 - isTop));
    base = mix(base, white, band(height, mix(0.23, 0.20, v_kind), 2.0) * (1.0 - isTop));
  } else if (v_part < 1.5) {
    if (isTop > 0.5) {
      float rim = mix(0.30, 0.33, v_kind);
      base = mix(vec3(0.95, 0.96, 0.97), v_color, band(abs(v_point.x), rim, 2.0));
      base = mix(base, v_color, v_kind * step(height, 0.7));
    } else {
      float level = mix(height, height > 0.56 ? height - 0.27 : height, v_kind);
      float bay = abs(fract(along * mix(3.4, 5.0, v_kind)) - 0.5);
      float detail = 1.0 - smoothstep(0.10, 0.30, fwidth(along));
      float pane = band(level, mix(0.42, 0.35, v_kind), mix(0.56, 0.47, v_kind));
      pane *= mix(0.85, band(bay, -1.0, 0.42), detail);
      base = mix(base, glass, pane);
      glow = pane * u_dark;
    }
  } else if (v_part < 2.5) {
    base = white;
    float pane = band(height, mix(0.70, 0.86, v_kind), mix(0.84, 0.95, v_kind)) * (1.0 - isTop);
    base = mix(base, glass * mix(1.0, 0.75, u_dark), pane);
    glow = pane * u_dark * 0.7;
  } else {
    base = mix(navy, v_color, step(0.95, height) * (1.0 - isTop));
  }

  vec3 normal = normalize(v_worldNormal);
  vec3 sun = normalize(vec3(-0.45, -0.35, 0.82));
  float light = 0.62 + 0.46 * max(dot(normal, sun), 0.0);
  light *= mix(1.0, 0.70, u_dark);
  color = vec4(mix(base * light, base, glow), 1.0);
}`;
