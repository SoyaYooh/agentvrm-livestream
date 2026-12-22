import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { AvatarPreview } from './preview'

marked.setOptions({ breaks: true, gfm: true })

// ---------- 类型 ----------
interface Voice { id: string; name: string }
interface Dialect { key: string; label: string; voice: string; persona: string }
interface Ability { id: string; name: string; kind: string; action: string; description: string; icon?: string }
interface BindingEvent { key: string; label: string; locked?: boolean }
interface EventBinding { ability: string; abilities?: string[]; emotion: string; speak: boolean; text: string; priority: number; disabled?: boolean; locked?: boolean }
interface CommentRule { keyword: string; ability: string }
interface ModelRole { key: string; name: string; icon: string; description: string }
interface ModelCfg {
  base_url: string
  api_key: string
  api_key_set: boolean
  model: string
  timeout: number
}
interface MemoryConfig {
  enabled: boolean
  fan_min_comment_length: number
  session_ttl_minutes: number
  max_key_memories: number
}
interface MemoryFan {
  display_name: string
  rank: number
  contribution: number
  tags: string[]
  gift_total: number
  interaction_count: number
  known_topics: string[]
}
interface WordCategory { key: string; label: string; enabled: boolean; words: string[] }
interface BlacklistEntry {
  user_id: string
  display_name: string
  reason: string
  category: string
  evidence: string
  triggered_at: number
}
interface MusicConfig { enabled: boolean; fan_only: boolean; max_queue: number; auto_stop_after: number }
interface Song {
  id: string
  title: string
  artist: string
  category: string
  enabled: boolean
  lyrics: string
  url: string
  exists: boolean
  credit: string
  license: string
  license_url: string
  source: string
}
interface MusicState { state: string; current: any; queue: any[]; played_count: number }

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T

const toastEl = $('#toast')
const saveBtn = $('#save') as HTMLButtonElement
const saveState = $('#saveState')

let toastTimer: number | undefined

function showToast(message: string, kind: 'ok' | 'err' | 'warn' = 'ok', ms = 2800) {
  toastEl.textContent = message
  toastEl.className = `toast show ${kind}`
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastEl.className = 'toast'
  }, ms)
}

function escapeHtml(value: string): string {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!),
  )
}

function renderMarkdown(text: string): string {
  return DOMPurify.sanitize(marked.parse(text || '', { async: false }) as string)
}

// ---------- 未保存状态 ----------
let dirty = false

function markDirty() {
  dirty = true
  saveState.textContent = '有未保存修改'
  saveState.className = 'state dirty'
}

function clearDirty() {
  dirty = false
  saveState.textContent = ''
  saveState.className = 'state'
}

window.addEventListener('beforeunload', (event) => {
  if (dirty) {
    event.preventDefault()
    event.returnValue = ''
  }
})

// ---------- 图标库 ----------
const ICONS: Record<string, string> = {
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  chat: '<path d="M4 5h16v11H8l-4 4V5z"/><path d="M8 9h8M8 12h5"/>',
  spark: '<path d="M13 2L5 13h6l-1 9 8-11h-6l1-9z"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  waves: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
  dance: '<circle cx="13" cy="4.5" r="2"/><path d="M13 7l-3 5 4 3-1 6M10 12l-4 2M14 15l4-3"/>',
  heart: '<path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z"/>',
  bow: '<circle cx="14" cy="5" r="2"/><path d="M14 7l-4 6 3 3-2 5M10 13l-5 1"/>',
  cheer: '<circle cx="12" cy="5" r="2"/><path d="M12 8v6M12 10l-5-4M12 10l5-4M10 21l2-7 2 7"/>',
  hand: '<path d="M8 12V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7-3 0-5-2-6-5l-2-4a1.4 1.4 0 0 1 2-1.5l2 1.5"/>',
  nod: '<circle cx="12" cy="8" r="4"/><path d="M12 14v5M9.5 16.5L12 19l2.5-2.5"/>',
  shake: '<circle cx="12" cy="8" r="4"/><path d="M5 17h14M5 17l2-2M5 17l2 2M19 17l-2-2M19 17l-2 2"/>',
  shirt: '<path d="M9 3.5L12 5.5l3-2 4 2.8-1.8 3.2-1.7-.9v10.9H8.5V8.6l-1.7.9L5 6.3l4-2.8z"/>',
  bed: '<path d="M3 17v-4a2 2 0 012-2h14a2 2 0 012 2v4M3 17h18M6 11V7h5v4M13 11V8h5v3"/><path d="M3 17v3M21 17v3"/>',
  lipstick: '<path d="M9 10h4V6.5L11 4 9 6.5V10z"/><rect x="8" y="10" width="6" height="3" rx="1"/><path d="M8.6 13h4.8v7H8.6z"/>',
  gamepad: '<rect x="2.5" y="8" width="19" height="9" rx="4.5"/><path d="M7 10.5v3M5.5 12h3M15.5 11.5h.01M18 13.5h.01"/>',
  tv: '<rect x="3" y="4.5" width="18" height="11.5" rx="2"/><path d="M8.5 21h7M12 16v5"/>',
  tree: '<path d="M12 3l4.2 6.2h-2.4l4.2 6.3H6l4.2-6.3H7.8L12 3z"/><path d="M12 15.5V21"/>',
}

function icon(name: string, size = 20): string {
  const body = ICONS[name] || ICONS.cube
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}

// ---------- 弹窗 ----------
const modal = $('#modal')
const modalTitle = $('#modalTitle')
const modalBody = $('#modalBody')

function openModal(title: string, bodyHTML: string) {
  modalTitle.textContent = title
  modalBody.innerHTML = bodyHTML
  modal.hidden = false
  document.body.style.overflow = 'hidden'
}

let modalCleanup: (() => void) | null = null

function onModalClose(fn: () => void) {
  modalCleanup = fn
}

function closeModal() {
  if (modalCleanup) {
    modalCleanup()
    modalCleanup = null
  }
  modal.hidden = true
  modalBody.innerHTML = ''
  document.body.style.overflow = ''
}

modal.addEventListener('click', (event) => {
  if ((event.target as HTMLElement).closest('[data-close]')) closeModal()
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !modal.hidden) closeModal()
})

// ---------- 配置读写 ----------
function fields(): HTMLInputElement[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>('[data-field]'))
}

function fill(config: Record<string, unknown>) {
  for (const el of fields()) {
    const key = el.dataset.field!
    const value = config[key]
    if (el.type === 'checkbox') {
      el.checked = Boolean(value)
    } else {
      el.value = value === undefined || value === null ? '' : String(value)
    }
  }
}

function collect(): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  for (const el of fields()) {
    const key = el.dataset.field!
    if (el.type === 'checkbox') {
      payload[key] = el.checked
    } else if (el.type === 'number') {
      if (el.value !== '') payload[key] = Number(el.value)
    } else {
      payload[key] = el.value
    }
  }
  return payload
}

async function loadConfig() {
  try {
    const resp = await fetch('/api/config')
    const data = await resp.json()
    fill(data.config)
    clearDirty()
    return data.config as Record<string, unknown>
  } catch {
    saveState.textContent = '后端未连接'
    saveState.className = 'state err'
    showToast('无法连接后端，请确认服务已启动', 'err', 4000)
    return null
  }
}

function postJSON(url: string, body: unknown) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json())
}

const dirtyDialects = new Set<string>()

// 提交全局配置模块；敏感词库独立保存。quiet=true 时只提交基础配置（试听用）
async function save(quiet = false): Promise<boolean> {
  saveBtn.disabled = true
  saveState.textContent = '保存中…'
  saveState.className = 'state'
  try {
    const jobs: Promise<unknown>[] = [postJSON('/api/config', collect())]

    for (const key of dirtyDialects) {
      const dialect = dialects.find((d) => d.key === key)
      if (dialect) jobs.push(postJSON(`/api/dialects/${key}`, { persona: dialect.persona }))
    }

    if (!quiet) {
      jobs.push(postJSON('/api/bindings', collectBindings()))
      jobs.push(postJSON('/api/narrative', collectNarrative()))
      jobs.push(postJSON('/api/memory/config', collectMemoryConfig()))
      for (const role of modelRoles) {
        const cfg = modelConfigs[role.key]
        if (!cfg) continue
        jobs.push(
          postJSON(`/api/models/${role.key}`, {
            base_url: cfg.base_url,
            api_key: cfg.api_key,
            model: cfg.model,
            timeout: cfg.timeout,
          }),
        )
      }
    }

    await Promise.all(jobs)
    dirtyDialects.clear()

    if (!quiet) {
      clearDirty()
      saveState.textContent = '已保存'
      saveState.className = 'state ok'
      window.setTimeout(() => {
        if (saveState.textContent === '已保存') saveState.textContent = ''
      }, 2400)
      showToast('全部配置已保存', 'ok')
    } else {
      // 试听只提交基础配置，模型与绑定若还有改动，未保存提示要保留
      saveState.textContent = dirty ? '有未保存修改' : ''
      saveState.className = dirty ? 'state dirty' : 'state'
    }
    return true
  } catch {
    saveState.textContent = '保存失败'
    saveState.className = 'state err'
    if (!quiet) showToast('保存失败，请检查后端是否在运行', 'err')
    return false
  } finally {
    saveBtn.disabled = false
  }
}

// ---------- 多模型配置 ----------
let modelRoles: ModelRole[] = []
let modelConfigs: Record<string, ModelCfg> = {}

function renderModels() {
  $('#modelGrid').innerHTML = modelRoles
    .map((role) => {
      const cfg = modelConfigs[role.key]
      const stateText = cfg?.api_key_set ? '已配置' : role.key === 'default' ? '未配置' : '跟随默认'
      const stateClass = cfg?.api_key_set ? 'is-on' : ''
      return `
        <button class="model-card" type="button" data-role="${role.key}">
          <span class="model-icon">${icon(role.icon, 22)}</span>
          <span class="model-name">${escapeHtml(role.name)}</span>
          <span class="model-current">${escapeHtml(cfg?.model || '未设置模型')}</span>
          <span class="model-state ${stateClass}">${stateText}</span>
        </button>
      `
    })
    .join('')
}

async function loadModels() {
  try {
    const data = await fetch('/api/models').then((r) => r.json())
    modelRoles = data.roles || []
    modelConfigs = data.models || {}
    renderModels()
  } catch {
    showToast('模型配置加载失败', 'err')
  }
}

