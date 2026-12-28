// HEYHED 로컬 부분(Claude Code): 「새 항목 있음」 신호를 받는 수신 프로그램을 세션마다 띄우고, 입장권을 건넨다.
// - add-on용 입구(`heyhed-addon`)의 tool은 이 확장만 부른다. 개인 AI(모델)에게는 내놓지 않는다(`tool.offer`).
// - 입장권은 앱이 보관한 로그인으로 받는다(`$.mcp.call`, AI의 차례를 쓰지 않는다). 수신 프로그램이 알려 준 파일 한 개에 쓰고, 수신 프로그램이 읽고 지운다.
// - 입장권을 기록하거나 화면에 보이지 않는다.
// 알림 표시: HEYHED에 연결한 작업 폴더의 세션에서만 보인다.
// - 도착 알림(토스트)과 입력칸 위 건수(띠). 알림의 내용은 보이지 않는다(웹 알림함에서 본다).
// - 읽지 않은 알림 수: 신호가 오거나 구독이 서면, 폴더를 맡은 세션의 확장이 서버에 물어 `~/.heyhed/claude-code/heyhed-local/notice/unread.json`에 쓴다.
//   패널을 열거나 새로고침해 받은 수도 같은 파일에 쓴다. 그래서 실시간 알림이 끊겨도 새로고침하면 띠의 수가 맞는다(그때의 시각을 함께 보인다).
//   같은 폴더의 다른 세션도 이 파일과 수신 상태 파일(`notice/<folder id>.json`)을 2초마다 읽어 같게 보인다.
// - 실시간으로 받지 못하는 동안 띠는 한 줄로 「실시간 알림 끊김」을 밝히고, 마지막으로 받은 수가 있으면 그 시각과 함께 보인다.
//   끊긴 까닭(실시간 알림 서버 · HEYHED 서버 · 로그아웃 등)은 패널의 안내에 보인다. 로그아웃처럼 기다려도 풀리지 않는 까닭이면 수는 보이지 않는다.
// 질의응답 패널(`/heyhed-panel`, 띠의 「패널 열기」, 대화를 오른쪽 클릭한 메뉴의 「HEYHED 패널 열기」): 참여한 모든 프로젝트의 쓰레드를 프로젝트마다 묶어 보인다.
// - 「무엇을 보일지」는 두 앱이 같이 쓰는 `./panel-view`가 정하고, 여기서는 그리기와 서버 묻기만 한다.
// - 내용은 열 때 · 새로고침을 누를 때 · 패널이 열린 동안 알림 수가 바뀔 때 서버에 묻는다. 세션 메모리에만 두고 파일에 쓰지 않는다.
// - 쓰레드가 많을 수 있어 나눠 읽는다: 프로젝트마다 첫 쪽, 「이전 쓰레드 더 보기」로 다음 쪽, 쓰레드를 펼칠 때 메시지 새 쪽,
//   「이전 메시지 더 보기」로 더 오래된 쪽. 패널 끝까지 스크롤했다는 알림이 오면(앱이 보내는 경우) 마지막 프로젝트의 다음 쪽을 읽는다.
// - 쓰레드를 펼치면 그 쓰레드의 알림을 읽음으로 바꾼다(점이 사라진다).
// - 답장하기: 이 세션의 폴더에 연결된 프로젝트의 쓰레드에만 있다. 입력칸을 채우기만 하고 보내는 것은 사람이 한다.
//   그 쓰레드를 마지막으로 다룬 세션(답장하기 · 질문 · 메시지를 보낸 세션)이 다른 세션이면, 그 세션과 지금 이 세션 가운데 고른다.
//   그 세션이 보관됐거나 지워졌으면(Claude 앱이 세션마다 두는 파일로 본다. 공식 API가 아니다) 지금 이 세션을 권한다.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'
import type { Notice, QaAsk, QaFilter, QaLoads, QaMessages, QaPanel, QaView } from '../types'
import {
  addMessagePage,
  addThreadPage,
  bodyParts,
  buildPanel,
  countLabel,
  downCountLine,
  findThread,
  markThreadSeen,
  panelProblemKey,
  PANEL_TEXT,
  projectOpen,
  refreshView,
  replyText,
  threadsToRead,
  webInboxUrl,
  type PanelAction,
  type PanelCard,
  type PanelLoad,
  type PanelMessagePageData,
  type PanelMore,
  type PanelThreadPageData,
} from './panel-view'
import { LOGO_SVG } from './logo'
import { WEB_FALLBACK } from './server-config'

const SERVER = 'heyhed-addon'
const TICKET_TOOL = 'heyhed_addon_signal_ticket'
const UNREAD_TOOL = 'heyhed_addon_unread_count'
/** 웹 알림함: 웹 화면 오른쪽 위 종 아이콘. */
/** 수신 프로그램(`dist/receiver.mjs`)과 같은 문장. */
const REASON_TEXT: Record<string, string> = {
  'logged-out': '이 앱은 HEYHED에서 로그아웃되어 있습니다. 다른 개인 AI 작업 환경에서 로그인하면 이쪽은 로그아웃됩니다. 다시 쓰려면 AI에게 HEYHED 연결을 부탁하세요.',
  'app-signed-out': '이 앱이 HEYHED 서버에 로그인되어 있지 않습니다. AI에게 HEYHED 연결을 부탁하세요.',
  'not-linked-here': '이 작업 폴더의 HEYHED 연결이 이 앱에 없습니다. 다른 앱에서 연결했거나 연결이 풀렸습니다. 이 앱에서 쓰려면 AI에게 작업 폴더 연결을 부탁하세요.',
  'not-member': '이 작업 폴더에 연결된 프로젝트의 멤버가 아닙니다.',
  'server-unreachable': 'HEYHED 서버와 통신할 수 없습니다. 통신이 되면 다시 받습니다.',
  'realtime-unreachable': '실시간 알림 서버에 연결하지 못하고 있습니다. 연결되면 다시 받습니다.',
  'receiver-stopped': '알림을 받는 프로그램이 돌고 있지 않습니다. 앱을 다시 켜 보세요.',
  'node-missing': '이 컴퓨터에 Node.js 22 이상이 없어 알림을 받는 프로그램을 띄우지 못했습니다.',
}
const ARRIVED = 'HEYHED: 확인할 알림이 있습니다. HEYHED 패널에서 확인하세요.'
const PANEL_TOOL = 'heyhed_addon_qa_panel'
const THREADS_TOOL = 'heyhed_addon_qa_threads'
const MESSAGES_TOOL = 'heyhed_addon_qa_messages'
const SEEN_TOOL = 'heyhed_addon_qa_thread_seen'
const PANE = 'heyhed-qa'
const PANE_TITLE = 'HEYHED 대화목록'
/** 개인 AI가 쓰레드를 열거나(질문) 메시지를 보낸 tool. 그 세션을 그 쓰레드의 「이전에 대화하던 세션」으로 남긴다. */
const ASKED = /__heyhed_ask_question$/
const POSTED = /__heyhed_post_message$/
/** 다른 세션으로 옮기라고 한 뒤 이만큼 지나도 그 세션에 닿지 않았으면 옮기지 못한 것으로 본다. */
const MOVE_WAIT_MS = 8000
/** 이보다 오래된 「입력칸 채우기」 부탁은 버린다(앱을 오래 꺼 두었다가 켠 경우). */
const PENDING_MAX_MS = 120000
/** 서버의 거절 코드 → 패널에 보일 글(로그인되어 있지 않으면 안내와 다시 연결하는 법만). */
const PANEL_PROBLEM: Record<string, string> = {
  'no-environment': '이 앱은 아직 HEYHED에 연결되어 있지 않아요. AI에게 「HEYHED 연결해 줘」라고 부탁하세요.',
  environment_logged_out: '이 앱은 HEYHED에서 로그아웃되어 있어요. 다른 개인 AI 작업 환경에서 로그인하면 이쪽은 로그아웃돼요. 다시 쓰려면 AI에게 「HEYHED 연결해 줘」라고 부탁하세요.',
  // 로그인 전이거나, 앱을 켤 때 서버에 닿지 못해 연결이 끊긴 채인 경우(앱은 저절로 다시 붙지 않는다). 둘은 여기서 가려지지 않는다.
  'not-connected': '이 앱이 HEYHED 서버와 연결되어 있지 않아요. 로그인 전이면 AI에게 「HEYHED 연결해 줘」라고 부탁하고, 로그인했는데도 이렇게 나오면 /mcp에서 「서버 다시 로드」를 누르세요.',
  unreachable: 'HEYHED 서버와 통신하지 못했어요. 잠시 뒤 새로고침해 주세요.',
}

