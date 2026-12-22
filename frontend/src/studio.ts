import * as THREE from 'three'

/**
 * 直播场景：全部程序化建模，不依赖外部资源，推流时帧率稳定。
 * 后端只保存场景元数据（template + tint），这里按 template 构建对应布景。
 * 自定义场景就是「换个模板 + 主色」，所以同一套模板可以被复用多份。
 */

export interface Stage {
  update(t: number): void
  dispose(): void
}

const METAL = 0x9a93a8

// 衣服配色：低饱和成衣色，深浅混排让衣架有层次
const CLOTH_COLORS = [
  0xe8ded1, 0xcdbba6, 0x93a8bd, 0xd9a8a4,
  0x7b8f78, 0x5a6b8c, 0xc09a6b, 0x8a7c99,
  0xb8a89a, 0x6b7f85, 0x9c6b6b, 0x4f5f6b,
]

// ---------------- 基础设施 ----------------

class StageBase implements Stage {
  readonly root = new THREE.Group()
  readonly glows: THREE.MeshStandardMaterial[] = []
  /** 模板自定义的逐帧动画（转球、灯光律动等） */
  onTick: ((t: number) => void) | null = null

  constructor(scene: THREE.Scene) {
    scene.add(this.root)
  }

  update(t: number) {
    // 灯带柔和呼吸，避免画面死板
    this.glows.forEach((m, i) => {
      m.emissiveIntensity = 1.35 + Math.sin(t * 0.8 + i * 1.7) * 0.35
    })
    this.onTick?.(t)
  }

  dispose() {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      mesh.geometry?.dispose()
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(material)) material.forEach((m) => m.dispose())
      else material?.dispose()
    })
    this.root.removeFromParent()
  }
}

function std(color: number, opts: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts })
}

function addFloor(s: StageBase, color: number, radius = 6) {
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    std(color, { roughness: 0.92, metalness: 0.05 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  s.root.add(floor)
}

/** 主播脚下的地毯，给站位一点层次 */
function addRug(s: StageBase, color: number) {
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.65, 48), std(color, { roughness: 0.98 }))
  rug.rotation.x = -Math.PI / 2
  rug.position.y = 0.004
  rug.receiveShadow = true
  s.root.add(rug)
}

function addBackWall(s: StageBase, color: number, w = 14, h = 6, z = -3.2) {
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std(color, { roughness: 0.95 }))
  wall.position.set(0, h / 2, z)
  wall.receiveShadow = true
  s.root.add(wall)
}

/** 发光灯带，统一纳入呼吸动画 */
function addGlowBar(
  s: StageBase,
  color: THREE.ColorRepresentation,
  w: number,
  h: number,
  x: number,
  y: number,
  z = -3.12,
) {
  const m = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.2,
    roughness: 0.5,
  })
  const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), m)
  bar.position.set(x, y, z)
  s.root.add(bar)
  s.glows.push(m)
}

/** 两点之间的圆柱，用来搭车架、栏杆这类线条结构 */
function tube(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), material)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  mesh.castShadow = true
  return mesh
}

// ---------------- 时尚服装 ----------------

function buildRack(parent: THREE.Group, x: number, z: number, rotY: number) {
  const rack = new THREE.Group()
  rack.position.set(x, 0, z)
  rack.rotation.y = rotY

  const metalMat = std(METAL, { roughness: 0.32, metalness: 0.85 })

  // 底座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.035, 32), metalMat)
  base.position.y = 0.02
  base.castShadow = true
  rack.add(base)

  // 立柱
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 1.72, 16), metalMat)
  pole.position.y = 0.88
  pole.castShadow = true
  rack.add(pole)

  // 顶部横杆
  const barLength = 1.02
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, barLength, 14), metalMat)
  bar.rotation.z = Math.PI / 2
  bar.position.y = 1.74
  bar.castShadow = true
  rack.add(bar)

  // 横杆两端的小球封头
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), metalMat)
    cap.position.set(side * barLength * 0.5, 1.74, 0)
    rack.add(cap)
  }

  // 挂衣服
  const count = 7
  const span = barLength - 0.16
  for (let i = 0; i < count; i++) {
    const px = -span / 2 + (span * i) / (count - 1)
    const color = CLOTH_COLORS[(i + Math.round(Math.abs(x) * 4)) % CLOTH_COLORS.length]
    rack.add(buildGarment(color, px, i))
  }

  // 横杆两端的挂钩
  const hookMat = std(0xb9b2c4, { roughness: 0.35, metalness: 0.8 })
  for (const side of [-1, 1]) {
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 16), hookMat)
    hook.rotation.y = Math.PI / 2
    hook.position.set(side * (barLength / 2 - 0.04), 1.74, 0)
    rack.add(hook)
  }

  parent.add(rack)
}