function openModelEditor(roleKey: string) {
  const role = modelRoles.find((r) => r.key === roleKey)
  if (!role) return
  const cfg = modelConfigs[roleKey]
  openModal(
    role.name,
    `
    <p class="modal-desc">${escapeHtml(role.description)}</p>
    <div class="field">
      <label for="m_base">接口地址</label>
      <input id="m_base" type="text" value="${escapeHtml(cfg?.base_url || '')}" spellcheck="false"
             placeholder="https://api.deepseek.com/v1" />
    </div>
    <div class="field">
      <label for="m_key">API Key</label>
      <input id="m_key" type="password" value="${escapeHtml(cfg?.api_key || '')}"
             placeholder="sk-..." autocomplete="off" spellcheck="false" />
      <div class="hint">脱敏显示表示已保存过，重新输入才会覆盖。</div>
    </div>
    <div class="row-2">
      <div class="field">
        <label for="m_model">模型名称</label>
        <input id="m_model" type="text" value="${escapeHtml(cfg?.model || '')}"
               placeholder="deepseek-chat" spellcheck="false" />
      </div>
      <div class="field">
        <label for="m_timeout">超时（秒）</label>
        <input id="m_timeout" type="number" min="3" max="60" value="${cfg?.timeout || 12}" />
      </div>
    </div>
    <div class="field-actions">
      <button class="primary" id="m_done" type="button">完成</button>
      <button class="ghost" id="m_test" type="button">测试连接</button>
      <span class="result" id="m_state"></span>
    </div>
  `,
  )

  const state = $('#m_state')
  const readForm = () => ({
    base_url: ($('#m_base') as HTMLInputElement).value,
    api_key: ($('#m_key') as HTMLInputElement).value,
    model: ($('#m_model') as HTMLInputElement).value,
    timeout: Number(($('#m_timeout') as HTMLInputElement).value) || 12,
  })

  // 完成：只写本地状态，统一由右上角保存
  $('#m_done').addEventListener('click', () => {
    const form = readForm()
    const masked = form.api_key.includes('*')
    modelConfigs[roleKey] = {
      ...modelConfigs[roleKey],
      base_url: form.base_url,
      model: form.model,
      timeout: form.timeout,
      api_key: form.api_key,
      api_key_set: masked ? Boolean(cfg?.api_key_set) : Boolean(form.api_key),
    }
    renderModels()
    markDirty()
    closeModal()
  })

  // 测试需要真实生效，静默提交这一个角色
  $('#m_test').addEventListener('click', async () => {
    state.textContent = '测试中…'
    state.className = 'result'
    await postJSON(`/api/models/${roleKey}`, readForm())
    try {
      const data = await postJSON('/api/config/test-llm', { role: roleKey })
      if (data.ok) {
        state.textContent = `连接成功：${data.reply}`
        state.className = 'result ok'
      } else {
        state.textContent = `失败：${data.error}`
        state.className = 'result err'
      }
    } catch {
      state.textContent = '失败：无法连接后端'
      state.className = 'result err'
    }
  })
}

$('#modelGrid').addEventListener('click', (event) => {
  const card = (event.target as HTMLElement).closest<HTMLElement>('[data-role]')
  if (card) openModelEditor(card.dataset.role!)
})

// ---------- 智能体：记忆、敏感词、黑名单 ----------
let memoryConfig: MemoryConfig = {
  enabled: true,
  fan_min_comment_length: 8,
  session_ttl_minutes: 10,
  max_key_memories: 8,
}
let wordCategories: WordCategory[] = []
let blacklistEntries: BlacklistEntry[] = []

function collectMemoryConfig(): MemoryConfig {
  return {
    enabled: ($('#memoryEnabled') as HTMLInputElement).checked,
    fan_min_comment_length: Number(($('#memoryFanLength') as HTMLInputElement).value) || 8,
    session_ttl_minutes: Number(($('#memorySessionTtl') as HTMLInputElement).value) || 10,
    max_key_memories: Number(($('#memoryMaxItems') as HTMLInputElement).value) || 8,
  }
}

async function loadMemoryConfig() {
  try {
    const data = await fetch('/api/memory/config').then((r) => r.json())
    memoryConfig = { ...memoryConfig, ...(data.config || {}) }
    ;($('#memoryEnabled') as HTMLInputElement).checked = memoryConfig.enabled
    ;($('#memoryFanLength') as HTMLInputElement).value = String(memoryConfig.fan_min_comment_length)
    ;($('#memorySessionTtl') as HTMLInputElement).value = String(memoryConfig.session_ttl_minutes)
    ;($('#memoryMaxItems') as HTMLInputElement).value = String(memoryConfig.max_key_memories)
  } catch {
    showToast('记忆配置加载失败', 'err')
  }
}

async function loadMemoryTop() {
  try {
    const data = await fetch('/api/memory/top').then((r) => r.json())
    const fans = (data.top || []) as MemoryFan[]
    $('#memoryTop').innerHTML = fans.length ? `
      <table class="data-table">
        <thead><tr><th>排名</th><th>观众</th><th>标签</th><th>贡献</th><th>礼物</th><th>互动</th><th>常聊</th></tr></thead>
        <tbody>${fans.map((fan) => `
          <tr>
            <td>${fan.rank}</td>
            <td>${escapeHtml(fan.display_name)}</td>
            <td>${escapeHtml(fan.tags.join(' / ') || '-')}</td>
            <td>${fan.contribution}</td>
            <td>${fan.gift_total} 钻</td>
            <td>${fan.interaction_count}</td>
            <td>${escapeHtml(fan.known_topics.join('、') || '-')}</td>
          </tr>`).join('')}</tbody>
      </table>` : '<div class="table-empty">还没有粉丝记忆，发送礼物、关注或达到字数要求的弹幕后会出现在这里。</div>'
  } catch {
    $('#memoryTop').innerHTML = '<div class="table-empty err">贡献榜加载失败</div>'
  }
}

function renderWordsSummary() {
  const totalWords = wordCategories.reduce((sum, c) => sum + c.words.length, 0)
  const enabledCount = wordCategories.filter((c) => c.enabled).length
  $('#wordsSummaryCard').innerHTML = `
    <div class="ws-head">
      <div class="ws-stats">
        <div class="ws-stat">
          <span class="ws-stat-num">${totalWords}</span>
          <span class="ws-stat-label">敏感词总数</span>
        </div>
        <div class="ws-stat">
          <span class="ws-stat-num">${enabledCount}/${wordCategories.length}</span>
          <span class="ws-stat-label">启用分类</span>
        </div>
      </div>
      <div class="ws-actions">
        <button id="openWordsModal" class="primary" type="button">编辑词库</button>
      </div>
    </div>
    <div class="ws-categories">
      ${wordCategories.map((c) => `
        <div class="ws-cat ${c.enabled ? '' : 'is-off'}">
          <span class="ws-cat-name">${escapeHtml(c.label)}</span>
          <span class="ws-cat-count">${c.words.length} 词</span>
          <span class="ws-cat-state">${c.enabled ? '已启用' : '已停用'}</span>
        </div>`).join('')}
    </div>`
}

function openWordsModal() {
  renderWordCategories()
  ;($('#wordsModal') as HTMLElement).hidden = false
}
function closeWordsModal() {
  ;($('#wordsModal') as HTMLElement).hidden = true
}

function renderWordCategories() {
  $('#wordCategories').innerHTML = wordCategories.map((category) => `
    <div class="word-category">
      <div class="word-category-head">
        <label for="word_${escapeHtml(category.key)}">${escapeHtml(category.label)}</label>
        <div class="field-inline">
          <input id="word_${escapeHtml(category.key)}" type="checkbox"
                 data-word-enabled="${escapeHtml(category.key)}" ${category.enabled ? 'checked' : ''} />
          <span>启用</span>
        </div>
      </div>
      <textarea class="word-words" data-word-words="${escapeHtml(category.key)}" rows="7"
                placeholder="每行一个词" spellcheck="false">${escapeHtml(category.words.join('\n'))}</textarea>
    </div>`).join('')
}

function collectWordCategories(): WordCategory[] {
  return wordCategories.map((category) => ({
    ...category,
    enabled: ($(`[data-word-enabled="${category.key}"]`) as HTMLInputElement).checked,
    words: ($(`[data-word-words="${category.key}"]`) as HTMLTextAreaElement).value
      .split(/\n|,|，/).map((word) => word.trim()).filter(Boolean),
  }))
}

async function loadWordConfig() {
  try {
    const data = await fetch('/api/moderation/words').then((r) => r.json())
    wordCategories = data.categories || []
    renderWordsSummary()
    $('#wordSaveState').textContent = ''
    $('#wordSaveState').className = 'state'
  } catch {
    showToast('敏感词库加载失败', 'err')
  }
}

async function saveWords() {
  const button = $('#saveWords') as HTMLButtonElement
  const state = $('#wordSaveState')
  button.disabled = true
  state.textContent = '保存中…'
  state.className = 'state'
  try {
    const data = await postJSON('/api/moderation/words', { categories: collectWordCategories() })
    if (!data.ok) throw new Error(data.error || '保存失败')
    wordCategories = data.categories || []
    renderWordCategories()
    renderWordsSummary()
    state.textContent = '已保存'
    state.className = 'state ok'
    showToast('敏感词库已单独保存', 'ok')
  } catch {
    state.textContent = '保存失败'
    state.className = 'state err'
    showToast('敏感词库保存失败', 'err')
  } finally {
    button.disabled = false
  }
}

$('#wordsSummaryCard').addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest('#openWordsModal')
  if (target) openWordsModal()
})
$('#saveWords').addEventListener('click', () => void saveWords())
$('#wordCategories').addEventListener('input', () => {
  $('#wordSaveState').textContent = '词库有未保存修改'
  $('#wordSaveState').className = 'state dirty'
})
$('#wordsModal').addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  if (target.matches('[data-close-modal]') || target.matches('.modal-card')) {
    // 点击遮罩（modal-card 外层 .modal 背景）或关闭按钮
    if (target.matches('.modal-card')) return // 点击到卡片本身不关闭
    closeWordsModal()
  }
})

function renderBlacklist() {
  $('#blacklistCount').textContent = blacklistEntries.length ? `共 ${blacklistEntries.length} 人` : ''
  $('#blacklistList').innerHTML = blacklistEntries.length ? `
    <table class="data-table">
      <thead><tr><th>观众</th><th>类别</th><th>命中内容</th><th>封禁时间</th><th>操作</th></tr></thead>
      <tbody>${blacklistEntries.map((entry) => `
        <tr>
          <td title="${escapeHtml(entry.user_id)}">${escapeHtml(entry.display_name)}</td>
          <td>${escapeHtml(entry.reason || entry.category)}</td>
          <td class="evidence-cell">${escapeHtml(entry.evidence)}</td>
          <td>${new Date(entry.triggered_at * 1000).toLocaleString()}</td>
          <td><button class="ghost table-action" type="button" data-unblock="${escapeHtml(entry.user_id)}"
                      data-display-name="${escapeHtml(entry.display_name)}">移出</button></td>
        </tr>`).join('')}</tbody>
    </table>` : '<div class="table-empty">黑名单为空。</div>'
}

