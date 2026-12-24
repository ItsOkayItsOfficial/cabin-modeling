import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const AO = `
  varying vec2 vUv;
  uniform sampler2D tDepth; uniform mat4 inv; uniform vec2 px; uniform float proj; uniform float radius;
  // Snap to depth texel centres: the coarser occlusion buffer would otherwise sample between texels and band.
  vec3 pos(vec2 uv){ uv = (floor(uv / px) + 0.5) * px; vec4 p = inv * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  void main(){
    float z = texture2D(tDepth, vUv).r;
    if (z > 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec2 c0 = (floor(vUv / px) + 0.5) * px;
    vec3 P = pos(c0);
    if (P.z < -70.0) { gl_FragColor = vec4(1.0); return; }
    vec3 l = P - pos(c0 - vec2(px.x, 0.0)), r = pos(c0 + vec2(px.x, 0.0)) - P;
    vec3 d = P - pos(c0 - vec2(0.0, px.y)), u = pos(c0 + vec2(0.0, px.y)) - P;
    vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
    vec2 c = mod(floor(gl_FragCoord.xy), 4.0);
    float rot = (c.x * 4.0 + c.y) * 2.399963;
    float R = min(radius * proj / -P.z, 0.14);
    float occ = 0.0;
    const int S = 10;
    for (int i = 0; i < S; i++) {
      float t = (float(i) + 0.5) / float(S);
      float a = t * 6.2831 * 4.0 + rot;
      vec2 o = vec2(cos(a), sin(a)) * R * t * vec2(px.x / px.y, 1.0);
      vec3 v = pos(c0 + o) - P;
      float len2 = dot(v, v);
      float f = max(radius * radius - len2, 0.0) / (radius * radius);
      occ += f * f * max((dot(v, N) - 0.012 + 0.0009 * P.z) / (sqrt(len2) + 0.001), 0.0);
    }
    float ao = clamp(1.0 - 2.7 * occ / float(S), 0.0, 1.0);
    gl_FragColor = vec4(mix(ao, 1.0, smoothstep(45.0, 70.0, -P.z)));
  }`;

const MIX = `
  varying vec2 vUv;
  uniform sampler2D tColor; uniform sampler2D tAO; uniform sampler2D tDepth; uniform vec2 aoPx; uniform vec2 clip;
  float lin(vec2 uv){ float z = texture2D(tDepth, uv).r * 2.0 - 1.0; return 2.0 * clip.x * clip.y / (clip.y + clip.x - z * (clip.y - clip.x)); }
  void main(){
    float z0 = lin(vUv), s = 0.0, w = 0.0;
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      vec2 q = vUv + (vec2(float(x), float(y)) + 0.5) * aoPx;
      float k = 1.0 / (0.02 + abs(lin(q) - z0) / (0.03 * z0 + 0.02));
      s += texture2D(tAO, q).r * k; w += k;
    }
    float ao = s / w;
    vec4 c = texture2D(tColor, vUv);
    float lum = dot(c.rgb, vec3(0.3, 0.6, 0.1));
    gl_FragColor = vec4(c.rgb * mix(ao, 1.0, clamp(lum * 0.12, 0.0, 0.6)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Renders the scene with contact shading derived from the depth buffer. WebGL 2, no extra scene pass. */
export class OcclusionRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.color = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
    this.ao = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false });
    const mk = (fragmentShader, uniforms, toneMapped) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped });
    this.aoMat = mk(AO, { tDepth: { value: depth }, inv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, proj: { value: 1 }, radius: { value: 0.6 } }, false);
    this.mixMat = mk(MIX, { tColor: { value: this.color.texture }, tAO: { value: this.ao.texture }, tDepth: { value: depth }, aoPx: { value: new THREE.Vector2() }, clip: { value: new THREE.Vector2() } }, true);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.aoMat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.Camera();
  }

  setSize(w, h) {
    this.color.setSize(w, h);
    const a = Math.max(1, Math.round(w * 0.5));
    const b = Math.max(1, Math.round(h * 0.5));
    this.ao.setSize(a, b);
    this.aoMat.uniforms.px.value.set(1 / w, 1 / h);
    this.mixMat.uniforms.aoPx.value.set(1 / a, 1 / b);
  }

  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.color);
    r.render(scene, camera);
    this.aoMat.uniforms.inv.value.copy(camera.projectionMatrixInverse);
    this.aoMat.uniforms.proj.value = camera.projectionMatrix.elements[5] / 2;
    this.mixMat.uniforms.clip.value.set(camera.near, camera.far);
    this.quad.material = this.aoMat;
    r.setRenderTarget(this.ao);
    r.render(this.scene, this.cam);
    this.quad.material = this.mixMat;
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