/** 一件衣服：挂钩 + 肩线 + 衣身，长度随索引变化 */
function buildGarment(color: number, x: number, seed: number): THREE.Group {
  const g = new THREE.Group()
  g.position.x = x

  const mat = std(color, { roughness: 0.86, metalness: 0.02, flatShading: true })

  // 挂钩
  const hook = new THREE.Mesh(
    new THREE.TorusGeometry(0.026, 0.0045, 6, 14, Math.PI * 1.4),
    std(0xa8a2b4, { roughness: 0.4, metalness: 0.75 }),
  )
  hook.rotation.y = Math.PI / 2
  hook.position.y = 1.735
  g.add(hook)

  // 肩线
  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.038, 0.075), mat)
  shoulder.position.y = 1.658
  shoulder.castShadow = true
  g.add(shoulder)

  // 短袖：两侧各一小段，让轮廓更像成衣而不是帘子
  for (const side of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.054, 0.11, 8), mat)
    sleeve.rotation.z = Math.PI / 2
    sleeve.position.set(side * 0.135, 1.605, 0)
    sleeve.scale.z = 0.8
    sleeve.castShadow = true
    g.add(sleeve)
  }

  // 衣身：上窄下宽，长度在 0.5–0.86 之间变化，模拟长裙与短上衣
  const len = 0.5 + (seed % 4) * 0.11
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.152, len, 8, 1, false), mat)
  body.position.y = 1.635 - len / 2
  body.scale.z = 0.55 // 压扁成衣服的厚度
  body.castShadow = true
  g.add(body)

  // 衣身正面加一道浅色门襟，增加成衣感
  const placket = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, len * 0.78, 0.01),
    std(new THREE.Color(color).offsetHSL(0, -0.08, 0.07).getHex(), { roughness: 0.85 }),
  )
  placket.position.set(0, 1.635 - len / 2, 0.086)
  g.add(placket)

  return g
}

function buildFashion(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x2a2030)
  addRug(s, 0x3a2c3e)
  addBackWall(s, 0x241a2c)

  // 竖向木饰条，制造纵深
  const slatMat = std(0x2c2033, { roughness: 0.95 })
  const slatGeo = new THREE.BoxGeometry(0.06, 4.6, 0.045)
  for (let i = -4; i <= 4; i++) {
    const slat = new THREE.Mesh(slatGeo, slatMat)
    slat.position.set(i * 0.86, 2.4, -3.14)
    s.root.add(slat)
  }

  // 灯带：主色往暖色偏一点，避免自定义浅色主色时惨白
  const accent = tint.clone().lerp(new THREE.Color(0xffb87a), 0.45)
  addGlowBar(s, accent, 7.2, 0.04, 0, 4.05)
  addGlowBar(s, accent, 0.03, 3.2, -2.05, 2.2)
  addGlowBar(s, accent, 0.03, 3.2, 2.05, 2.2)

  // 顶部洗墙光，把墙面从背景里拉出来
  const wash = new THREE.SpotLight(0xffcfa8, 12, 12, Math.PI / 5, 0.7, 1.4)
  wash.position.set(0, 4.4, -0.6)
  wash.target.position.set(0, 1.2, -3.2)
  s.root.add(wash, wash.target)

  // 墙面中段的暖光晕，避免背景死黑
  const glow = new THREE.PointLight(0xffa86b, 5.5, 7, 2)
  glow.position.set(0, 2.5, -2.7)
  s.root.add(glow)

  buildRack(s.root, -1.4, -1.95, 0.14)
  buildRack(s.root, 1.4, -1.95, -0.14)

  return s
}

// ---------------- 温馨卧室 ----------------

function buildBed(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(-1.75, 0, -1.78)

  const wood = std(0x6b4a3a, { roughness: 0.85 })
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 0.07), wood)
  head.position.set(0, 0.42, -0.44)
  g.add(head)

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.3, 0.86), wood)
  frame.position.y = 0.16
  g.add(frame)

  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.16, 0.8), std(0xe9e0d6, { roughness: 0.95 }))
  mattress.position.y = 0.39
  g.add(mattress)

  const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 0.62), std(0xd98f7a, { roughness: 0.95 }))
  duvet.position.set(0, 0.47, 0.06)
  g.add(duvet)

  for (const side of [-1, 1]) {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.26), std(0xf3ece2, { roughness: 0.95 }))
    pillow.position.set(side * 0.4, 0.5, -0.28)
    pillow.rotation.z = side * 0.02
    g.add(pillow)
  }

  parent.add(g)
}