async function loadBlacklist() {
  try {
    const data = await fetch('/api/blacklist').then((r) => r.json())
    blacklistEntries = data.entries || []
    renderBlacklist()
  } catch {
    $('#blacklistList').innerHTML = '<div class="table-empty err">黑名单加载失败</div>'
  }
}

$('#blacklistList').addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-unblock]')
  if (!button || !confirm(`确定将「${button.dataset.displayName}」移出黑名单吗？`)) return
  button.disabled = true
  try {
    const data = await postJSON('/api/blacklist/unblock', { user_id: button.dataset.unblock })
    blacklistEntries = data.entries || []
    renderBlacklist()
    showToast(data.ok ? '已移出黑名单' : '移出失败', data.ok ? 'ok' : 'err')
  } catch {
    button.disabled = false
    showToast('移出失败，请检查后端连接', 'err')
  }
})

// ---------- 点歌音乐 ----------
interface SongCategory { id: string; name: string }

let songs: Song[] = []
let categories: SongCategory[] = []
let activeCategoryId = ''

function renderMusicConfig(config: MusicConfig) {
  ;($('#musicEnabled') as HTMLInputElement).checked = config.enabled
  ;($('#musicFanOnly') as HTMLInputElement).checked = config.fan_only
  ;($('#musicMaxQueue') as HTMLInputElement).value = String(config.max_queue)
  ;($('#musicAutoStop') as HTMLInputElement).value = String(config.auto_stop_after)
}

function renderMusicState(state: MusicState) {
  const current = state.current
  const queue = state.queue || []
  const queueRows = queue.length
    ? queue.map((item: any, index: number) => `
      <div class="queue-item">
        <span class="queue-index">${index + 1}</span>
        <span class="queue-title">《${escapeHtml(item.song.title)}》<em>${escapeHtml(item.user_name)}</em></span>
        <button class="ghost table-action" type="button" data-queue-remove="${escapeHtml(item.request_id)}">移除</button>
      </div>`).join('')
    : '<div class="queue-item queue-empty">暂无等待歌曲</div>'
  const currentRow = current
    ? `<div class="queue-item queue-current">
        <span class="queue-badge">播放中</span>
        <span class="queue-title">《${escapeHtml(current.song.title)}》<em>${escapeHtml(current.user_name)}</em></span>
        <button class="ghost table-action" type="button" data-queue-remove="${escapeHtml(current.request_id)}">移除</button>
      </div>`
    : '<div class="queue-item queue-current"><span class="queue-badge">空闲</span><span class="queue-title">当前没有播放中的歌曲</span></div>'
  $('#musicState').innerHTML = `
    ${currentRow}
    <div class="queue-meta">已完成 ${state.played_count} 首 · 等待 ${queue.length} 首</div>
    <div class="queue-list">${queueRows}</div>`
  ;($('#skipMusic') as HTMLButtonElement).disabled = !current
  ;($('#stopMusic') as HTMLButtonElement).disabled = !current && queue.length === 0
}

function renderCategories() {
  if (!categories.some((item) => item.id === activeCategoryId)) {
    activeCategoryId = categories[0]?.id || ''
  }
  $('#categoryGrid').innerHTML = categories.map((category) => {
    const count = songs.filter((song) => song.category === category.id).length
    return `
      <div class="category-card ${category.id === activeCategoryId ? 'is-active' : ''}" data-category-id="${escapeHtml(category.id)}">
        <button class="category-main" type="button" data-category-select>
          <span class="category-name">${escapeHtml(category.name)}</span>
          <span class="category-count">${count} 首</span>
        </button>
        <button class="category-delete" type="button" data-category-delete title="删除分类">×</button>
      </div>`
  }).join('')
  const active = categories.find((item) => item.id === activeCategoryId)
  $('#activeCategoryHint').textContent = active ? `当前分类：${active.name}` : ''
}

function renderCategorySongs() {
  const list = songs.filter((song) => song.category === activeCategoryId)
  $('#categorySongs').innerHTML = list.length ? list.map((song) => `
    <div class="song-row ${song.exists ? '' : 'is-missing'}" data-song-id="${escapeHtml(song.id)}">
      <div class="song-row-main">
        <strong>${escapeHtml(song.title)}${song.exists ? '' : '（音频缺失）'}</strong>
        <span class="song-row-meta">${escapeHtml(song.artist || '未知艺人')} · ${escapeHtml(song.license || '请确认授权')}</span>
      </div>
      <div class="field-actions">
        <button class="ghost table-action" type="button" data-song-action="play" ${song.exists ? '' : 'disabled'}>加入队列</button>
        <button class="ghost table-action" type="button" data-song-action="delete">删除</button>
      </div>
    </div>`).join('') : '<div class="table-empty">这个分类还没有歌曲，上传 MP3 或切换到其他分类。</div>'
}

async function loadMusicLibrary() {
  try {
    const data = await fetch('/api/music/library').then((r) => r.json())
    songs = data.songs || []
    categories = data.categories || []
    renderMusicConfig(data.config)
    renderMusicState(data.state)
    renderCategories()
    renderCategorySongs()
    $('#musicConfigState').textContent = ''
    $('#musicConfigState').className = 'state'
  } catch {
    showToast('曲库加载失败', 'err')
  }
}

async function saveMusicConfig() {
  const state = $('#musicConfigState')
  state.textContent = '保存中…'
  state.className = 'state'
  try {
    const data = await postJSON('/api/music/config', {
      enabled: ($('#musicEnabled') as HTMLInputElement).checked,
      fan_only: ($('#musicFanOnly') as HTMLInputElement).checked,
      max_queue: Number(($('#musicMaxQueue') as HTMLInputElement).value),
      auto_stop_after: Number(($('#musicAutoStop') as HTMLInputElement).value),
    })
    if (!data.ok) throw new Error()
    state.textContent = '已保存'
    state.className = 'state ok'
    showToast('点歌设置已单独保存', 'ok')
  } catch {
    state.textContent = '保存失败'
    state.className = 'state err'
  }
}

async function uploadSong() {
  const input = $('#songFile') as HTMLInputElement
  const file = input.files?.[0]
  if (!file) {
    showToast('请先选择 MP3 文件', 'warn')
    return
  }
  const button = $('#uploadSong') as HTMLButtonElement
  const state = $('#songUploadState')
  const form = new FormData()
  form.append('file', file)
  form.append('category', activeCategoryId)
  button.disabled = true
  state.textContent = '上传中…'
  state.className = 'result'
  try {
    const data = await fetch('/api/music/songs/upload', { method: 'POST', body: form }).then((r) => r.json())
    if (!data.ok) throw new Error(data.error || '上传失败')
    input.value = ''
    state.textContent = `已上传：${data.song.title}`
    state.className = 'result ok'
    await loadMusicLibrary()
  } catch (error) {
    state.textContent = error instanceof Error ? error.message : '上传失败'
    state.className = 'result err'
  } finally {
    button.disabled = false
  }
}

async function addCategory() {
  const name = prompt('新分类名称')?.trim()
  if (!name) return
  try {
    const data = await postJSON('/api/music/categories', { name })
    if (!data.ok) throw new Error(data.error || '新增失败')
    categories = data.categories || categories
    activeCategoryId = data.category?.id || activeCategoryId
    renderCategories()
    renderCategorySongs()
    showToast('分类已新增', 'ok')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '新增分类失败', 'err')
  }
}

$('#saveMusicConfig').addEventListener('click', () => void saveMusicConfig())
$('#uploadSong').addEventListener('click', () => void uploadSong())
$('#addCategory').addEventListener('click', () => void addCategory())
$('#refreshMusic').addEventListener('click', () => void loadMusicLibrary())
$('#skipMusic').addEventListener('click', async () => {
  await postJSON('/api/music/skip', {})
  await loadMusicLibrary()
})
$('#stopMusic').addEventListener('click', async () => {
  if (!confirm('停止当前歌曲并清空等待队列吗？')) return
  await postJSON('/api/music/stop', {})
  await loadMusicLibrary()
})
document.querySelectorAll('[data-music-config]').forEach((input) => input.addEventListener('input', () => {
  $('#musicConfigState').textContent = '点歌设置有未保存修改'
  $('#musicConfigState').className = 'state dirty'
}))

$('#categoryGrid').addEventListener('click', async (event) => {
  const target = event.target as HTMLElement
  const card = target.closest<HTMLElement>('[data-category-id]')
  if (!card) return
  const categoryId = card.dataset.categoryId!
  if (target.closest('[data-category-delete]')) {
    if (!confirm('确定删除这个分类吗？分类下的歌曲会移到其他分类。')) return
    try {
      const data = await fetch(`/api/music/categories/${categoryId}`, { method: 'DELETE' }).then((r) => r.json())
      if (!data.ok) throw new Error(data.error || '删除失败')
      categories = data.categories || []
      renderCategories()
      renderCategorySongs()
      showToast('分类已删除', 'ok')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除分类失败', 'err')
    }
    return
  }
  if (target.closest('[data-category-select]')) {
    activeCategoryId = categoryId
    renderCategories()
    renderCategorySongs()
  }
})

$('#musicState').addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-queue-remove]')
  if (!button) return
  button.disabled = true
  try {
    const data = await postJSON('/api/music/queue/remove', { request_id: button.dataset.queueRemove })
    if (!data.ok) throw new Error('移除失败')
    renderMusicState(data.state)
    showToast('已从播放队列移除', 'ok')
  } catch (error) {
    button.disabled = false
    showToast(error instanceof Error ? error.message : '移除失败', 'err')
  }
})

$('#categorySongs').addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-song-action]')
  const row = button?.closest<HTMLElement>('[data-song-id]')
  if (!button || !row) return
  const songId = row.dataset.songId!
  const action = button.dataset.songAction
  if (action === 'delete' && !confirm('确定删除这首歌及本地 MP3 吗？')) return
  button.disabled = true
  try {
    const data = action === 'play'
      ? await postJSON(`/api/music/play/${songId}`, {})
      : await fetch(`/api/music/songs/${songId}`, { method: 'DELETE' }).then((r) => r.json())
    if (!data.ok) throw new Error(data.error || '操作失败')
    showToast(action === 'play' ? '已加入播放队列' : '歌曲已删除', 'ok')
    await loadMusicLibrary()
  } catch (error) {
    button.disabled = false
    showToast(error instanceof Error ? error.message : '操作失败', 'err')
  }
})

