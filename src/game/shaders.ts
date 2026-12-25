import * as THREE from 'three';

/**
 * Caps how bright one pixel can be. A single broken or extreme highlight would otherwise be spread by the glow effect
 * into a white flash. Import this before any material is first drawn.
 */
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('vec4( outgoingLight,', 'vec4( min( max( outgoingLight, vec3( 0.0 ) ), vec3( 16.0 ) ),');