function buildStove(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(1.7, 0, -1.9)

  const iron = std(0x2a2622, { roughness: 0.6, metalness: 0.4 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.34), iron)
  body.position.y = 0.28
  g.add(body)

  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), new THREE.MeshBasicMaterial({ color: 0x3a1a08 }))
  mouth.position.set(0, 0.3, 0.175)
  g.add(mouth)

  const flames: THREE.Mesh[] = []
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffb04a,
      emissive: 0xff7a1a,
      emissiveIntensity: 1.7,
      transparent: true,
      opacity: 0.9,
    })
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.05 + i * 0.012, 0.16 + i * 0.03, 8), m)
    flame.position.set((i - 1) * 0.07, 0.3, 0.2)
    g.add(flame)
    flames.push(flame)
  }

  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10), iron)
  pipe.position.set(0, 0.8, -0.04)
  g.add(pipe)

  const light = new THREE.PointLight(0xff9140, 4, 5, 2)
  light.position.set(0, 0.4, 0.4)
  g.add(light)

  parent.add(g)
  return { flames, light }
}

function buildFigureShelf(parent: THREE.Group) {
  const g = new THREE.Group()
  g.position.set(2.35, 0, -2.62)

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.55, 0.28), std(0x5a3f33, { roughness: 0.9 }))
  body.position.y = 0.78
  g.add(body)

  for (let i = 0; i < 3; i++) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.24), std(0x8a6a55, { roughness: 0.85 }))
    shelf.position.set(0, 0.42 + i * 0.45, 0.02)
    g.add(shelf)
  }

  // 手办：小身体 + 大头
  const colors = [0x7fb2e5, 0xe58fa3, 0xe5c97f, 0x8fd9a8, 0xb59de8, 0xe5a06f]
  colors.forEach((c, i) => {
    const x = -0.18 + (i % 2) * 0.36
    const y = 0.5 + Math.floor(i / 2) * 0.45
    const figure = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.075, 4, 8), std(c, { roughness: 0.6 }))
    figure.position.set(x, y, 0.02)
    g.add(figure)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), std(0xf2d6c4, { roughness: 0.8 }))
    head.position.set(x, y + 0.085, 0.02)
    g.add(head)
  })

  const glow = new THREE.PointLight(0xffc98a, 1.4, 1.6, 2)
  glow.position.set(0, 1.0, 0.34)
  g.add(glow)

  parent.add(g)
}

function buildStringLights(parent: THREE.Group) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffd9a0,
    emissive: 0xffc370,
    emissiveIntensity: 1.6,
  })
  for (let i = 0; i < 9; i++) {
    const t = i / 8
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), mat)
    bulb.position.set(-1.2 + t * 3.6, 3.05 - Math.sin(t * Math.PI) * 0.22, -3.0)
    parent.add(bulb)
  }
}

function buildBedroom(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x33262a)
  addRug(s, 0x513a3d)
  addBackWall(s, 0x3d2c30)

  buildBed(s.root)
  const stove = buildStove(s.root)
  buildFigureShelf(s.root)
  buildStringLights(s.root)

  addGlowBar(s, tint, 5.6, 0.04, 0, 3.5, -3.12)

  // 床头小夜灯
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffb860, emissiveIntensity: 1.5 }),
  )
  lamp.position.set(-2.45, 0.86, -2.15)
  s.root.add(lamp)

  const key = new THREE.SpotLight(0xffd9b0, 14, 12, Math.PI / 5, 0.75, 1.4)
  key.position.set(0, 4.2, 1.0)
  key.target.position.set(0, 1.0, -1.6)
  s.root.add(key, key.target)

  const warm = new THREE.PointLight(0xffb877, 3.2, 8, 2)
  warm.position.set(0, 2.2, -2.4)
  s.root.add(warm)

  // 炉火跳动
  s.onTick = (t) => {
    stove.flames.forEach((flame, i) => {
      const k = 0.85 + 0.18 * Math.sin(t * 7 + i * 1.7)
      flame.scale.set(1, k, 1)
      flame.position.z = 0.2 + Math.sin(t * 5 + i) * 0.005
    })
    stove.light.intensity = 3.4 + Math.sin(t * 6.5) * 0.7 + Math.sin(t * 11) * 0.3
  }

  return s
}

// ---------------- 美妆台 ----------------

