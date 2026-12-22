import * as THREE from 'three'
import { Avatar, type ActionName, type Emotion } from './avatar'
import { ModelAvatar, type StageAvatar } from './model'
import { AudioPlayer, MusicPlayer } from './audio'
import { buildScene, type Stage } from './studio'

// ---------------- 场景 ----------------
const canvas = document.getElementById('scene') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 100)
camera.position.set(0, 1.52, 4.35)
camera.lookAt(0, 1.36, 0)

scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5b9e, 1.35))

const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2)
keyLight.position.set(1.6, 3.4, 3.6)
keyLight.castShadow = true
keyLight.shadow.mapSize.set(1024, 1024)
keyLight.shadow.camera.near = 0.5
keyLight.shadow.camera.far = 14
keyLight.shadow.camera.left = -3
keyLight.shadow.camera.right = 3
keyLight.shadow.camera.top = 4
keyLight.shadow.camera.bottom = -1
scene.add(keyLight)

// 正面补光，避免脸部发暗
const fillLight = new THREE.DirectionalLight(0xece6ff, 1.15)
fillLight.position.set(-0.8, 1.8, 4.2)
scene.add(fillLight)

// 管理端选中的场景（template + 主色）在启动时构建，点歌期间临时切换音乐现场
let stage: Stage = buildScene(scene, 'fashion')
let stageTemplate = 'fashion'
let musicActive = false

async function loadScene() {
  try {
    const data = await fetch('/api/scenes').then((r) => r.json())
    const active = (data.items || []).find((i: any) => i.id === data.active)
    if (!active || musicActive || active.template === stageTemplate) return
    stage.dispose()
    stage = buildScene(scene, active.template, active.tint)
    stageTemplate = active.template
    console.info(`已加载直播场景：${active.name}`)
  } catch (err) {
    console.warn('直播场景加载失败，使用默认场景：', err)
  }
}

void loadScene()

