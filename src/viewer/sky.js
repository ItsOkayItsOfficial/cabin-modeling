import * as THREE from 'three';

/** Broken winter overcast with a warm patch around the low sun. `forEnv` adds a snowy lower half for image-based lighting. */
export function makeSky(sunDir, forEnv = false) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: sunDir }, env: { value: forEnv ? 1 : 0 }, day: { value: 1 }, dusk: { value: 0 }, cover: { value: 0.85 }, ground: { value: new THREE.Color().setRGB(0.42, 0.43, 0.45, THREE.LinearSRGBColorSpace) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 d; uniform vec3 sun; uniform float env, day, dusk, cover; uniform vec3 ground;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a*n(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
      void main(){
        vec3 v = normalize(d);
        float y = max(v.y, 0.0);
        vec3 blue = mix(vec3(0.50, 0.63, 0.78), vec3(0.20, 0.38, 0.64), pow(y, 0.55));
        vec3 c = mix(vec3(0.76, 0.77, 0.78), blue, smoothstep(0.0, 0.32, y));
        vec2 p = v.xz / (y + 0.22);
        float cl = smoothstep(0.40, 0.78, fbm(p * 1.1 + 3.0)) * smoothstep(0.0, 0.12, y);
        float s = max(dot(v, sun), 0.0);
        vec3 cloud = mix(vec3(0.72, 0.76, 0.82), vec3(1.05, 0.93, 0.82), pow(s, 3.0));
        c = mix(c, cloud, cl * cover);
        c += vec3(1.0, 0.72, 0.45) * (pow(s, 7.0) * 0.22 + pow(s, 90.0) * 0.6);
        c = mix(c, vec3(0.98, 0.52, 0.30) * (0.55 + 0.6 * pow(s, 2.0)), dusk * 0.75 * exp(-y * 5.0) * (0.35 + 0.65 * pow(0.5 + 0.5 * dot(v, sun), 2.0)));
        c = mix(vec3(0.012, 0.018, 0.036) + vec3(0.010, 0.014, 0.022) * (1.0 - y), c, day);
        if (env > 0.5) {
          c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.28) * 1.1;
          c = mix(ground * mix(0.05, 1.0, day), c, smoothstep(-0.12, 0.05, v.y));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  if (forEnv) m.toneMapped = false;
  const s = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), m);
  s.renderOrder = -10;
  s.frustumCulled = false;
  s.name = 'sky';
  return s;
}