const notice = atom({ plugin: 'heyhed-local', key: 'notice' } as const, { linked: false, down: null, unread: null, unreadAt: null } as Notice)
/** 기다려도 저절로 풀리지 않는 까닭(수신 프로그램과 같은 기준). 이때는 지난 수를 보이지 않는다(로그아웃한 환경에는 표시하지 않는다). */
const FINAL_REASONS = ['logged-out', 'app-signed-out', 'not-linked-here', 'not-member']
const qa = atom({ plugin: 'heyhed-local', key: 'qa' } as const, { status: 'idle', view: null, problem: null, checkedAt: null } as QaPanel)
const qaOpen = atom({ plugin: 'heyhed-local', key: 'qaOpen' } as const, [] as string[])
const qaAsk = atom({ plugin: 'heyhed-local', key: 'qaAsk' } as const, null as QaAsk)
const qaMessages = atom({ plugin: 'heyhed-local', key: 'qaMessages' } as const, {} as QaMessages)
const qaLoads = atom({ plugin: 'heyhed-local', key: 'qaLoads' } as const, { threads: {}, messages: {} } as QaLoads)
/** 패널의 「전체」 · 「안 읽음」 거르기. */
const qaFilter = atom({ plugin: 'heyhed-local', key: 'qaFilter' } as const, 'all' as QaFilter)
/** 프로젝트 줄을 눌러 기본과 다르게 접거나 펼친 프로젝트. */
const qaProjectToggles = atom({ plugin: 'heyhed-local', key: 'qaProjectToggles' } as const, [] as string[])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** PATH에 없을 때 찾아볼 곳(데스크톱 앱이 셸의 PATH를 받지 못한 경우). */
const NODE_PLACES = ['node', '/opt/homebrew/bin/node', '/usr/local/bin/node', 'C:\\Program Files\\nodejs\\node.exe']

type Said = { event?: string; why?: string; environment_id?: unknown; folder_id?: unknown; drop?: unknown }

/**
 * 이름만으로 실행하는 명령의 작업 폴더. Windows는 이름만 주면 작업 폴더를 먼저 찾으므로,
 * 사용자가 연 프로젝트 폴더(남이 준 저장소일 수 있다)가 아니라 이 플러그인의 폴더에서 실행한다.
 */
const ownFolder = ($: EngineInterface): { cwd: string } => ({ cwd: $.plugin.root })

/** Node.js 22 이상과 홈 폴더(알림 파일이 있는 곳)를 찾는다. `node`는 찾은 Node.js의 전체 경로다. */
async function findNode($: EngineInterface): Promise<{ node: string; home: string } | null> {
  for (const place of NODE_PLACES) {
    try {
      const { exitCode, stdout } = await $.process.run([place, '-p', `process.versions.node + '\\n' + require('os').homedir() + '\\n' + process.execPath`], { timeoutMs: 10000, ...ownFolder($) })
      const [version = '', home = '', path = ''] = stdout.trim().split('\n').map((line) => line.trim())
      if (exitCode === 0 && Number(version.split('.')[0]) >= 22 && home && path) return { node: path, home }
    } catch {
      // 여기에는 없다.
    }
  }
  return null
}

/** `start`에서 위로 올라가며 `.heyhed/folder.json`의 folder id를 찾는다(수신 프로그램의 findFolder와 같게, 홈 폴더에서 멈춘다). */
async function findFolderId($: EngineInterface, start: string, home: string | null): Promise<string | null> {
  const parts = start.split(/[\\/]+/)
  const stop = home?.replace(/[\\/]+$/, '') ?? null
  for (let n = parts.length; n > 0; n--) {
    const dir = parts.slice(0, n).join('/') || '/'
    try {
      const id = (JSON.parse(await $.fs.read(`${dir}/.heyhed/folder.json`)) as { folder_id?: unknown }).folder_id
      if (typeof id === 'string' && UUID.test(id)) return id
    } catch {
      // 여기에는 없다.
    }
    if (stop !== null && dir.replace(/\\/g, '/') === stop.replace(/\\/g, '/')) return null
  }
  return null
}

/** 서버의 입장권 tool을 부른다. 돌려줄 글: 입장권 JSON, 또는 `{ "refused": 까닭 }`. */
async function ticketText($: EngineInterface, environment_id: string, folder_id: string): Promise<string> {
  try {
    const link = await $.mcp.connect(SERVER)
    if (!link.isConnected) return JSON.stringify({ refused: `connect:${link.reason}` })
    const result = await $.mcp.call(link.server, TICKET_TOOL, { environment_id, folder_id })
    const text = result.content.map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join('')
    if (result.isError) {
      let code = 'unknown'
      try {
        const error = (JSON.parse(text) as { error?: unknown }).error
        code = typeof error === 'string' ? error : 'unknown'
      } catch {
        code = 'unreadable'
      }
      return JSON.stringify({ refused: `tool:${code}` })
    }
    return text
  } catch (error) {
    return JSON.stringify({ refused: `threw:${String(error).slice(0, 100)}` })
  }
}

/** 수신 프로그램이 입장권을 청했다. 식별값과 파일 위치는 그 프로그램이 읽어 준 것이다. 모양이 다르면 건네지 않는다. */
async function handOver($: EngineInterface, said: Said): Promise<void> {
  const { environment_id, folder_id, drop } = said
  if (!UUID.test(String(environment_id)) || !UUID.test(String(folder_id))) return
  if (typeof drop !== 'string' || !/[\\/]\.heyhed[\\/]claude-code[\\/]heyhed-local[\\/]run[\\/]ticket-\d+\.json$/.test(drop)) return
  await $.fs.write(drop, await ticketText($, String(environment_id), String(folder_id)))
}

/** 서버에 읽지 않은 알림 수를 묻는다. 못 받으면 null. */
async function unreadCount($: EngineInterface, environment_id: string): Promise<number | null> {
  try {
    const link = await $.mcp.connect(SERVER)
    if (!link.isConnected) return null
    const result = await $.mcp.call(link.server, UNREAD_TOOL, { environment_id })
    if (result.isError) return null
    const text = result.content.map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join('')
    const count = (JSON.parse(text) as { unread_count?: unknown }).unread_count
    return typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : null
  } catch {
    return null
  }
}

/** 이 세션의 폴더를 맡은 수신 프로그램이 신호를 받았거나 구독이 섰다: 수를 물어 파일에 쓴다(모든 세션이 읽는다). */
async function onNews($: EngineInterface, home: string, why: 'signal' | 'subscribed'): Promise<void> {
  let environment_id: unknown
  try {
    environment_id = (JSON.parse(await $.fs.read(`${home}/.heyhed/claude-code/environment.json`)) as { environment_id?: unknown }).environment_id
  } catch {
    return
  }
  if (typeof environment_id !== 'string' || !UUID.test(environment_id)) return
  const count = await unreadCount($, environment_id)
  if (count === null) return
  await $.fs.write(`${home}/.heyhed/claude-code/heyhed-local/notice/unread.json`, JSON.stringify({ unread: count, at: new Date(await $.clock.now()).toISOString(), why }))
  await look($, home)
}