const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.85, 0.95, 64),
  new THREE.MeshBasicMaterial({ color: 0x7c6cf5, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
)
ring.rotation.x = -Math.PI / 2
ring.position.y = 0.012
scene.add(ring)

const fallback = new Avatar(scene)
// 加载期间先隐藏默认角色，避免"先出现几何体再跳变成模型"
fallback.group.visible = false
let avatar: StageAvatar = fallback
const player = new AudioPlayer()
const musicPlayer = new MusicPlayer()

// 后台上传了形象就加载模型；没有或失败时才启用默认角色
async function loadCustomAvatar() {
  try {
    const data = await fetch('/api/avatars').then((r) => r.json())
    const active = (data.items || []).find((i: any) => i.id === data.active)
    if (!active) {
      fallback.group.visible = true
      return
    }
    const model = await ModelAvatar.load(active.url)
    scene.remove(fallback.group)
    scene.add(model.group)
    avatar = model
    console.info(`已加载主播形象：${active.name}（${model.isVrm ? 'VRM' : 'GLB'}）`)
    // 拉取 VRMA 动作绑定，异步加载不阻塞主流程
    void loadVRMAForModel(model)
  } catch (err) {
    fallback.group.visible = true
    console.warn('主播形象加载失败，使用默认角色：', err)
  }
}

async function loadVRMAForModel(model: ModelAvatar) {
  if (!model.isVrm) return
  try {
    const [data, bindingData] = await Promise.all([
      fetch('/api/vrmas').then((r) => r.json()),
      fetch('/api/bindings').then((r) => r.json()),
    ])
    const vrmas: { action: string; url: string; loop: boolean }[] = (data.vrmas || []).map(
      (v: any) => ({ action: v.action, url: v.url, loop: !!v.loop }),
    )
    if (vrmas.length > 0) await model.loadVRMAActions(vrmas)
    // 静默待机动作由事件绑定的 idle 决定
    const idle = bindingData?.bindings?.events?.idle
    const restNames: string[] = Array.isArray(idle?.abilities)
      ? idle.abilities.map(String)
      : idle?.ability
        ? [String(idle.ability)]
        : []
    if (restNames.length) model.setRestActions(restNames)
  } catch (err) {
    console.warn('VRMA 动作库加载失败：', err)
  }
}

void loadCustomAvatar()

// ---------------- UI ----------------
const feed = document.getElementById('feed')!
const caption = document.getElementById('caption')!
const connPill = document.getElementById('conn')!
const srcPill = document.getElementById('src')!
const llmPill = document.getElementById('llm')!
const msgInput = document.getElementById('msg') as HTMLInputElement
const sendBtn = document.getElementById('send') as HTMLButtonElement
const quickBox = document.getElementById('quick')!

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

const captionText = document.getElementById('captionText')!
const captionSkill = document.getElementById('captionSkill')!

let captionTimer: number | undefined
function showCaption(text: string, skill = '') {
  captionText.textContent = text
  captionSkill.textContent = skill && skill !== '通用' ? `技能 · ${skill}` : ''
  caption.classList.add('show')
  window.clearTimeout(captionTimer)
}
function hideCaptionLater(ms = 500) {
  window.clearTimeout(captionTimer)
  captionTimer = window.setTimeout(() => caption.classList.remove('show'), ms)
}

// ---------------- 点歌、歌词与音乐场景 ----------------
const musicPanel = document.getElementById('musicPanel')!
const musicTitle = document.getElementById('musicTitle')!
const musicMeta = document.getElementById('musicMeta')!
const musicQueue = document.getElementById('musicQueue')!
const lyricBox = document.getElementById('lyricBox')!
const lyricCurrent = document.getElementById('lyricCurrent')!
const lyricNext = document.getElementById('lyricNext')!
let musicRequestId = ''
let musicLines: { time: number; text: string }[] = []

function updateLyrics(seconds: number) {
  let index = -1
  for (let i = 0; i < musicLines.length; i++) {
    if (musicLines[i].time <= seconds + 0.08) index = i
    else break
  }
  lyricCurrent.textContent = index >= 0
    ? musicLines[index].text
    : (musicLines.length ? '前奏中…' : '纯音乐 · 跟着节奏一起律动')
  lyricNext.textContent = musicLines[index + 1]?.text || ''
}

function handleMusic(msg: any) {
  const current = msg.current
  const queue = msg.queue || []
  musicQueue.innerHTML = queue.length
    ? queue.slice(0, 5).map((item: any, index: number) =>
      `<div class="music-queue-item"><span>${index + 1}</span>${esc(item.song.title)} · ${esc(item.user_name)}</div>`,
    ).join('')
    : '<div class="music-queue-item">暂无等待歌曲</div>'

  if (msg.state !== 'playing' || !current) {
    musicActive = false
    musicPanel.hidden = true
    lyricBox.hidden = true
    document.body.classList.remove('music-active')
    if (musicRequestId) {
      musicPlayer.stop()
      musicRequestId = ''
    }
    void loadScene()
    return
  }

  musicActive = true
  musicPanel.hidden = false
  lyricBox.hidden = false
  document.body.classList.add('music-active')
  musicTitle.textContent = current.song.title
  musicMeta.textContent = `${current.song.artist || '未知艺人'} · 点歌：${current.user_name}`
  if (stageTemplate !== 'music') {
    stage.dispose()
    stage = buildScene(scene, 'music', '#ff5fa2')
    stageTemplate = 'music'
  }

  const requestId = String(current.request_id)
  const isNew = requestId !== musicRequestId
  if (isNew) {
    musicRequestId = requestId
    musicLines = current.song.lines || []
    updateLyrics(0)
    avatar.setEmotion('happy')
    avatar.playAction('dance')
  }
  // 从属页接管主控后，即使歌曲没变也要开始本地播放
  if (!isOwner || musicPlayer.playing) return
  musicRequestId = requestId
  musicLines = current.song.lines || []
  updateLyrics(0)
  musicPlayer.play(current.song.url, (seconds) => {
    if (musicRequestId === requestId) updateLyrics(seconds)
  }, () => {
    if (musicRequestId !== requestId) return
    musicPlayer.stop()
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'music_ended', request_id: requestId }))
    }
  })
}

const TYPE_META: Record<string, { tag: string; cls: string }> = {
  comment: { tag: '弹幕', cls: 'comment' },
  gift: { tag: '礼物', cls: 'gift' },
  follow: { tag: '关注', cls: 'follow' },
  like: { tag: '点赞', cls: 'like' },
  enter: { tag: '进场', cls: 'other' },
  share: { tag: '分享', cls: 'other' },
  unfollow: { tag: '取关', cls: 'other' },
}

function eventText(ev: any): string {
  switch (ev.type) {
    case 'comment':
      return ev.content ?? ''
    case 'gift':
      return `送出 ${ev.gift_name || '礼物'} ×${ev.gift_count || 1}`
    case 'like':
      return `点了 ${ev.like_count || 1} 个赞`
    case 'follow':
      return '关注了主播'
    case 'unfollow':
      return '取消了关注'
    case 'enter':
      return '进入直播间'
    case 'share':
      return '分享了直播间'
    default:
      return ev.content ?? ''
  }
}

function addFeed(ev: any, skipped = false) {
  const meta = TYPE_META[ev.type] ?? { tag: '事件', cls: 'other' }
  const item = document.createElement('div')
  item.className = 'feed-item' + (skipped ? ' feed-item--skip' : '')
  item.innerHTML =
    `<span class="tag tag--${meta.cls}">${meta.tag}</span>` +
    `<span class="who">${esc(ev.user_name || '观众')}</span> ` +
    esc(eventText(ev))
  if (skipped) item.title = '内容被过滤，未回应'
  feed.appendChild(item)
  while (feed.children.length > 40) feed.firstElementChild?.remove()
  feed.scrollTop = feed.scrollHeight
}

