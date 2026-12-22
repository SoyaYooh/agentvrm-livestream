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
        <button class="model_card" type="button" data-role="${role.key}">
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
    if (target.matches('.modal-card')) return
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
let vrmaDetailTarget: HTMLElement | null = null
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
    vrmaPage = 1
    loadVRMA(category)
  }, 300)
})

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

  const cardRight = rect.right - container.left
  const cardTop = rect.top - container.top
  const left = Math.min(cardRight + 12, container.width - 300 - 16)
  const top = Math.max(0, Math.min(cardTop, container.height - detail.offsetHeight - 16))
  detail.style.left = `${left}px`
  detail.style.top = `${top}px`
}

async function handleVRMAClick(event: MouseEvent) {
  const delBtn = (event.target as HTMLElement).closest<HTMLElement>('[data-v}