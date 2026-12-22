/** 音频播放 + 实时能量分析，用于驱动数字人口型。 */
export interface AudioTask {
  url: string
  onStart?: () => void
  onEnd?: () => void
}

export class AudioPlayer {
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private srcNode: MediaElementAudioSourceNode | null = null
  private data = new Uint8Array(0)
  private el: HTMLAudioElement
  private queue: AudioTask[] = []
  private playing = false
  private muted = false
  private currentEnd: (() => void) | undefined

  /** 当前口型开合量 0~1 */
  level = 0

  constructor() {
    this.el = new Audio()
    this.el.crossOrigin = 'anonymous'
    this.el.addEventListener('ended', () => this.finish())
    this.el.addEventListener('error', () => this.finish())
  }

  /** 必须在用户手势后调用，解锁音频上下文 */
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.analyser = this.ctx.createAnalyser()
      this.analyser.fftSize = 512
      this.analyser.smoothingTimeConstant = 0.55
      this.data = new Uint8Array(this.analyser.fftSize)
      this.srcNode = this.ctx.createMediaElementSource(this.el)
      this.srcNode.connect(this.analyser)
      this.analyser.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume()
    }
    // 解锁后立即消费可能已排队的话术
    if (!this.playing && this.queue.length) this.next()
  }

  get unlocked() {
    return !!this.ctx
  }

  get speaking() {
    return this.playing
  }

  enqueue(task: AudioTask) {
    this.queue.push(task)
    if (!this.playing) this.next()
  }

  /** 立刻停止当前播放并清空队列（主动叙事被打断时用） */
  stopAll() {
    this.queue = []
    this.currentEnd?.()
    this.currentEnd = undefined
    this.playing = false
    this.level = 0
    this.el.pause()
    this.el.removeAttribute('src')
  }

  /** 每帧调用，更新 level */
  update() {
    if (!this.analyser || !this.playing) {
      this.level += (0 - this.level) * 0.2
      return
    }
    this.analyser.getByteTimeDomainData(this.data)
    let sum = 0
    for (let i = 0; i < this.data.length; i++) {
      const v = (this.data[i] - 128) / 128
      sum += v * v
    }
    const rms = Math.sqrt(sum / this.data.length)
    // 减掉底噪门限再放大，安静段自然闭嘴，说话段张开幅度跟音量走
    const target = Math.min(1, Math.max(0, rms - 0.012) * 5.2)
    this.level += (target - this.level) * 0.55
  }

  private next() {
    const task = this.queue.shift()
    if (!task) {
      this.playing = false
      return
    }
    this.playing = true
    this.currentEnd = task.onEnd
    this.el.muted = this.muted
    this.el.src = task.url
    task.onStart?.()
    const p = this.el.play()
    if (p && typeof p.catch === 'function') p.catch(() => this.finish())
  }

  /** 多标签页时，只有主控页发声 */
  setMuted(muted: boolean) {
    this.muted = muted
    this.el.muted = muted
  }

  private finish() {
    this.currentEnd?.()
    this.currentEnd = undefined
    this.playing = false
    this.level = 0
    this.next()
  }
}

/** 独立音乐通道：不经过 TTS 口型分析，主播说话时自动 ducking。 */
export class MusicPlayer {
  private el = new Audio()
  private onEnd: (() => void) | undefined
  private onTime: ((seconds: number) => void) | undefined
  private unlocked = false
  private volume = 0.52
  playing = false

  constructor() {
    this.el.preload = 'auto'
    this.el.addEventListener('timeupdate', () => this.onTime?.(this.el.currentTime))
    this.el.addEventListener('ended', () => this.finish())
    this.el.addEventListener('error', () => this.finish())
  }

  async unlock() {
    this.unlocked = true
    if (this.playing && this.el.paused) await this.tryPlay()
  }

  play(url: string, onTime: (seconds: number) => void, onEnd: () => void) {
    this.onTime = onTime
    this.onEnd = onEnd
    this.el.src = url
    this.el.currentTime = 0
    this.playing = true
    if (this.unlocked) void this.tryPlay()
  }

  private async tryPlay() {
    try {
      await this.el.play()
    } catch {
      // 浏览器未解锁时保持当前歌曲，等待下一次用户手势；真实加载错误由 error 事件推进
    }
  }

  private finish() {
    if (!this.playing) return
    this.playing = false
    this.onEnd?.()
  }

  stop() {
    this.playing = false
    this.onTime = undefined
    this.onEnd = undefined
    this.el.pause()
    this.el.removeAttribute('src')
  }

  setMuted(muted: boolean) {
    this.el.muted = muted
  }

  update(ducked: boolean) {
    const target = ducked ? 0.12 : 0.52
    this.volume += (target - this.volume) * 0.12
    this.el.volume = this.volume
  }
}