// ---------------- 测试台 ----------------
function inject(ev: Record<string, unknown>) {
  fetch('/inject', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ev),
  }).catch(() => {})
}

function sendComment() {
  const text = msgInput.value.trim()
  if (!text) return
  inject({ type: 'comment', user_name: '测试观众', content: text })
  msgInput.value = ''
}

sendBtn.addEventListener('click', sendComment)
msgInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendComment()
})

const quickActions: { label: string; cls?: string; ev: Record<string, unknown> }[] = [
  { label: '小心心', cls: 'quick-btn--gift', ev: { type: 'gift', user_name: '测试观众', gift_name: '小心心', gift_count: 1, gift_value: 1 } },
  { label: '玫瑰', cls: 'quick-btn--gift', ev: { type: 'gift', user_name: '测试观众', gift_name: '玫瑰', gift_count: 5, gift_value: 25 } },
  { label: '跑车', cls: 'quick-btn--gift', ev: { type: 'gift', user_name: '测试观众', gift_name: '跑车', gift_count: 1, gift_value: 300 } },
  { label: '关注', cls: 'quick-btn--follow', ev: { type: 'follow', user_name: '测试观众' } },
  { label: '点赞×120', ev: { type: 'like', user_name: '测试观众', like_count: 120 } },
  { label: '进场', ev: { type: 'enter', user_name: '测试观众' } },
  { label: '跳舞', ev: { type: 'comment', user_name: '测试观众', content: '主播跳个舞' } },
  { label: '比心', ev: { type: 'comment', user_name: '测试观众', content: '给你比心' } },
]

for (const qa of quickActions) {
  const btn = document.createElement('button')
  btn.textContent = qa.label
  if (qa.cls) btn.className = qa.cls
  btn.addEventListener('click', () => inject(qa.ev))
  quickBox.appendChild(btn)
}

// ---------------- 单 WebSocket：一个主控页连服务，其余页面通过广播共享 ----------------
// 主控页负责建立唯一的 WebSocket，收到消息后广播给同源其他页面；
// 主控页关闭或卡死时，从属页在心跳超时后自动接管。
const OWNER_KEY = 'xiaoxing_ws_owner'
const OWNER_TTL = 7000
const myTabId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('xiaoxing_live') : null
let isOwner = false

