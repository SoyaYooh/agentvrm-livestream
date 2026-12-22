import * as THREE from 'three'

export type Emotion = 'neutral' | 'happy' | 'surprised' | 'sad' | 'angry' | 'relaxed'
export type ActionName =
  | 'idle' | 'talk' | 'wave' | 'bow' | 'bow_deep'
  | 'heart' | 'dance' | 'nod' | 'shake' | 'cheer'

const SKIN = 0xffd9c0
const SKIN_SHADOW = 0xf5c3a6
const HAIR = 0x3a2f63
const HAIR_LIGHT = 0x554a8a
const CLOTH = 0x7c6cf5
const CLOTH_DARK = 0x5a4bd6
const EYE_DARK = 0x241b3d
const EYE_BLUE = 0x8fd6ff
const MOUTH = 0x9b2f4a
const BLUSH = 0xff8fb0

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

export const ACTION_DURATION: Record<ActionName, number> = {
  idle: 1e9,
  talk: 2.6,
  wave: 2.0,
  bow: 1.6,
  bow_deep: 2.4,
  heart: 2.4,
  dance: 4.2,
  nod: 1.3,
  shake: 1.4,
  cheer: 2.0,
}

export class Avatar {
  readonly group = new THREE.Group()

  private head = new THREE.Group()
  private body!: THREE.Mesh
  private leftShoulder = new THREE.Group()
  private rightShoulder = new THREE.Group()
  private eyeL = new THREE.Group()
  private eyeR = new THREE.Group()
  private browL!: THREE.Mesh
  private browR!: THREE.Mesh
  private mouth!: THREE.Mesh
  private blushL!: THREE.Mesh
  private blushR!: THREE.Mesh

  private time = 0
  private mouthTarget = 0
  private mouthValue = 0
  private blinkTimer = 2
  private blinkPhase = 0

  private emotion: Emotion = 'neutral'
  private emo = { happy: 0, sad: 0, angry: 0, surprised: 0, relaxed: 0 }

  private action: ActionName = 'idle'
  private actionTime = 0

  constructor(scene: THREE.Scene) {
    this.build()
    scene.add(this.group)
  }