// ---------- 主播形象文件 ----------
interface AvatarItem {
  id: string
  name: string
  filename: string
  ext: string
  size: number
  uploaded_at: string
  url: string
  /** 模型自带动作名，空数组表示没有（使用程序化动作） */
  animations?: string[]
}

let avatarItems: AvatarItem[] = []
let activeAvatarId = ''

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function renderAvatars() {
  const grid = $('#avatarGrid')
  if (!avatarItems.length) {
    grid.innerHTML = '<span class="file-empty">还没有上传形象，当前使用内置几何体角色</span>'
    return
  }
  grid.innerHTML = avatarItems
    .map(
      (a) => `
      <button class="avatar-card ${a.id === activeAvatarId ? 'is-active' : ''}" type="button" data-avatar="${a.id}">
        <span class="avatar-card-badge">${a.ext.toUpperCase()}</span>
        <span class="avatar-card-name">${escapeHtml(a.name)}</span>
        <span class="avatar-card-meta">${fmtSize(a.size)} · ${escapeHtml(a.uploaded_at)}</span>
        ${a.id === activeAvatarId ? '<span class="avatar-card-live">使用中</span>' : ''}
      </button>`,
    )
    .join('')
}

async function loadAvatars() {
  try {
    const data = await fetch('/api/avatars').then((r) => r.json())
    avatarItems = data.items || []
    activeAvatarId = data.active || ''
    renderAvatars()
    refreshAvatarPreview()
  } catch {
    showToast('形象列表加载失败', 'err')
  }
}

let avatarPreview: AvatarPreview | null = null
let previewItem: AvatarItem | null = null

/** 当前预览卡的操作区状态与按钮同步（切换/重命名后不必重建模型） */
function syncAvatarChrome() {
  if (!previewItem) return
  const isActive = previewItem.id === activeAvatarId
  $('#avatarPreviewName').textContent = previewItem.name
  const tag = $('#avatarPreviewTag')
  tag.textContent = isActive ? '使用中' : ''
  tag.className = `avatar-preview-tag${isActive ? ' is-active' : ''}`
  const useBtn = $('#avatarUse') as HTMLButtonElement
  useBtn.disabled = isActive
  useBtn.textContent = isActive ? '正在使用' : '设为当前形象'
}

/** 在栏目下方直接展示形象，替代原来的弹窗预览 */
function showAvatarPreview(item: AvatarItem) {
  previewItem = item
  const box = $('#avatarPreview')
  box.hidden = false
  $('#avatarPreviewMeta').textContent = `${item.filename} · ${fmtSize(item.size)} · ${item.uploaded_at}`

  const clipBox = $('#avatarPreviewClip')
  if (item.animations?.length) {
    clipBox.textContent = `自带 ${item.animations.length} 个动作：${item.animations.join(' / ')}`
    clipBox.className = 'avatar-preview-clip has-clips'
  } else {
    clipBox.textContent = '未检测到自带动作，使用内置程序化动作'
    clipBox.className = 'avatar-preview-clip'
  }

  const state = $('#avatarPreviewState')
  state.textContent = ''
  state.className = 'result'
  syncAvatarChrome()

  avatarPreview?.dispose()
  avatarPreview = null
  const stage = $('#avatarPreviewStage')
  stage.innerHTML = ''
  const preview = new AvatarPreview(stage)
  avatarPreview = preview
  void preview.load(item.url).then((ok) => {
    if (!ok) stage.innerHTML = '<span class="file-empty">模型加载失败，文件可能已损坏或不是有效的 VRM/GLB</span>'
  })
}

/** 列表变化后刷新预览：优先保留正在看的形象，否则回落到当前使用的形象 */
function refreshAvatarPreview() {
  const keep = previewItem && avatarItems.find((a) => a.id === previewItem!.id)
  const target = keep || avatarItems.find((a) => a.id === activeAvatarId) || avatarItems[0]
  if (target) {
    showAvatarPreview(target)
    return
  }
  avatarPreview?.dispose()
  avatarPreview = null
  previewItem = null
  $('#avatarPreview').hidden = true
}

async function selectPreviewAvatar() {
  if (!previewItem) return
  const state = $('#avatarPreviewState')
  const item = previewItem
  state.textContent = '切换中…'
  state.className = 'result'
  try {
    const data = await fetch(`/api/avatars/${item.id}/select`, { method: 'POST' }).then((r) => r.json())
    if (!data.ok) {
      state.textContent = data.error || '切换失败'
      state.className = 'result err'
      return
    }
    avatarItems = data.items
    activeAvatarId = data.active
    renderAvatars()
    syncAvatarChrome()
    state.textContent = '已切换，刷新直播页生效'
    state.className = 'result ok'
    showToast('主播形象已切换', 'ok')
  } catch {
    state.textContent = '切换失败'
    state.className = 'result err'
  }
}