function readOwner(): { id: string; ts: number } | null {
  try {
    const raw = localStorage.getItem(OWNER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function claimOwnership(): boolean {
  const cur = readOwner()
  if (!cur || cur.id === myTabId || Date.now() - cur.ts > OWNER_TTL) {
    localStorage.setItem(OWNER_KEY, JSON.stringify({ id: myTabId, ts: Date.now() }))
    return true
  }
  return false
}

function updateOwnerHint() {
  if (isOwner) return
  connPill.textContent = '已同步 · 由其他页面播放'
  connPill.className = 'pill pill--ok'
}

function becomeOwner() {
  if (isOwner) return
  isOwner = true
  player.setMuted(false)
  musicPlayer.setMuted(false)
  if (channel) channel.onmessage = null
  connect()
}

if (channel) {
  channel.onmessage = (e) => {
    if (!isOwner) handleMessage(e.data)
  }
}

window.setInterval(() => {
  if (isOwner) {
    localStorage.setItem(OWNER_KEY, JSON.stringify({ id: myTabId, ts: Date.now() }))
  } else if (claimOwnership()) {
    becomeOwner()
  }
}, 2500)

window.addEventListener('storage', (e) => {
  if (e.key !== OWNER_KEY) return
  if (!e.newValue && !isOwner && claimOwnership()) becomeOwner()
})

window.addEventListener('beforeunload', () => {
  if (readOwner()?.id === myTabId) localStorage.removeItem(OWNER_KEY)
})

// ---------------- 音频解锁 ----------------
let unlocked = false
async function unlockAudio() {
  if (unlocked) return
  unlocked = true
  await Promise.all([player.unlock(), musicPlayer.unlock()])
  updateConn(true)
}
document.addEventListener('pointerdown', unlockAudio, { once: true })

// ---------------- WebSocket ----------------
let ws: WebSocket | null = null
let connected = false
let reconnectTimer: number | undefined
let simUntil = 0

function updateConn(ok: boolean) {
  connected = ok
  connPill.textContent = ok
    ? (player.unlocked ? '已连接' : '已连接 · 点击开启声音')
    : '连接中…'
  connPill.className = 'pill ' + (ok ? 'pill--ok' : 'pill--wait')
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  ws = new WebSocket(`${proto}://${location.host}/ws`)

  ws.onopen = () => updateConn(true)

  ws.onclose = () => {
    updateConn(false)
    connPill.textContent = '已断开 · 重连中…'
    connPill.className = 'pill pill--bad'
    window.clearTimeout(reconnectTimer)
    reconnectTimer = window.setTimeout(connect, 2000)
  }

  ws.onerror = () => ws?.close()

  ws.onmessage = (e) => {
    let msg: any
    try {
      msg = JSON.parse(e.data)
    } catch {
      return
    }
    handleMessage(msg)
    if (channel) channel.postMessage(msg) // 转发给从属页面
  }
}

function handleMessage(msg: any) {
  switch (msg.type) {
    case 'hello': {
      srcPill.textContent = `来源 ${msg.source === 'mock' ? '模拟' : '抖音'}`
      llmPill.textContent = msg.llm_enabled ? 'LLM 已启用' : 'LLM 未配置'
      llmPill.className = 'pill ' + (msg.llm_enabled ? 'pill--ok' : 'pill--wait')
      if (msg.music) handleMusic(msg.music)
      break
    }
    case 'event':
      addFeed(msg.event)
      break
    case 'skip':
      addFeed(msg.event, true)
      break
    case 'act':
      avatar.setEmotion(msg.emotion as Emotion)
      avatar.playAction(msg.action as ActionName)
      break
    case 'speak': {
      // 支持新的 actions 数组和旧的 action 字段
      let bodyAction = 'talk'
      let faceAction: string | null = null
      
      if (msg.actions && Array.isArray(msg.actions) && msg.actions.length > 0) {
        // 从 actions 数组中分离肢体动作和表情动作
        for (const a of msg.actions) {
          if (a.startsWith('emo_') || a.startsWith('emotion_')) {
            faceAction = a
          } else {
            bodyAction = a
          }
        }
      } else if (msg.action) {
        // 兼容旧的单动作格式
        bodyAction = msg.action === 'talk' ? 'talk' : msg.action
      }
      
      avatar.setEmotion(msg.emotion as Emotion)
      avatar.playAction(bodyAction as ActionName)
      // 如果有表情动作，叠加设置（如果有对应的表情处理）
      if (faceAction) {
        console.log(`[动作] 肢体: ${bodyAction}, 表情: ${faceAction}`)
      }
      showCaption(msg.text, msg.skill)
      if (msg.audio && isOwner) {
        player.enqueue({
          url: msg.audio,
          onStart: () => showCaption(msg.text, msg.skill),
          onEnd: () => hideCaptionLater(600),
        })
      } else {
        // 无音频（TTS 失败/未解锁）：用模拟口型 + 定时字幕
        const dur = Math.max(1800, msg.text.length * 190)
        simUntil = performance.now() + dur
        hideCaptionLater(dur + 300)
      }
      break
    }
    case 'narrative': {
      // 主动叙事状态：被打断时立刻停掉正在播放的故事音频
      if (msg.state === 'interrupt') player.stopAll()
      break
    }
    case 'music':
      handleMusic(msg)
      break
    case 'warn':
      console.warn(msg.msg)
      break
  }
}

// 启动：抢占主控；没抢到就作为从属页等待接管
if (claimOwnership()) {
  becomeOwner()
} else {
  player.setMuted(true)
  musicPlayer.setMuted(true)
  updateOwnerHint()
}

// ---------------- 渲染循环 ----------------
const clock = new THREE.Clock()

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05)

  player.update()
  musicPlayer.update(player.speaking || performance.now() < simUntil)
  let level = player.level
  if (performance.now() < simUntil) {
    level = Math.max(level, 0.32 + 0.28 * Math.sin(performance.now() / 95))
  }
  avatar.setMouth(level)

  ring.material.opacity = 0.28 + 0.12 * Math.sin(performance.now() / 700)
  stage.update(performance.now() / 1000)

  avatar.update(dt)
  renderer.render(scene, camera)
  requestAnimationFrame(tick)
}

tick()

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

// ---------------- 直播互动提示轮播 ----------------
const broadcastTip = document.getElementById('broadcastTip') as HTMLElement
const broadcastTipText = document.getElementById('broadcastTip')?.querySelector('.broadcast-tip-text') as HTMLElement

const tips = [
  '发送消息和小星聊天吧~',
  '你可以点歌哦，发送「点歌 + 歌名」',
  '发送「你好」和小星打个招呼',
  '送礼物给小星，解锁专属互动',
  '关注主播，不错过每一场直播',
  '发送弹幕，小星会回复你哦',
]

let tipIndex = 0
if (broadcastTipText) {
  setInterval(() => {
    tipIndex = (tipIndex + 1) % tips.length
    broadcastTipText.textContent = tips[tipIndex]
  }, 4000)
}

window.addEventListener('beforeunload', () => ws?.close())
