import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ASSET_MANIFEST } from './AssetManifest';
import type { AssetKey } from './AssetManifest';
import { applyCharacterLook } from './characterLook';

export interface LoadedModelInstance {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

/**
 * Loads optional Blender-exported GLB assets defined in ASSET_MANIFEST and caches them
 * for cheap instancing (including skinned meshes via SkeletonUtils.clone).
 * Returns null when an asset is disabled or unavailable so procedural placeholders take over cleanly.
 */
export class ModelLoader {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<AssetKey, Promise<GLTF | null>>();

  public async preloadEnabledAssets(): Promise<void> {
    const keys = Object.keys(ASSET_MANIFEST) as AssetKey[];
    await Promise.all(keys.map((key) => this.loadRaw(key)));
  }

  public async createInstance(key: AssetKey): Promise<LoadedModelInstance | null> {
    const spec = ASSET_MANIFEST[key];
    if (!spec.enabled) {
      return null;
    }

    const gltf = await this.loadRaw(key);
    if (!gltf) {
      return null;
    }

    const cloned = SkeletonUtils.clone(gltf.scene);
    cloned.scale.setScalar(spec.scale);
    cloned.rotation.y += spec.rotationY;
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    if (key === 'player' || key === 'enemy' || key === 'goalkeeper' || key === 'ally') {
      applyCharacterLook(cloned);
    }

    return {
      scene: cloned,
      animations: gltf.animations,
    };
  }

  private loadRaw(key: AssetKey): Promise<GLTF | null> {
    const spec = ASSET_MANIFEST[key];
    if (!spec.enabled) {
      return Promise.resolve(null);
    }

    const existing = this.cache.get(key);
    if (existing) {
      return existing;
    }

    const promise = new Promise<GLTF | null>((resolve) => {
      this.loader.load(
        spec.url,
        (gltf) => resolve(gltf),
        undefined,
        () => resolve(null)
      );
    });

    this.cache.set(key, promise);
    return promise;
  }
}