function buildBeauty(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x2b2226)
  addRug(s, 0x3d2b34)
  addBackWall(s, 0x3a2830)

  // 梳妆台
  const wood = std(0x6a4a52, { roughness: 0.7 })
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.06, 0.5),
    std(0xd9c2c8, { roughness: 0.4, metalness: 0.3 }),
  )
  top.position.set(-1.6, 0.75, -2.35)
  s.root.add(top)
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), wood)
    leg.position.set(-1.6 + side * 0.58, 0.36, -2.35)
    s.root.add(leg)
  }

  // 环形补光镜
  const ringMat = new THREE.MeshStandardMaterial({
    color: tint,
    emissive: tint,
    emissiveIntensity: 1.6,
    roughness: 0.4,
  })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 12, 64), ringMat)
  ring.position.set(-1.6, 1.85, -2.85)
  s.root.add(ring)
  s.glows.push(ringMat)

  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 48),
    std(0xb9c9d6, { metalness: 0.35, roughness: 0.12, emissive: 0x2a3038, emissiveIntensity: 0.6 }),
  )
  glass.position.set(-1.6, 1.85, -2.86)
  s.root.add(glass)

  // 口红排
  const lipColors = [0xd2354a, 0xc4486a, 0xe2695f, 0xb03a5b, 0xe07f8a]
  lipColors.forEach((c, i) => {
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.07, 10),
      std(0x2a2a30, { metalness: 0.6, roughness: 0.3 }),
    )
    tube.position.set(-1.95 + i * 0.09, 0.815, -2.26)
    s.root.add(tube)
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.03, 10), std(c, { roughness: 0.5 }))
    lip.position.set(-1.95 + i * 0.09, 0.864, -2.26)
    s.root.add(lip)
  })

  // 香水瓶
  const perfumeA = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.16, 0.07),
    std(0xd6a0b8, { roughness: 0.25, metalness: 0.2 }),
  )
  perfumeA.position.set(-1.36, 0.87, -2.4)
  s.root.add(perfumeA)
  const capA = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.05, 12),
    std(0xc9b06a, { metalness: 0.8, roughness: 0.3 }),
  )
  capA.position.set(-1.36, 0.975, -2.4)
  s.root.add(capA)

  const perfumeB = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.14, 16),
    std(0xe8dcc0, { roughness: 0.2 }),
  )
  perfumeB.position.set(-1.2, 0.86, -2.45)
  s.root.add(perfumeB)

  // 小瓶花
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.07, 0.16, 16),
    std(0xc9d6db, { roughness: 0.2 }),
  )
  vase.position.set(-2.1, 0.86, -2.4)
  s.root.add(vase)
  for (let i = 0; i < 4; i++) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6), std(0x5d7a4a))
    stem.position.set(-2.1 + (i - 1.5) * 0.025, 1.0, -2.4)
    stem.rotation.z = (i - 1.5) * 0.12
    s.root.add(stem)
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), std(0xf3a6c0, { roughness: 0.8 }))
    bloom.position.set(-2.1 + (i - 1.5) * 0.055, 1.09, -2.4)
    s.root.add(bloom)
  }

  // 右侧产品展台
  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.28, 0.8, 28),
    std(0x3a2c34, { roughness: 0.6, metalness: 0.3 }),
  )
  ped.position.set(1.7, 0.4, -1.8)
  s.root.add(ped)

  const product = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.12), std(tint.getHex(), { roughness: 0.35 }))
  product.position.set(1.7, 0.95, -1.8)
  product.rotation.y = 0.3
  s.root.add(product)

  const band = new THREE.Mesh(
    new THREE.BoxGeometry(0.222, 0.05, 0.122),
    std(0xc9b06a, { metalness: 0.7, roughness: 0.35 }),
  )
  band.position.set(1.7, 0.95, -1.8)
  band.rotation.y = 0.3
  s.root.add(band)

  const key = new THREE.SpotLight(0xffe6f0, 15, 13, Math.PI / 5, 0.7, 1.4)
  key.position.set(0, 4.3, 0.9)
  key.target.position.set(0, 1.1, -1.8)
  s.root.add(key, key.target)

  const glowA = new THREE.PointLight(tint.getHex(), 3.4, 7, 2)
  glowA.position.set(-1.6, 1.85, -2.3)
  s.root.add(glowA)

  const warm = new THREE.PointLight(0xffd2b0, 2.4, 8, 2)
  warm.position.set(0.6, 1.6, -2.4)
  s.root.add(warm)

  addGlowBar(s, tint, 4.6, 0.03, 0, 3.4, -3.1)

  return s
}

// ---------------- 电竞房 ----------------

