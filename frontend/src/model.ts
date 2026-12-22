import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm'
import { ACTION_DURATION, type ActionName, type Emotion } from './avatar'
import { loadVRMA as loadVRMAClip } from './vrma'

/**
 * 基础手臂姿势（弧度）。VRM 绑定姿势是 T-pose，这里把上臂放下来，
 * 再让小臂向内前方收，形成双手交叠在腹前的端庄站姿。
 * 数值由骨骼世界坐标网格搜索得到：双手约在身前 15cm、距中线 5cm。
 * 注意 VRM 0.x 模型面向 -Z，身前是负 Z。
 */
const ARM_POSE = {
  shoulderZ: 0.55,
  // 礼仪式站姿：左手在下、右手略前略内搭在左手上，不是十指交叉
  left: { upperX: 0.35, upperZ: 0.8, lowerX: 0.5, lowerZ: 0.95 },
  right: { upperX: 0.45, upperZ: 0.8, lowerX: 0.55, lowerZ: 1.05 },
}

/** VRM 0.x 的元音表情名，仅在 VRM1 预设名不存在时兜底 */
const VRM0_EXPR: Record<string, string> = { aa: 'A', ih: 'I', ou: 'U', ee: 'E', oh: 'O' }

/**
 * 外部模型驱动。
 * VRM 走标准人形骨骼 + Expression；普通 GLB 没有骨骼协议，只做整体位移与缩放。
 * 对外接口与程序化 Avatar 完全一致，main.ts 可以无缝替换。
 */
export class ModelAvatar {
  readonly group = new THREE.Group()
  /** 是否识别为 VRM（有标准骨骼与表情） */
  readonly isVrm: boolean

  private vrm: VRM | null = null
  private bones = new Map<string, THREE.Object3D>()

  /** 模型自带动作名（GLB 内嵌 animation；VRM 一般为空） */
  readonly clips: string[] = []
  private mixer: THREE.AnimationMixer | null = null
  private clipActions = new Map<string, THREE.AnimationAction>()
  private currentClip = ''
  /** mixer 驱动模式；请求的动作没有匹配 clip 时 fallback 到程序化姿势 */
  private useMixer = false
  /** 外部加载的 VRMA 动作（key = action name） */
  private vrmaActions = new Map<string, THREE.AnimationAction>()
  private currentVRMAAction: THREE.AnimationAction | null = null
  /** 静默待机动作名（来自事件绑定的 idle），没有时回到静态姿势 */
  private restAction = ''
  /** 待机轮播列表：多个动作轮流播放 */
  private restActions: string[] = []
  private restIndex = 0
  /** 只选一个动作时的复制实例，用于接缝交叉淡化 */
  private restCopy: THREE.AnimationAction | null = null

  private time = 0
  private action: ActionName = 'idle'
  private actionTime = 0
  private emotion: Emotion = 'neutral'
  private emo = { happy: 0, sad: 0, angry: 0, surprised: 0, relaxed: 0 }
  private mouthTarget = 0
  private mouthValue = 0
  private blinkTimer = 2.4
  private blinkPhase = 0
  private blinkValue = 0

  private constructor(vrm: VRM | null, root: THREE.Object3D, animations: THREE.AnimationClip[] = []) {
    this.vrm = vrm
    this.isVrm = Boolean(vrm)
    this.group.add(root)
    if (vrm) {
      for (const name of [
        'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
        'leftShoulder', 'rightShoulder',
        'leftUpperArm', 'leftLowerArm', 'leftHand',
        'rightUpperArm', 'rightLowerArm', 'rightHand',
      ]) {
        const node = vrm.humanoid.getNormalizedBoneNode(name as never)
        if (node) this.bones.set(name, node)
      }
    }
    this.initPose()

    // mixer 常驻：模型自带动作走 clip，外部 VRMA 也挂在同一个 mixer 上
    this.mixer = new THREE.AnimationMixer(root)
    for (const clip of animations) {
      this.clips.push(clip.name)
      this.clipActions.set(clip.name, this.mixer.clipAction(clip))
    }
    if (animations.length) {
      this.useMixer = true
      this.playClip(this.clips[0])
    }
  }

