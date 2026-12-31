import { world, type Engine, type Race } from "./scenes.ts";

const WIDE = 256;
const HIGH = 144;
const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }";
const RINGS = `uniform float time; varying vec2 vUv;
void main() {
  vec2 p = ( vUv - 0.5 ) * vec2( 16.0, 9.0 ) + 3.0 * vec2( sin( time ), cos( time * 0.7 ) );
  float ring = 0.5 + 0.5 * sin( length( p ) * 4.0 - time * 3.0 );
  gl_FragColor = vec4( ring, ring * vUv.x, vUv.y, 1.0 );
}`;
const BLUR = `uniform sampler2D before; uniform vec2 way; varying vec2 vUv;
void main() { gl_FragColor = 0.5 * ( texture2D( before, vUv - way ) + texture2D( before, vUv + way ) ); }`;

/**
 * A picture that goes through `n` passes before it is shown, as effects do it: each of them draws one single thing that fills a picture.
 * The pictures are small, because this is about what it costs to begin one.
 */
export function passes(E: Engine, n: number): Race {
  const race = world(E);
  const camera = new E.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const targets = [0, 1].map(() => new E.WebGLRenderTarget(WIDE, HIGH, { depthBuffer: false }));
  const shape = new E.PlaneGeometry(2, 2);
  const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
    new E.Mesh(shape, new E.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false }));
  const first = pass(RINGS, { time: { value: 0 } });
  const others = Array.from({ length: 8 }, (_, i) =>
    pass(BLUR, { before: { value: null }, way: { value: i % 2 ? new E.Vector2(1 / WIDE, 0) : new E.Vector2(0, 1 / HIGH) } }),
  );
  const screen = new E.Mesh(new E.PlaneGeometry(112, 63), new E.MeshBasicMaterial({ map: targets[(n - 1) % 2]!.texture }));
  screen.lookAt(race.camera.position);
  screen.onBeforeRender = (renderer) => {
    const { info } = renderer;
    const { autoReset } = info;
    const target = renderer.getRenderTarget();
    // So that all of them are counted.
    info.autoReset = false;
    for (let i = 0; i < n; i++) {
      const quad = i ? others[i % others.length]! : first;
      if (i) quad.material.uniforms.before!.value = targets[(i + 1) % 2]!.texture;
      renderer.setRenderTarget(targets[i % 2]!);
      renderer.render(quad, camera);
    }
    renderer.setRenderTarget(target);
    info.autoReset = autoReset;
  };
  race.scene.add(screen);
  race.step = (time) => void (first.material.uniforms.time!.value = time);
  return race;
}
