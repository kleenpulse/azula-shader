import { HalfFloatType, LinearMipmapLinearFilter, LinearSRGBColorSpace, NoBlending } from "../constants.ts";
import { BufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { ShaderMaterial } from "../materials/shader.ts";
import { floorPowerOfTwo } from "../math/mathutils.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Vector3 } from "../math/vector3.ts";
import { Camera, PerspectiveCamera } from "../objects/camera.ts";
import { Mesh } from "../objects/mesh.ts";
import type { Object3D } from "../objects/object3d.ts";
import { WebGLCubeRenderTarget } from "../textures/rendertarget.ts";
import type { CubeTexture } from "../textures/kinds.ts";
import type { MipLevel, Texture } from "../textures/texture.ts";
import type { WebGLRenderer } from "./renderer.ts";

/** Smaller pictures are enlarged to this, so that there are always enough blurred copies. */
const SMALLEST = 256;
/** The last copy has faces of 2³ points. In fewer, the light of half a world would show its corners. */
const LAST = 3;
/** Where surfaces are quite smooth, so many directions are tried for each point ... */
const TRIES = 256;
/** ... and for the last three copies every point counts of a picture whose faces are this large. */
const SMALL = 16;
const FROM_SMALL = 3;
/** So many looks go into each point of a blur. It is done twice, which is as good as this many squared. */
const LOOKS = 20;

type Side = [number, number, number, number, number, number, number, number, number];
/** For each side of a cube: where its middle is (last row), and which way it runs to the right and upwards. As WebGL reads them. */
const SIDES: Side[] = [
  [0, 0, -1, 0, -1, 0, 1, 0, 0],
  [0, 0, 1, 0, -1, 0, -1, 0, 0],
  [1, 0, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1, 0, -1, 0],
  [1, 0, 0, 0, -1, 0, 0, 0, 1],
  [-1, 0, 0, 0, -1, 0, 0, 0, -1],
];

const VERTEX = /* glsl */ `
uniform mat3 side;
varying vec3 vWorldDirection;
void main() {
  vWorldDirection = side * vec3( position.xy, 1.0 );
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/** From a picture as maps show the globe to the six sides of a cube. Four looks for each point, so that a small sun is not missed. */
const UNROLLED = /* glsl */ `
varying vec3 vWorldDirection;
uniform sampler2D envMap;
#include <common>
vec3 look( vec3 way ) { return textureLod( envMap, equirectUv( normalize( way ) ), 0.0 ).rgb; }
void main() {
  vec3 way = normalize( vWorldDirection );
  vec3 dx = dFdx( way ) * 0.25, dy = dFdy( way ) * 0.25;
  gl_FragColor = vec4( ( look( way - dx - dy ) + look( way + dx - dy ) + look( way - dx + dy ) + look( way + dx + dy ) ) * 0.25, 1.0 );
}
`;

/** From six pictures of a sky. They are taken by somebody who looks at the cube from outside, so `flip` is −1 for them. */
const SIX = /* glsl */ `
varying vec3 vWorldDirection;
uniform samplerCube envMap;
uniform float flip;
void main() {
  gl_FragColor = vec4( texture( envMap, vWorldDirection * vec3( flip, 1.0, 1.0 ) ).rgb, 1.0 );
}
`;

/** A round blur of `sigma` radians. The looks lie on a spiral, closer together where they count for more. */
const BLURRED = /* glsl */ `
varying vec3 vWorldDirection;
uniform samplerCube envMap;
uniform float sigma;
uniform float level;
#include <common>
void main() {
  vec3 N = normalize( vWorldDirection );
  vec3 T = normalize( cross( abs( N.z ) < 0.999 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 ), N ) );
  vec3 B = cross( N, T );
  // Three times sigma is far enough, and the back of the world is the farthest there is.
  float share = 1.0 - exp( - 0.5 * pow2( min( 3.0 * sigma, PI ) / sigma ) );
  vec3 sum = vec3( 0.0 );
  float weights = 0.0;
  for ( int i = 0; i < ${LOOKS}; i ++ ) {
    float away = sigma * sqrt( - 2.0 * log( 1.0 - ( float( i ) + 0.5 ) / ${LOOKS}.0 * share ) ), turn = float( i ) * 2.39996322973;
    float weight = sin( away ) / away;
    sum += textureLod( envMap, N * cos( away ) + ( T * cos( turn ) + B * sin( turn ) ) * sin( away ), level ).rgb * weight;
    weights += weight;
  }
  gl_FragColor = vec4( sum / weights, 1.0 );
}
`;

/**
 * What a surface of some roughness mirrors when one looks at it straight on (Karis, "Real Shading in Unreal Engine 4", 2013).
 * Directions are thrown the way GGX facets reflect them. Each stands for a part of the world, and it is looked up in the copy
 * whose points are as large as that part, which keeps small bright lamps from sparkling.
 */
const THROWN = /* glsl */ `
varying vec3 vWorldDirection;
uniform samplerCube envMap;
uniform float roughness;
uniform float bias;
#include <common>
// The eight bits of a number the other way round: together with the number itself, points that fill a square evenly (Hammersley).
float turned( uint i ) {
  i = ( i & 15u ) << 4u | i >> 4u;
  i = ( i & 51u ) << 2u | ( i & 204u ) >> 2u;
  i = ( i & 85u ) << 1u | ( i & 170u ) >> 1u;
  return float( i ) / 256.0;
}
void main() {
  vec3 N = normalize( vWorldDirection );
  if ( roughness < 0.001 ) {
    gl_FragColor = vec4( textureLod( envMap, N, 0.0 ).rgb, 1.0 );
    return;
  }
  float alpha = pow2( roughness ), a2 = pow2( alpha );
  vec3 T = normalize( cross( abs( N.z ) < 0.999 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 ), N ) );
  vec3 B = cross( N, T );
  vec3 sum = vec3( 0.0 );
  float weights = 0.0;
  for ( uint i = 0u; i < ${TRIES}u; i ++ ) {
    // The slope of the facet, already doubled into the direction that it reflects to.
    float x = float( i ) / ${TRIES}.0, phi = PI2 * turned( i );
    float q = 1.0 / ( 1.0 - x + a2 * x );
    float dotNL = ( 1.0 - x - a2 * x ) * q;
    if ( dotNL <= 0.0 ) continue;
    vec3 L = N * dotNL + ( T * cos( phi ) + B * sin( phi ) ) * ( 2.0 * alpha * sqrt( x * ( 1.0 - x ) ) * q );
    sum += textureLod( envMap, L, max( log2( a2 * q ) + bias, 0.0 ) ).rgb * dotNL;
    weights += dotNL;
  }
  gl_FragColor = vec4( sum / weights, 1.0 );
}
`;

/** The same for surfaces so rough that every point of a small copy counts, weighted with the part of the world that it covers. */
const WEIGHED = /* glsl */ `
varying vec3 vWorldDirection;
uniform samplerCube envMap;
uniform float roughness;
uniform float level;
// Not written into the loops: some drivers would copy them out ${3 * SMALL * SMALL} times.
uniform int size;
#include <common>
void main() {
  vec3 N = normalize( vWorldDirection );
  float a2 = pow4( roughness );
  vec3 sum = vec3( 0.0 );
  float weights = 0.0;
  for ( int axis = 0; axis < 3; axis ++ ) {
    for ( int y = 0; y < size; y ++ ) {
      for ( int x = 0; x < size; x ++ ) {
        vec2 at = ( vec2( x, y ) + 0.5 ) * 2.0 / float( size ) - 1.0;
        vec3 L = axis == 0 ? vec3( 1.0, at ) : axis == 1 ? vec3( at.x, 1.0, at.y ) : vec3( at, 1.0 );
        // Of two points opposite each other only one is before the surface.
        float dotNL = dot( N, L );
        if ( dotNL < 0.0 ) L = - L;
        float near = inversesqrt( dot( L, L ) );
        dotNL = abs( dotNL ) * near;
        // GGX, where the square of NH is ( 1 + NL ) / 2, times the angle that a point of a cube takes up. What is the same for all is left out.
        float weight = dotNL * near * near * near / pow2( 1.0 + a2 + ( a2 - 1.0 ) * dotNL );
        sum += textureLod( envMap, L, level ).rgb * weight;
        weights += weight;
      }
    }
  }
  gl_FragColor = vec4( sum / weights, 1.0 );
}
`;

/** A cube for bright light, with a list of the sizes that its copies have. */
function cube(size: number, levels: number, depthBuffer = false): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(size, {
    minFilter: LinearMipmapLinearFilter,
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer,
  });
  target.texture.mipmaps = Array.from({ length: levels }, (_, level): MipLevel => ({ width: size >> level, height: size >> level }));
  return target;
}

/**
 * Makes surroundings that materials can mirror: a cube whose copies show the world as surfaces see it that are rougher from
 * copy to copy, the first a mirror and the last quite dull. Copy `n` of `last` is made for a roughness of
 * `1 - sqrt(1 - n / last)`, and `getIBLRadiance` in the shaders reads it by the same rule.
 */
export class PMREMGenerator {
  private readonly uniforms = {
    envMap: { value: null as Texture | null },
    side: { value: new Matrix3() },
    roughness: { value: 0 },
    bias: { value: 0 },
    level: { value: 0 },
    size: { value: SMALL },
    sigma: { value: 0 },
    flip: { value: 1 },
  };
  private readonly unroll = this.material("PMREM: globe to cube", UNROLLED);
  private readonly six = this.material("PMREM: cube to cube", SIX);
  private readonly blur = this.material("PMREM: blur", BLURRED);
  private readonly throwRays = this.material("PMREM: smooth", THROWN);
  private readonly weigh = this.material("PMREM: rough", WEIGHED);
  private readonly triangle: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly camera = new Camera();
  private source: WebGLCubeRenderTarget | null = null;

  constructor(private readonly renderer: WebGLRenderer) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.triangle = new Mesh(geometry, this.unroll);
    this.triangle.frustumCulled = false;
  }

  /**
   * From a picture that shows the whole world round, twice as wide as high. Hand in the result of an earlier call to use it
   * again, if the pictures have the same size.
   */
  fromEquirectangular(equirectangular: Texture, renderTarget: WebGLCubeRenderTarget | null = null): WebGLCubeRenderTarget {
    return this.roughen(this.world(equirectangular), renderTarget);
  }

  /** From six pictures that make a sky, or from a cube that something has been drawn into. */
  fromCubemap(cubemap: CubeTexture, renderTarget: WebGLCubeRenderTarget | null = null): WebGLCubeRenderTarget {
    return this.roughen(this.world(cubemap as unknown as Texture), renderTarget);
  }

  /**
   * The world of a picture, no more than out of focus: for what is seen far behind everything. `sigma` is how far it is blurred, in
   * radians. What it gives back is no surroundings to be mirrored.
   */
  soften(picture: Texture, sigma: number, renderTarget: WebGLCubeRenderTarget | null = null): WebGLCubeRenderTarget {
    const { uniforms } = this;
    const source = this.world(picture);
    const { width: size } = source;
    if (renderTarget && renderTarget.width !== size) renderTarget.dispose();
    const target = renderTarget?.width === size ? renderTarget : cube(size, 1);
    const half = Math.min(sigma, Math.PI) / Math.SQRT2;
    uniforms.sigma.value = Math.max(half, 1e-4);
    // The looks lie so far apart that each has to stand for all that is between it and the next: so it reads a smaller copy.
    uniforms.level.value = Math.max(0, Math.log2((3 * half * Math.sqrt(Math.PI / LOOKS) * size) / (Math.PI / 2)));
    uniforms.envMap.value = source.texture;
    this.draw(target, 0, this.blur);
    uniforms.level.value = 0;
    uniforms.envMap.value = target.texture;
    this.draw(source, 0, this.blur);
    uniforms.flip.value = 1;
    uniforms.envMap.value = source.texture;
    this.draw(target, 0, this.six);
    return target;
  }

  /**
   * From a scene, as one sees it all round from `position`: so a few bright walls can take the place of a photographed sky.
   * `sigma` is how far it is blurred before anything else, in radians, for lamps with hard edges.
   */
  fromScene(scene: Object3D, sigma = 0, near = 0.1, far = 100, { size = SMALLEST, position = new Vector3() } = {}): WebGLCubeRenderTarget {
    const { renderer, uniforms } = this;
    const source = this.room(size, true);
    const camera = new PerspectiveCamera(90, 1, near, far);
    camera.matrixAutoUpdate = false;
    const { autoClear } = renderer;
    renderer.autoClear = true;
    this.sides(source, 0, !sigma, ([a, b, c, d, e, f, g, h, i]) => {
      const { x, y, z } = position;
      // A camera looks along its −z.
      camera.matrix.set(a, d, -g, x, b, e, -h, y, c, f, -i, z, 0, 0, 0, 1);
      camera.matrixWorldNeedsUpdate = true;
      renderer.render(scene, camera);
    });
    renderer.autoClear = autoClear;
    if (!sigma) return this.roughen(source);
    // Twice, there and back, so each time a little less.
    const target = this.result(source.width);
    uniforms.level.value = 0;
    uniforms.sigma.value = Math.min(sigma, Math.PI) / Math.SQRT2;
    uniforms.envMap.value = source.texture;
    this.draw(target, 0, this.blur);
    uniforms.envMap.value = target.texture;
    this.draw(source, 0, this.blur, true);
    return this.roughen(source, target);
  }

  /** Puts a picture of the world round on the six sides of a cube, as it is. */
  private world(picture: Texture): WebGLCubeRenderTarget {
    const six = (picture as unknown as CubeTexture).isCubeTexture ? (picture as unknown as CubeTexture) : null;
    const source = this.room(six ? (six.images[0] as { width: number }).width : picture.image.width / 4, false);
    this.uniforms.envMap.value = picture;
    this.uniforms.flip.value = picture.isRenderTargetTexture ? 1 : -1;
    this.draw(source, 0, six ? this.six : this.unroll, true);
    return source;
  }
  /** Where the world is kept as it is, before anything mirrors it. */
  private room(width: number, depth: boolean): WebGLCubeRenderTarget {
    const size = Math.max(SMALLEST, floorPowerOfTwo(width));
    if (this.source?.width === size && (this.source.depthBuffer || !depth)) return this.source;
    this.source?.dispose();
    return (this.source = cube(size, Math.log2(size) + 1, depth));
  }
  private result(size: number): WebGLCubeRenderTarget {
    const target = cube(size, Math.log2(size) - LAST + 1);
    target.texture.name = "PMREM";
    target.texture.isPMREMTexture = true;
    return target;
  }

  private roughen(source: WebGLCubeRenderTarget, target: WebGLCubeRenderTarget | null = null): WebGLCubeRenderTarget {
    const { uniforms } = this;
    const size = source.width;
    const all = Math.log2(size);
    target ??= this.result(size);
    uniforms.envMap.value = source.texture;
    uniforms.level.value = Math.log2(size / SMALL);
    const last = all - LAST;
    for (let level = 0; level <= last; level++) {
      const roughness = 1 - Math.sqrt(1 - level / last);
      uniforms.roughness.value = roughness;
      // How large the part of the world is that one of the thrown directions stands for, measured in points of the source. The
      // shader adds what differs from one to the next. Half a copy more hides the grain. The first copy is the world itself.
      uniforms.bias.value = level && all + 0.5 * Math.log2(6 / (TRIES * roughness ** 4)) + 0.5;
      this.draw(target, level, level > last - FROM_SMALL ? this.weigh : this.throwRays);
    }
    return target;
  }

  /** Has the shaders built while the picture is still on its way. */
  compileEquirectangularShader(): void {
    this.build(this.unroll);
  }
  compileCubemapShader(): void {
    this.build(this.six);
  }
  private build(first: ShaderMaterial): void {
    for (const material of [first, this.throwRays, this.weigh]) {
      this.triangle.material = material;
      this.renderer.compile(this.triangle, this.camera);
    }
  }

  /** Throws away the tools. What was made with them stays. */
  dispose(): void {
    this.source?.dispose();
    this.source = null;
    for (const material of [this.unroll, this.six, this.blur, this.throwRays, this.weigh]) material.dispose();
    this.triangle.geometry.dispose();
  }

  private material(name: string, fragmentShader: string): ShaderMaterial {
    return new ShaderMaterial({
      name,
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
  }

  private draw(target: WebGLCubeRenderTarget, level: number, material: ShaderMaterial, shrink = false): void {
    const { triangle, uniforms } = this;
    triangle.material = material;
    this.sides(target, level, shrink, (side) => {
      uniforms.side.value.fromArray(side);
      this.renderer.render(triangle, this.camera);
    });
  }

  /** Has one size of all six sides filled. `shrink` has the smaller copies made once the last side is there. */
  private sides(target: WebGLCubeRenderTarget, level: number, shrink: boolean, fill: (side: Side) => void): void {
    const { renderer } = this;
    const before = renderer.getRenderTarget();
    const size = target.width >> level;
    target.viewport.set(0, 0, size, size);
    for (const [i, side] of SIDES.entries()) {
      target.texture.generateMipmaps = shrink && i === 5;
      renderer.setRenderTarget(target, i, level);
      fill(side);
    }
    target.texture.generateMipmaps = false;
    target.viewport.set(0, 0, target.width, target.height);
    renderer.setRenderTarget(before);
  }
}