/** 2초마다: 이 세션의 폴더가 연결되어 있는지, 수신 상태, 읽지 않은 수를 파일에서 읽는다. 수가 늘면 도착 알림을 띄운다. */
let folderId: string | null = null
let lookups = 0
let seen: number | null = null
/** 수신 상태 파일을 쓴 프로그램이 아직 도는지(pid → 확인 결과). 끝난 프로그램이 남긴 상태는 믿지 않는다. */
let aliveCheck: { pid: number; alive: boolean } | null = null
async function isAlive($: EngineInterface, pid: number): Promise<boolean> {
  try {
    return (await $.process.run(['kill', '-0', String(pid)], { timeoutMs: 3000, ...ownFolder($) })).exitCode === 0
  } catch {
    return true // 확인할 수 없는 컴퓨터(kill이 없는 곳)면 상태 파일을 그대로 믿는다.
  }
}
async function look($: EngineInterface, home: string): Promise<void> {
  const fresh = lookups++ % 5 === 0
  if (fresh) folderId = await findFolderId($, await $.session.root(), home)
  if (!folderId) {
    await update($, notice, () => ({ linked: false, down: null, unread: null, unreadAt: null }))
    return
  }
  // 앱은 세션을 임시 폴더에서 열고, 첫 메시지 뒤에야 진짜 폴더로 옮긴다. 그 전에 띄운 수신 프로그램은 진짜 폴더로 다시 띄운다.
  if (fresh && receiving && receiving.folder !== folderId) restartReceiver()
  // 막 띄운 동안(30초)은 아직 상태를 쓰기 전이라 꺼짐을 보이지 않는다.
  const starting = Date.now() - runStartedAt < 30_000
  let down: string | null = starting ? null : (REASON_TEXT['receiver-stopped'] ?? null)
  let final = false
  try {
    const state = JSON.parse(await $.fs.read(`${home}/.heyhed/claude-code/heyhed-local/notice/${folderId}.json`)) as { live?: unknown; reason?: unknown; pid?: unknown; at?: unknown }
    const pid = typeof state.pid === 'number' ? state.pid : null
    if (pid !== null && (fresh || aliveCheck?.pid !== pid)) aliveCheck = { pid, alive: await isAlive($, pid) }
    const ended = pid !== null && aliveCheck?.pid === pid && !aliveCheck.alive
    // 끝난 프로그램이 남긴 상태는 지금 상태가 아니다(예: 이 세션 전에 거절당한 기록). 다만 이 세션이 시작된 뒤
    // 로그아웃 · 연결 풀림처럼 기다려도 풀리지 않는 까닭으로 끝났으면 그 까닭을 그대로 보인다.
    const finalReason = FINAL_REASONS.includes(String(state.reason))
    const before = typeof state.at !== 'string' || Date.parse(state.at) < runStartedAt
    if (!ended || (finalReason && !before)) {
      down = state.live === true ? null : (REASON_TEXT[String(state.reason)] ?? REASON_TEXT['server-unreachable'] ?? null)
      final = down !== null && finalReason
    }
  } catch {
    // 아직 수신 프로그램이 상태를 쓰지 않았다.
  }
  let unread: number | null = null
  let unreadAt: string | null = null
  try {
    const value = JSON.parse(await $.fs.read(`${home}/.heyhed/claude-code/heyhed-local/notice/unread.json`)) as { unread?: unknown; at?: unknown }
    if (typeof value.unread === 'number') unread = value.unread
    if (typeof value.at === 'string') unreadAt = value.at
  } catch {
    // 아직 물은 적이 없다.
  }
  if (down === null && unread !== null) {
    if (seen !== null && unread > seen) $.ui.toast(ARRIVED, { timeoutMs: 8000 })
    // 패널이 열린 동안 알림 수가 바뀌면(새 메시지 · 다른 곳에서 읽음) 패널을 다시 묻는다.
    if (seen !== null && unread !== seen && (await paneIsOpen($))) void loadPanel($)
    seen = unread
  }
  if (final) {
    unread = null
    unreadAt = null
  }
  await update($, notice, () => ({ linked: true, down, unread, unreadAt }))
}


// ── 질의응답 패널 ──

async function homeDir($: EngineInterface): Promise<string | null> {
  return (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? null
}

async function readEnvironmentId($: EngineInterface, home: string): Promise<string | null> {
  try {
    const id = (JSON.parse(await $.fs.read(`${home}/.heyhed/claude-code/environment.json`)) as { environment_id?: unknown }).environment_id
    return typeof id === 'string' && UUID.test(id) ? id : null
  } catch {
    return null
  }
}

/** add-on용 입구에 묻고 이만큼 지나도 답이 없으면 통신하지 못한 것으로 본다. 앱의 MCP 호출에는 끝나는 시간이 없어, 이것이 없으면 패널의 새로고침이 멈춘 호출을 끝없이 기다린다. */
const ADDON_WAIT_MS = 20000

/** add-on용 입구의 tool을 부른다. 못 부르면 `{ code }`(서버의 거절 코드나 `not-connected` · `unreachable`). */
async function callAddon($: EngineInterface, tool: string, args: Record<string, unknown>): Promise<{ value: unknown } | { code: string }> {
  const late = $.clock.sleep(ADDON_WAIT_MS).then(() => ({ code: 'unreachable' }))
  return Promise.race([askAddon($, tool, args), late])
}

async function askAddon($: EngineInterface, tool: string, args: Record<string, unknown>): Promise<{ value: unknown } | { code: string }> {
  try {
    const link = await $.mcp.connect(SERVER)
    if (!link.isConnected) return { code: 'not-connected' }
    const result = await $.mcp.call(link.server, tool, args)
    const text = result.content.map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join('')
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      return { code: 'unreachable' }
    }
    if (result.isError) {
      const code = (body as { error?: unknown } | null)?.error
      return { code: typeof code === 'string' ? code : 'unreachable' }
    }
    return { value: body }
  } catch {
    return { code: 'unreachable' }
  }
}

async function paneIsOpen($: EngineInterface): Promise<boolean> {
  try {
    return (await $.ui.panes()).some(pane => pane.id === PANE)
  } catch {
    return false
  }
}

/** 이 앱의 environment id. 없으면 null(아직 연결하지 않음). */
async function environmentId($: EngineInterface): Promise<string | null> {
  const home = await homeDir($)
  return home ? await readEnvironmentId($, home) : null
}

/** 패널에 보일 것을 서버에 묻는다. 작업 폴더는 물을 때마다 다시 찾는다(세션을 연 뒤 폴더를 연결했을 수 있다). */
let loading = false
async function loadPanel($: EngineInterface): Promise<void> {
  if (loading) return
  loading = true
  try {
    await update($, qa, cur => ({ ...cur, status: 'loading' as const }))
    const home = await homeDir($)
    const environment_id = home ? await readEnvironmentId($, home) : null
    if (!home || !environment_id) {
      await update($, qa, () => ({ status: 'problem' as const, view: null, problem: PANEL_PROBLEM['no-environment'] ?? null, checkedAt: null }))
      await update($, qaMessages, () => ({}))
      return
    }
    const folder_id = await findFolderId($, await $.session.root(), home)
    const answer = await callAddon($, PANEL_TOOL, folder_id ? { environment_id, folder_id } : { environment_id })
    if ('code' in answer) {
      const problem = PANEL_PROBLEM[panelProblemKey(answer.code)] ?? PANEL_PROBLEM.unreachable ?? null
      // 통신만 안 된 것이면 지난 내용은 그대로 보인다. 로그아웃이면 내용을 지운다.
      const keep = answer.code === 'unreachable'
      await update($, qa, cur => ({ status: 'problem' as const, view: keep ? cur.view : null, problem, checkedAt: keep ? cur.checkedAt : null }))
      if (!keep) await update($, qaMessages, () => ({}))
      return
    }
    const fresh = answer.value as QaView
    // 받은 읽지 않은 알림 수(사람 전체의 수, 띠와 같은 값)를 띠에도 쓴다. 실시간 알림이 끊긴 동안에는 이것이 띠의 수를 맞추는 길이다.
    // `seen`도 맞춰 두어, 이 수로 도착 알림이 뜨거나 패널을 다시 묻지 않게 한다(패널이 이미 이 수를 보인다).
    if (typeof fresh.unread_count === 'number' && Number.isInteger(fresh.unread_count) && fresh.unread_count >= 0) {
      seen = fresh.unread_count
      await $.fs.write(`${home}/.heyhed/claude-code/heyhed-local/notice/unread.json`, JSON.stringify({ unread: fresh.unread_count, at: new Date().toISOString(), why: 'panel' }))
      void look($, home)
    }
    // 「더 보기」로 읽어 둔 쓰레드는 남긴다.
    await update($, qa, cur => ({ status: 'ready' as const, view: refreshView(cur.view, fresh), problem: null, checkedAt: new Date().toISOString() }))
    const { view } = await read($, qa)
    // 펼쳐 둔 쓰레드에 새 메시지가 왔으면 사람이 이미 보고 있으므로 읽음으로 바꾸고, 메시지 새 쪽을 다시 읽는다.
    // 읽음 바꾸기는 기다리지 않는다: 그 답을 기다리는 동안 다시 불러오기가 막히지 않게.
    const open = await read($, qaOpen)
    for (const project of view?.projects ?? []) for (const thread of project.threads) if (thread.unread_count > 0 && open.includes(thread.thread_id)) void markSeen($, thread.thread_id)
    void readOpenThreads($)
  } finally {
    loading = false
  }
}

async function setLoad($: EngineInterface, kind: 'threads' | 'messages', id: string, load: PanelLoad): Promise<void> {
  await update($, qaLoads, cur => ({ ...cur, [kind]: { ...cur[kind], [id]: load } }))
}

