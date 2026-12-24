export const VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * The curtains are thin folded sheets standing on a plane overhead. A camera
 * looking at the horizon sees each screen column along one line of that plane,
 * so the plane can be drawn once per frame as a small map (FIELD: column by
 * log distance) and then only looked up while marching upwards (MARCH).
 */
const PLANE = `
const float Z_NEAR = 0.9;
const float Z_FAR = 10.0;
`;

export const FIELD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 color;
uniform float uSpan;
uniform float uRays;
uniform vec4 uDrift;
${PLANE}
// Value noise that repeats every 256 cells, so drift can wrap without a seam.
float hash(ivec2 p) {
  uvec2 q = uvec2(p & 255);
  uint h = q.x * 374761393u + q.y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float((h ^ (h >> 16)) & 0xffffu) / 65535.0;
}
float noise(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + ivec2(1, 0)), f.x),
             mix(hash(i + ivec2(0, 1)), hash(i + ivec2(1, 1)), f.x), f.y);
}

void main() {
  float z = Z_NEAR * pow(Z_FAR / Z_NEAR, vUv.y);
  vec2 p = vec2((vUv.x * 2.0 - 1.0) * uSpan * z, z);

  // Two octaves of warp fold the sheets back on themselves.
  vec2 warp = vec2(noise(p * 0.75 + vec2(uDrift.x, 11.0)), noise(p * 0.75 + vec2(43.0, uDrift.y))) - 0.5;
  vec2 q = p + warp * 1.5;
  q += (vec2(noise(q * 2.1 + vec2(uDrift.y, 71.0)), noise(q * 2.1 + vec2(97.0, uDrift.x))) - 0.5) * 0.42;

  float density = 0.0;
  float tops = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float centre = 1.75 + k * (0.85 + 0.25 * k) + (noise(vec2(q.x * 0.5 + uDrift.x, 20.0 + k * 9.0)) - 0.5) * 1.1;
    float d = abs(q.y - centre);
    float width = 0.05 + 0.035 * k;
    float core = exp(-d * d / (width * width));
    float veil = exp(-d / (width * 5.0)) * 0.09;
    float lit = smoothstep(0.22, 0.72, noise(vec2(q.x * 0.55 - uDrift.y, 60.0 + k * 13.0)));
    float ray = noise(vec2(q.x * 9.0 + k * 31.0, uDrift.z)) * 0.6
              + noise(vec2(q.x * 24.0 + k * 57.0, uDrift.w)) * 0.4;
    float amount = (core * mix(1.0, ray * ray * 2.9, uRays) + veil) * (0.12 + 0.88 * lit) * (1.0 - 0.2 * k);
    density += amount;
    tops += amount * mix(0.8, 0.35 + ray * 1.1, uRays);
  }

  float ends = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
  color = vec4(min(density * ends, 4.0) * 0.25, tops / max(density, 1e-4) * 0.5, 0.0, 1.0);
}`;

export const MARCH = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 color;
uniform sampler2D uField;
uniform float uHeight;
uniform float uColor;
uniform vec3 uLow;
uniform vec3 uMid;
uniform vec3 uHigh;
${PLANE}
const int STEPS = 80;

void main() {
  // Slope of the view ray. The horizon sits a quarter of the way up the screen.
  float slope = mix(-0.35, 1.05, vUv.y);
  color = vec4(0.0, 0.0, 0.0, 1.0);
  if (slope <= 0.02) return;

  float from = max(1.0, Z_NEAR * slope);
  float to = min(1.0 + uHeight * 1.9, Z_FAR * slope);
  if (to <= from) return;

  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float logRange = log(Z_FAR / Z_NEAR);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    // Steps start short and lengthen: the crisp lower edges need the samples, the faint tops do not.
    float u = (float(i) + jitter) / float(STEPS);
    float h = from + (to - from) * u * sqrt(u);
    vec2 field = textureLod(uField, vec2(vUv.x, log(h / slope / Z_NEAR) / logRange), 0.0).rg;
    float a = (h - 1.0) / (uHeight * max(field.g * 2.0, 0.15));
    float glow = field.r * 4.0 * smoothstep(0.0, 0.07, a) * exp(-a * 2.7) * smoothstep(1.9, 1.2, a);
    vec3 tint = mix(uLow, uMid, smoothstep(0.05, 0.5, a));
    tint = mix(tint, uHigh * (0.6 + 1.4 * uColor), smoothstep(0.3, 1.1, a) * (0.35 + 0.65 * uColor));
    sum += tint * glow * 1.5 * sqrt(u);
  }
  // Path length grows towards the horizon; soften that so far curtains do not burn out.
  color.rgb = sum * (to - from) / float(STEPS) / (0.35 + slope) * smoothstep(0.02, 0.3, slope);
}`;

export const COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 color;
uniform sampler2D uAurora;
uniform float uBrightness;
uniform float uStars;
uniform float uTwinkle;
uniform float uPixel;

float rand(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  // Four offset taps average away the marching jitter while scaling up.
  vec2 texel = 0.85 / vec2(textureSize(uAurora, 0));
  vec3 aurora = 0.25 * (texture(uAurora, vUv + texel).rgb + texture(uAurora, vUv - texel).rgb
                      + texture(uAurora, vUv + texel * vec2(1, -1)).rgb + texture(uAurora, vUv + texel * vec2(-1, 1)).rgb);
  vec3 light = 1.0 - exp(-aurora * uBrightness);
  vec3 glow = pow(light, vec3(1.0 / 2.2));

  // At most one small star per cell, thinning out towards the horizon.
  vec2 grid = gl_FragCoord.xy / (46.0 * uPixel);
  vec2 cell = floor(grid);
  float pick = rand(cell);
  vec2 at = 0.15 + 0.7 * vec2(rand(cell + 17.0), rand(cell + 59.0));
  float dist = length(fract(grid) - at) * 46.0;
  float star = step(0.72, pick) * smoothstep(1.15, 0.2, dist) * mix(0.1, 0.6, pow(rand(cell + 91.0), 4.0));
  star *= 0.8 + 0.2 * sin(uTwinkle + pick * 400.0);
  star *= uStars * smoothstep(0.15, 0.7, vUv.y) * (1.0 - 0.7 * max(light.g, light.b));

  vec3 matte = vec3(5.0, 6.0, 8.0) / 255.0;
  // Dither the gradients only, so the empty sky stays exactly #050608.
  float grain = (rand(gl_FragCoord.xy) + rand(gl_FragCoord.xy + 113.0) - 1.0) / 255.0;
  grain *= smoothstep(0.0, 0.012, max(glow.r, max(glow.g, glow.b)));
  color = vec4(matte + glow * (1.0 - matte) + star * vec3(0.85, 0.93, 1.0) + grain, 1.0);
}`;