  /** 模型是否自带动作（自带时技能只展示并使用这些动作） */
  get hasClips() {
    return this.clips.length > 0
  }

  private playClip(name: string) {
    if (name === this.currentClip) return
    const next = this.clipActions.get(name)
    if (!next) return
    const prev = this.clipActions.get(this.currentClip)
    next.reset().setEffectiveWeight(1).fadeIn(0.25).play()
    if (prev && prev !== next) prev.fadeOut(0.25)
    this.currentClip = name
  }

  /** 加载 .vrm 或 .glb。失败时抛错，由调用方回退到默认角色。 */
  static async load(url: string, targetHeight = 1.72): Promise<ModelAvatar> {
    const loader = new GLTFLoader()
    loader.register((parser) => new VRMLoaderPlugin(parser))
    const gltf = await loader.loadAsync(url)

    const vrm: VRM | null = gltf.userData.vrm ?? null

    if (vrm) {
      VRMUtils.removeUnnecessaryVertices(gltf.scene)
      // VRM 0.x 面向 -Z，需要转 180 度对齐 VRM 1.0 的 +Z 朝向
      if (vrm.meta?.metaVersion === '0') {
        vrm.scene.rotation.y = Math.PI
      }
      vrm.scene.traverse((obj) => {
        obj.frustumCulled = false // 骨骼动画容易误判包围盒导致闪没
      })
    }

    const root = vrm ? vrm.scene : gltf.scene

    // 统一到目标身高，脚底贴地，水平居中
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const height = size.y || 1
    const scale = targetHeight / height
    root.scale.multiplyScalar(scale)

    const box2 = new THREE.Box3().setFromObject(root)
    const center = box2.getCenter(new THREE.Vector3())
    root.position.x -= center.x
    root.position.z -= center.z
    root.position.y -= box2.min.y

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
      }
    })

    return new ModelAvatar(vrm, root, gltf.animations ?? [])
  }

  // ---------------- 对外接口（与 Avatar 一致） ----------------
  setMouth(open: number) {
    this.mouthTarget = Math.max(0, Math.min(1, open))
  }

  setEmotion(e: Emotion) {
    this.emotion = e
  }

  playAction(name: ActionName) {
    // 优先级：VRMA 外部动作 > 模型自带 clip > 程序化 fallback
    const vrma = this.vrmaActions.get(name)
    if (vrma) {
      // 切到 VRMA：停其他动作，直接满权重播放（淡入会让权重从 0 起，容易闪一帧 rest 姿势）
      for (const a of this.vrmaActions.values()) if (a !== vrma) a.stop()
      if (this.restCopy && this.restCopy !== vrma) this.restCopy.stop()
      for (const a of this.clipActions.values()) a.stop()
      vrma.reset()
      vrma.setEffectiveWeight(1)
      vrma.play()
      this.currentVRMAAction = vrma
      this.useMixer = true
      this.currentClip = name
      return
    }
    this.currentVRMAAction = null
    // 优先用模型自带 clip；没有匹配的 fallback 到程序化姿势
    if (this.mixer && this.clipActions.has(name)) {
      this.playClip(name)
      this.useMixer = true
      return
    }
    // fallback：暂停 mixer 所有动作，切到程序化姿势覆盖骨骼
    if (this.mixer) {
      this.mixer.stopAllAction()
      this.useMixer = false
    }
    this.action = (name in ACTION_DURATION ? name : 'talk') as ActionName
    this.actionTime = 0
  }

  /** 设置静默待机动作（可多个，循环轮播） */
  setRestActions(names: string[]) {
    const valid = names.filter((n) => this.vrmaActions.has(n))
    if (!valid.length) return
    this.restActions = valid
    this.restIndex = 0
    this.restAction = valid[0]
    this.restCopy = null
    this.playAction(valid[0] as ActionName)
  }

  /** 兼容旧调用 */
  setRestAction(name: string) {
    this.setRestActions([name])
  }

  /** 当前待机动作是否属于待机轮播列表 */
  private isRestAction(a: THREE.AnimationAction | null): boolean {
    if (!a) return false
    if (a === this.restCopy) return true
    return this.restActions.some((n) => this.vrmaActions.get(n) === a)
  }

  /** 取下一个待机动作；只有一个时用它的副本交替，保证接缝能淡化 */
  private nextRestAction(cur: THREE.AnimationAction | null): THREE.AnimationAction | null {
    if (!this.mixer) return null
    if (this.restActions.length > 1) {
      this.restIndex = (this.restIndex + 1) % this.restActions.length
      this.restAction = this.restActions[this.restIndex]
      const next = this.vrmaActions.get(this.restAction)
      if (next && next !== cur) return next
    }
    const base = this.vrmaActions.get(this.restActions[0])
    if (!base) return null
    if (!this.restCopy) {
      const copy = this.mixer.clipAction(base.getClip().clone())
      copy.setLoop(THREE.LoopOnce, 1)
      copy.clampWhenFinished = true
      this.restCopy = copy
    }
    return this.restCopy === cur ? base : this.restCopy
  }

  /** 异步加载一批 VRMA 动作并绑定到 action name。加载失败静默跳过。 */
  async loadVRMAActions(entries: { action: string; url: string; loop?: boolean }[]) {
    if (!this.vrm || !this.mixer) return
    for (const entry of entries) {
      try {
        const clip = await loadVRMAClip(this.vrm, entry.url)
        if (!clip) continue
        const loop = entry.loop ?? false
        const action = this.mixer.clipAction(clip)
        action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, 1)
        // 非循环动作播完保持末帧，否则 three.js 会把骨骼还原成 rest 姿势（T-pose 闪一下）
        action.clampWhenFinished = !loop
        this.vrmaActions.set(entry.action, action)
        console.info(`[VRMA] 已绑定 ${entry.action} ← ${entry.url}`)
      } catch (err) {
        console.warn(`[VRMA] ${entry.action} 加载失败:`, err)
      }
    }
  }

  update(dt: number) {
    this.time += dt
    this.actionTime += dt

    if (this.mixer && this.useMixer) {
      // 自带动画驱动骨骼，这里只保留表情与口型
      this.mixer.update(dt)

      // 待机动作快播完时，交叉淡入下一个待机动作，避免末帧硬跳回首帧
      const cur = this.currentVRMAAction
      if (cur && this.isRestAction(cur) && cur.isRunning()) {
        const SEAM = 0.4
        const remain = cur.getClip().duration - cur.time
        if (remain > 0 && remain <= SEAM && cur.time > SEAM) {
          const next = this.nextRestAction(cur)
          if (next && next !== cur) {
            next.reset()
            next.setEffectiveWeight(1)
            next.play()
            next.crossFadeFrom(cur, SEAM, false)
            this.currentVRMAAction = next
          }
        }
      }

      // 非循环 VRMA 播完淡回静默待机（clamp 保证末帧不跳 T-pose）
      if (this.currentVRMAAction && !this.currentVRMAAction.isRunning()) {
        const finished = this.currentVRMAAction
        this.currentVRMAAction = null
        const rest =
          this.nextRestAction(finished) ||
          (this.restAction ? this.vrmaActions.get(this.restAction) : null)
        if (rest && rest !== finished) {
          rest.reset().play()
          rest.crossFadeFrom(finished, 0.3, false)
          this.currentVRMAAction = rest
        } else if (rest) {
          rest.reset().play()
          this.currentVRMAAction = rest
        } else {
          this.useMixer = false
          this.action = 'idle'
          this.actionTime = 0
        }
      }
      this.applyFace(dt)
      this.vrm?.update(dt)
      return
    }

    const duration = ACTION_DURATION[this.action]
    const progress = Math.min(this.actionTime / duration, 1)

    this.resetPose()
    this.applyAction(this.action, progress)
    this.applyPose(dt)
    this.applyFace(dt)

    this.vrm?.update(dt)

    if (progress >= 1 && this.action !== 'idle') {
      // 有静默待机的 VRMA 就直接切过去，避免停在程序化的 rest 姿势
      const rest = this.restAction ? this.vrmaActions.get(this.restAction) : null
      if (rest) {
        this.playAction(this.restAction as ActionName)
      } else {
        this.action = 'idle'
        this.actionTime = 0
      }
    }
  }

  dispose() {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) {
        mesh.geometry?.dispose()
        const mat = mesh.material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else mat?.dispose()
      }
    })
    this.group.removeFromParent()
  }

  // ---------------- 内部 ----------------
  /** 目标姿态与当前姿态。逐帧阻尼插值，动作切换是连贯过渡而不是瞬变 */
  private pose = new Map<string, THREE.Euler>()
  private applied = new Map<string, THREE.Euler>()
  private groupTarget = { rx: 0, ry: 0, rz: 0, y: 0 }
  private groupApplied = { rx: 0, ry: 0, rz: 0, y: 0 }

  private initPose() {
    for (const name of this.bones.keys()) {
      this.pose.set(name, new THREE.Euler())
      this.applied.set(name, new THREE.Euler())
    }
  }

  private setBone(name: string, x: number, y: number, z: number) {
    const e = this.pose.get(name)
    if (e) e.set(x, y, z)
  }

  private resetPose() {
    for (const e of this.pose.values()) e.set(0, 0, 0)
    this.groupTarget.rx = 0
    this.groupTarget.ry = 0
    this.groupTarget.rz = 0
    this.groupTarget.y = 0
  }

  /** 把目标姿态阻尼插值到骨骼上 */
  private applyPose(dt: number) {
    const k = 1 - Math.exp(-dt * 14)
    for (const [name, target] of this.pose) {
      const node = this.bones.get(name)
      const cur = this.applied.get(name)
      if (!node || !cur) continue
      cur.x += (target.x - cur.x) * k
      cur.y += (target.y - cur.y) * k
      cur.z += (target.z - cur.z) * k
      node.rotation.set(cur.x, cur.y, cur.z)
    }
    const g = this.groupApplied
    g.rx += (this.groupTarget.rx - g.rx) * k
    g.ry += (this.groupTarget.ry - g.ry) * k
    g.rz += (this.groupTarget.rz - g.rz) * k
    g.y += (this.groupTarget.y - g.y) * k
    this.group.rotation.set(g.rx, g.ry, g.rz)
    this.group.position.y = g.y
  }

  private applyAction(name: ActionName, p: number) {
    const env = Math.sin(Math.min(p, 1) * Math.PI)
    const { left: L, right: R } = ARM_POSE
    const head = (dx: number, dy: number, dz: number) => {
      this.setBone(
        'head',
        dx + Math.sin(this.time * 0.7) * 0.02,
        dy + Math.sin(this.time * 0.5) * 0.02,
        dz,
      )
    }

    // 非 VRM 模型没有骨骼，只能整体动作
    if (!this.isVrm) {
      if (name === 'bow' || name === 'bow_deep') {
        this.groupTarget.rx = env * (name === 'bow_deep' ? 0.4 : 0.22)
      } else if (name === 'wave' || name === 'cheer') {
        this.groupTarget.y = env * 0.05
      } else if (name === 'dance') {
        this.groupTarget.rz = Math.sin(p * Math.PI * 4) * 0.06
      }
      return
    }

    switch (name) {
      case 'idle': {
        // 待机兜底：双臂自然垂在身侧（VRMA 待机动作就绪前用，避免露出 T-pose）
        const breathe = Math.sin(this.time * 1.4) * 0.02
        this.setBone('chest', breathe * 0.5, 0, 0)
        this.setBone('leftUpperArm', 0.05, 0, 1.3 + breathe)
        this.setBone('rightUpperArm', 0.05, 0, -1.3 - breathe)
        this.setBone('leftLowerArm', 0.12, 0, 0.18)
        this.setBone('rightLowerArm', 0.12, 0, -0.18)
        head(Math.sin(this.time * 0.7) * 0.02, Math.sin(this.time * 0.5) * 0.03, 0)
        break
      }
      case 'wave': {
        // 右臂抬到肩上方挥动，前臂伸直，摆幅收窄避免打到脸
        const a = Math.min(p * 2.2, 1)
        const swing = Math.sin(p * Math.PI * 9) * 0.18 * a
        this.setBone('rightUpperArm', 0.18, 0, -R.upperZ + 2.0 * a)
        this.setBone('rightLowerArm', 0.2, 0, -R.lowerZ + 0.65 * a + swing)
        head(-0.02 * a, 0.04 * a, -0.05 * a)
        break
      }
      case 'bow':
      case 'bow_deep': {
        // spine 负向才是前倾，正向会后仰；身体前倾时双手略向外，避免扎进裙子
        const amp = name === 'bow_deep' ? 0.55 : 0.3
        this.setBone('spine', -env * amp, 0, 0)
        this.setBone('leftUpperArm', L.upperX, 0, L.upperZ + 0.2 * env)
        this.setBone('rightUpperArm', R.upperX, 0, -R.upperZ - 0.2 * env)
        this.setBone('leftLowerArm', L.lowerX, 0, L.lowerZ - 0.28 * env)
        this.setBone('rightLowerArm', R.lowerX, 0, -R.lowerZ + 0.28 * env)
        head(-env * 0.18, 0, 0)
        break
      }
      case 'heart': {
        // 双手在胸前合拢比心：上臂略抬，前臂内收，肘部外张避免穿进胸口
        const k = env
        this.setBone('leftUpperArm', L.upperX, 0, L.upperZ - 0.3 * k)
        this.setBone('rightUpperArm', R.upperX, 0, -R.upperZ + 0.3 * k)
        this.setBone('leftLowerArm', L.lowerX - 0.18 * k, 0, L.lowerZ + 0.96 * k)
        this.setBone('rightLowerArm', R.lowerX - 0.18 * k, 0, -R.lowerZ - 0.96 * k)
        head(0.03, 0, Math.sin(p * Math.PI * 2) * 0.05)
        break
      }
      case 'dance': {
        // 左右手交替在体侧抬起，配合重心摆动，动作明显且不会扫进裙子
        const beat = Math.sin(p * Math.PI * 4)
        const upL = Math.max(0, beat)
        const upR = Math.max(0, -beat)
        // 未抬起的手臂完全保持基础姿势，避免前臂被带到裙子里
        this.setBone('leftUpperArm', 0.2 + (L.upperX - 0.2) * (1 - upL), 0, L.upperZ - 1.5 * upL)
        this.setBone('rightUpperArm', 0.2 + (R.upperX - 0.2) * (1 - upR), 0, -R.upperZ + 1.5 * upR)
        this.setBone('leftLowerArm', L.lowerX + (0.2 - L.lowerX) * upL, 0, L.lowerZ - 0.45 * upL)
        this.setBone('rightLowerArm', R.lowerX + (0.2 - R.lowerX) * upR, 0, -R.lowerZ + 0.45 * upR)
        this.groupTarget.rz = beat * 0.04
        this.groupTarget.ry = Math.sin(p * Math.PI * 2) * 0.1
        head(-0.02 * (upL + upR), Math.sin(p * Math.PI * 2) * 0.06, beat * 0.04)
        break
      }
      case 'nod':
        head(-Math.sin(p * Math.PI * 2) * 0.18, 0, 0)
        break
      case 'shake':
        head(0, Math.sin(p * Math.PI * 5) * 0.28, 0)
        break
      case 'cheer': {
        // 双手高举成 V 字，略抬头
        this.setBone('leftUpperArm', 0.1, 0, L.upperZ - 2.3 * env)
        this.setBone('rightUpperArm', 0.1, 0, -R.upperZ + 2.3 * env)
        this.setBone('leftLowerArm', 0.12, 0, L.lowerZ - 0.7 * env)
        this.setBone('rightLowerArm', 0.12, 0, -R.lowerZ + 0.7 * env)
        head(0.12 * env, 0, 0)
        break
      }
      case 'talk': {
        // 说话时右手在身前小幅比划，保持外展不贴身
        const g = (Math.sin(p * Math.PI * 3) * 0.5 + 0.5) * 0.6
        this.setBone('rightUpperArm', R.upperX + 0.1 * g, 0, -R.upperZ + 0.5 * g)
        this.setBone('rightLowerArm', R.lowerX + 0.2 * g, 0, -R.lowerZ + 0.12 * g)
        head(Math.sin(p * Math.PI * 7) * 0.02, Math.sin(p * Math.PI * 2.3) * 0.05, 0)
        break
      }
      default:
        break
    }
  }

  private applyFace(dt: number) {
    const k = Math.min(dt * 6, 1)
    const targets = {
      happy: this.emotion === 'happy' ? 1 : 0,
      sad: this.emotion === 'sad' ? 1 : 0,
      angry: this.emotion === 'angry' ? 1 : 0,
      surprised: this.emotion === 'surprised' ? 1 : 0,
      relaxed: this.emotion === 'relaxed' ? 1 : 0,
    }
    for (const key of Object.keys(targets) as (keyof typeof targets)[]) {
      this.emo[key] += (targets[key] - this.emo[key]) * k
    }

    // 眨眼
    if (this.blinkPhase > 0) {
      this.blinkPhase -= dt
      this.blinkValue = 1
    } else {
      this.blinkValue += (0 - this.blinkValue) * Math.min(dt * 14, 1)
      this.blinkTimer -= dt
      if (this.blinkTimer <= 0) {
        this.blinkPhase = 0.1
        this.blinkTimer = 2.2 + Math.random() * 3.4
      }
    }

    // 口型：音量决定张口幅度，元音配比随时间轻微轮换，接近真实说话
    this.mouthValue += (this.mouthTarget - this.mouthValue) * Math.min(dt * 26, 1)
    const open = this.mouthValue < 0.04 ? 0 : this.mouthValue
    const aa = open * (0.86 + 0.14 * Math.sin(this.time * 11.0))
    const ou = open * 0.22 * (0.5 + 0.5 * Math.sin(this.time * 7.3 + 1.1))
    const ih = open * 0.16 * (0.5 + 0.5 * Math.sin(this.time * 9.1 + 2.2))

    this.setExpr('happy', this.emo.happy)
    this.setExpr('sad', this.emo.sad)
    this.setExpr('angry', this.emo.angry)
    this.setExpr('surprised', this.emo.surprised)
    this.setExpr('relaxed', this.emo.relaxed)
    this.setExpr('blink', this.blinkValue)

    this.setExpr('aa', aa)
    this.setExpr('ou', ou)
    this.setExpr('ih', ih)
  }

  private setExpr(name: string, value: number) {
    const manager = this.vrm?.expressionManager
    if (!manager) return
    // 正常走 VRM1 预设名；个别老模型仍用 VRM0 的 A/I/U/E/O，做个兜底
    const key = manager.getExpression(name) ? name : VRM0_EXPR[name]
    if (!key || !manager.getExpression(key)) return
    manager.setValue(key, Math.max(0, Math.min(1, value)))
  }
}

/** 两个实现共用的最小接口，main.ts 只依赖它 */
export interface StageAvatar {
  setMouth(open: number): void
  setEmotion(e: Emotion): void
  playAction(name: ActionName): void
  update(dt: number): void
}