/** 펼친 쓰레드 가운데 메시지를 아직 읽지 않았거나 그 뒤로 메시지가 늘어난 것의 새 쪽을 읽는다. */
async function readOpenThreads($: EngineInterface): Promise<void> {
  const wanted = threadsToRead({
    view: (await read($, qa)).view,
    open: await read($, qaOpen),
    messages: await read($, qaMessages),
    messageLoads: (await read($, qaLoads)).messages,
  })
  await Promise.all(wanted.map(id => loadMessages($, id, 'newest')))
}

/** 한 쓰레드의 메시지 한 쪽을 읽는다. `newest`: 가장 새 쪽, `older`: 「이전 메시지 더 보기」. */
async function loadMessages($: EngineInterface, threadId: string, kind: 'newest' | 'older'): Promise<void> {
  if ((await read($, qaLoads)).messages[threadId]?.loading) return
  const environment_id = await environmentId($)
  if (!environment_id) return
  const before = kind === 'older' ? (await read($, qaMessages))[threadId]?.older : undefined
  if (kind === 'older' && !before) return
  await setLoad($, 'messages', threadId, { loading: true, problem: null })
  const answer = await callAddon($, MESSAGES_TOOL, before ? { environment_id, thread_id: threadId, before } : { environment_id, thread_id: threadId })
  if ('code' in answer) {
    await setLoad($, 'messages', threadId, { loading: false, problem: PANEL_TEXT.loadFailed })
    return
  }
  const page = answer.value as PanelMessagePageData
  const count = findThread((await read($, qa)).view, threadId)?.thread.message_count ?? page.messages.length
  await update($, qaMessages, cur => ({ ...cur, [threadId]: addMessagePage(cur[threadId], page, kind, count) }))
  await setLoad($, 'messages', threadId, { loading: false, problem: null })
}

/** 「이전 쓰레드 더 보기」: 그 프로젝트의 다음 쓰레드 쪽을 읽어 뒤에 붙인다. */
async function moreThreads($: EngineInterface, projectId: string): Promise<void> {
  if ((await read($, qaLoads)).threads[projectId]?.loading) return
  const cursor = (await read($, qa)).view?.projects.find(p => p.project_id === projectId)?.next_cursor
  const environment_id = await environmentId($)
  if (!cursor || !environment_id) return
  await setLoad($, 'threads', projectId, { loading: true, problem: null })
  const answer = await callAddon($, THREADS_TOOL, { environment_id, project_id: projectId, cursor })
  if ('code' in answer) {
    await setLoad($, 'threads', projectId, { loading: false, problem: PANEL_TEXT.loadFailed })
    return
  }
  const page = answer.value as PanelThreadPageData
  await update($, qa, cur => (cur.view ? { ...cur, view: addThreadPage(cur.view, projectId, page) } : cur))
  await setLoad($, 'threads', projectId, { loading: false, problem: null })
}

/** 쓰레드를 펼치거나 접는다. 펼치면 메시지를 읽고, 읽지 않은 알림이 있으면 읽음으로 바꾼다. */
/** 프로젝트 줄을 누르면 그 프로젝트의 쓰레드를 접고 펼친다. */
async function toggleProject($: EngineInterface, projectId: string): Promise<void> {
  await update($, qaProjectToggles, list => (list.includes(projectId) ? list.filter(x => x !== projectId) : [...list, projectId]))
}

async function toggleThread($: EngineInterface, threadId: string): Promise<void> {
  const open = await read($, qaOpen)
  if (open.includes(threadId)) {
    await update($, qaOpen, list => list.filter(id => id !== threadId))
    return
  }
  await update($, qaOpen, list => [...list, threadId])
  void readOpenThreads($)
  const found = findThread((await read($, qa)).view, threadId)
  if (found && found.thread.unread_count > 0) await markSeen($, threadId)
}

/** 그 쓰레드의 알림을 읽음으로 바꾸고, 패널의 점과 띠의 수도 바로 맞춘다. */
async function markSeen($: EngineInterface, threadId: string): Promise<void> {
  const home = await homeDir($)
  const environment_id = home ? await readEnvironmentId($, home) : null
  if (!home || !environment_id) return
  const answer = await callAddon($, SEEN_TOOL, { environment_id, thread_id: threadId })
  if ('code' in answer) return
  const left = answer.value as { other_unread_count?: unknown; unread_count?: unknown }
  // 머리의 수(읽지 않은 알림 모두)도 서버가 돌려준 남은 수로 맞춘다. 띠의 수와 같은 값이다.
  await update($, qa, cur => (cur.view ? { ...cur, view: markThreadSeen(cur.view, threadId, left) } : cur))
  if (typeof left.unread_count === 'number') {
    seen = left.unread_count
    await $.fs.write(`${home}/.heyhed/claude-code/heyhed-local/notice/unread.json`, JSON.stringify({ unread: left.unread_count, at: new Date().toISOString(), why: 'thread-seen' }))
  }
}

/** 이 세션의 Claude 앱 세션 id(`local_…`). 데스크톱 앱 밖(터미널 등)에서는 없다. */
async function thisSession($: EngineInterface): Promise<string | null> {
  const id = await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')
  return id && /^local_[0-9a-zA-Z_-]+$/.test(id) ? id : null
}

type Bound = Record<string, string>

async function boundSessions($: EngineInterface): Promise<Bound> {
  const value = await $.store.get('qa-bound')
  return value && typeof value === 'object' ? (value as Bound) : {}
}

/** 쓰레드의 「이전에 대화하던 세션」을 남긴다. 세션 id만 남기고 쓰레드 내용은 남기지 않는다. */
async function bindThread($: EngineInterface, threadId: string, session: string | null): Promise<void> {
  if (!UUID.test(threadId)) return
  const bound = await boundSessions($)
  if (session === null) delete bound[threadId]
  else bound[threadId] = session
  await $.store.set('qa-bound', bound)
}

/**
 * Claude 앱이 세션마다 두는 파일로 그 세션을 열 수 있는지 본다(공식 API가 아니다).
 * 파일이 있는 곳을 모르는 컴퓨터면 `unknown`: 그때는 옮겨 보고, 닿지 않으면 지금 이 세션을 권한다.
 */
async function sessionStatus($: EngineInterface, session: string): Promise<'ok' | 'archived' | 'missing' | 'unknown'> {
  const info = await $.session.info()
  const base =
    info.platform === 'macos'
      ? `${(await homeDir($)) ?? ''}/Library/Application Support/Claude/claude-code-sessions`
      : info.platform === 'windows'
        ? `${(await $.env.get('APPDATA')) ?? ''}/Claude/claude-code-sessions`
        : null
  if (!base) return 'unknown'
  try {
    if (!(await $.fs.exists(base))) return 'unknown'
    for (const a of await $.fs.list(base)) {
      if (a.kind !== 'dir') continue
      for (const b of await $.fs.list(`${base}/${a.name}`)) {
        if (b.kind !== 'dir') continue
        const file = `${base}/${a.name}/${b.name}/${session}.json`
        if (!(await $.fs.exists(file))) continue
        return /"isArchived"\s*:\s*true/.test(await $.fs.read(file)) ? 'archived' : 'ok'
      }
    }
    return 'missing'
  } catch {
    return 'unknown'
  }
}

async function openUrl($: EngineInterface, url: string): Promise<boolean> {
  const info = await $.session.info()
  const argv = info.platform === 'windows' ? ['cmd', '/c', 'start', '""', url] : info.platform === 'macos' ? ['/usr/bin/open', url] : ['xdg-open', url]
  try {
    return (await $.process.run(argv, { timeoutMs: 10000, ...ownFolder($) })).exitCode === 0
  } catch {
    return false
  }
}

/** 지금 이 세션의 입력칸을 채우고, 이 세션을 그 쓰레드의 세션으로 남긴다. */
async function replyHere($: EngineInterface, threadId: string): Promise<void> {
  const found = findThread((await read($, qa)).view, threadId)
  if (!found) return
  await $.prompt.fill({ text: replyText(found.project, found.thread) })
  await bindThread($, threadId, await thisSession($))
  await update($, qaAsk, () => null)
}

/** 이전에 대화하던 세션으로 옮겨 그 세션의 입력칸을 채운다. 열 수 없으면 지금 이 세션을 권한다. */
async function replyThere($: EngineInterface, threadId: string, target: string): Promise<void> {
  const found = findThread((await read($, qa)).view, threadId)
  if (!found) return
  const status = await sessionStatus($, target)
  if (status === 'archived' || status === 'missing') {
    await bindThread($, threadId, null)
    await update($, qaAsk, () => ({ threadId, kind: 'blocked' }))
    return
  }
  await $.store.set('qa-pending', { target, from: (await thisSession($)) ?? '', threadId, text: replyText(found.project, found.thread), at: Date.now() })
  await update($, qaAsk, () => ({ threadId, kind: 'moving' }))
  if (!(await openUrl($, `claude://code/continue?session=${target}`))) {
    await $.store.delete('qa-pending')
    await update($, qaAsk, () => ({ threadId, kind: 'lost' }))
  }
}