async function renamePreviewAvatar() {
  if (!previewItem) return
  const name = prompt('新的形象名称', previewItem.name)
  if (!name) return
  const data = await fetch(`/api/avatars/${previewItem.id}/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).then((r) => r.json())
  if (!data.ok) {
    showToast('重命名失败', 'err')
    return
  }
  avatarItems = data.items
  previewItem = avatarItems.find((a) => a.id === previewItem!.id) || null
  renderAvatars()
  syncAvatarChrome()
}

async function deletePreviewAvatar() {
  if (!previewItem) return
  const target = previewItem
  if (!confirm(`删除「${target.name}」？此操作不可撤销。`)) return
  const data = await fetch(`/api/avatars/${target.id}`, { method: 'DELETE' }).then((r) => r.json())
  if (!data.ok) {
    showToast('删除失败', 'err')
    return
  }
  avatarItems = data.items
  activeAvatarId = data.active
  previewItem = null
  renderAvatars()
  refreshAvatarPreview()
  showToast('形象已删除', 'ok')
}

$('#avatarUse').addEventListener('click', () => void selectPreviewAvatar())
$('#avatarRename').addEventListener('click', () => void renamePreviewAvatar())
$('#avatarDelete').addEventListener('click', () => void deletePreviewAvatar())

$('#avatarGrid').addEventListener('click', (event) => {
  const card = (event.target as HTMLElement).closest<HTMLElement>('[data-avatar]')
  if (!card) return
  const item = avatarItems.find((a) => a.id === card.dataset.avatar)
  if (item) showAvatarPreview(item)
})

$('#uploadAvatar').addEventListener('click', () => {
  ;($('#avatarFile') as HTMLInputElement).click()
})

$('#avatarFile').addEventListener('change', async (event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const state = $('#avatarState')
  state.textContent = `上传中… ${fmtSize(file.size)}`
  state.className = 'result'

  const form = new FormData()
  form.append('file', file)
  try {
    const data = await fetch('/api/avatars', { method: 'POST', body: form }).then((r) => r.json())
    if (data.ok) {
      avatarItems = data.items
      activeAvatarId = data.active
      renderAvatars()
      refreshAvatarPreview()
      state.textContent = '上传成功，刷新直播页可见'
      state.className = 'result ok'
      showToast('形象已上传', 'ok')
    } else {
      state.textContent = data.error || '上传失败'
      state.className = 'result err'
    }
  } catch {
    state.textContent = '上传失败'
    state.className = 'result err'
  }
  input.value = ''
})

// ---------- 直播场景 ----------
interface SceneItem {
  id: string
  name: string
  template: string
  tint: string
  desc: string
  builtin?: boolean
}
interface SceneTemplate { key: string; name: string; tint: string }

const TEMPLATE_ICON: Record<string, string> = {
  fashion: 'shirt',
  bedroom: 'bed',
  beauty: 'lipstick',
  gaming: 'gamepad',
  ktv: 'mic',
  electronics: 'tv',
  outdoor: 'tree',
}

let sceneItems: SceneItem[] = []
let sceneTemplates: SceneTemplate[] = []
let activeSceneId = ''

function renderScenes() {
  const grid = $('#sceneGrid')
  if (!sceneItems.length) {
    grid.innerHTML = '<span class="file-empty">还没有场景，点击下方新增</span>'
    return
  }
  grid.innerHTML = sceneItems
    .map((s) => {
      const active = s.id === activeSceneId
      return `
      <div class="scene-card ${active ? 'is-active' : ''}" data-scene="${s.id}" role="button" tabindex="0">
        <div class="scene-thumb" style="background: linear-gradient(150deg, ${escapeHtml(s.tint)} 0%, rgba(12, 9, 20, 0.95) 100%)">
          ${icon(TEMPLATE_ICON[s.template] || 'cube', 30)}
        </div>
        <div class="scene-body">
          <span class="scene-name">${escapeHtml(s.name)}${active ? '<span class="scene-live">使用中</span>' : ''}</span>
          <span class="scene-desc">${escapeHtml(s.desc || '')}</span>
        </div>
        ${s.builtin ? '' : `<span class="scene-del" data-del="${s.id}" title="删除场景">删除</span>`}
      </div>`
    })
    .join('')
}

async function loadScenes() {
  try {
    const data = await fetch('/api/scenes').then((r) => r.json())
    sceneItems = data.items || []
    sceneTemplates = data.templates || []
    activeSceneId = data.active || ''
    renderScenes()
  } catch {
    showToast('场景列表加载失败', 'err')
  }
}

async function selectScene(item: SceneItem) {
  const state = $('#sceneState')
  try {
    const data = await fetch(`/api/scenes/${item.id}/select`, { method: 'POST' }).then((r) => r.json())
    if (!data.ok) {
      state.textContent = data.error || '切换失败'
      state.className = 'result err'
      return
    }
    sceneItems = data.items
    activeSceneId = data.active
    renderScenes()
    state.textContent = `已切换到「${item.name}」，刷新直播页生效`
    state.className = 'result ok'
    showToast(`直播场景已切换到「${item.name}」`, 'ok')
  } catch {
    state.textContent = '切换失败'
    state.className = 'result err'
  }
}

async function deleteScene(item: SceneItem) {
  if (!confirm(`删除场景「${item.name}」？`)) return
  try {
    const data = await fetch(`/api/scenes/${item.id}`, { method: 'DELETE' }).then((r) => r.json())
    if (!data.ok) {
      showToast(data.error || '删除失败', 'err')
      return
    }
    sceneItems = data.items
    activeSceneId = data.active
    renderScenes()
    showToast('场景已删除', 'ok')
  } catch {
    showToast('删除失败', 'err')
  }
}

function openSceneCreator() {
  const options = sceneTemplates
    .map(
      (t) => `
      <button class="scene-opt" type="button" data-tpl="${t.key}">
        <span class="scene-opt-thumb" style="background: linear-gradient(150deg, ${escapeHtml(t.tint)} 0%, rgba(12, 9, 20, 0.95) 100%)">
          ${icon(TEMPLATE_ICON[t.key] || 'cube', 20)}
        </span>
        <span>${escapeHtml(t.name)}</span>
      </button>`,
    )
    .join('')

  openModal(
    '新增场景',
    `
    <div class="field">
      <label>选择模板</label>
      <div class="scene-opts" id="sceneOpts">${options}</div>
    </div>
    <div class="row-2">
      <div class="field">
        <label for="sceneName">场景名称</label>
        <input id="sceneName" type="text" maxlength="20" placeholder="例如：春季新品服饰" />
      </div>
      <div class="field">
        <label for="sceneTint">主色</label>
        <input id="sceneTint" type="color" value="#8b7bff" />
      </div>
    </div>
    <div class="field-actions">
      <button class="primary" id="sceneCreate" type="button">创建</button>
      <span class="result" id="sceneCreateState"></span>
    </div>
    <div class="hint">场景 = 模板布局 + 主色。创建后可随时切换使用，模板决定摆放什么，主色决定灯带与点缀色。</div>
  `,
  )

  let template = sceneTemplates[0]?.key || 'fashion'
  const optBox = $('#sceneOpts')
  const tintInput = $('#sceneTint') as HTMLInputElement
  const nameInput = $('#sceneName') as HTMLInputElement

  const markSelected = () => {
    optBox.querySelectorAll<HTMLElement>('[data-tpl]').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.tpl === template)
    })
  }
  markSelected()

  optBox.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-tpl]')
    if (!btn) return
    template = btn.dataset.tpl!
    markSelected()
    const t = sceneTemplates.find((x) => x.key === template)
    if (t) tintInput.value = t.tint
  })

  nameInput.focus()

  $('#sceneCreate').addEventListener('click', async () => {
    const state = $('#sceneCreateState')
    const name = nameInput.value.trim()
    if (!name) {
      state.textContent = '请填写场景名称'
      state.className = 'result err'
      return
    }
    state.textContent = '创建中…'
    state.className = 'result'
    try {
      const data = await fetch('/api/scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, template, tint: tintInput.value }),
      }).then((r) => r.json())
      if (!data.ok) {
        state.textContent = data.error || '创建失败'
        state.className = 'result err'
        return
      }
      sceneItems = data.items
      activeSceneId = data.active
      renderScenes()
      closeModal()
      showToast(`场景「${name}」已创建`, 'ok')
    } catch {
      state.textContent = '创建失败'
      state.className = 'result err'
    }
  })
}

$('#sceneGrid').addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  const del = target.closest<HTMLElement>('[data-del]')
  if (del) {
    event.stopPropagation()
    const item = sceneItems.find((s) => s.id === del.dataset.del)
    if (item) void deleteScene(item)
    return
  }
  const card = target.closest<HTMLElement>('[data-scene]')
  if (!card) return
  const item = sceneItems.find((s) => s.id === card.dataset.scene)
  if (item && item.id !== activeSceneId) void selectScene(item)
})

$('#addScene').addEventListener('click', openSceneCreator)

// ---------- VRMA 动作库（主播技能） ----------
interface VRMAItem {
  action: string; name: string; icon: string; category: string;
  desc: string; bound: boolean; file?: string; url?: string; loop: boolean;
}
interface VRMAGroup { name: string; desc: string; items: VRMAItem[]; total: number }

let vrmaGroups: VRMAGroup[] = []
let vrmaDetailTarget: HTMLElement | null = null  // hover 目标
let vrmaPage = 1
let vrmaPageSize = 20
let vrmaTotal = 0
let vrmaTotalPages = 1
let vrmaSearch = ''
let vrmaSearchTimer: ReturnType<typeof setTimeout> | null = null

function renderVRMA() {
  const content = $('#vrmaContent')
  if (!vrmaGroups.length) {
    content.innerHTML = '<span class="file-empty">没有匹配的动作</span>'
    return
  }
  content.innerHTML = vrmaGroups.map((g) => `
    <div class="vrma-group" data-category="${escapeHtml(g.name)}">
      <div class="vrma-group-head">
        <h3>${escapeHtml(g.name)}</h3>
        <span class="vrma-group-count">${g.items.filter((i) => i.bound).length}/${g.total}</span>
      </div>
      <div class="vrma-group-toolbar">
        <input class="vrma-group-search" data-category="${escapeHtml(g.name)}" placeholder="搜索${escapeHtml(g.name)}…" />
      </div>
      <p class="vrma-group-desc">${escapeHtml(g.desc)}</p>
      <div class="vrma-grid">
        ${g.items.map((it) => renderVRMACard(it)).join('')}
      </div>
      <div class="vrma-group-pagination" data-category="${escapeHtml(g.name)}"></div>
    </div>
  `).join('')

  // 渲染每个分类的分页
  for (const g of vrmaGroups) {
    const totalPages = Math.ceil(g.total / vrmaPageSize)
    const pagination = content.querySelector(`.vrma-group-pagination[data-category="${g.name}"]`)
    if (pagination && totalPages > 1) {
      let html = ''
      if (vrmaPage > 1) {
        html += `<button class="page-btn" data-page="${vrmaPage - 1}" data-category="${escapeHtml(g.name)}">上一页</button>`
      }
      const start = Math.max(1, vrmaPage - 2)
      const end = Math.min(totalPages, vrmaPage + 2)
      for (let i = start; i <= end; i++) {
        html += `<button class="page-btn ${i === vrmaPage ? 'is-active' : ''}" data-page="${i}" data-category="${escapeHtml(g.name)}">${i}</button>`
      }
      if (vrmaPage < totalPages) {
        html += `<button class="page-btn" data-page="${vrmaPage + 1}" data-category="${escapeHtml(g.name)}">下一页</button>`
      }
      pagination.innerHTML = html
    }
  }
}

function renderVRMAPagination() {
  // 不再使用全局分页，改为每个分类独立分页
}

$('#vrmaContent').addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLElement>('.page-btn')
  if (!btn) return
  const page = parseInt(btn.dataset.page || '1', 10)
  const category = btn.dataset.category || ''
  if (page !== vrmaPage) {
    vrmaPage = page
    loadVRMA(category)
  }
})

$('#vrmaContent').addEventListener('input', (event) => {
  const input = (event.target as HTMLInputElement).closest<HTMLInputElement>('.vrma-group-search')
  if (!input) return
  const category = input.dataset.category || ''
  const value = input.value
  if (vrmaSearchTimer) clearTimeout(vrmaSearchTimer)
  vrmaSearchTimer = setTimeout(() => {
    vrmaSearch = value.trim()
    vrmaPage = 1  // 搜索时重置到第一页
    loadVRMA(category)
  }, 300)
})

// 卡片交互只注册一次，避免每次重渲染叠加监听
$('#vrmaContent').addEventListener('mouseover', handleVRMAHover)
$('#vrmaContent').addEventListener('mouseout', handleVRMAOut)
$('#vrmaContent').addEventListener('click', handleVRMAClick)

function renderVRMACard(it: VRMAItem): string {
  const bound = it.bound
  const file = it.file ?? ''
  return `
  <div class="vrma-card ${bound ? 'is-bound' : ''}" data-action="${escapeHtml(it.action)}" tabindex="0">
    <div class="vrma-thumb">${icon(it.icon || 'cube', 20)}</div>
    <div class="vrma-info">
      <div class="vrma-name">${escapeHtml(it.name)}</div>
    </div>
    <span class="vrma-status">${bound ? 'VRMA' : '程序化'}</span>
    ${bound ? `<button class="vrma-del" data-vrma-del="${escapeHtml(it.action)}" title="解绑">解绑</button>` : ''}
  </div>`
}

function findItem(action: string): VRMAItem | undefined {
  for (const g of vrmaGroups) {
    const item = g.items.find((i) => i.action === action)
    if (item) return item
  }
  return undefined
}

function handleVRMAHover(event: MouseEvent) {
  const card = (event.target as HTMLElement).closest<HTMLElement>('.vrma-card')
  if (!card) return
  const action = card.dataset.action!
  const item = findItem(action)
  if (!item) return
  vrmaDetailTarget = card
  showVRMADetail(card, item)
}

function handleVRMAOut(event: MouseEvent) {
  const card = (event.target as HTMLElement).closest<HTMLElement>('.vrma-card')
  const detail = $('#vrmaDetail')
  if (!card || !detail) return
  // 鼠标移出卡片且不在 detail 上 → 隐藏
  const related = event.relatedTarget as Node | null
  if (!related || (!card.contains(related) && !detail.contains(related))) {
    detail.hidden = true
    vrmaDetailTarget = null
  }
}

function showVRMADetail(card: HTMLElement, item: VRMAItem) {
  const detail = $('#vrmaDetail')
  const rect = card.getBoundingClientRect()
  const container = card.closest('#vrmaContent')?.getBoundingClientRect() ?? document.body.getBoundingClientRect()

  detail.innerHTML = `
    <div class="detail-head">
      <span class="detail-thumb">${icon(item.icon || 'cube', 24)}</span>
      <div class="detail-title">
        <div class="detail-name">${escapeHtml(item.name)}</div>
        <div class="detail-action">${escapeHtml(item.action)}</div>
      </div>
    </div>
    <p class="detail-desc">${escapeHtml(item.desc)}</p>
    <div class="detail-meta">
      <span class="meta-row"><span class="meta-label">分类</span><span>${escapeHtml(item.category)}</span></span>
      <span class="meta-row"><span class="meta-label">状态</span><span>${item.bound ? `✓ ${escapeHtml(item.file || '已绑定')}` : '未绑定 VRMA，使用程序化姿势'}</span></span>
      <span class="meta-row"><span class="meta-label">循环</span><span>${item.loop ? '是' : '否'}</span></span>
    </div>
    ${item.url ? `<video class="detail-preview" src="${item.url}" muted autoplay loop playsinline></video>` : ''}
    ${item.bound ? `<button class="detail-del" data-vrma-del="${escapeHtml(item.action)}" type="button">解绑</button>` : ''}
  `
  detail.hidden = false

  // 定位：卡片右侧，不超出视窗
  const cardRight = rect.right - container.left
  const cardTop = rect.top - container.top
  const left = Math.min(cardRight + 12, container.width - 300 - 16)
  const top = Math.max(0, Math.min(cardTop, container.height - detail.offsetHeight - 16))
  detail.style.left = `${left}px`
  detail.style.top = `${top}px`
}

async function handleVRMAClick(event: MouseEvent) {
  const delBtn = (event.target as HTMLElement).closest<HTMLElement>('[data-vrma-del]')
  if (delBtn) {
    event.stopPropagation()
    const action = delBtn.dataset.vrmaDel!
    if (!confirm(`解绑动作「${action}」的 VRMA？文件会一起删掉。`)) return
    const data = await fetch(`/api/vrmas/${encodeURIComponent(action)}`, { method: 'DELETE' }).then((r) => r.json())
    if (data.ok) {
      updateVRMAState(data)
      renderVRMA()
      $('#vrmaDetail').hidden = true
      showToast('已解绑', 'ok')
    } else {
      showToast('解绑失败', 'err')
    }
    return
  }
  // 点卡片本体 → 编辑
  const card = (event.target as HTMLElement).closest<HTMLElement>('.vrma-card')
  if (!card) return
  const item = findItem(card.dataset.action || '')
  if (item) openVRMAEditor(item)
}

async function loadVRMA(category?: string) {
  try {
    const params = new URLSearchParams({
      page: String(vrmaPage),
      page_size: String(vrmaPageSize),
    })
    if (vrmaSearch) params.set('search', vrmaSearch)
    if (category) params.set('category', category)
    const data = await fetch(`/api/vrmas?${params}`).then((r) => r.json())
    updateVRMAState(data)
    renderVRMA()
  } catch {
    showToast('动作模板加载失败', 'err')
  }
}

/** 从 API 响应更新 VRMA 状态 */
function updateVRMAState(data: { categories?: VRMAGroup[]; total?: number; total_pages?: number; page?: number }) {
  vrmaGroups = (data.categories || []).map((g) => ({
    ...g,
    total: g.total ?? g.items.length,
  }))
  vrmaTotal = data.total ?? 0
  vrmaTotalPages = data.total_pages ?? 1
  if (data.page) vrmaPage = data.page
}

// ---------- 新增 / 编辑弹窗 ----------
const vrmaModal = $('#vrmaModal')
/** 空字符串表示新增，否则是正在编辑的动作名 */
let editingAction = ''

function renderCategoryOptions(current: string) {
  const set = new Set<string>(['基础动作', '互动动作', '情绪动作', '自定义'])
  for (const g of vrmaGroups) set.add(g.name)
  if (current) set.add(current)
  const select = $('#vrmaNewCategory') as HTMLSelectElement
  select.innerHTML = Array.from(set)
    .map((c) => `<option value="${escapeHtml(c)}" ${c === current ? 'selected' : ''}>${escapeHtml(c)}</option>`)
    .join('')
}

function openVRMAModal() {
  editingAction = ''
  const act = $('#vrmaNewAction') as HTMLInputElement
  const nm = $('#vrmaNewName') as HTMLInputElement
  const desc = $('#vrmaNewDesc') as HTMLInputElement
  const f = $('#vrmaNewFile') as HTMLInputElement
  const loop = $('#vrmaNewLoop') as HTMLInputElement
  act.value = ''; nm.value = ''; desc.value = ''; f.value = ''
  act.disabled = false
  loop.checked = false
  renderCategoryOptions('自定义')
  $('#vrmaModalTitle').textContent = '新增技能'
  $('#vrmaUnbind').hidden = true
  $('#vrmaResult').textContent = ''
  vrmaModal.hidden = false
  act.focus()
}

function openVRMAEditor(item: VRMAItem) {
  editingAction = item.action
  const act = $('#vrmaNewAction') as HTMLInputElement
  const nm = $('#vrmaNewName') as HTMLInputElement
  const desc = $('#vrmaNewDesc') as HTMLInputElement
  const f = $('#vrmaNewFile') as HTMLInputElement
  const loop = $('#vrmaNewLoop') as HTMLInputElement
  act.value = item.action
  act.disabled = true
  nm.value = item.name
  desc.value = item.desc || ''
  f.value = ''
  loop.checked = item.loop
  renderCategoryOptions(item.category)
  $('#vrmaModalTitle').textContent = `编辑技能 · ${item.name}`
  $('#vrmaUnbind').hidden = !item.bound
  $('#vrmaResult').textContent = ''
  vrmaModal.hidden = false
  nm.focus()
}

function closeVRMAModal() {
  vrmaModal.hidden = true
  editingAction = ''
}

$('#addVRMA').addEventListener('click', openVRMAModal)
vrmaModal.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).dataset.closeModal !== undefined || e.target === vrmaModal) closeVRMAModal()
})

$('#vrmaUnbind').addEventListener('click', async () => {
  if (!editingAction) return
  if (!confirm(`解绑动作「${editingAction}」的 VRMA？文件会一起删掉。`)) return
  const data = await fetch(`/api/vrmas/${encodeURIComponent(editingAction)}`, { method: 'DELETE' }).then((r) => r.json())
  if (data.ok) {
    updateVRMAState(data)
    renderVRMA()
    closeVRMAModal()
    showToast('已解绑', 'ok')
  } else {
    showToast('解绑失败', 'err')
  }
})

$('#vrmaSubmit').addEventListener('click', async () => {
  const action = ($('#vrmaNewAction') as HTMLInputElement).value.trim()
  const name = ($('#vrmaNewName') as HTMLInputElement).value.trim() || action
  const category = ($('#vrmaNewCategory') as HTMLSelectElement).value
  const desc = ($('#vrmaNewDesc') as HTMLInputElement).value.trim()
  const loop = ($('#vrmaNewLoop') as HTMLInputElement).checked
  const fileInput = $('#vrmaNewFile') as HTMLInputElement
  const file = fileInput.files?.[0]
  const result = $('#vrmaResult')

  if (!action) { result.textContent = '请填动作标识'; result.className = 'result err'; return }
  if (!editingAction && !file) { result.textContent = '请选一个 VRMA 文件'; result.className = 'result err'; return }

  const form = new FormData()
  form.append('action', action)
  form.append('name', name)
  form.append('loop', String(loop))
  form.append('category', category)
  form.append('desc', desc)
  if (file) form.append('file', file)

  result.textContent = '保存中…'
  result.className = 'result'
  try {
    const data = await fetch('/api/vrmas/upload', { method: 'POST', body: form }).then((r) => r.json())
    if (data.ok) {
      updateVRMAState(data)
      renderVRMA()
      closeVRMAModal()
      showToast(`已保存 ${name}`, 'ok')
    } else {
      result.textContent = data.error || '保存失败'
      result.className = 'result err'
    }
  } catch {
    result.textContent = '保存失败'
    result.className = 'result err'
  }
})

// ---------- 事件绑定 ----------
let abilityMeta: Ability[] = []
let bindingEventsMeta: BindingEvent[] = []
let bindings: Record<string, EventBinding> = {}
let commentRules: CommentRule[] = []

function defaultBinding(): EventBinding {
  return { ability: 'talk', emotion: 'happy', speak: true, text: '', priority: 5 }
}

/** 技能下拉：回话 + 内置技能 + VRMA 动作库（按分类分组） */
function skillChoices(): { category: string; value: string; label: string; icon: string }[] {
  const out: { category: string; value: string; label: string; icon: string }[] = []
  const seen = new Set<string>()
  const push = (category: string, value: string, label: string, iconName = 'cube') => {
    if (!value || seen.has(value)) return
    seen.add(value)
    out.push({ category, value, label, icon: iconName })
  }
  push('回话', 'talk', '回话', 'chat')
  for (const a of abilityMeta) {
    if (a.kind === 'speak') continue
    push('内置动作', a.action || a.id, a.name, a.icon || 'cube')
  }
  for (const g of vrmaGroups) for (const it of g.items) push(g.name, it.action, it.name, it.icon || 'cube')
  return out
}

function skillOptionsHtml(selected: string): string {
  const choices = skillChoices()
  const stale =
    selected && !choices.some((c) => c.value === selected)
      ? `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)}</option>`
      : ''
  const groups = new Map<string, { value: string; label: string }[]>()
  for (const c of choices) {
    const list = groups.get(c.category) || []
    list.push({ value: c.value, label: c.label })
    groups.set(c.category, list)
  }
  return (
    stale +
    Array.from(groups)
      .map(
        ([category, list]) =>
          `<optgroup label="${escapeHtml(category)}">${list
            .map(
              (c) =>
                `<option value="${escapeHtml(c.value)}" ${c.value === selected ? 'selected' : ''}>${escapeHtml(c.label)}</option>`,
            )
            .join('')}</optgroup>`,
      )
      .join('')
  )
}

/** 静默待机已选动作的图标胶囊 */
function idleChipsHtml(list: string[]): string {
  const choices = skillChoices()
  const chips = list
    .map((action) => {
      const c = choices.find((x) => x.value === action)
      return `<span class="idle-chip">
        ${icon(c?.icon || 'cube', 14)}
        <span data-idle-label>${escapeHtml(c?.label || action)}</span>
        <button type="button" data-idle-remove="${escapeHtml(action)}" title="移除">×</button>
      </span>`
    })
    .join('')
  return `${chips}<button type="button" class="idle-add" data-idle-toggle title="添加动作">+</button>`
}

/** 静默待机可选动作菜单（按分类，选中打勾） */
function idleMenuHtml(selected: string[]): string {
  const groups = new Map<string, { value: string; label: string; icon: string }[]>()
  for (const c of skillChoices()) {
    const list = groups.get(c.category) || []
    list.push(c)
    groups.set(c.category, list)
  }
  return Array.from(groups)
    .map(
      ([category, list]) => `<div class="idle-menu-group">
        <div class="idle-menu-title">${escapeHtml(category)}</div>
        ${list
          .map(
            (c) => `<button type="button" class="idle-menu-item ${selected.includes(c.value) ? 'on' : ''}"
              data-idle-pick="${escapeHtml(c.value)}">
              ${icon(c.icon, 14)}
              <span>${escapeHtml(c.label)}</span>
              <span class="idle-menu-check">${selected.includes(c.value) ? '✓' : ''}</span>
            </button>`,
          )
          .join('')}
      </div>`,
    )
    .join('')
}

function refreshIdlePicker(row: HTMLElement) {
  const list = JSON.parse(row.dataset.idle || '[]') as string[]
  const chips = row.querySelector('[data-idle-chips]')
  const menu = row.querySelector('[data-idle-menu]')
  if (chips) chips.innerHTML = idleChipsHtml(list)
  if (menu) menu.innerHTML = idleMenuHtml(list)
}

// 静默待机多选：委托事件只绑定一次
document.getElementById('bindingList')?.addEventListener('click', (e) => {
  const target = e.target as HTMLElement
  const row = target.closest<HTMLElement>('.binding.is-idle')
  if (!row) return
  const list = JSON.parse(row.dataset.idle || '[]') as string[]

  const toggle = target.closest('[data-idle-toggle]')
  if (toggle) {
    const menu = row.querySelector<HTMLElement>('[data-idle-menu]')
    if (menu) menu.hidden = !menu.hidden
    return
  }

  const pick = target.closest<HTMLElement>('[data-idle-pick]')
  if (pick && pick.dataset.idlePick) {
    const action = pick.dataset.idlePick
    const i = list.indexOf(action)
    if (i >= 0) list.splice(i, 1)
    else list.push(action)
    row.dataset.idle = JSON.stringify(list)
    refreshIdlePicker(row)
    return
  }

  const remove = target.closest<HTMLElement>('[data-idle-remove]')
  if (remove && remove.dataset.idleRemove) {
    const i = list.indexOf(remove.dataset.idleRemove)
    if (i >= 0) list.splice(i, 1)
    row.dataset.idle = JSON.stringify(list)
    refreshIdlePicker(row)
  }
})

// 点空白关闭菜单
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement
  if (target.closest('.binding.is-idle')) return
  document.querySelectorAll<HTMLElement>('[data-idle-menu]').forEach((m) => (m.hidden = true))
})

function renderBindings() {
  const box = $('#bindingList')
  const rows = bindingEventsMeta
    .map((ev) => ({ ev, cfg: bindings[ev.key] }))
    .filter((r): r is { ev: BindingEvent; cfg: EventBinding } => Boolean(r.cfg) && !r.cfg!.disabled)
  if (!rows.length) {
    box.innerHTML = '<span class="file-empty">还没有绑定，点右上角新增</span>'
    return
  }
  box.innerHTML = rows
    .map(({ ev, cfg }) => {
      const locked = Boolean(ev.locked)
      if (locked) {
        // 静默待机：可多选动作轮播，不可删除、不回话
        const idleList = cfg.abilities?.length ? cfg.abilities : [cfg.ability]
        return `
      <div class="binding is-idle" data-key="${ev.key}" data-idle='${escapeHtml(JSON.stringify(idleList))}'>
        <div class="binding-event">${escapeHtml(ev.label)}</div>
        <div class="idle-picker">
          <div class="idle-chips" data-idle-chips>${idleChipsHtml(idleList)}</div>
          <div class="idle-menu" data-idle-menu hidden>${idleMenuHtml(idleList)}</div>
        </div>
        <span class="binding-note">多个动作轮播 · 循环 · 不回话</span>
      </div>`
      }
      return `
      <div class="binding" data-key="${ev.key}">
        <div class="binding-event">${escapeHtml(ev.label)}</div>
        <select data-bind-ability>${skillOptionsHtml(cfg.ability)}</select>
        <input type="text" data-bind-text value="${escapeHtml(cfg.text)}"
               placeholder="话术，留空由大模型生成" spellcheck="false" />
        <label class="binding-speak">
          <input type="checkbox" data-bind-speak ${cfg.speak ? 'checked' : ''} />
          <span>回话</span>
        </label>
        <button class="binding-del" type="button" data-bind-del title="删除绑定">×</button>
      </div>`
    })
    .join('')
}

function renderRules() {
  const box = $('#ruleList')
  if (!commentRules.length) {
    box.innerHTML = '<span class="file-empty">还没有关键词</span>'
    return
  }
  box.innerHTML = commentRules
    .map(
      (r, i) => `
      <div class="rule" data-rule="${i}">
        <input class="rule-keyword-input" data-rule-keyword type="text"
               value="${escapeHtml(r.keyword)}" placeholder="关键词" spellcheck="false" />
        <span class="rule-arrow">→</span>
        <select data-rule-ability>${skillOptionsHtml(r.ability)}</select>
        <button class="rule-del" type="button" data-rule-del="${i}" title="删除">×</button>
      </div>`,
    )
    .join('')
}

function collectBindings() {
  const events: Record<string, EventBinding> = {}
  document.querySelectorAll<HTMLElement>('.binding[data-key]').forEach((row) => {
    const key = row.dataset.key!
    const prev = bindings[key] || defaultBinding()
    const textEl = row.querySelector<HTMLInputElement>('[data-bind-text]')
    const speakEl = row.querySelector<HTMLInputElement>('[data-bind-speak]')
    const locked = bindingEventsMeta.find((e) => e.key === key)?.locked
    const idleList = row.dataset.idle ? (JSON.parse(row.dataset.idle) as string[]) : []
    events[key] = {
      ...prev,
      ability: locked ? idleList[0] || prev.ability : row.querySelector<HTMLSelectElement>('[data-bind-ability]')!.value,
      ...(locked ? { abilities: idleList.length ? idleList : [prev.ability] } : {}),
      text: textEl ? textEl.value : prev.text,
      speak: locked ? false : speakEl ? speakEl.checked : prev.speak,
      disabled: false,
      ...(locked ? { locked: true } : {}),
    }
  })
  // 已删除（禁用）的绑定要保留，否则后端会回落到默认值
  for (const [key, cfg] of Object.entries(bindings)) {
    if (!(key in events) && cfg.disabled) events[key] = cfg
  }
  const rules: CommentRule[] = []
  document.querySelectorAll<HTMLElement>('.rule[data-rule]').forEach((row) => {
    const keyword = row.querySelector<HTMLInputElement>('[data-rule-keyword]')!.value.trim()
    if (!keyword) return
    rules.push({
      keyword,
      ability: row.querySelector<HTMLSelectElement>('[data-rule-ability]')!.value,
    })
  })
  return { events, comment_rules: rules }
}

async function loadBindings() {
  try {
    const [ab, bd] = await Promise.all([
      fetch('/api/abilities').then((r) => r.json()),
      fetch('/api/bindings').then((r) => r.json()),
    ])
    abilityMeta = ab.abilities || []
    bindingEventsMeta = ab.events || []
    bindings = bd.bindings?.events || {}
    commentRules = bd.bindings?.comment_rules || []
    renderBindings()
    renderRules()
  } catch {
    showToast('事件绑定加载失败', 'err')
  }
}

$('#bindingList').addEventListener('click', (event) => {
  const del = (event.target as HTMLElement).closest<HTMLElement>('[data-bind-del]')
  if (!del) return
  const key = del.closest<HTMLElement>('[data-key]')?.dataset.key
  if (!key) return
  bindings[key] = { ...(bindings[key] || defaultBinding()), disabled: true }
  renderBindings()
  markDirty()
})

$('#addBinding').addEventListener('click', () => {
  const used = new Set(
    Object.entries(bindings)
      .filter(([, cfg]) => !cfg.disabled)
      .map(([key]) => key),
  )
  const available = bindingEventsMeta.filter((e) => !used.has(e.key))
  if (!available.length) {
    showToast('所有事件都已绑定', 'warn')
    return
  }
  openModal(
    '新增事件绑定',
    `
    <div class="field">
      <label for="newBindKey">直播事件</label>
      <select id="newBindKey">
        ${available.map((e) => `<option value="${e.key}">${escapeHtml(e.label)}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label for="newBindSkill">技能</label>
      <select id="newBindSkill">${skillOptionsHtml('talk')}</select>
    </div>
    <div class="field">
      <label for="newBindText">话术</label>
      <input id="newBindText" type="text" placeholder="留空由大模型生成" spellcheck="false" />
    </div>
    <div class="field-inline">
      <input id="newBindSpeak" type="checkbox" checked />
      <label for="newBindSpeak">同时回话</label>
    </div>
    <div class="field-actions">
      <button class="primary" id="newBindOk" type="button">添加</button>
    </div>
  `,
  )
  $('#newBindOk').addEventListener('click', () => {
    const key = ($('#newBindKey') as HTMLSelectElement).value
    const prev = bindings[key] || defaultBinding()
    bindings[key] = {
      ...prev,
      ability: ($('#newBindSkill') as HTMLSelectElement).value,
      text: ($('#newBindText') as HTMLInputElement).value,
      speak: ($('#newBindSpeak') as HTMLInputElement).checked,
      disabled: false,
    }
    closeModal()
    renderBindings()
    markDirty()
    showToast('已添加，点右上角保存生效', 'ok')
  })
})