function buildGaming(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x191922)
  addRug(s, 0x24243a)
  addBackWall(s, 0x111119)

  // 左侧电竞桌
  const desk = new THREE.Group()
  desk.position.set(-1.85, 0, -1.6)

  const top = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.05, 0.7),
    std(0x2a2a38, { roughness: 0.6, metalness: 0.2 }),
  )
  top.position.y = 0.74
  desk.add(top)

  for (const sx of [-0.65, 0.65]) {
    for (const sz of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.72, 0.04),
        std(0x1c1c26, { metalness: 0.6, roughness: 0.4 }),
      )
      leg.position.set(sx, 0.36, sz)
      desk.add(leg)
    }
  }

  // 双屏
  for (const sx of [-0.34, 0.3]) {
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.02), std(0x14141c))
    screen.position.set(sx, 0.98, -0.12)
    screen.rotation.y = sx > 0 ? -0.14 : 0.14
    desk.add(screen)

    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x0a1018, emissive: tint, emissiveIntensity: 0.6 }),
    )
    panel.position.set(sx, 0.98, -0.108)
    panel.rotation.y = screen.rotation.y
    desk.add(panel)
  }

  // 键盘
  const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.12), std(0x1c1c26))
  keyboard.position.set(0, 0.77, 0.12)
  desk.add(keyboard)

  s.root.add(desk)

  // 右侧主机
  const tower = new THREE.Group()
  tower.position.set(2.15, 0, -1.85)

  const caseMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.8, 0.36),
    std(0x1a1a22, { metalness: 0.5, roughness: 0.4 }),
  )
  caseMesh.position.y = 0.4
  tower.add(caseMesh)

  const panelMat = new THREE.MeshStandardMaterial({ color: 0x151520, emissive: tint, emissiveIntensity: 0.9 })
  const side = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.72), panelMat)
  side.position.set(-0.176, 0.4, 0)
  side.rotation.y = -Math.PI / 2
  tower.add(side)
  s.glows.push(panelMat)

  for (let i = 0; i < 3; i++) {
    const fanMat = new THREE.MeshStandardMaterial({ color: 0x0f0f16, emissive: 0x6ee7ff, emissiveIntensity: 1.2 })
    const fan = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 24), fanMat)
    fan.rotation.y = -Math.PI / 2
    fan.position.set(-0.18, 0.22 + i * 0.22, 0)
    tower.add(fan)
    s.glows.push(fanMat)
  }

  s.root.add(tower)

  // 墙面六边形灯板
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0f1420,
      emissive: i % 2 ? 0x6ee7ff : tint,
      emissiveIntensity: 0.9,
    })
    const hex = new THREE.Mesh(new THREE.CircleGeometry(0.26, 6), mat)
    hex.position.set(-0.9 + i * 0.56, 2.6 + (i % 2) * 0.1, -3.08)
    s.root.add(hex)
    s.glows.push(mat)
  }

  addGlowBar(s, tint, 5.2, 0.035, 0, 3.6, -3.12)

  const key = new THREE.SpotLight(0xcfd8ff, 16, 14, Math.PI / 5, 0.6, 1.2)
  key.position.set(0, 4.4, 0.8)
  key.target.position.set(0, 1.0, -1.4)
  s.root.add(key, key.target)

  const rim = new THREE.PointLight(tint.getHex(), 4.5, 9, 2)
  rim.position.set(1.4, 1.8, -2.0)
  s.root.add(rim)

  return s
}

// ---------------- KTV ----------------

function buildSofa(x: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY

  const fabric = std(0x5a2340, { roughness: 0.95 })
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.62), fabric)
  seat.position.y = 0.36
  seat.castShadow = true
  g.add(seat)

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 0.18), fabric)
  back.position.set(0, 0.66, -0.24)
  g.add(back)

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.62), fabric)
    arm.position.set(side * 0.72, 0.42, 0)
    g.add(arm)
  }

  // 两只抱枕
  const pillows = [0xd8c2a8, 0x7fa8c9]
  pillows.forEach((c, i) => {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.12), std(c, { roughness: 0.95 }))
    pillow.position.set(-0.4 + i * 0.5, 0.62, -0.02)
    pillow.rotation.z = 0.16 - i * 0.3
    g.add(pillow)
  })

  return g
}

function buildKtv(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x150f1d)
  addRug(s, 0x241528)
  addBackWall(s, 0x0f0a17)

  const cyan = new THREE.Color(0x6ee7ff)

  // 墙面霓虹圆环
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshStandardMaterial({
      color: tint,
      emissive: tint,
      emissiveIntensity: 1.5,
      roughness: 0.4,
    })
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42 + i * 0.17, 0.016, 10, 60), m)
    ring.position.set(-1.7, 2.2, -3.0)
    s.root.add(ring)
    s.glows.push(m)
  }

  // 右侧霓虹竖管
  for (let i = 0; i < 4; i++) {
    addGlowBar(s, cyan, 0.035, 1.6 + (i % 2) * 0.7, 1.75 + i * 0.22, 2.0, -3.02)
  }

  // 卡座沙发
  s.root.add(buildSofa(1.95, -1.6, -0.6))

  // 麦克风支架
  const standMat = std(0x2b2b33, { metalness: 0.8, roughness: 0.35 })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.1, 10), standMat)
  pole.position.set(-2.1, 0.55, -0.6)
  s.root.add(pole)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.03, 20), standMat)
  base.position.set(-2.1, 0.02, -0.6)
  s.root.add(base)
  const mic = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.1, 6, 12), std(0x1c1c22, { metalness: 0.6, roughness: 0.4 }))
  mic.position.set(-2.1, 1.15, -0.6)
  mic.rotation.z = 0.3
  s.root.add(mic)

  // 迪斯科球
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 24, 16),
    std(0xe8e8f0, { metalness: 1, roughness: 0.12 }),
  )
  ball.position.set(0, 3.1, -2.4)
  s.root.add(ball)

  // 霓虹氛围灯
  const neonA = new THREE.PointLight(tint.getHex(), 6, 9, 2)
  neonA.position.set(-1.9, 2.1, -1.4)
  s.root.add(neonA)

  const neonB = new THREE.PointLight(0x6ee7ff, 4, 9, 2)
  neonB.position.set(2.0, 1.7, -1.2)
  s.root.add(neonB)

  const spot = new THREE.SpotLight(0xfff0f6, 8, 12, Math.PI / 6, 0.8, 1.6)
  spot.position.set(0, 4.4, 1.2)
  spot.target.position.set(0, 1.2, 0)
  s.root.add(spot, spot.target)

  s.onTick = (t) => {
    ball.rotation.y = t * 0.5
    neonA.intensity = 4.5 + Math.sin(t * 1.6) * 1.6
    neonB.intensity = 4.0 + Math.sin(t * 1.1 + 1.2) * 1.2
  }

  return s
}

