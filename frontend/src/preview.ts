import * as THREE from 'three'
import { ModelAvatar } from './model'

/** 弹窗内的轻量 3D 预览：自动环绕，可拖拽旋转。 */
export class AvatarPreview {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private model: ModelAvatar | null = null
  private frame = 0
  private clock = new THREE.Clock()
  private dragging = false
  private lastX = 0
  private yaw = 0
  private raf = 0

  private onPointerUp = () => {
    this.dragging = false
    this.renderer.domElement.style.cursor = 'grab'
  }

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.shadowMap.enabled = true
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(
      32,
      container.clientWidth / container.clientHeight,
      0.1,
      50,
    )
    this.camera.position.set(0, 1.35, 3.2)
    this.camera.lookAt(0, 1.05, 0)

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5b9e, 1.6))
    const key = new THREE.DirectionalLight(0xfff4e6, 2.0)
    key.position.set(1.4, 3.2, 3.0)
    this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x8f7bff, 0.9)
    rim.position.set(-2.0, 2.0, -1.6)
    this.scene.add(rim)

    const el = this.renderer.domElement
    el.style.cursor = 'grab'
    el.addEventListener('pointerdown', (e) => {
      this.dragging = true
      this.lastX = e.clientX
      el.style.cursor = 'grabbing'
    })
    window.addEventListener('pointerup', this.onPointerUp)
    el.addEventListener('pointermove', (e) => {
      if (!this.dragging) return
      this.yaw += (e.clientX - this.lastX) * 0.008
      this.lastX = e.clientX
    })

    this.tick()
  }

  async load(url: string) {
    try {
      const model = await ModelAvatar.load(url, 1.7)
      this.model = model
      this.scene.add(model.group)
      model.setEmotion('neutral')
      return true
    } catch (err) {
      console.warn('预览加载失败', err)
      return false
    }
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick)
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this.model?.update(dt)
    this.model?.setMouth(0.45 + 0.4 * Math.sin(performance.now() / 260))
    this.scene.rotation.y = this.yaw + (this.dragging ? 0 : Math.sin(performance.now() / 2600) * 0.28)
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('pointerup', this.onPointerUp)
    this.model?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
