import * as THREE from 'three';

/**
 * Look tuning for the Blender-exported chibi characters (player / enemy / goalkeeper).
 *
 * The reference turnaround sheets are soft, high-key "vinyl toy" renders: pastel albedo, very
 * light shadows, glowing peach skin. The game lights the scene with a strong sun, which makes the
 * same albedo look dull and contrasty. Two small adjustments bring it back:
 *  - `colorGain`: linear albedo multiplier
 *  - `ambientLift`: adds `albedo * lift` as emission, i.e. fills the shadows with the material's
 *    own colour (fake sub-surface / bounce light) instead of grey.
 */
export const CHARACTER_LOOK = {
  colorGain: 1.15,
  hairGain: 1.25,
  ambientLift: 0.42,
  hairAmbientLift: 0.30,
} as const;

export function applyCharacterLook(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false; // skinned characters move far from their bind-pose bounds (dives)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) continue;
      // Materials are shared between SkeletonUtils clones: only tune each one once.
      if (std.userData.chibiLookApplied) continue;
      std.userData.chibiLookApplied = true;
      const isHair = std.name === 'Hair' || std.name === 'HairFur';
      const isEye = std.name === 'Eye';
      std.color.multiplyScalar(isHair ? CHARACTER_LOOK.hairGain : CHARACTER_LOOK.colorGain);
      if (std.name === 'HairFur') {
        std.alphaTest = 0.5;
        std.transparent = false;
        std.depthWrite = true;
      }
      if (isEye) continue;
      const lift = isHair ? CHARACTER_LOOK.hairAmbientLift : CHARACTER_LOOK.ambientLift;
      std.onBeforeCompile = (shader) => {
        shader.uniforms.uLift = { value: lift };
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', 'uniform float uLift;\nvoid main() {')
          .replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLift;'
          );
      };
      std.customProgramCacheKey = () => `chibi-lift-${lift}`;
      std.needsUpdate = true;
    }
  });
}