// ---------------- 电子产品 ----------------

function buildLaptop(x: number, y: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = rotY

  const shell = std(0x9aa7b4, { metalness: 0.75, roughness: 0.3 })
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.28), shell)
  base.position.y = 0.01
  g.add(base)

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.27, 0.012), shell)
  screen.position.set(0, 0.14, -0.135)
  screen.rotation.x = -0.24
  g.add(screen)

  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.23),
    new THREE.MeshStandardMaterial({ color: 0x0a1218, emissive: 0x2f6f8a, emissiveIntensity: 1.1 }),
  )
  display.position.set(0, 0.142, -0.126)
  display.rotation.x = -0.24
  g.add(display)

  return g
}

function buildPhone(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.26, 0.012),
    std(0x2a323c, { metalness: 0.8, roughness: 0.25 }),
  )
  body.rotation.x = -0.12
  g.add(body)

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.11, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x0a1218, emissive: 0x4fd1c5, emissiveIntensity: 1.0 }),
  )
  screen.position.set(0, 0, 0.0075)
  screen.rotation.x = -0.12
  g.add(screen)

  return g
}

function buildElectronics(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x151b22)
  addRug(s, 0x1d2731)
  addBackWall(s, 0x0c141b)

  // 屏幕墙 3×2
  const cols = 3
  const rows = 2
  const sw = 1.5
  const sh = 0.82
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x0a1016,
        emissive: tint,
        emissiveIntensity: 0.5,
        roughness: 0.25,
        metalness: 0.2,
      })
      const screen = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.06), m)
      screen.position.set((c - 1) * (sw + 0.12), 2.55 - r * (sh + 0.14), -3.1)
      s.root.add(screen)
    }
  }

  // 屏幕墙上下光带
  addGlowBar(s, tint, 5.2, 0.03, 0, 3.17, -3.05)
  addGlowBar(s, tint, 5.2, 0.03, 0, 1.8, -3.05)

  // 两侧展台 + 发光台面圈
  for (const side of [-1, 1]) {
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.9, 28),
      std(0x232c36, { roughness: 0.6, metalness: 0.35 }),
    )
    ped.position.set(side * 1.6, 0.45, -1.5)
    ped.castShadow = true
    s.root.add(ped)

    const haloMat = new THREE.MeshStandardMaterial({
      color: tint,
      emissive: tint,
      emissiveIntensity: 1.6,
      roughness: 0.5,
    })
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.008, 8, 40), haloMat)
    halo.rotation.x = Math.PI / 2
    halo.position.set(side * 1.6, 0.9, -1.5)
    s.root.add(halo)
    s.glows.push(haloMat)
  }

  // 展品：笔记本 / 手机
  s.root.add(buildLaptop(-1.6, 0.9, -1.5, 0.15))
  s.root.add(buildPhone(1.6, 0.93, -1.5))

  // 冷蓝主光 + 背景轮廓光
  const key = new THREE.SpotLight(0xdff6ff, 20, 14, Math.PI / 5, 0.6, 1.2)
  key.position.set(0, 4.6, 1.0)
  key.target.position.set(0, 1.0, -1.4)
  s.root.add(key, key.target)

  const rim = new THREE.PointLight(tint.getHex(), 5, 8, 2)
  rim.position.set(0, 2.4, -2.6)
  s.root.add(rim)

  return s
}

// ---------------- 户外 ----------------

function buildTree(x: number, z: number, scale: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 10), std(0x6b4a2f))
  trunk.position.y = 0.45
  trunk.castShadow = true
  g.add(trunk)

  const leafMat = std(0x4e7c3d, { roughness: 1, flatShading: true })
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.72 - i * 0.16, 0.72, 8), leafMat)
    cone.position.y = 1.05 + i * 0.36
    cone.castShadow = true
    g.add(cone)
  }

  return g
}

