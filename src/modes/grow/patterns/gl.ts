// Small WebGL2 helpers for the GPU patterns: programs with their uniforms, float render targets, ping-pong pairs, and
// the calls that free them again.
export type GL = WebGL2RenderingContext

/** A full-screen triangle with no buffers. */
export const FULL_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

export interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation> }

function must<T>(v: T | null, what: string): T {
  if (v === null) throw new Error(`WebGL: could not create ${what}`)
  return v
}

export function program(gl: GL, fs: string, vs = FULL_VS): Prog {
  const sh = (type: number, src: string) => {
    const s = must(gl.createShader(type), 'shader')
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) ?? ''; gl.deleteShader(s); throw new Error(`Shader: ${log}`) }
    return s
  }
  const p = must(gl.createProgram(), 'program')
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs)
  gl.attachShader(p, v)
  gl.attachShader(p, f)
  gl.linkProgram(p)
  // The linked program keeps what it needs; the shaders can go now.
  gl.detachShader(p, v); gl.deleteShader(v)
  gl.detachShader(p, f); gl.deleteShader(f)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p) ?? ''; gl.deleteProgram(p); throw new Error(`Link: ${log}`) }
  const u: Record<string, WebGLUniformLocation> = {}
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i)
    if (!info) continue
    const loc = gl.getUniformLocation(p, info.name)
    if (loc) u[info.name.replace(/\[0\]$/, '')] = loc
  }
  return { p, u }
}

export function dropProg(gl: GL, pr: Prog | null) { if (pr) gl.deleteProgram(pr.p) }

/** A uniform's location, or null when the compiler dropped it. */
export const U = (pr: Prog, name: string): WebGLUniformLocation | null => pr.u[name] ?? null

export interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }

export function target(gl: GL, w: number, h: number, fmt: 'f32' | 'f16' | 'u8', opts: { linear?: boolean; repeat?: boolean; data?: Float32Array | Uint8Array | null } = {}): Target {
  const tex = must(gl.createTexture(), 'texture')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  const ifmt = fmt === 'f32' ? gl.RGBA32F : fmt === 'f16' ? gl.RGBA16F : gl.RGBA8
  const type = fmt === 'u8' ? gl.UNSIGNED_BYTE : fmt === 'f16' && !opts.data ? gl.HALF_FLOAT : gl.FLOAT
  gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, gl.RGBA, type, opts.data ?? null)
  const f = opts.linear ? gl.LINEAR : gl.NEAREST
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f)
  const wrap = opts.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
  const fbo = must(gl.createFramebuffer(), 'framebuffer')
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  if (!ok) throw new Error(`WebGL: ${fmt} render target not supported`)
  return { tex, fbo, w, h }
}

export function drop(gl: GL, t: Target | null) {
  if (!t) return
  gl.deleteTexture(t.tex)
  gl.deleteFramebuffer(t.fbo)
}

/** Render into a target (or the canvas with null) over its whole size. */
export function into(gl: GL, t: Target | null) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null)
  if (t) gl.viewport(0, 0, t.w, t.h)
  else gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
}

export function bindTex(gl: GL, unit: number, tex: WebGLTexture) {
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, tex)
}

export const tri = (gl: GL) => gl.drawArrays(gl.TRIANGLES, 0, 3)

/** Copies an old state into a new, resized one, anchored at the top left (grids run bottom-up); the rest is `fill`. */
export const COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D uOld;
uniform ivec2 uOff;
uniform vec4 uFill;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + uOff;
  ivec2 s = textureSize(uOld, 0);
  o = (p.x >= 0 && p.y >= 0 && p.x < s.x && p.y < s.y) ? texelFetch(uOld, p, 0) : uFill;
}`

/** Float render targets need this extension; without it the GPU patterns can't run. */
export const floatsOk = (gl: GL) => !!gl.getExtension('EXT_color_buffer_float')
