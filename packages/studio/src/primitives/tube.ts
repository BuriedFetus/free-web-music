// A drawn face shown on a cathode ray tube (Agate): curved glass, scanlines, a phosphor glow, darker corners. The graphics chip
// does it all in one go, on the finished picture, so it costs the processor nothing and the face is drawn as ever.
// The curve only pulls the corners in: every pixel of the face stays on the glass. `toFace` / `toGlass` are that curve, for the pointer.

/** How far the corners are pulled in, sideways and up / down (parts of half the screen). */
const CURVE = { x: 0.03, y: 0.045 };

/** From a place on the glass to the face under it (both 0..1; outside 0..1 = off the picture). */
export function toFace(u: number, v: number): [number, number] {
  const x = u * 2 - 1, y = v * 2 - 1;
  return [(x * (1 + CURVE.x * y * y) + 1) / 2, (y * (1 + CURVE.y * x * x) + 1) / 2];
}
/** Where a place on the face shows on the glass. */
export function toGlass(u: number, v: number): [number, number] {
  const fx = u * 2 - 1, fy = v * 2 - 1;
  let x = fx, y = fy;
  for (let i = 0; i < 8; i++) [x, y] = [fx / (1 + CURVE.x * y * y), fy / (1 + CURVE.y * x * x)];
  return [(x + 1) / 2, (y + 1) / 2];
}

const VERT = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;varying vec2 uv;uniform sampler2D pic;uniform vec2 size;uniform float glow;
void main(){
  vec2 c=uv*2.-1.;
  vec2 f=c*(1.+vec2(${CURVE.x.toFixed(3)},${CURVE.y.toFixed(3)})*c.yx*c.yx);
  vec2 q=f*.5+.5,px=1./size;
  vec3 col=texture2D(pic,q).rgb;
  float r=max(1.,size.y/360.);
  vec3 b=vec3(0.);
  for(int i=0;i<4;i++){float a=float(i)*1.5708+.4;vec2 d=vec2(cos(a),sin(a))*px*r;b+=texture2D(pic,q+d).rgb+.6*texture2D(pic,q+d*2.6).rgb;}
  b/=6.4;
  // light spills around thin lines, not into the dark letters on a lit key
  float m=max(b.r,max(b.g,b.b));
  col+=(b*b*1.5+b*.2)*glow*pow(max(0.,1.-m),1.5);
  float period=max(3.,floor(size.y/300.));
  float line=.5+.5*cos(6.28318*gl_FragCoord.y/period);
  float lum=max(col.r,max(col.g,col.b));
  col*=1.14-mix(.44,.2,min(lum,1.))*(1.-line);
  col*=1.-.42*pow(min(1.,dot(c,c)*.5),1.6);
  vec2 s=c-vec2(-.35,.75);
  col+=vec3(.028)*exp(-dot(s*vec2(.9,1.8),s*vec2(.9,1.8)));
  vec2 e=(1.-abs(f))*size*.5;
  float edge=clamp(min(e.x,e.y),0.,1.);
  gl_FragColor=vec4(col*edge,1.);
}`;

export interface Tube {
  /** Show a finished picture. `glow`: the look's own dial (--fwm-glow). */
  show(pic: HTMLCanvasElement, glow: number): void;
}
/** null when this browser has no WebGL (the face is then shown flat). */
export function createTube(cv: HTMLCanvasElement): Tube | null {
  const gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!gl) return null;
  let at: { size: WebGLUniformLocation | null; glow: WebGLUniformLocation | null } | null = null;
  const set = () => {
    const pg = gl.createProgram()!;
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(pg, s);
    }
    gl.linkProgram(pg);
    if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error('tube:', gl.getProgramInfoLog(pg)); return; }
    gl.useProgram(pg);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(pg, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    at = { size: gl.getUniformLocation(pg, 'size'), glow: gl.getUniformLocation(pg, 'glow') };
  };
  set();
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); at = null; }); // else the browser never gives it back
  return {
    show(pic, glow) {
      if (gl.isContextLost()) { at = null; return; }
      if (!at) set(); // the graphics chip was taken away and came back
      if (!at) return;
      gl.viewport(0, 0, cv.width, cv.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, pic);
      gl.uniform2f(at.size, cv.width, cv.height);
      gl.uniform1f(at.glow, glow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