function buildOutdoor(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)

  // 草地
  addFloor(s, 0x5b7f42, 9)
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(2.2, 48), std(0x6e9150, { roughness: 1 }))
  lawn.rotation.x = -Math.PI / 2
  lawn.position.y = 0.004
  lawn.receiveShadow = true
  s.root.add(lawn)

  // 天空幕布
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), new THREE.MeshBasicMaterial({ color: 0x8ec3ea }))
  sky.position.set(0, 5, -8)
  s.root.add(sky)

  // 远山
  const hills: [number, number, number][] = [
    [-5.2, -7.4, 1],
    [4.8, -7.8, 1.25],
  ]
  for (const [hx, hz, sc] of hills) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 12), std(0x6f9a6a, { roughness: 1 }))
    hill.scale.set(2.4, 0.9, 1)
    hill.position.set(hx, 0.3, hz)
    s.root.add(hill)
  }

  // 帐篷
  const tent = new THREE.Group()
  tent.position.set(-2.0, 0, -1.35)
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.25, 4, 1, false), std(0xd97b45, { roughness: 0.95 }))
  cone.position.y = 0.625
  cone.rotation.y = Math.PI / 4
  cone.castShadow = true
  tent.add(cone)

  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.55), std(0x8c4a25))
  door.position.set(0, 0.28, 0.815)
  tent.add(door)

  // 帐篷顶的小旗，用场景主色，方便区分自定义场景
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), std(tint.getHex(), { side: THREE.DoubleSide }))
  flag.position.set(0.12, 1.28, 0)
  tent.add(flag)

  s.root.add(tent)

  // 木栅栏
  const woodMat = std(0x8a6a44, { roughness: 0.9 })
  for (let i = 0; i < 7; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.9, 0.05), woodMat)
    post.position.set(1.5 + i * 0.17, 0.45, -1.7 - i * 0.045)
    post.castShadow = true
    s.root.add(post)
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.04), woodMat)
  rail.position.set(2.0, 0.72, -1.83)
  rail.rotation.y = 0.26
  s.root.add(rail)

  // 两棵树
  s.root.add(buildTree(2.7, -2.9, 1))
  s.root.add(buildTree(-2.9, -3.1, 0.8))

  // 阳光
  const sun = new THREE.DirectionalLight(0xfff2cf, 1.6)
  sun.position.set(2.5, 5, 3)
  s.root.add(sun)

  return s
}

// ---------------- 音乐现场 ----------------

function buildMusic(scene: THREE.Scene, tint: THREE.Color): Stage {
  const s = new StageBase(scene)
  addFloor(s, 0x100d1c)
  addBackWall(s, 0x0c0915)
  addRug(s, 0x271329)

  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(2.05, 2.18, 0.16, 64),
    std(0x211a30, { metalness: 0.35, roughness: 0.5 }),
  )
  platform.position.y = 0.08
  platform.receiveShadow = true
  s.root.add(platform)

  // 背景均衡器：柱高随时间交错律动，点歌时无需额外贴图也有演出感
  const bars: THREE.Mesh[] = []
  for (let i = 0; i < 19; i++) {
    const color = i % 2 ? tint : new THREE.Color(0x6ee7ff)
    const material = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1.8, roughness: 0.35,
    })
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1, 0.08), material)
    bar.position.set(-2.25 + i * 0.25, 0.6, -2.92)
    s.root.add(bar)
    bars.push(bar)
    s.glows.push(material)
  }

  // 两侧音箱与灯阵
  for (const side of [-1, 1]) {
    const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.15, 0.38), std(0x17151f, { metalness: 0.25 }))
    speaker.position.set(side * 2.45, 0.65, -1.9)
    speaker.castShadow = true
    s.root.add(speaker)
    for (const y of [0.38, 0.86]) {
      const cone = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), std(0x302b3d, { metalness: 0.6 }))
      cone.position.set(side * 2.45, y, -1.7)
      s.root.add(cone)
    }
    for (let i = 0; i < 3; i++) {
      addGlowBar(s, i % 2 ? tint : new THREE.Color(0x6ee7ff), 0.025, 1.8,
        side * (1.8 + i * 0.22), 2.05, -2.96)
    }
  }

  const truss = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.07, 0.08), std(0x454052, { metalness: 0.8 }))
  truss.position.set(0, 3.55, -2.6)
  s.root.add(truss)
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 24, 16),
    std(0xf1eafd, { metalness: 1, roughness: 0.1 }),
  )
  ball.position.set(0, 3.15, -2.2)
  s.root.add(ball)

  const pinkLight = new THREE.PointLight(tint.getHex(), 7, 10, 1.8)
  pinkLight.position.set(-2.1, 2.3, -0.8)
  const cyanLight = new THREE.PointLight(0x6ee7ff, 6, 10, 1.8)
  cyanLight.position.set(2.1, 2.1, -0.9)
  const spot = new THREE.SpotLight(0xfff4fb, 10, 12, Math.PI / 5, 0.75, 1.4)
  spot.position.set(0, 4.2, 1.5)
  spot.target.position.set(0, 1.1, 0)
  s.root.add(pinkLight, cyanLight, spot, spot.target)

  s.onTick = (t) => {
    bars.forEach((bar, i) => {
      const height = 0.3 + Math.abs(Math.sin(t * (2.2 + (i % 4) * 0.25) + i * 0.72)) * 1.55
      bar.scale.y = height
      bar.position.y = 0.16 + height / 2
    })
    ball.rotation.y = t * 0.8
    pinkLight.intensity = 6 + Math.sin(t * 2.1) * 2
    cyanLight.intensity = 5 + Math.sin(t * 1.7 + 1.2) * 1.8
  }
  return s
}