$('#addRule').addEventListener('click', () => {
  commentRules.push({ keyword: '', ability: 'dance' })
  renderRules()
  const inputs = document.querySelectorAll<HTMLInputElement>('[data-rule-keyword]')
  inputs[inputs.length - 1]?.focus()
  markDirty()
})

$('#ruleList').addEventListener('click', (event) => {
  const del = (event.target as HTMLElement).closest<HTMLElement>('[data-rule-del]')
  if (!del) return
  commentRules.splice(Number(del.dataset.ruleDel), 1)
  renderRules()
  markDirty()
})

// ---------- 主动叙事 ----------
interface NarrativeTopic {
  id: string
  name: string
  enabled: boolean
  prompt: string
}

let narrativeTopics: NarrativeTopic[] = []

function renderTopics() {
  const box = $('#topicList')
  if (!narrativeTopics.length) {
    box.innerHTML = '<span class="file-empty">还没有话题，点右上角新增</span>'
    return
  }
  box.innerHTML = narrativeTopics
    .map(
      (t, i) => `
      <div class="topic ${t.enabled ? '' : 'is-off'}" data-topic="${i}">
        <div class="topic-head">
          <input class="topic-name" data-topic-name type="text" value="${escapeHtml(t.name)}"
                 placeholder="话题名，如 故事 / 新闻 / 科学" spellcheck="false" />
          <label class="switch topic-switch" title="${t.enabled ? '已启用' : '已停用'}">
            <input type="checkbox" data-topic-enabled ${t.enabled ? 'checked' : ''} />
            <span class="track"></span>
          </label>
          <button class="topic-del" type="button" data-topic-del="${i}" title="删除话题">×</button>
        </div>
        <textarea class="topic-prompt" data-topic-prompt rows="4"
                  placeholder="内置提示词，主播拿它让大模型生成内容">${escapeHtml(t.prompt)}</textarea>
        <div class="topic-foot">${t.enabled ? '已启用' : '已停用'}</div>
      </div>`,
    )
    .join('')
}

