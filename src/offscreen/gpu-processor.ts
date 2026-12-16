/**
 * Hardware-accelerated GPU frame extraction, area-supersampled downscaling,
 * and 4x4 Bayer ordered dithering via WebGL2, with automatic 2D-canvas fallback.
 */

export interface FrameExtractorCapabilities {
  backend: 'webgl2-gpu' | 'canvas2d-cpu';
  renderer: string;
  /** True when the GPU shader already applied Bayer ordered dithering */
  gpuDithered: boolean;
}

export interface FrameExtractor {
  readonly capabilities: FrameExtractorCapabilities;
  extractFrame(video: HTMLVideoElement): Uint8Array;
  dispose(): void;
}

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  // Flip Y during draw so gl.readPixels returns top-to-bottom RGBA with zero CPU row flipping
  v_uv = vec2(a_pos.x * 0.5 + 0.5, a_pos.y * 0.5 + 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// 4-tap rotated-grid supersampling downscaler + optional 4x4 Bayer ordered dithering on GPU
const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

uniform sampler2D u_tex;
uniform vec2 u_invOutSize;
uniform vec2 u_texelStep;
uniform float u_ditherStrength;
uniform int u_useSupersample;

in vec2 v_uv;
out vec4 outColor;

const float BAYER[16] = float[16](
   0.0/16.0 - 0.5,  8.0/16.0 - 0.5,  2.0/16.0 - 0.5, 10.0/16.0 - 0.5,
  12.0/16.0 - 0.5,  4.0/16.0 - 0.5, 14.0/16.0 - 0.5,  6.0/16.0 - 0.5,
   3.0/16.0 - 0.5, 11.0/16.0 - 0.5,  1.0/16.0 - 0.5,  9.0/16.0 - 0.5,
  15.0/16.0 - 0.5,  7.0/16.0 - 0.5, 13.0/16.0 - 0.5,  5.0/16.0 - 0.5
);

void main() {
  vec3 rgb;
  if (u_useSupersample == 1) {
    // 4-tap rotated grid supersampling eliminates aliasing when downscaling 4K/1080p -> 480p/640p
    vec2 dx = vec2(u_texelStep.x, 0.0);
    vec2 dy = vec2(0.0, u_texelStep.y);
    vec3 c0 = texture(u_tex, v_uv + dx * 0.25 + dy * 0.75).rgb;
    vec3 c1 = texture(u_tex, v_uv - dx * 0.75 + dy * 0.25).rgb;
    vec3 c2 = texture(u_tex, v_uv + dx * 0.75 - dy * 0.25).rgb;
    vec3 c3 = texture(u_tex, v_uv - dx * 0.25 - dy * 0.75).rgb;
    rgb = (c0 + c1 + c2 + c3) * 0.25;
  } else {
    rgb = texture(u_tex, v_uv).rgb;
  }

  if (u_ditherStrength > 0.0) {
    int bx = int(gl_FragCoord.x) & 3;
    int by = int(gl_FragCoord.y) & 3;
    float bias = BAYER[by * 4 + bx] * (u_ditherStrength / 255.0);
    rgb = clamp(rgb + vec3(bias), 0.0, 1.0);
  }

  outColor = vec4(rgb, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function detectGpuRenderer(gl: WebGL2RenderingContext): {
  renderer: string;
  isSoftware: boolean;
} {
  let renderer = String(gl.getParameter(gl.RENDERER) || 'WebGL2');
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  if (ext) {
    const unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    if (typeof unmasked === 'string' && unmasked.length > 0) {
      renderer = unmasked;
    }
  }
  const isSoftware = /swiftshader|llvmpipe|softpipe|software rasterizer|basic render/i.test(
    renderer
  );
  return { renderer, isSoftware };
}

function createWebGL2Extractor(
  outWidth: number,
  outHeight: number,
  srcWidth: number,
  srcHeight: number,
  ditherStrength: number
): FrameExtractor | null {
  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: true,
  });

  if (!gl) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  const releaseCanvasAndContext = () => {
    const loseCtx = gl.getExtension('WEBGL_lose_context');
    loseCtx?.loseContext();
    canvas.width = 0;
    canvas.height = 0;
  };

  const { renderer, isSoftware } = detectGpuRenderer(gl);
  if (isSoftware) {
    // Avoid WebGL overhead on software rasterizers; Canvas2D CPU is faster there
    releaseCanvasAndContext();
    return null;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    releaseCanvasAndContext();
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    releaseCanvasAndContext();
    return null;
  }

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    releaseCanvasAndContext();
    return null;
  }

  const quadBuffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  const texture = gl.createTexture();
  if (!quadBuffer || !vao || !texture) {
    if (texture) gl.deleteTexture(texture);
    if (quadBuffer) gl.deleteBuffer(quadBuffer);
    if (vao) gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
    releaseCanvasAndContext();
    return null;
  }

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  );

  const posLoc = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.useProgram(program);
  gl.viewport(0, 0, outWidth, outHeight);
  gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0);
  gl.uniform2f(
    gl.getUniformLocation(program, 'u_invOutSize'),
    1 / outWidth,
    1 / outHeight
  );

  const scaleRatio = Math.max(srcWidth / outWidth, srcHeight / outHeight);
  const useSupersample = scaleRatio > 1.35 ? 1 : 0;
  gl.uniform1i(gl.getUniformLocation(program, 'u_useSupersample'), useSupersample);
  gl.uniform2f(
    gl.getUniformLocation(program, 'u_texelStep'),
    0.5 / outWidth,
    0.5 / outHeight
  );
  gl.uniform1f(gl.getUniformLocation(program, 'u_ditherStrength'), ditherStrength);

  const byteLen = outWidth * outHeight * 4;
  let disposed = false;

  return {
    capabilities: {
      backend: 'webgl2-gpu',
      renderer,
      gpuDithered: ditherStrength > 0,
    },
    extractFrame(video: HTMLVideoElement): Uint8Array {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      // Hardware zero-copy upload straight from decoded video frame to GPU texture
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const pixels = new Uint8Array(byteLen);
      gl.readPixels(0, 0, outWidth, outHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      gl.deleteTexture(texture);
      gl.deleteBuffer(quadBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      releaseCanvasAndContext();
    },
  };
}

function createCanvas2DExtractor(
  outWidth: number,
  outHeight: number
): FrameExtractor {
  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  return {
    capabilities: {
      backend: 'canvas2d-cpu',
      renderer: 'Canvas2D',
      gpuDithered: false,
    },
    extractFrame(video: HTMLVideoElement): Uint8Array {
      ctx.drawImage(video, 0, 0, outWidth, outHeight);
      const img = ctx.getImageData(0, 0, outWidth, outHeight);
      return new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
    },
    dispose(): void {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

/**
 * Creates the fastest available frame extractor on this machine:
 * WebGL2 hardware GPU pipeline when a real GPU is available, otherwise Canvas2D CPU.
 */
export function createOptimalFrameExtractor(
  outWidth: number,
  outHeight: number,
  srcWidth: number,
  srcHeight: number,
  dither: boolean,
  maxColors: number
): FrameExtractor {
  const ditherStrength = dither ? (maxColors >= 128 ? 10 : 16) : 0;
  try {
    const gpu = createWebGL2Extractor(
      outWidth,
      outHeight,
      srcWidth,
      srcHeight,
      ditherStrength
    );
    if (gpu) return gpu;
  } catch {
    // Gracefully fall back to CPU Canvas2D
  }
  return createCanvas2DExtractor(outWidth, outHeight);
}