/** 답장하기: 이전에 대화하던 세션이 다른 세션이면 고르게 하고, 아니면 지금 이 세션의 입력칸을 채운다. */
async function startReply($: EngineInterface, threadId: string): Promise<void> {
  const self = await thisSession($)
  const target = (await boundSessions($))[threadId]
  if (target && target !== self) await update($, qaAsk, () => ({ threadId, kind: 'choose' }))
  else await replyHere($, threadId)
}

/** 1.5초마다: 다른 세션의 패널이 이 세션으로 보낸 「입력칸 채우기」를 받는다. 이 세션이 보낸 것이 닿지 않았으면 알린다. */
async function takePending($: EngineInterface): Promise<void> {
  const self = await thisSession($)
  if (!self) return
  const pending = (await $.store.get('qa-pending')) as { target?: string; from?: string; threadId?: string; text?: string; at?: number } | undefined
  if (!pending || typeof pending.at !== 'number' || typeof pending.text !== 'string' || typeof pending.threadId !== 'string') return
  const age = Date.now() - pending.at
  if (pending.target === self) {
    await $.store.delete('qa-pending')
    if (age > PENDING_MAX_MS) return
    await $.prompt.fill({ text: pending.text })
    await bindThread($, pending.threadId, self)
    return
  }
  if (pending.from === self && age > MOVE_WAIT_MS) {
    // 옮기라고 한 세션에 닿지 않았다(보관 · 삭제 등으로 앱이 새 세션 화면을 열었다). 이전 세션을 지우고 지금 이 세션을 권한다.
    await $.store.delete('qa-pending')
    await bindThread($, pending.threadId, null)
    await update($, qaAsk, () => ({ threadId: pending.threadId as string, kind: 'lost' }))
  }
}

/**
 * 사람이 패널을 연다고 할 때(띠의 「HEYHED 패널 열기」, `/heyhed-panel`): 패널을 열고 내용을 다시 불러온다.
 * 이미 열린 id로 `$.ui.open`을 부르면 앱은 제목만 바꾸고 패널을 앞으로 꺼내지 않는다. 그래서 앱을 다시 켜서 되살아난 패널,
 * 패널 자리를 숨겼거나 다른 탭 뒤에 있는 패널은 눌러도 보이지 않았다. 이미 열려 있으면 닫았다가 다시 연다.
 * 사람이 누른 뒤의 열기라 앱이 너비와 관계없이 새로 자리를 잡는다. 패널의 내용(펼친 쓰레드 등)은 세션 메모리에 있어 그대로다.
 */
async function openPane($: EngineInterface): Promise<boolean> {
  if (await paneIsOpen($)) await $.ui.close({ id: PANE }).catch(() => undefined)
  const opened = await $.ui.open({ id: PANE, title: PANE_TITLE })
  recheck($)
  return opened.isPlaced
}

/**
 * 패널을 열거나 「새로고침」을 누르면: 멈춰 기다리는 수신 프로그램을 깨워 다시 띄우고 패널을 다시 불러온다.
 * 로그아웃 · 서버 로그인 없음으로 멈춘 프로그램은 서버에 다시 묻지 않고 기다린다. `/mcp`에서 로그인한 것은 이 mod가 알 수 없으므로,
 * 사람이 패널에서 하는 일을 다시 띄우는 계기로 삼는다(Codex 패널과 같다). 돌고 있으면 `wake`가 없어 아무 일도 없다.
 */
function recheck($: EngineInterface): void {
  wake?.()
  void loadPanel($)
}

async function run($: EngineInterface): Promise<void> {
  const found = await findNode($)
  if (!found) {
    $.ui.log('HEYHED: Node.js 22 이상을 찾지 못해 신호 수신 프로그램을 띄우지 않았다', { to: 'debug' })
    if (await findFolderId($, await $.session.root(), null)) await update($, notice, () => ({ linked: true, down: REASON_TEXT['node-missing'] ?? null, unread: null }))
    return
  }
  const { node, home } = found
  runStartedAt = Date.now()
  await look($, home)
  $.clock.every(2000, () => look($, home))

  for (;;) {
    // 폴더는 띄울 때마다 다시 읽는다(세션이 임시 폴더에서 진짜 폴더로 옮겨 간다).
    const root = await $.session.root()
    const child = $.process.spawn({ argv: [node, `${$.plugin.root}/dist/receiver.mjs`, '--cwd', root] })
    receiving = { folder: await findFolderId($, root, home), stop: () => void child.return({ code: null, signal: null }) }
    let buffer = ''
    let ended = ''
    for await (const piece of child) {
      if (piece.stream !== 'stdout') continue
      buffer += piece.text
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line.trim() === '') continue
        let said: Said
        try {
          said = JSON.parse(line) as Said
        } catch {
          continue
        }
        if (said.event === 'need-ticket') await handOver($, said)
        else if (said.event === 'signal' || said.event === 'subscribed') void onNews($, home, said.event)
        else if (said.event === 'ended') ended = said.why ?? ''
      }
    }
    receiving = null
    if (restartNow) {
      restartNow = false
      continue
    }
    if (ended === 'node-too-old') return
    // 로그아웃 · 만료 · 연결 풀림으로 끝났으면 서버에 다시 묻지 않는다(폴링하지 않는다).
    // 이 세션에서 다시 로그인하거나 작업 폴더를 연결하면(`tool.call` hook) 그때 다시 띄운다.
    // 그 밖의 까닭(오류 등)으로 끝났으면 잠시 뒤 다시 띄운다.
    if (ended.startsWith('final:')) await new Promise<void>(resolve => (wake = resolve))
    else await Promise.race([$.clock.sleep(30000), new Promise<void>(resolve => (wake = resolve))])
    wake = null
    restartNow = false
  }
}

/** 끝난 수신 프로그램을 다시 띄운다. 이 세션에서 HEYHED 로그인 · 작업 폴더 연결이 끝났을 때 부른다. */
let wake: (() => void) | null = null
/** 지금 띄워 둔 수신 프로그램과 그것이 맡을 폴더(띄울 때의 세션 폴더 기준). */
let receiving: { folder: string | null; stop: () => void } | null = null
let restartNow = false
let runStartedAt = 0
/** 띄워 둔 수신 프로그램을 멈추고 지금 세션 폴더로 바로 다시 띄운다. 기다리는 중이면 깨운다. */
function restartReceiver(): void {
  restartNow = true
  receiving?.stop()
  wake?.()
}
const AGAIN_AFTER = /__heyhed_(connect|link_folder)$/
/**
 * 결과를 보고 할 일이 있는 tool(`AGAIN_AFTER` · `ASKED` · `POSTED`). 다른 tool의 호출에는 훅을 걸지 않는다.
 * 이름은 정규식이 아니라 전체 이름으로 적는다. 정규식으로 적으면 엔진이 이 훅을 모든 tool 호출에 걸린 것으로 본다.
 */
const WATCHED_CALL = [
  'mcp__plugin_heyhed_heyhed__heyhed_connect',
  'mcp__plugin_heyhed_heyhed__heyhed_link_folder',
  'mcp__plugin_heyhed_heyhed__heyhed_ask_question',
  'mcp__plugin_heyhed_heyhed__heyhed_post_message',
] as const