function collectNarrative() {
  const topics: NarrativeTopic[] = []
  document.querySelectorAll<HTMLElement>('.topic[data-topic]').forEach((row) => {
    const name = row.querySelector<HTMLInputElement>('[data-topic-name]')!.value.trim()
    const prompt = row.querySelector<HTMLTextAreaElement>('[data-topic-prompt]')!.value.trim()
    if (!name || !prompt) return
    topics.push({
      id: narrativeTopics[Number(row.dataset.topic)]?.id || '',
      name,
      enabled: row.querySelector<HTMLInputElement>('[data-topic-enabled]')!.checked,
      prompt,
    })
  })
  return {
    enabled: ($('#narrativeEnabled') as HTMLInputElement).checked,
    idle: Number(($('#narrativeIdle') as HTMLInputElement).value) || 45,
    topics,
  }
}

async function loadNarrative() {
  try {
    const data = await fetch('/api/narrative').then((r) => r.json())
    const cfg = data.config || {}
    ;($('#narrativeEnabled') as HTMLInputElement).checked = cfg.enabled !== false
    ;($('#narrativeIdle') as HTMLInputElement).value = String(cfg.idle ?? 45)
    narrativeTopics = cfg.topics || []
    renderTopics()
  } catch {
    showToast('主动叙事配置加载失败', 'err')
  }
}

