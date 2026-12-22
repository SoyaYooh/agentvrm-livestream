/** VRMA 动画加载。
 *
 * VRMA 本质是 glTF + VRMC_vrm_animation 扩展，官方插件负责：
 * 解析 humanoid 骨骼映射、按目标模型 rest 旋转做归一化换算、髋部位移缩放。
 * 这里直接用官方 VRMAnimationLoaderPlugin + createVRMAnimationClip，
 * 避免自己推导 rest 旋转公式（推导错了左右手会镜像）。
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { VRM } from '@pixiv/three-vrm'
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation'
import type { VRMAnimation } from '@pixiv/three-vrm-animation'

const _loader = new GLTFLoader()
_loader.register((parser) => new VRMAnimationLoaderPlugin(parser))

/**
 * 加载 .vrma 并生成可直接交给 AnimationMixer 的 AnimationClip。
 * 加载或解析失败返回 null。
 */
export async function loadVRMA(target: VRM, url: string): Promise<THREE.AnimationClip | null> {
  try {
    const gltf = await _loader.loadAsync(url)
    const animations = (gltf.userData as { vrmAnimations?: VRMAnimation[] }).vrmAnimations
    if (!animations || animations.length === 0) {
      console.warn('[VRMA] 没有解析到动画', url)
      return null
    }
    return createVRMAnimationClip(animations[0], target)
  } catch (err) {
    console.warn('[VRMA] 加载失败', url, err)
    return null
  }
}
