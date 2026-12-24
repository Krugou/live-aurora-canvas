import type { Look } from './aurora';
import type { Palette } from './palettes';
import { COMPOSITE, FIELD, MARCH, VERTEX } from './shaders';

const FIELD_WIDTH = 1024;
const FIELD_HEIGHT = 256;
/** The aurora is soft, so it is marched at reduced size and scaled up. */
const MAX_AURORA_PIXELS = 480_000;
/** Full detail up to 4K; larger spans are scaled by the browser. */
const MAX_CANVAS_PIXELS = 3840 * 2160;

interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
}

interface Pass {
  program: WebGLProgram;
  uniform(name: string): WebGLUniformLocation | null;
}

export interface Frame {
  look: Look;
  palette: Palette;
  /** Ribbon intensity multiplier. */
  intensity: number;
  /** Animation clock in seconds, already scaled by speed. */
  phase: number;
}

export class Renderer {
  private readonly gl: WebGL2RenderingContext;
  private field!: Pass;
  private march!: Pass;
  private composite!: Pass;
  private fieldTarget!: Target;
  private auroraTarget?: Target;
  private halfFloat = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) throw new Error('WebGL2 is unavailable');
    this.gl = gl;
    this.setup();
  }

  /** Builds all GPU state. Call again after the context is restored. */
  setup(): void {
    const { gl } = this;
    this.halfFloat = Boolean(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
    this.field = this.pass(FIELD);
    this.march = this.pass(MARCH);
    this.composite = this.pass(COMPOSITE);
    gl.bindVertexArray(gl.createVertexArray());
    this.fieldTarget = this.target(FIELD_WIDTH, FIELD_HEIGHT);
    this.auroraTarget = undefined;
    this.resize();
  }

  resize(): void {
    const { gl, canvas } = this;
    const ratio = window.devicePixelRatio || 1;
    let width = Math.max(1, Math.round(window.innerWidth * ratio));
    let height = Math.max(1, Math.round(window.innerHeight * ratio));
    const fit = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
    width = Math.max(1, Math.round(width * fit));
    height = Math.max(1, Math.round(height * fit));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const scale = Math.min(0.5, Math.sqrt(MAX_AURORA_PIXELS / (width * height)));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (this.auroraTarget?.width === w && this.auroraTarget.height === h) return;
    if (this.auroraTarget) {
      gl.deleteTexture(this.auroraTarget.texture);
      gl.deleteFramebuffer(this.auroraTarget.framebuffer);
    }
    this.auroraTarget = this.target(w, h);
  }

  draw({ look, palette, intensity, phase }: Frame): void {
    const { gl, canvas, field, march, composite, auroraTarget } = this;
    if (!auroraTarget || gl.isContextLost()) return;
    const aspect = canvas.width / canvas.height;

    // Wrapped here in double precision: the page runs for weeks, floats would stutter.
    const drift = (rate: number) => (phase * rate) % 256;

    gl.useProgram(field.program);
    // A portrait screen still gets a wide slice of sky, so the ribbons keep their folds.
    gl.uniform1f(field.uniform('uSpan'), 0.7 * Math.max(aspect, 0.85));
    gl.uniform1f(field.uniform('uRays'), look.rays);
    gl.uniform4f(field.uniform('uDrift'), drift(0.03), drift(0.022), drift(0.16), drift(0.24));
    this.fill(this.fieldTarget);

    gl.useProgram(march.program);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTarget.texture);
    gl.uniform1f(march.uniform('uHeight'), look.height);
    gl.uniform1f(march.uniform('uColor'), look.color);
    gl.uniform3f(march.uniform('uLow'), ...palette.low);
    gl.uniform3f(march.uniform('uMid'), ...palette.mid);
    gl.uniform3f(march.uniform('uHigh'), ...palette.high);
    this.fill(auroraTarget);

    gl.useProgram(composite.program);
    gl.bindTexture(gl.TEXTURE_2D, auroraTarget.texture);
    gl.uniform1f(composite.uniform('uBrightness'), look.brightness * intensity);
    gl.uniform1f(composite.uniform('uStars'), 1 - 0.9 * look.cloud);
    gl.uniform1f(composite.uniform('uTwinkle'), (phase * 0.5) % (Math.PI * 2));
    gl.uniform1f(composite.uniform('uPixel'), canvas.width / window.innerWidth);
    this.fill(null);
  }

  private fill(target: Target | null): void {
    const { gl, canvas } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);
    gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private target(width: number, height: number): Target {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.halfFloat ? gl.RGBA16F : gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, framebuffer, width, height };
  }

  private pass(fragment: string): Pass {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('WebGL context lost');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader));
      throw new Error([gl.getProgramInfoLog(program), ...logs].join('\n'));
    }
    const locations = new Map<string, WebGLUniformLocation | null>();
    return {
      program,
      uniform(name) {
        let location = locations.get(name);
        if (location === undefined) locations.set(name, (location = gl.getUniformLocation(program, name)));
        return location;
      },
    };
  }
}