$('#topicList').addEventListener('click', (event) => {
  const del = (event.target as HTMLElement).closest<HTMLElement>('[data-topic-del]')
  if (!del) return
  narrativeTopics = collectNarrative().topics
  narrativeTopics.splice(Number(del.dataset.topicDel), 1)
  renderTopics()
  markDirty()
})

// 单个话题启用/停用：即时更新卡片状态
$('#topicList').addEventListener('change', (event) => {
  const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-topic-enabled]')
  if (!input) return
  const card = input.closest<HTMLElement>('.topic')
  card?.classList.toggle('is-off', !input.checked)
  const foot = card?.querySelector<HTMLElement>('.topic-foot')
  if (foot) foot.textContent = input.checked ? '已启用' : '已停用'
})

$('#addTopic').addEventListener('click', () => {
  narrativeTopics = collectNarrative().topics
  narrativeTopics.push({ id: '', name: '', enabled: true, prompt: '' })
  renderTopics()
  const inputs = document.querySelectorAll<HTMLInputElement>('[data-topic-name]')
  inputs[inputs.length - 1]?.focus()
  markDirty()
})

// ---------- 说明气泡：圆形 ? 展开 / 收起 ----------
document.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLElement>('[data-help]')
  if (!btn) return
  const note = btn.closest('.group')?.querySelector<HTMLElement>('.section-note')
  if (!note) return
  note.hidden = !note.hidden
  btn.classList.toggle('is-open', !note.hidden)
})

// ---------- 语音包 ----------
let voices: Voice[] = []
let dialects: Dialect[] = []
let selectedVoice = ''
let globalPersona = ''

function dialectOf(voiceId: string): Dialect | undefined {
  return dialects.find((d) => d.voice === voiceId)
}

function splitVoiceName(name: string): { title: string; sub: string } {
  const parts = name.split('·').map((s) => s.trim())
  return { title: parts[0] || name, sub: parts.slice(1).join(' · ') }
}

function renderVoices() {
  const grid = $('#voiceGrid')
  grid.innerHTML = ''
  for (const voice of voices) {
    const { title, sub } = splitVoiceName(voice.name)
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'voice-card' + (voice.id === selectedVoice ? ' is-active' : '')
    card.dataset.voice = voice.id
    card.setAttribute('aria-pressed', String(voice.id === selectedVoice))
    card.innerHTML = `
      <span class="voice-card-icon">${icon('waves', 20)}</span>
      <span class="voice-card-title">${escapeHtml(title)}</span>
      <span class="voice-card-sub">${escapeHtml(sub)}</span>
    `
    grid.appendChild(card)
  }
}

function selectVoice(id: string) {
  selectedVoice = id
  ;($('#tts_voice') as HTMLInputElement).value = id
  renderVoices()
}

// 弹窗里的人设写回本地状态（不直接落库）
function applyPersona(id: string, persona: string) {
  const dialect = dialectOf(id)
  if (dialect) {
    dialect.persona = persona
    dirtyDialects.add(dialect.key)
  }
  globalPersona = persona
  ;($('#personaText') as HTMLTextAreaElement).value = persona
}

function openVoiceDetail(id: string) {
  const voice = voices.find((v) => v.id === id)
  const dialect = dialectOf(id)
  const { title, sub } = splitVoiceName(voice?.name || id)
  openModal(
    `${title}${sub ? ' · ' + sub : ''}`,
    `
    <div class="modal-voice-id">${escapeHtml(id)}</div>
    <div class="field">
      <label for="v_persona">人设提示词${dialect ? '（方言专属，会覆盖全局）' : '（使用全局人设）'}</label>
      <textarea id="v_persona" spellcheck="false">${escapeHtml(dialect ? dialect.persona : globalPersona)}</textarea>
    </div>
    <div class="field-actions">
      <button class="primary" id="v_apply" type="button">设为主播声音</button>
      <button class="ghost" id="v_test" type="button">试听</button>
      <span class="result" id="v_state"></span>
    </div>
  `,
  )

  const state = $('#v_state')

  $('#v_apply').addEventListener('click', () => {
    selectVoice(id)
    applyPersona(id, ($('#v_persona') as HTMLTextAreaElement).value)
    markDirty()
    closeModal()
    showToast('已暂存，点右上角「保存配置」生效', 'ok')
  })

  $('#v_test').addEventListener('click', async () => {
    state.textContent = '正在合成…'
    state.className = 'result'
    selectVoice(id)
    applyPersona(id, ($('#v_persona') as HTMLTextAreaElement).value)
    markDirty()
    await save(true)
    try {
      const text = ($('#ttsText') as HTMLInputElement).value.trim()
      const data = await postJSON('/api/config/test-tts', { text })
      if (data.ok) {
        state.textContent = `试听中 · ${data.voice}`
        state.className = 'result ok'
        new Audio(data.audio).play().catch(() => {
          state.textContent = '音频已生成，浏览器阻止了自动播放，请再点一次'
          state.className = 'result err'
        })
      } else {
        state.textContent = `失败：${data.error}`
        state.className = 'result err'
      }
    } catch {
      state.textContent = '失败：无法连接后端'
      state.className = 'result err'
    }
  })
}

$('#voiceGrid').addEventListener('click', (event) => {
  const card = (event.target as HTMLElement).closest<HTMLElement>('[data-voice]')
  if (!card) return
  selectVoice(card.dataset.voice!)
  openVoiceDetail(card.dataset.voice!)
})

async function testTts() {
  const result = $('#ttsResult')
  result.textContent = '正在合成…'
  result.className = 'result'
  globalPersona = ($('#personaText') as HTMLTextAreaElement).value
  await save(true)
  try {
    const text = ($('#ttsText') as HTMLInputElement).value.trim()
    const data = await postJSON('/api/config/test-tts', { text })
    if (data.ok) {
      result.textContent = `试听中 · ${data.voice}`
      result.className = 'result ok'
      new Audio(data.audio).play().catch(() => {
        result.textContent = '音频已生成，浏览器阻止了自动播放，请再点一次'
        result.className = 'result err'
      })
    } else {
      result.textContent = `失败：${data.error}`
      result.className = 'result err'
    }
  } catch {
    result.textContent = '失败：无法连接后端'
    result.className = 'result err'
  }
}

// ---------- Markdown 编辑 / 预览切换 ----------
document.addEventListener('click', (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLElement>('.md-tab')
  if (!tab) return
  const editor = tab.closest('.md-editor')
  if (!editor) return
  const mode = tab.dataset.mode
  editor.querySelectorAll('.md-tab').forEach((t) => t.classList.toggle('is-active', t === tab))
  const source = editor.querySelector<HTMLTextAreaElement>('[data-md-source]')!
  const preview = editor.querySelector<HTMLElement>('[data-md-preview]')!
  if (mode === 'preview') {
    preview.innerHTML = renderMarkdown(source.value)
    source.hidden = true
    preview.hidden = false
  } else {
    source.hidden = false
    preview.hidden = true
  }
})

// ---------- 修改监听：主区任何字段变动都标记未保存 ----------
$('.main').addEventListener('input', (event) => {
  const target = event.target as HTMLElement
  if (target.closest('#modal')) return
  if (target.matches('[data-field], [data-bind-text], [data-bind-ability], [data-bind-speak], [data-rule-keyword], [data-rule-ability], [data-narrative], [data-topic-name], [data-topic-prompt], [data-topic-enabled], [data-memory]')) {
    markDirty()
  }
})

// ---------- 导航高亮 ----------
const navItems = Array.from(document.querySelectorAll<HTMLAnchorElement>('.nav-item'))

function setActiveByHash(hash: string) {
  for (const item of navItems) {
    item.classList.toggle('active', item.getAttribute('href') === hash)
  }
}

navItems.forEach((item) => {
  item.addEventListener('click', () => setActiveByHash(item.getAttribute('href') || ''))
})

const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) setActiveByHash(`#${entry.target.id}`)
    }
  },
  { rootMargin: '-15% 0px -72% 0px' },
)
document.querySelectorAll('.group').forEach((g) => observer.observe(g))

// ---------- 交互绑定 ----------
saveBtn.addEventListener('click', () => void save())
$('#testTts').addEventListener('click', () => void testTts())

// ---------- 启动 ----------
void (async () => {
  try {
    const [voiceData, dialectData] = await Promise.all([
      fetch('/api/config/voices').then((r) => r.json()),
      fetch('/api/dialects').then((r) => r.json()),
    ])
    voices = voiceData.voices || []
    dialects = dialectData.dialects || []
  } catch {
    showToast('语音包加载失败', 'err')
  }

  const config = await loadConfig()
  if (config) {
    globalPersona = String(config.persona || '')
    selectedVoice = String(config.tts_voice || '')
  }
  renderVoices()

  await Promise.all([
    loadModels(), loadMemoryConfig(), loadMemoryTop(), loadWordConfig(), loadBlacklist(),
    loadMusicLibrary(), loadAvatars(), loadScenes(), loadVRMA(), loadBindings(), loadNarrative(),
  ])
  // VRMA 动作库与事件绑定并行加载，技能下拉需要合并两者选项
  renderBindings()
  setActiveByHash('#agent')
})()
