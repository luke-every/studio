// The studio's star, in 3D: a soft four-pointed star with a pearly, iridescent finish, drawn by one WebGL shader with no
// library. Plain JavaScript, so the Mac app's loading page (desktop/main.cjs) can put the same file inline before the
// studio is running; in the studio it is used through components/ui/studio-star.tsx.
//
// The shape is made the way the picture is: a flat outline first (two pairs of long slim arms whose sides curve in from
// tip to tip, each tip leaning a little clockwise), then inflated, puffy in the middle and a round tube at each tip. The colour is a
// lavender-silver base whose sheen shifts through pink, cyan and mint with the angle of the surface, under soft studio
// lights, so it changes as the star turns.
//
// Motion: it turns steadily round its upright axis, once every TURN seconds, tipped a little towards you so its depth
// shows, with a slow nod. With reduced motion it holds still at a slight angle and only its sheen drifts.

/** One full turn, in seconds. */
const TURN = 2.4;

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_yaw;
uniform float u_pitch;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

// A pair of arms along y, length L: the half-width narrows along a curve from the middle to a round tip, so the sides
// bow in from tip to tip, as the picture's do.
float pair(vec2 p, float L) {
  p = abs(p);
  if (p.y > L) return length(p - vec2(0.0, L)) - 0.065;
  float t = p.y / L;
  float w = 0.065 + 0.32 * pow(1.0 - t, 1.5);
  float slope = 0.32 * 1.5 * sqrt(1.0 - t) / L;
  return (p.x - w) / sqrt(1.0 + slope * slope);
}

// The outline: the upright pair a touch longer than the level one, joined with a little smoothing where they cross.
float outline(vec2 q) {
  return smin(pair(q, 1.0), pair(q.yx, 0.97), 0.06);
}

float map(vec3 p) {
  p.yz = rot(u_pitch) * p.yz;
  p.xz = rot(u_yaw) * p.xz;
  vec2 q = p.xy;
  // Arms bent a little so each tip leans clockwise, as the picture's do. (GLSL fills mat2 by column, so rot(a) turns
  // points clockwise; turning the coordinates clockwise-negative leans the shape clockwise.)
  q = rot(-0.03) * q;
  q = rot(-0.12 * length(q)) * q;
  float d2 = outline(q);
  // Inflated: thick in the middle, a round tube at the tips.
  float r = 0.055 + 0.17 * exp(-dot(q, q) * 3.0);
  float e = d2 + r;
  float d = (e > 0.0 ? length(vec2(e, p.z)) : abs(p.z)) - r;
  return d * 0.7;
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(
    map(p + e.xyy) - map(p - e.xyy),
    map(p + e.yxy) - map(p - e.yxy),
    map(p + e.yyx) - map(p - e.yyx)));
}

// A soft studio: bright from above, two long highlights, a cool floor.
float studio(vec3 r) {
  float e = 0.42 + 0.5 * smoothstep(-0.35, 0.85, r.y);
  e += 1.1 * pow(max(dot(r, normalize(vec3(-0.55, 0.65, 0.55))), 0.0), 14.0);
  e += 0.7 * pow(max(dot(r, normalize(vec3(0.75, -0.15, 0.65))), 0.0), 28.0);
  e += 0.35 * pow(max(dot(r, normalize(vec3(0.1, 0.2, 1.0))), 0.0), 6.0);
  return e;
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_res) / min(u_res.x, u_res.y);
  vec3 ro = vec3(0.0, 0.0, 3.4);
  vec3 rd = normalize(vec3(uv * 0.4, -1.0));
  float t = 0.0;
  float closest = 1e9;
  bool hit = false;
  for (int i = 0; i < 96; i++) {
    float d = map(ro + rd * t);
    closest = min(closest, d);
    if (d < 0.0008 * t) { hit = true; break; }
    t += d;
    if (t > 6.0) break;
  }
  // The edge, smoothed over about a pixel, against a clear background.
  float pixel = 2.0 * 0.4 * 3.4 / min(u_res.x, u_res.y);
  float alpha = hit ? 1.0 : 1.0 - smoothstep(0.0, pixel * 1.4, closest / 0.7);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec3 p = ro + rd * t;
  vec3 n = normalAt(p);
  vec3 v = -rd;
  vec3 r = reflect(rd, n);
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float fresnel = pow(1.0 - facing, 3.0);
  // How tucked in a point is: the curves where the arms meet are a little darker.
  float ao = clamp(0.55 + 0.45 * map(p + n * 0.12) / 0.084, 0.0, 1.0);

  float env = studio(r);
  // The sheen: a hue that turns with the surface's angle to you and to the lights, drifting slowly.
  float h = facing * 1.35 + r.x * 0.32 + r.y * 0.22 + u_time * 0.03;
  vec3 sheen = 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67)));
  sheen = mix(sheen, vec3(1.0), 0.42);
  vec3 base = vec3(0.8, 0.78, 0.94);

  vec3 col = base * (0.38 + 0.6 * env);
  col = mix(col, sheen * (0.55 + 0.55 * env), 0.5);
  col *= mix(0.78, 1.0, ao);
  col += vec3(1.0, 0.98, 1.0) * pow(max(dot(r, normalize(vec3(-0.55, 0.65, 0.55))), 0.0), 60.0) * 0.9;
  col = mix(col, vec3(0.86, 0.9, 1.0), fresnel * 0.45);
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "shader");
  return shader;
}

/**
 * Draws the star into `canvas`, filling it, until stop(). running(false) holds it on the frame it shows (while it fades
 * out, say) and running(true) carries on. Returns null where WebGL isn't available, so the caller can show the flat
 * picture instead.
 * @param {HTMLCanvasElement} canvas
 * @returns {null | { stop: () => void, running: (on: boolean) => void }}
 */
export function mountStar(canvas) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl || gl.isContextLost()) {
    console.warn("Studio star: no WebGL here, showing the picture");
    return null;
  }
  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "link");
  } catch (error) {
    console.warn("Studio star: the shader didn't build, showing the picture.", error);
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const res = gl.getUniformLocation(program, "u_res");
  const time = gl.getUniformLocation(program, "u_time");
  const yaw = gl.getUniformLocation(program, "u_yaw");
  const pitch = gl.getUniformLocation(program, "u_pitch");

  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const size = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(res, width, height);
  };
  const resized = new ResizeObserver(size);
  resized.observe(canvas);
  size();

  const started = performance.now();
  let frame = 0;
  let on = true;
  const draw = (now) => {
    if (!on) return;
    const seconds = (now - started) / 1000;
    if (still.matches) {
      gl.uniform1f(yaw, 0.35);
      gl.uniform1f(pitch, 0.12);
    } else {
      gl.uniform1f(yaw, (seconds / TURN) * Math.PI * 2);
      gl.uniform1f(pitch, 0.22 + 0.1 * Math.sin(seconds * 0.8));
    }
    gl.uniform1f(time, seconds);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);

  return {
    stop() {
      on = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
      // The context is left for the browser to free with the canvas: losing it here would leave a canvas that is mounted
      // again (React does, in development) with a dead one.
    },
    running(next) {
      if (next === on) return;
      on = next;
      cancelAnimationFrame(frame);
      if (on) frame = requestAnimationFrame(draw);
    },
  };
}