  // ---------------- 建模 ----------------
  private build() {
    // 身体（连衣裙）
    const bodyGeo = new THREE.CylinderGeometry(0.34, 0.58, 1.12, 40, 1, true)
    this.body = new THREE.Mesh(
      bodyGeo,
      new THREE.MeshStandardMaterial({ color: CLOTH, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide }),
    )
    this.body.position.y = 0.93
    this.body.castShadow = true
    this.group.add(this.body)

    // 裙摆装饰
    const hem = new THREE.Mesh(
      new THREE.TorusGeometry(0.545, 0.035, 12, 48),
      new THREE.MeshStandardMaterial({ color: CLOTH_DARK, roughness: 0.7 }),
    )
    hem.rotation.x = Math.PI / 2
    hem.position.y = 0.38
    this.group.add(hem)

    // 领口
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.032, 12, 32),
      new THREE.MeshStandardMaterial({ color: 0xf2f0ff, roughness: 0.6 }),
    )
    collar.rotation.x = Math.PI / 2
    collar.position.y = 1.46
    this.group.add(collar)

    // 脖子
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.11, 0.2, 20),
      new THREE.MeshStandardMaterial({ color: SKIN_SHADOW, roughness: 0.85 }),
    )
    neck.position.y = 1.54
    this.group.add(neck)

    // 头部
    this.head.position.y = 1.98
    this.group.add(this.head)

    const headMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 48, 48),
      new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.82 }),
    )
    headMesh.scale.set(1, 1.06, 0.96)
    headMesh.castShadow = true
    this.head.add(headMesh)

    // 头发：后脑罩（只包到眼睛高度，露出脸）
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.445, 48, 48, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.55, side: THREE.DoubleSide }),
    )
    hairCap.position.y = 0.03
    hairCap.castShadow = true
    this.head.add(hairCap)

    // 额前发帘（一整片贴合头面）
    const bangs = new THREE.Mesh(
      new THREE.SphereGeometry(0.40, 40, 40),
      new THREE.MeshStandardMaterial({ color: HAIR_LIGHT, roughness: 0.5 }),
    )
    bangs.position.set(0, 0.29, 0.04)
    bangs.scale.set(1.03, 0.34, 0.96)
    bangs.castShadow = true
    this.head.add(bangs)

    // 双马尾
    for (const side of [-1, 1] as const) {
      const tail = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.085, 0.5, 8, 16),
        new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.5 }),
      )
      tail.position.set(side * 0.40, -0.08, -0.2)
      tail.rotation.z = side * 0.55
      tail.rotation.x = 0.2
      tail.castShadow = true
      this.head.add(tail)
    }

    // 眼睛
    this.buildEye(this.eyeL, -0.145)
    this.buildEye(this.eyeR, 0.145)

    // 眉毛
    const browMat = new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.6 })
    this.browL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.05), browMat)
    this.browL.position.set(-0.145, 0.10, 0.385)
    this.head.add(this.browL)
    this.browR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.05), browMat)
    this.browR.position.set(0.145, 0.10, 0.385)
    this.head.add(this.browR)

    // 嘴
    this.mouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 20, 20),
      new THREE.MeshStandardMaterial({ color: MOUTH, roughness: 0.5 }),
    )
    this.mouth.position.set(0, -0.19, 0.385)
    this.mouth.scale.set(1.35, 0.5, 0.45)
    this.head.add(this.mouth)

    // 腮红
    const blushMat = new THREE.MeshBasicMaterial({
      color: BLUSH, transparent: true, opacity: 0.28, depthWrite: false,
    })
    this.blushL = new THREE.Mesh(new THREE.CircleGeometry(0.072, 24), blushMat.clone())
    this.blushL.position.set(-0.248, -0.08, 0.325)
    this.blushL.rotation.y = -0.55
    this.head.add(this.blushL)
    this.blushR = new THREE.Mesh(new THREE.CircleGeometry(0.072, 24), blushMat.clone())
    this.blushR.position.set(0.248, -0.08, 0.325)
    this.blushR.rotation.y = 0.55
    this.head.add(this.blushR)

    // 手臂
    this.buildArm(this.leftShoulder, -1)
    this.buildArm(this.rightShoulder, 1)
  }

  private buildEye(group: THREE.Group, x: number) {
    group.position.set(x, -0.02, 0.365)
    group.scale.set(1, 1, 0.6)

    const white = new THREE.Mesh(
      new THREE.SphereGeometry(0.088, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }),
    )
    group.add(white)

    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 24, 24),
      new THREE.MeshStandardMaterial({ color: EYE_DARK, roughness: 0.3 }),
    )
    iris.position.z = 0.04
    group.add(iris)

    const irisInner = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 20, 20),
      new THREE.MeshStandardMaterial({
        color: EYE_BLUE, roughness: 0.2, emissive: EYE_BLUE, emissiveIntensity: 0.35,
      }),
    )
    irisInner.position.z = 0.065
    group.add(irisInner)

    const highlight = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    )
    highlight.position.set(0.022, 0.025, 0.09)
    group.add(highlight)

    this.head.add(group)
  }

  private buildArm(group: THREE.Group, side: -1 | 1) {
    group.position.set(side * 0.34, 1.47, 0.05)
    group.rotation.z = side * 0.14

    const arm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.078, 0.50, 8, 16),
      new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.84 }),
    )
    arm.position.y = -0.33
    arm.castShadow = true
    group.add(arm)

    // 袖子（圆润肩袖）
    const sleeve = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.115, 0.10, 8, 16),
      new THREE.MeshStandardMaterial({ color: CLOTH, roughness: 0.75 }),
    )
    sleeve.position.y = -0.09
    group.add(sleeve)

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 20, 20),
      new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.84 }),
    )
    hand.position.y = -0.62
    hand.castShadow = true
    group.add(hand)

    this.group.add(group)
  }

  // ---------------- 对外接口 ----------------
  setMouth(open: number) {
    this.mouthTarget = clamp(open, 0, 1)
  }

  setEmotion(e: Emotion) {
    this.emotion = e
  }

  playAction(name: ActionName) {
    const allowed = name in ACTION_DURATION ? name : 'talk'
    this.action = allowed as ActionName
    this.actionTime = 0
  }

  // ---------------- 每帧更新 ----------------
  update(dt: number) {
    this.time += dt
    this.actionTime += dt

    const duration = ACTION_DURATION[this.action]
    const progress = Math.min(this.actionTime / duration, 1)

    this.applyBasePose()
    this.applyAction(this.action, progress)
    this.applyExpression(dt)
    this.applyBlink(dt)
    this.applyMouth(dt)

    if (progress >= 1 && this.action !== 'idle') {
      this.action = 'idle'
      this.actionTime = 0
    }
  }

  private applyBasePose() {
    const t = this.time
    const breathe = Math.sin(t * 1.5) * 0.012

    this.group.position.y = breathe * 0.6
    this.group.rotation.set(0, 0, 0)
    this.body.scale.set(1 + breathe * 0.4, 1 + breathe, 1 + breathe * 0.4)

    this.head.rotation.set(
      Math.sin(t * 0.7) * 0.035,
      Math.sin(t * 0.5) * 0.075,
      Math.sin(t * 0.9) * 0.025,
    )

    const sway = Math.sin(t * 1.1) * 0.02
    this.leftShoulder.rotation.set(0.05, 0, -0.14 - sway)
    this.rightShoulder.rotation.set(0.05, 0, 0.14 + sway)
  }

  private applyAction(name: ActionName, p: number) {
    const env = Math.sin(Math.min(p, 1) * Math.PI) // 0→1→0 包络

    switch (name) {
      case 'wave': {
        const a = easeInOut(Math.min(p * 2.5, 1))
        this.rightShoulder.rotation.z = 0.14 + a * 2.1 + Math.sin(p * Math.PI * 5) * 0.28 * a
        this.rightShoulder.rotation.x = -0.3 * a
        this.head.rotation.z = -0.07 * a
        break
      }
      case 'bow':
      case 'bow_deep': {
        const amp = name === 'bow_deep' ? 0.62 : 0.32
        this.group.rotation.x = env * amp
        this.head.rotation.x += env * 0.1
        break
      }
      case 'heart': {
        const a = easeInOut(Math.min(p * 2.2, 1)) * (p < 0.85 ? 1 : (1 - p) / 0.15)
        this.rightShoulder.rotation.z = 0.14 - a * 0.5
        this.rightShoulder.rotation.x = -0.7 * a
        this.leftShoulder.rotation.z = -0.14 + a * 0.5
        this.leftShoulder.rotation.x = -0.7 * a
        this.head.rotation.z = Math.sin(p * Math.PI * 2) * 0.06 * a
        break
      }
      case 'dance': {
        const s = Math.sin(p * Math.PI * 4)
        this.group.rotation.z = s * 0.1
        this.group.rotation.y = Math.sin(p * Math.PI * 2) * 0.3
        this.leftShoulder.rotation.z = -0.14 - (s * 0.5 + 0.5) * 1.5
        this.rightShoulder.rotation.z = 0.14 + (0.5 - s * 0.5) * 1.5
        this.head.rotation.z = -s * 0.09
        break
      }
      case 'nod':
        this.head.rotation.x += Math.sin(p * Math.PI * 2) * 0.22
        break
      case 'shake':
        this.head.rotation.y += Math.sin(p * Math.PI * 5) * 0.3
        this.group.rotation.z = Math.sin(p * Math.PI * 5) * 0.025
        break
      case 'cheer':
        this.leftShoulder.rotation.z = -0.14 - env * 2.35
        this.rightShoulder.rotation.z = 0.14 + env * 2.35
        this.head.rotation.x -= env * 0.1
        break
      case 'talk': {
        this.head.rotation.x += Math.sin(p * Math.PI * 7) * 0.03
        this.head.rotation.y += Math.sin(p * Math.PI * 2.3) * 0.05
        const g = (Math.sin(p * Math.PI * 3) * 0.5 + 0.5) * 0.6
        this.rightShoulder.rotation.z = 0.14 + g
        this.rightShoulder.rotation.x = -0.22 - g * 0.35
        break
      }
      default:
        break
    }
  }

  private applyExpression(dt: number) {
    const target = {
      happy: this.emotion === 'happy' ? 1 : 0,
      sad: this.emotion === 'sad' ? 1 : 0,
      angry: this.emotion === 'angry' ? 1 : 0,
      surprised: this.emotion === 'surprised' ? 1 : 0,
      relaxed: this.emotion === 'relaxed' ? 1 : 0,
    }
    const k = Math.min(dt * 6, 1)
    for (const key of Object.keys(target) as (keyof typeof target)[]) {
      this.emo[key] += (target[key] - this.emo[key]) * k
    }

    const { happy, sad, angry, surprised } = this.emo

    const eyeScaleY = 1 - happy * 0.14 + surprised * 0.32 + sad * 0.06
    const blink = this.blinkScale()
    this.eyeL.scale.y = eyeScaleY * blink
    this.eyeR.scale.y = eyeScaleY * blink

    this.browL.rotation.z = 0.04 + sad * 0.34 - angry * 0.42 + happy * 0.12
    this.browR.rotation.z = -0.04 - sad * 0.34 + angry * 0.42 - happy * 0.12
    this.browL.position.y = 0.10 + surprised * 0.03 - sad * 0.015
    this.browR.position.y = 0.10 + surprised * 0.03 - sad * 0.015

    ;(this.blushL.material as THREE.MeshBasicMaterial).opacity = 0.22 + happy * 0.4
    ;(this.blushR.material as THREE.MeshBasicMaterial).opacity = 0.22 + happy * 0.4
  }

  private blinkScale(): number {
    if (this.blinkPhase > 0) return 0.06
    return 1
  }

  private applyBlink(dt: number) {
    if (this.blinkPhase > 0) {
      this.blinkPhase -= dt
    } else {
      this.blinkTimer -= dt
      if (this.blinkTimer <= 0) {
        this.blinkPhase = 0.11
        this.blinkTimer = 2.2 + Math.random() * 3.2
      }
    }
  }

  private applyMouth(dt: number) {
    this.mouthValue += (this.mouthTarget - this.mouthValue) * Math.min(dt * 22, 1)
    const { happy, surprised, sad } = this.emo

    this.mouth.scale.x = 1.35 * (1 + happy * 0.22 - surprised * 0.15)
    this.mouth.scale.y = (0.42 + this.mouthValue * 1.9) * (1 + happy * 0.3 + surprised * 0.3 - sad * 0.2)
    this.mouth.scale.z = 0.45
    this.mouth.position.y = -0.19 - this.mouthValue * 0.015
  }
}