// ---------------- 圣诞场景 ----------------

interface Pet {
  mesh: THREE.Group
  vx: number
  vz: number
  targetX: number
  targetZ: number
  state: 'walk' | 'idle' | 'interact'
  stateTime: number
}

function buildChristmasTree(parent: THREE.Group, x: number, z: number) {
  const tree = new THREE.Group()
  tree.position.set(x, 0, z)

  // 树干
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.2, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a2511 })
  )
  trunk.position.y = 0.25
  tree.add(trunk)

  // 树冠（三层）
  const layers = [
    { radius: 0.8, height: 0.8, y: 0.9 },
    { radius: 0.6, height: 0.7, y: 1.5 },
    { radius: 0.4, height: 0.6, y: 2.0 },
  ]
  for (const layer of layers) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(layer.radius, layer.height, 12),
      new THREE.MeshStandardMaterial({ color: 0x1a5c1a })
    )
    cone.position.y = layer.y
    tree.add(cone)
  }

  // 树顶星星
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.15, 0),
    new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0xffd700, emissiveIntensity: 0.5 })
  )
  star.position.y = 2.5
  tree.add(star)

  // 彩灯装饰
  const lightColors = [0xff0000, 0x00ff00, 0xffff00, 0x0088ff, 0xff00ff]
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2
    const radius = 0.5 + Math.random() * 0.3
    const y = 0.8 + Math.random() * 1.5
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshStandardMaterial({
        color: lightColors[i % lightColors.length],
        emissive: lightColors[i % lightColors.length],
        emissiveIntensity: 0.8,
      })
    )
    light.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
    tree.add(light)
  }

  parent.add(tree)
  return tree
}

function buildGiftBox(parent: THREE.Group, x: number, z: number, color: number, size: number) {
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(size, size * 0.8, size),
    new THREE.MeshStandardMaterial({ color })
  )
  box.position.set(x, size * 0.4, z)
  parent.add(box)

  // 丝带
  const ribbon1 = new THREE.Mesh(
    new THREE.BoxGeometry(size * 1.05, size * 0.1, size * 0.1),
    new THREE.MeshStandardMaterial({ color: 0xffd700 })
  )
  ribbon1.position.set(x, size * 0.8, z)
  parent.add(ribbon1)

  const ribbon2 = new THREE.Mesh(
    new THREE.BoxGeometry(size * 0.1, size * 0.1, size * 1.05),
    new THREE.MeshStandardMaterial({ color: 0xffd700 })
  )
  ribbon2.position.set(x, size * 0.8, z)
  parent.add(ribbon2)
}

function buildCat(parent: THREE.Group): THREE.Group {
  const cat = new THREE.Group()

  // 身体
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.15, 0.3, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0xff8c42 })
  )
  body.rotation.z = Math.PI / 2
  body.position.y = 0.25
  cat.add(body)

  // 头
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xff8c42 })
  )
  head.position.set(0.25, 0.35, 0)
  cat.add(head)

  // 耳朵
  const earGeo = new THREE.ConeGeometry(0.05, 0.1, 4)
  const earMat = new THREE.MeshStandardMaterial({ color: 0xff8c42 })
  const ear1 = new THREE.Mesh(earGeo, earMat)
  ear1.position.set(0.28, 0.45, -0.05)
  cat.add(ear1)
  const ear2 = new THREE.Mesh(earGeo, earMat)
  ear2.position.set(0.28, 0.45, 0.05)
  cat.add(ear2)

  // 尾巴
  const tail = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.03, 0.2, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0xff8c42 })
  )
  tail.rotation.z = -Math.PI / 4
  tail.position.set(-0.2, 0.3, 0)
  cat.add(tail)

  cat.scale.set(0.8, 0.8, 0.8)
  parent.add(cat)
  return cat
}

function buildSnowflake(parent: THREE.Group): THREE.Points {
  const count = 200
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 8
    positions[i * 3 + 1] = Math.random() * 5
    positions[i * }