import * as THREE from 'three';
import { ShaderPass } from 'postprocessing';

/**
 * Cleans the picture before the glow effect sees it. One broken pixel (not a number, or infinite) would otherwise be
 * spread into black or white blocks across the screen. It also caps how bright a pixel can be.
 *
 * It tests the bits of each number, because graphics drivers may assume that broken numbers never occur and drop
 * tests such as `isnan(x)` or `x != x`.
 */
export const guard = () => new ShaderPass(new THREE.ShaderMaterial({
  name: 'Guard', depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  uniforms: { inputBuffer: { value: null } },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
  fragmentShader: `
    uniform highp sampler2D inputBuffer;
    bool broken(highp vec3 c) { return any(equal(floatBitsToUint(c) & 0x7f800000u, uvec3(0x7f800000u))); }
    void main() {
      ivec2 here = ivec2(gl_FragCoord.xy), last = textureSize(inputBuffer, 0) - 1;
      highp vec3 c = texelFetch(inputBuffer, here, 0).rgb;
      if (broken(c)) {
        // Borrow the colour of a sound neighbour.
        c = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          int d = 2 << (i / 4 * 2);
          ivec2 way = i % 4 == 0 ? ivec2(d, 0) : i % 4 == 1 ? ivec2(-d, 0) : i % 4 == 2 ? ivec2(0, d) : ivec2(0, -d);
          highp vec3 n = texelFetch(inputBuffer, clamp(here + way, ivec2(0), last), 0).rgb;
          if (!broken(n)) { c = n; break; }
        }
      }
      gl_FragColor = vec4(clamp(c, 0.0, 16.0), 1.0);
    }`,
}));