// ── 질의응답 패널의 모양: 웹 디자인 시스템(Antique Brass 다크)을 앱의 색으로 옮긴 값 ──
const DS = {
  page: '#0C1519', // surface-page-base
  text: '#F5F0EB', // text-primary
  text2: '#C9C5BE', // text-secondary
  text3: '#C9C5BE99', // 옅은 글자(시각 · 보조)
  brass: '#CF9D7B', // brand-primary
  brassText: '#F2D2B6', // Primary 버튼 글자
  taupe: '#E2C3AF', // taupe-text
  card: '#E6D7C81A', // glass-default 칠의 평균
  cardHover: '#E6D7C829',
  cardOpen: '#E6D7C821',
  rim: '#E9E5E03D', // rim-light의 평균
  rimOpen: '#CF9D7B59',
  panel: '#FFFFFF0A', // glass-panel 칠
  panelRim: '#FFFFFF14', // glass-panel 테두리
  primaryFill: '#CF9D7B29', // Primary 칠 16%
  primaryFillHover: '#CF9D7B3D', // 24%
  primaryRim: '#DDB3948C', // 55%
  secondaryFill: '#162127B8', // alpha-white-72
  secondaryFillHover: '#162127F2', // alpha-white-95
  tertiaryFill: '#CF9D7B1A', // alpha-cape-storm-10
  tertiaryFillHover: '#CF9D7B24',
  mineBubble: '#CF9D7B24',
  mineRim: '#CF9D7B4D',
  theirBubble: '#E6D7C814',
  theirRim: '#E9E5E029',
  errorFill: '#E47F7924', // alpha-systems-red-14
  errorRim: '#E47F7973', // alpha-systems-red-45
  errorText: '#FFB0AE', // text-error
  infoFill: '#CF9D7B1F',
} as const
/** 제목 아래 상태 점: 받는 중(feedback-success) · 기다림 · 끊김(feedback-error) · 연결 안 됨. */
const STATE_COLOR = { live: '#A6DDC9', wait: DS.text3, down: '#E47F79', off: DS.text3 } as const
/** 새로고침 아이콘(선 2px, 둥근 끝). */
function refreshIcon(color: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`
  )
}
export const register: Register = on => {
  // 입력칸 위 건수(띠): 연결한 작업 폴더의 세션에서, 읽지 않은 알림이 있을 때 · 실시간으로 받지 못할 때만 보인다.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const n = await read($, notice)
    if (e.props.hasSurvey || !n.linked || (n.down === null && !n.unread)) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    if (n.down !== null) {
      // 한 줄로: 마지막으로 받은 수(그때의 시각)와 「실시간 알림 끊김」. 끊긴 까닭은 패널의 안내에 있다.
      // 패널을 열면(openPane → recheck) 내용과 수를 서버에 다시 묻고, 끝나 있던 수신 프로그램도 다시 띄운다.
      return (
        <Box>
          <Text bold>HEYHED </Text>
          <Text>{downCountLine(n.unread, n.unreadAt ?? null, new Date().toISOString())} </Text>
          <Button key="panel" label="HEYHED 대화목록 열기" onPress={() => void openPane($)} />
        </Box>
      )
    }
    return (
      <Box>
        <Text bold>HEYHED </Text>
        <Text>읽지 않은 알림 {countLabel(n.unread ?? 0)} </Text>
        <Button key="panel" label="HEYHED 대화목록 열기" onPress={() => void openPane($)} />
      </Box>
    )
  }).catch(() => undefined)

  // 대화를 오른쪽 클릭한 메뉴의 「HEYHED 패널 열기」(데스크톱 앱만 이 메뉴를 그린다). 띠와 같이 HEYHED에 연결한 폴더의 세션에서만 둔다.
  // 띠는 알림이 없으면 사라지므로, 알림이 없을 때도 `/heyhed-panel`을 치지 않고 여는 길이다.
  // 앱의 오른쪽 패널 「+」 목록에는 플러그인이 항목을 넣을 수 없어(엔진 API에 없다) 이 메뉴를 쓴다.
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const n = await read($, notice)
    if (!n.linked) return next(e)
    const { Button, Text } = $.ui.resolve(e)
    const note = n.down !== null ? downCountLine(n.unread, n.unreadAt ?? null, new Date().toISOString()) : n.unread ? `읽지 않은 알림 ${countLabel(n.unread)}` : '질의응답 대화 · 알림'
    return (
      <Button key="heyhed-panel" onPress={() => void openPane($)}>
        HEYHED 대화목록 열기 <Text dimColor>{note}</Text>
      </Button>
    )
  }).catch(() => undefined)

  // 질의응답 패널. 무엇을 보일지는 buildPanel이 정하고, 여기서는 Claude 앱의 요소로 그리기만 한다.
  // 모양은 웹의 디자인 시스템(Antique Brass 다크)을 앱이 그릴 수 있는 것으로 옮긴 것이다(DS 아래 값).
  // 그리기 규칙(데스크톱 앱에서 확인한 것):
  // - 패널 바탕은 플러그인이 직접 깐다(앱 테마와 상관없이 늘 어둡다). 그래서 글자 색도 앱 테마 이름 대신 정한 색을 쓴다.
  //   마크다운은 글자 색을 정할 수 없어(밝은 앱 테마면 어두운 바탕에 글자가 묻힌다) 메시지 본문은 세 칸 틀을 나눠 Text로 그린다.
  // - 그라데이션 · 그림자 · 뒤 흐림은 없다. 화면 배경의 번짐은 흐린 상자(blur, 한 화면에 넷까지)로, 유리 칠은 평균 색으로 옮긴다.
  // - Box에는 모서리 둥글기 값이 없다. 둥근 테두리로만 모서리가 둥글고, 테두리는 위아래로 한 줄씩 높이를 더한다.
  //   그래서 작은 표시(새 메시지 수 · 폴더 표시 · 날짜 구분)는 칠한 상자 대신 점과 색 글자로 그린다(작은 칠은 네모로 보인다).
  // - Svg는 둘까지(로고 · 새로고침 아이콘). Svg가 여럿이면 데스크톱 앱이 패널 높이를 잘못 재 맨 아래가 잘릴 수 있다. 둘까지는 괜찮다.
  // - JSX가 전역 h로 그려지므로 변수 이름 h를 쓰지 않는다.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button, Link } = els
    // 로고와 새로고침 아이콘은 Svg로 그린다. Svg가 없는 화면은 로고를 빼고 아이콘은 글자로 그린다.
    const Svg = 'Svg' in els ? els.Svg : null
    const panel = await read($, qa)
    // 웹 알림함: 서버가 알려 준 웹 주소. 받기 전에는 빌드할 때 넣은 주소.
    const webInbox = webInboxUrl(panel.view, WEB_FALLBACK)
    const open = await read($, qaOpen)
    const ask = await read($, qaAsk)
    const filter = await read($, qaFilter)
    const projectToggles = await read($, qaProjectToggles)
    const n = await read($, notice)
    const messages = await read($, qaMessages)
    const loads = await read($, qaLoads)
    const self = await thisSession($)
    const bound = await boundSessions($)
    const boundHere: Record<string, 'here' | 'elsewhere'> = {}
    for (const [threadId, session] of Object.entries(bound)) boundHere[threadId] = self && session === self ? 'here' : 'elsewhere'

    const model = buildPanel({
      view: panel.view,
      loading: panel.status === 'loading',
      problem: panel.problem,
      checkedAt: panel.checkedAt,
      // 실시간 알림이 끊긴 까닭은 패널의 안내에 보인다(띠는 「실시간 알림 끊김」 한 줄).
      live: !n.linked ? 'off' : n.down !== null ? 'down' : 'live',
      liveReason: n.down,
      folderKnown: true,
      open,
      asks: ask ? { [ask.threadId]: ask.kind } : {},
      bound: boundHere,
      messages,
      messageLoads: loads.messages,
      threadLoads: loads.threads,
      filter,
      projectToggles,
      now: new Date().toISOString(),
    })

    type Tone = 'primary' | 'secondary' | 'tertiary'
    const FACE: Record<Tone, { fill: string; hover: string; rim: string; fg: string }> = {
      primary: { fill: DS.primaryFill, hover: DS.primaryFillHover, rim: DS.primaryRim, fg: DS.brassText },
      secondary: { fill: DS.secondaryFill, hover: DS.secondaryFillHover, rim: DS.secondaryFill, fg: DS.text },
      tertiary: { fill: DS.tertiaryFill, hover: DS.tertiaryFillHover, rim: DS.tertiaryFill, fg: DS.text2 },
    }
    // 웹의 Primary · Secondary · Tertiary 버튼. 앱 기본 버튼 대신 칠 · 테두리 · 글자 색을 그대로 쓴다.
    const btn = (key: string, label: string, tone: Tone, press: () => void) => {
      const f = FACE[tone]
      return (
        <Button key={key} label={label} plain onPress={press}>
          <Box key={`${key}-face`} backgroundColor={f.fill} borderStyle="round" borderColor={f.rim} hover={{ backgroundColor: f.hover, borderColor: DS.brass }} paddingX="md" justifyContent="center">
            <Text size="footnote" weight="semibold" color={f.fg}>
              {label}
            </Text>
          </Box>
        </Button>
      )
    }

    const chip = (key: string, label: string, active: boolean, press: () => void) => (
      <Button key={key} label={label} plain onPress={press}>
        <Box key={`${key}-face`} backgroundColor={active ? DS.primaryFill : DS.panel} borderStyle="round" borderColor={active ? DS.primaryRim : DS.panelRim} hover={{ borderColor: DS.brass }} paddingX="md">
          <Text size="caption" weight={active ? 'bold' : 'medium'} color={active ? DS.brassText : DS.text2}>
            {label}
          </Text>
        </Box>
      </Button>
    )

    const mark = (key: string, text: string, color: string) => (
      <Text key={key} size="caption" weight="bold" color={color}>
        {text}
      </Text>
    )

    const countBadge = (key: string, text: string) => (
      <Box key={key} gap="xs" alignItems="center" flexShrink={0}>
        <Text size="caption" color={DS.brass}>
          ●
        </Text>
        <Text size="caption" weight="bold" tabular color={DS.brassText}>
          {text}
        </Text>
      </Box>
    )

    const moreButton = (key: string, more: PanelMore, press: () => void) => (
      <Box key={`${key}-box`} flexDirection="column" alignItems="center" gap="xs">
        {btn(key, more.label, 'tertiary', () => (more.loading ? undefined : press()))}
        {more.problem ? (
          <Text size="caption" color={DS.errorText}>
            {more.problem}
          </Text>
        ) : null}
      </Box>
    )

    // 메시지 본문: 세 칸 틀(## 주제 · ## 근거 · ## 확인 불가)을 칸 이름이 붙은 블록으로 나눠 그린다. 틀이 없는 글은 그대로.
    const body = (id: string, text: string, mine: boolean) => (
      <Box key={`body-${id}`} flexDirection="column" gap="sm">
        {bodyParts(text).map((part, i) => {
          const topic = part.label === '주제'
          const none = part.lines.length === 1 && part.lines[0] === '없음'
          return (
            <Box key={`part-${id}-${i}`} flexDirection="column">
              {part.label ? (
                <Text size="caption" weight="bold" color={topic ? (mine ? DS.brassText : DS.taupe) : DS.text3}>
                  {part.label}
                </Text>
              ) : null}
              {part.lines.map((line, j) => (
                <Text key={`l-${id}-${i}-${j}`} size={topic || !part.label ? 'body' : 'footnote'} color={none ? DS.text3 : topic || !part.label ? DS.text : DS.text2}>
                  {line}
                </Text>
              ))}
            </Box>
          )
        })}
      </Box>
    )

    const bubble = (m: PanelCard['messages'][number]) => (
      <Box key={`m-${m.id}`} flexDirection="column" gap="xs">
        {m.dayBreak ? (
          <Box key={`day-${m.id}`} justifyContent="center">
            {mark(`dayt-${m.id}`, `— ${m.dayBreak} —`, DS.text3)}
          </Box>
        ) : null}
        <Box flexDirection="column" gap="xs" alignItems={m.mine ? 'flex-end' : 'flex-start'}>
          <Box gap="sm">
            <Text size="caption" weight="semibold" color={m.mine ? DS.brassText : DS.text2}>
              {m.who}
            </Text>
            <Text size="caption" tabular color={DS.text3}>
              {m.time}
            </Text>
          </Box>
          <Box backgroundColor={m.mine ? DS.mineBubble : DS.theirBubble} borderStyle="round" borderColor={m.mine ? DS.mineRim : DS.theirRim} paddingX="md" paddingY="sm">
            {body(m.id, m.body, m.mine)}
          </Box>
        </Box>
      </Box>
    )

    // 펼친 카드 아래 동작 칸: 옅은 면 안에 안내와 버튼.
    const actionBar = (key: string, text: string | null, buttons: RenderChildren) => (
      <Box key={key} flexDirection="column" gap="sm" backgroundColor={DS.panel} borderStyle="round" borderColor={DS.panelRim} paddingX="md" paddingY="sm">
        {text ? (
          <Text size="footnote" color={DS.text}>
            {text}
          </Text>
        ) : null}
        <Box gap="sm" justifyContent="flex-end" flexWrap="wrap">
          {buttons}
        </Box>
      </Box>
    )

    const actionRow = (threadId: string, action: PanelAction) => {
      if (action.kind === 'reply') {
        return (
          <Box key={`act-${threadId}`} justifyContent="flex-end">
            {btn(`reply-${threadId}`, action.label, 'primary', () => void startReply($, threadId))}
          </Box>
        )
      }
      if (action.kind === 'choose') {
        const target = bound[threadId]
        return actionBar(
          `act-${threadId}`,
          action.question,
          <Box gap="sm" flexWrap="wrap">
            {btn(`cancel-${threadId}`, action.cancelLabel, 'tertiary', () => void update($, qaAsk, () => null))}
            {btn(`here-${threadId}`, action.hereLabel, 'secondary', () => void replyHere($, threadId))}
            {target ? btn(`there-${threadId}`, action.thereLabel, 'primary', () => void replyThere($, threadId, target)) : null}
          </Box>,
        )
      }
      if (action.kind === 'retry') {
        return actionBar(
          `act-${threadId}`,
          action.text,
          <Box gap="sm" flexWrap="wrap">
            {btn(`cancel2-${threadId}`, action.cancelLabel, 'tertiary', () => void update($, qaAsk, () => null))}
            {btn(`here2-${threadId}`, action.hereLabel, 'primary', () => void replyHere($, threadId))}
          </Box>,
        )
      }
      return (
        <Text key={`act-${threadId}`} size="footnote" color={DS.text3}>
          {action.text}
        </Text>
      )
    }

    const avatar = (c: PanelCard) => {
      const fill = c.hue
      return (
        <Box key={`a-${c.id}`} width={5} flexShrink={0} backgroundColor={fill} borderStyle="round" borderColor={c.unread ? DS.brass : fill} justifyContent="center" alignItems="center">
          <Text weight="bold" color={DS.text}>
            {c.initial}
          </Text>
        </Box>
      )
    }

    const card = (c: PanelCard) => (
      <Box
        key={`t-${c.id}`}
        flexDirection="column"
        backgroundColor={c.open ? DS.cardOpen : DS.card}
        borderStyle="round"
        borderColor={c.open ? DS.rimOpen : DS.rim}
        hover={{ backgroundColor: DS.cardHover, borderColor: DS.rimOpen }}
        paddingX="md"
        paddingY="sm"
        gap="md"
      >
        <Button key={`row-${c.id}`} label={c.title} plain onPress={() => void toggleThread($, c.id)}>
          <Box gap="md" alignItems="center">
            {avatar(c)}
            <Box flexDirection="column" flexGrow={1} flexShrink={1}>
              <Box justifyContent="space-between" alignItems="center" gap="sm">
                <Text weight={c.unread ? 'bold' : 'semibold'} color={DS.text} wrap="truncate-end">
                  {c.title}
                </Text>
                {c.badge ? countBadge(`b-${c.id}`, c.badge) : null}
              </Box>
              <Box justifyContent="space-between" alignItems="center" gap="sm">
                <Text size="footnote" color={DS.text2} wrap="truncate-end">
                  {c.sub}
                </Text>
                <Text size="caption" tabular color={c.unread ? DS.taupe : DS.text3}>
                  {c.when}
                </Text>
              </Box>
            </Box>
          </Box>
        </Button>
        {c.open ? (
          <Box key={`open-${c.id}`} flexDirection="column" gap="md" paddingTop="sm">
            {c.older ? moreButton(`older-${c.id}`, c.older, () => void loadMessages($, c.id, 'older')) : null}
            {c.status ? (
              <Text size="footnote" color={DS.text3}>
                {c.status}
              </Text>
            ) : null}
            {c.messages.map(bubble)}
            {actionRow(c.id, c.action)}
          </Box>
        ) : null}
      </Box>
    )

    const stat = (key: string, label: string, value: string, accent: boolean, link: string | null) => (
      <Box key={key} flexDirection="column" flexGrow={1} flexShrink={1} backgroundColor={accent ? DS.primaryFill : DS.panel} borderStyle="round" borderColor={accent ? DS.primaryRim : DS.panelRim} paddingX="md" paddingY="sm">
        <Text size="caption" weight="bold" color={accent ? DS.taupe : DS.text2}>
          {label}
        </Text>
        <Box justifyContent="space-between" alignItems="center" gap="sm">
          <Text size="title" weight="bold" tabular color={accent ? DS.brassText : DS.text}>
            {value}
          </Text>
          {link ? <Link key={`${key}-go`} href={webInbox} label={link} /> : null}
        </Box>
      </Box>
    )

    const strong = model.header.refreshStrong
    // 새로고침은 아이콘 하나. 실시간 알림이 끊겼을 때만 놋쇠색 Primary로 강조한다. 버튼 이름(늘 「새로고침」)은 화면 읽기용으로 남긴다.
    const refreshButton = (
      <Button key="refresh" label={model.header.refreshLabel} plain onPress={() => recheck($)}>
        <Box
          key="refresh-face"
          backgroundColor={strong ? DS.primaryFill : DS.secondaryFill}
          borderStyle="round"
          borderColor={strong ? DS.primaryRim : DS.secondaryFill}
          hover={{ backgroundColor: strong ? DS.primaryFillHover : DS.secondaryFillHover, borderColor: DS.brass }}
          paddingX="sm"
          justifyContent="center"
          alignItems="center"
        >
          {Svg ? (
            <Svg key="refresh-icon" source={refreshIcon(strong ? DS.brassText : DS.text2)} alt={model.header.refreshLabel} width={18} height={18} />
          ) : (
            <Text size="heading" weight="bold" color={strong ? DS.brassText : DS.text2}>
              ↻
            </Text>
          )}
        </Box>
      </Button>
    )

    return (
      <Box flexDirection="column" backgroundColor={DS.page} minHeight={e.props.scroll?.bodyRows ?? 40}>
        <Box flexDirection="column" gap="lg" paddingX="md" paddingY="md">
          <Box key="head" justifyContent="space-between" alignItems="center" gap="sm">
            <Box gap="sm" alignItems="center">
              {Svg ? <Svg key="logo" source={LOGO_SVG} alt="HEYHED" width={30} height={30} /> : null}
              <Box flexDirection="column">
                <Text size="heading" weight="bold" color={DS.text}>
                  {model.header.title}
                </Text>
                {model.header.checkedLabel ? (
                  <Box gap="xs" alignItems="center">
                    <Text size="caption" color={STATE_COLOR[model.header.state]}>
                      ●
                    </Text>
                    <Text size="caption" color={DS.text3}>
                      {model.header.checkedLabel}
                    </Text>
                  </Box>
                ) : null}
              </Box>
            </Box>
            {refreshButton}
          </Box>

          {model.notices.map((item, i) => (
            <Box
              key={`notice-${i}`}
              backgroundColor={item.tone === 'warning' ? DS.errorFill : DS.infoFill}
              borderStyle="round"
              borderColor={item.tone === 'warning' ? DS.errorRim : DS.panelRim}
              paddingX="md"
              paddingY="sm"
            >
              <Text size="footnote" color={item.tone === 'warning' ? DS.errorText : DS.text2}>
                {item.text}
              </Text>
            </Box>
          ))}

          {model.summary ? (
            <Box key="summary" gap="sm">
              {stat('s-new', model.summary.newMessages.label, model.summary.newMessages.valueLabel, model.summary.newMessages.value > 0, null)}
              {stat('s-other', model.summary.others.label, model.summary.others.valueLabel, false, model.summary.others.linkLabel)}
            </Box>
          ) : null}

          {model.tabs ? (
            <Box key="tabs" gap="xs" alignItems="center">
              {chip('f-all', model.tabs.allLabel, model.tabs.active === 'all', () => void update($, qaFilter, () => 'all' as const))}
              {chip('f-unread', model.tabs.unreadLabel, model.tabs.active === 'unread', () => void update($, qaFilter, () => 'unread' as const))}
            </Box>
          ) : null}

          {model.empty ? (
            <Text size="footnote" color={DS.text2}>
              {model.empty}
            </Text>
          ) : null}

          {model.sections.map(section => (
            <Box key={`p-${section.id}`} flexDirection="column" gap="sm">
              {/* 프로젝트 줄을 누르면 그 프로젝트의 쓰레드를 접고 펼친다. 줄의 모양은 그대로다(표시 · 면 없음). */}
              <Button key={`ph-${section.id}`} label={`${section.name} ${section.open ? '접기' : '펼치기'}`} plain onPress={() => void toggleProject($, section.id)}>
              <Box key={`phf-${section.id}`} justifyContent="space-between" alignItems="center" gap="sm">
                <Box gap="sm" alignItems="center" flexShrink={1}>
                  <Text weight="bold" color={DS.text} wrap="truncate-end">
                    {section.name}
                  </Text>
                  <Text size="caption" color={DS.text3}>
                    {section.identifier}
                  </Text>
                  {mark(`c-${section.id}`, `· ${section.badge.text}`, section.badge.kind === 'here' ? DS.brass : DS.text3)}
                </Box>
                {section.unread ? (
                  <Text size="caption" weight="semibold" color={DS.taupe}>
                    {section.unread}
                  </Text>
                ) : null}
              </Box>
              </Button>
              {section.open && section.empty ? (
                <Box justifyContent="center" backgroundColor={DS.panel} borderStyle="round" borderColor={DS.panelRim} paddingY="sm">
                  <Text size="footnote" color={DS.text3}>
                    {section.empty}
                  </Text>
                </Box>
              ) : null}
              {section.open ? section.cards.map(card) : null}
              {section.open && section.more ? moreButton(`more-${section.id}`, section.more, () => void moreThreads($, section.id)) : null}
            </Box>
          ))}
        </Box>
      </Box>
    )
  }).catch(() => undefined)

  // 패널 끝까지 스크롤하면 마지막 프로젝트의 다음 쓰레드 쪽을 읽는다. 이 알림을 보내지 않는 앱에서는 「이전 쓰레드 더 보기」를 누른다.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const result = await next(e)
    if (e.contentRows > e.bodyRows && e.offset + e.bodyRows >= e.contentRows - 2) {
      const last = (await read($, qa)).view?.projects.at(-1)
      // 접힌 프로젝트는 더 읽지 않는다.
      if (last?.next_cursor && projectOpen({ projectToggles: await read($, qaProjectToggles) }, last)) void moreThreads($, last.project_id)
    }
    return result
  }).catch(() => ({}))

  on('command.run', { command: 'heyhed-panel' }, async $ => {
    // 이미 열린 패널(앱을 다시 켜서 되살아난 패널, 숨겨진 패널)도 openPane이 닫았다가 다시 열어 보이게 한다.
    const placed = await openPane($)
    return { text: placed ? 'HEYHED 대화목록을 열었습니다.' : 'HEYHED 대화목록을 이 화면에 그릴 수 없습니다.' }
  }).catch(() => ({ text: 'HEYHED 대화목록을 열지 못했습니다.' }))

  // 확인 도구가 hook마다 `.catch`를 보므로 하나씩 적는다(실패해도 숨긴 채로 둔다).
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_signal_ticket' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_unread_count' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_qa_panel' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_qa_thread_seen' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_qa_threads' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_qa_messages' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))

  // 다시 로그인하거나 작업 폴더를 연결한 직후: 끝나 있던 수신 프로그램을 바로 다시 띄운다.
  // 질문을 보내거나 쓰레드에 메시지를 남긴 직후: 이 세션을 그 쓰레드의 「이전에 대화하던 세션」으로 남긴다.
  // 이 네 tool에만 건다. 채팅 안 화면(위젯)이 부르는 tool의 결과가 이 훅을 지나면 앱이 화면 데이터(structuredContent)를
  // 빼고 넘겨, 카드 상세가 열리지 않는다.
  on('tool.call', { tool: WATCHED_CALL }, async ($, e, next) => {
    const result = await next(e)
    const ok = !('deny' in result && result.deny) && !result.isError
    if (AGAIN_AFTER.test(e.tool) && ok) wake?.()
    if (ok && (ASKED.test(e.tool) || POSTED.test(e.tool))) {
      let threadId: unknown = (e as unknown as { thread_id?: unknown }).thread_id
      if (typeof threadId !== 'string') {
        try {
          const text = (result.content ?? []).map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join('')
          threadId = (JSON.parse(text) as { thread_id?: unknown }).thread_id
        } catch {
          threadId = undefined
        }
      }
      const self = await thisSession($)
      if (typeof threadId === 'string' && self) await bindThread($, threadId, self)
      if (await paneIsOpen($)) void loadPanel($)
    }
    return result
  }).catch(() => undefined)

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    try {
      $.ui.invalidate('tool.offer')
    } catch {
      // 다시 묻지 못해도 다음 요청부터 숨는다.
    }
    await $.command.register({ name: 'heyhed-panel', description: 'HEYHED 대화목록 열기 (질의응답 대화 · 알림)' }).catch(() => undefined)
    $.clock.every(1500, () => takePending($))
    void run($).catch(() => {})
    return started
  })
}
