/**
 * 测试用户页面 - 独立页面，用于模拟直播事件
 */

const $ = (sel: string): HTMLElement | null => document.querySelector(sel)

interface TestRole {
  key: string
  label: string
  icon: string
  description: string
  user_id: string
  user_name: string
  sample_comment: string
}

const EVENT_LABELS: Record<string, string> = {
  comment: '弹幕', follow: '关注', gift: '礼物', like: '点赞',
  enter: '进场', share: '分享', unfollow: '取关',
}

let testRoles: TestRole[] = []
let selectedRole = ''
let testEventLog: Array<{ time: string; role: string; name: string; event: string; detail: string; blocked: boolean }> = []

function renderRoles() {
  const grid = $('#testRoleGrid')
  if (!grid) return
  
  grid.innerHTML = testRoles.map((role) => `
    <div class="test-role-card ${role.key === selectedRole ? 'is-active' : ''}" data-role="${role.key}">
      <div class="role-icon">${getIcon(role.icon)}</div>
      <div class="role-name">${role.label}</div>
      <div class="role-desc">${role.description}</div>
    </div>
  `).join('')

  grid.querySelectorAll('.test-role-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectedRole = card.getAttribute('data-role') || ''
      renderRoles()
      updateUserInfo()
    })
  })
}

function getIcon(name: string): string {
  const icons: Record<string, string> = {
    heart: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1L9 9l-7-4 4 13h12l4-13-7 4-3-8zm0 18a2 2 0 110-4 2 2 0 010 4z"/></svg>',
    ghost: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C7.58 2 4 5.58 4 10v12l2-2 2 2 2-2 2 2 2-2 2 2 2-2V10c0-4.42-3.58-8-8-8zm-2 12a2 2 0 110-4 2 2 0 010 4zm4 0a2 2 0 110-4 2 2 0 010 4z"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm0-14c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm0 10c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2z"/></svg>',
    shake: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>',
  }
  return icons[name] || icons.user
}

function updateUserInfo() {
  const role = testRoles.find((r) => r.key === selectedRole)
  if (!role) return

  const userIdInput = $('#testUserId') as HTMLInputElement | null
  const userNameInput = $('#testUserName') as HTMLInputElement | null
  const commentInput = $('#testComment') as HTMLTextAreaElement | null

  if (!userIdInput || !userNameInput || !commentInput) return

  userIdInput.value = role.user_id
  userNameInput.value = role.user_name
  commentInput.value = role.sample_comment
}

async function loadTestRoles() {
  try {
    const res = await fetch('/api/test-users')
    const data = await res.json()
    testRoles = data.roles || []
    if (testRoles.length > 0) {
      selectedRole = testRoles[0].key
    }
    renderRoles()
    updateUserInfo()
  } catch (err) {
    showToast('角色加载失败', 'err')
  }
}

function renderEventLog() {
  const log = $('#testEventLog')
  if (!log) return
  
  if (!testEventLog.length) {
    log.innerHTML = '<div class="table-empty">尚未发送测试事件。</div>'
    return
  }

  log.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>时间</th>
          <th>角色</th>
          <th>观众</th>
          <th>事件</th>
          <th>详情</th>
          <th>结果</th>
        </tr>
      </thead>
      <tbody>
        ${testEventLog.map((item) => `
          <tr>
            <td>${item.time}</td>
            <td>${item.role}</td>
            <td>${item.name}</td>
            <td>${item.event}</td>
            <td>${item.detail}</td>
            <td class="${item.blocked ? 'err' : ''}">${item.blocked ? '已拦截' : '已进入主链路'}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `
}

async function sendTestEvent() {
  const eventType = ($('#testEventType') as HTMLSelectElement | null)?.value
  const userId = (($('#testUserId') as HTMLInputElement | null)?.value || '').trim()
  const userName = (($('#testUserName') as HTMLInputElement | null)?.value || '').trim()

  if (!eventType || !userId || !userName) {
    showToast('请填写用户 ID 和昵称', 'err')
    return
  }

  const payload: Record<string, unknown> = {
    role: selectedRole,
    user_id: userId,
    user_name: userName,
    event_type: eventType,
  }

  if (eventType === 'comment') {
    const comment = (($('#testComment') as HTMLTextAreaElement | null)?.value || '').trim()
    if (!comment) {
      showToast('请输入弹幕内容', 'err')
      return
    }
    payload.content = comment
  } else if (eventType === 'gift') {
    payload.gift_name = (($('#testGiftName') as HTMLInputElement | null)?.value || '').trim()
    payload.gift_count = parseInt(($('#testGiftCount') as HTMLInputElement | null)?.value || '1', 10)
    payload.gift_value = parseInt(($('#testGiftValue') as HTMLInputElement | null)?.value || '0', 10)
  } else if (eventType === 'like') {
    payload.like_count = parseInt(($('#testLikeCount') as HTMLInputElement | null)?.value || '1', 10)
  }

  const state = $('#testEventState')
  if (state) {
    state.textContent = '发送中...'
    state.className = 'result'
  }

  try {
    const res = await fetch('/api/test-users/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json()

    if (data.ok) {
      const blocked = Boolean(data.blocked)
      if (state) {
        state.textContent = blocked ? '已拦截' : '已发送'
        state.className = blocked ? 'result err' : 'result ok'
      }

      const role = testRoles.find((r) => r.key === selectedRole)
      const detail = eventType === 'comment' ? payload.content as string
        : eventType === 'gift' ? `${payload.gift_name} × ${payload.gift_count}`
        : eventType === 'like' ? `${payload.like_count} 次`
        : '-'
      testEventLog.unshift({
        time: new Date().toLocaleTimeString(),
        role: role?.label || selectedRole,
        name: userName,
        event: EVENT_LABELS[eventType] || eventType,
        detail,
        blocked,
      })
      if (testEventLog.length > 20) testEventLog.pop()
      renderEventLog()

      showToast(blocked ? '事件已被拦截' : '事件已发送', blocked ? 'err' : 'ok')
    } else {
      if (state) {
        state.textContent = data.error || '发送失败'
        state.className = 'result err'
      }
      showToast('发送失败', 'err')
    }
  } catch}