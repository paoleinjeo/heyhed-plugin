// HEYHED 로컬 부분(Claude Code): 「새 항목 있음」 신호를 받는 수신 프로그램을 세션마다 띄우고, 입장권을 건넨다.
// - add-on용 입구(`heyhed-addon`)의 tool은 이 확장만 부른다. 개인 AI(모델)에게는 내놓지 않는다(`tool.offer`).
// - 입장권은 앱이 보관한 로그인으로 받는다(`$.mcp.call`, AI의 차례를 쓰지 않는다). 수신 프로그램이 알려 준 파일 한 개에 쓰고, 수신 프로그램이 읽고 지운다.
// - 입장권을 기록하거나 화면에 보이지 않는다.
// 알림 표시: HEYHED에 연결한 작업 폴더의 세션에서만 보인다.
// - 입력칸 위 한 줄: 읽지 않은 알림이 있으면 「새로운 알림이 있어요」와 「대화·알림 보기」. 수와 내용은 적지 않는다.
// - 읽지 않은 알림 수: 신호가 오거나 구독이 서면, 폴더를 맡은 세션의 확장이 서버에 물어 `~/.heyhed/claude-code/heyhed-local/notice/unread.json`에 쓴다.
//   패널을 열거나 새로고침해 받은 수도 같은 파일에 쓴다. 그래서 실시간 알림이 끊겨도 새로고침하면 수가 맞는다.
//   같은 폴더의 다른 세션도 이 파일과 수신 상태 파일(`notice/<folder id>.json`)을 2초마다 읽어 같게 보인다.
// - 실시간으로 받지 못하는 동안에는 그 한 줄이 「실시간 알림이 끊겼어요」가 된다.
//   끊긴 까닭(실시간 알림 서버 · HEYHED 서버 · 로그아웃 등)은 패널의 안내에 보인다. 로그아웃처럼 기다려도 풀리지 않는 까닭이면 수는 보이지 않는다.
// 질의응답 패널(`/heyhed-panel`, 입력칸 위의 「대화·알림 보기」, 대화를 오른쪽 클릭한 메뉴의 「HEYHED 대화·알림 열기」): 참여한 모든 프로젝트의 쓰레드를 프로젝트마다 묶어 보인다.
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
import type { InboxDetailState, InboxPanel, Lang, PaneTab, Notice, QaAsk, QaFilter, QaLoads, QaMessages, QaPanel, QaView } from '../types'
import {
  addMessagePage,
  addThreadPage,
  bodyParts,
  addInboxPage, buildInbox, keepInboxPages, isOtherViewer, buildPanel, markInboxRead, tabLabel,
  bandText, deviceLocale, inboxText, isDownReason, isNoneOnly, isPanelProblem, isTopicLabel, panelText, pickLocale, problemText, toPanelLocale,
  countLabel,
  downCountLine,
  findThread,
  markThreadSeen,
  nameInPrompt,
  panelProblemKey,
  isLoginCode,
  projectOpen, visibleUnreadThreads,
  refreshView,
  threadsToRead,
  type DownReason,
  type PanelAction,
  type PanelCard,
  type PanelLocale,
  type PanelLoad,
  type PanelMessagePageData,
  type PanelMore,
  type PanelThreadPageData,
  noticeProjectId,
} from './panel-view'
import { LOGO_SVG } from './logo'
import { BRAND_SVG } from './brand'

import type { InboxCard, InboxModel, InboxTone, InboxDetailData, InboxItemData, InboxViewData } from './panel-view.ts'
const SERVER = 'heyhed-addon'
const TICKET_TOOL = 'heyhed_addon_signal_ticket'
const UNREAD_TOOL = 'heyhed_addon_unread_count'
/** 화면 글에 넣는 이 플러그인의 이름. */
const BRAND = 'HEYHED'
const PANEL_TOOL = 'heyhed_addon_qa_panel'
const THREADS_TOOL = 'heyhed_addon_qa_threads'
const MESSAGES_TOOL = 'heyhed_addon_qa_messages'
const SEEN_TOOL = 'heyhed_addon_qa_thread_seen'
const NOTICES_TOOL = 'heyhed_addon_notices'
const NOTICES_MORE_TOOL = 'heyhed_addon_notices_more'
const NOTICE_OPEN_TOOL = 'heyhed_addon_notice_open'
const NOTICES_READ_TOOL = 'heyhed_addon_notices_read'
const PANE = 'heyhed-qa'
/** 서버가 만들어 주는 글이 있는 tool. 계정에 고른 언어가 없을 때 쓸 기기의 언어를 함께 보낸다. */
const LOCALE_TOOLS: readonly string[] = [PANEL_TOOL, THREADS_TOOL, MESSAGES_TOOL, NOTICES_TOOL, NOTICES_MORE_TOOL, NOTICE_OPEN_TOOL]
/** 개인 AI가 쓰레드를 열거나(질문) 메시지를 보낸 tool. 그 세션을 그 쓰레드의 「이전에 대화하던 세션」으로 남긴다. */
const ASKED = /__heyhed_ask_question$/
const POSTED = /__heyhed_post_message$/
/** 다른 세션으로 옮기라고 한 뒤 이만큼 지나도 그 세션에 닿지 않았으면 옮기지 못한 것으로 본다. */
const MOVE_WAIT_MS = 8000
/** 이보다 오래된 「입력칸 채우기」 부탁은 버린다(앱을 오래 꺼 두었다가 켠 경우). */
const PENDING_MAX_MS = 120000
/** 알림 탭의 목록을 읽지 못했다(통신). 문장은 그릴 때 그 언어로 만든다. */
const INBOX_FAILED = 'inbox-failed'
/** 한 쪽을 읽지 못했다는 표시. 문장은 그릴 때 그 언어로 만든다. */
const LOAD_FAILED = 'failed'

const notice = atom({ plugin: 'heyhed-local', key: 'notice' } as const, { linked: false, down: null, unread: null, unreadAt: null } as Notice)
/** 띠가 든 끊긴 까닭. 이전 판이 세션에 남긴 값(문장)은 아는 까닭이 아니므로 「서버와 통신할 수 없다」로 본다(2초 안에 새 값으로 바뀐다). */
const downOf = (n: Notice): DownReason | null => (n.down === null ? null : isDownReason(n.down) ? n.down : 'server-unreachable')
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
const paneTab = atom({ plugin: 'heyhed-local', key: 'paneTab' } as const, 'qa' as PaneTab)
const inbox = atom({ plugin: 'heyhed-local', key: 'inbox' } as const, { loading: false, view: null, problem: null } as InboxPanel)
const inboxOpen = atom({ plugin: 'heyhed-local', key: 'inboxOpen' } as const, [] as string[])
const inboxDetails = atom({ plugin: 'heyhed-local', key: 'inboxDetails' } as const, {} as Record<string, InboxDetailState>)
/** 알림 탭의 프로젝트 펼침. 안 읽은 알림이 있던 프로젝트는 다 읽어도 펼친 채로 둔다. */
const inboxSections = atom({ plugin: 'heyhed-local', key: 'inboxSections' } as const, {} as Record<string, boolean>)
/** 알림 탭의 「전체」 · 「안 읽음」. 대화 탭과 따로 둔다. */
const inboxFilter = atom({ plugin: 'heyhed-local', key: 'inboxFilter' } as const, 'all' as QaFilter)
/** 알림 탭을 열거나 새로고침한 때의 안 읽은 알림 id. 저절로 다시 불러온 새 알림은 「모두 읽음」에 넣지 않는다. */
const inboxMarkable = atom({ plugin: 'heyhed-local', key: 'inboxMarkable' } as const, null as string[] | null)
const inboxLoads = atom({ plugin: 'heyhed-local', key: 'inboxLoads' } as const, {} as Record<string, PanelLoad>)
/** 화면 글의 언어를 정하는 두 값: 사용자가 계정에 고른 언어(서버가 알려 준다)와 이 컴퓨터의 언어. */
const lang = atom({ plugin: 'heyhed-local', key: 'lang' } as const, { account: null, device: null } as Lang)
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
    const answer = JSON.parse(text) as { unread_count?: unknown }
    await noteAccountLocale($, answer)
    const count = answer.unread_count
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

/** 2초마다: 이 세션의 폴더가 연결되어 있는지, 수신 상태, 읽지 않은 수를 파일에서 읽는다. */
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
  let down: DownReason | null = starting ? null : 'receiver-stopped'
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
      down = state.live === true ? null : isDownReason(state.reason) ? state.reason : 'server-unreachable'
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


// ── 화면 글의 언어 ──
// 사용자가 계정에 언어를 골랐으면 그 언어, 고르지 않았으면 이 컴퓨터의 언어를 쓴다(웹 화면이 브라우저의 언어를 쓰는 것과 같다).
// 계정의 언어는 서버의 응답(`viewer_locale`)으로만 안다. 그래서 마지막으로 받은 값을 남겨 두고, 서버에 묻기 전의 화면(띠 · 메뉴)에 쓴다.

const ACCOUNT_LOCALE_KEY = 'account-locale'
/** 마지막으로 정한 언어. `$`를 받지 못하는 자리(실패했을 때의 답)에서 쓴다. */
let lastLocale: PanelLocale = 'ko'

/** 이 컴퓨터의 언어(`ko-KR` 같은 값). 읽지 못하면 null이고, 그때 화면은 한국어다. */
async function readDeviceLanguage($: EngineInterface): Promise<string | null> {
  try {
    const { platform } = await $.session.info()
    // 앱이 받은 환경 변수에는 언어가 없을 수 있다(데스크톱 앱). 운영체제에 직접 묻는다.
    const argv =
      platform === 'macos'
        ? ['/usr/bin/defaults', 'read', '-g', 'AppleLanguages']
        : platform === 'windows'
          ? ['powershell', '-NoProfile', '-NonInteractive', '-Command', '(Get-UICulture).Name']
          : null
    if (argv) {
      const { exitCode, stdout } = await $.process.run(argv, { timeoutMs: 5000, ...ownFolder($) })
      const first = exitCode === 0 ? /[A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*/.exec(stdout)?.[0] : undefined
      if (first) return first
    }
  } catch {
    // 아래의 환경 변수로 본다.
  }
  // 엔진이 읽는 변수를 알 수 있게 이름을 하나씩 그대로 적는다.
  const fromEnv = [await $.env.get('LC_ALL'), await $.env.get('LC_MESSAGES'), await $.env.get('LANG')]
  return fromEnv.find(value => deviceLocale(value) !== null) ?? null
}

/** 이 세션에서 서버가 계정의 언어를 알려 준 적이 있는가. 있으면 남겨 둔 값보다 그 답이 맞다. */
let accountTold = false

/**
 * 세션을 열 때 · 사람이 새로고침할 때: 남겨 둔 계정의 언어와 이 컴퓨터의 언어를 읽는다.
 * 남겨 둔 계정의 언어는 서버의 답을 받기 전에만 쓴다. 이 컴퓨터의 언어를 읽지 못하면 가지고 있던 값을 그대로 둔다.
 */
async function loadLang($: EngineInterface): Promise<void> {
  const stored = accountTold ? null : toPanelLocale(await $.store.get(ACCOUNT_LOCALE_KEY))
  const device = await readDeviceLanguage($)
  await update($, lang, cur => ({ account: accountTold ? cur.account : stored, device: device ?? cur.device }))
}

/** 서버의 응답에 계정의 언어가 있으면 남긴다. 고른 적이 없다는 답(null)도 남긴다. */
async function noteAccountLocale($: EngineInterface, answer: unknown): Promise<void> {
  if (!answer || typeof answer !== 'object' || !('viewer_locale' in answer)) return
  const account = toPanelLocale((answer as { viewer_locale?: unknown }).viewer_locale)
  const first = !accountTold
  accountTold = true
  // 같은 답이 이어지는 동안에는 다시 쓰지 않는다. 이 세션의 첫 답은 남겨 둔 값과 다를 수 있어 늘 맞춘다.
  if (!first && (await read($, lang)).account === account) return
  await update($, lang, cur => ({ ...cur, account }))
  if (account) await $.store.set(ACCOUNT_LOCALE_KEY, account)
  else await $.store.delete(ACCOUNT_LOCALE_KEY)
}

/** 지금 화면 글의 언어. */
async function localeNow($: EngineInterface): Promise<PanelLocale> {
  const now = await read($, lang)
  lastLocale = pickLocale(now.account, now.device)
  return lastLocale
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
  const device = LOCALE_TOOLS.includes(tool) ? deviceLocale((await read($, lang)).device) : null
  return Promise.race([askAddon($, tool, device ? { ...args, locale: device } : args), late])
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
    await noteAccountLocale($, body)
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

/** 패널이 지금 앞에 보이는지. 열려 있어도 다른 탭 뒤면 아니다. */
async function paneIsShown($: EngineInterface): Promise<boolean> {
  try {
    return (await $.ui.panes()).some(pane => pane.id === PANE && pane.isShown)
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
async function loadPanel($: EngineInterface, asked = false): Promise<void> {
  if (loading) return
  loading = true
  try {
    if ((await read($, paneTab)) === 'notice') void loadInbox($, asked)
    await update($, qa, cur => ({ ...cur, status: 'loading' as const }))
    const home = await homeDir($)
    const environment_id = home ? await readEnvironmentId($, home) : null
    if (!home || !environment_id) {
      await update($, qa, () => ({ status: 'problem' as const, view: null, problem: 'no-environment', checkedAt: null }))
      await update($, qaMessages, () => ({}))
      await dropInbox($, 'no-environment')
      return
    }
    const folder_id = await findFolderId($, await $.session.root(), home)
    const answer = await callAddon($, PANEL_TOOL, folder_id ? { environment_id, folder_id } : { environment_id })
    if ('code' in answer) {
      const problem = panelProblemKey(answer.code)
      // 통신만 안 된 것이면 지난 내용은 그대로 보인다. 로그아웃이면 내용을 지운다.
      const keep = answer.code === 'unreachable'
      await update($, qa, cur => ({ status: 'problem' as const, view: keep ? cur.view : null, problem, checkedAt: keep ? cur.checkedAt : null }))
      if (!keep) {
        await update($, qaMessages, () => ({}))
        if (isLoginCode(problem)) await dropInbox($, problem)
      }
      return
    }
    const fresh = answer.value as QaView
    // 받은 읽지 않은 알림 수(사람 전체의 수, 띠와 같은 값)를 띠에도 쓴다. 실시간 알림이 끊긴 동안에는 이것이 띠의 수를 맞추는 길이다.
    // `seen`도 맞춰 두어, 이 수 때문에 패널을 다시 묻지 않게 한다(패널이 이미 이 수를 보인다).
    if (typeof fresh.unread_count === 'number' && Number.isInteger(fresh.unread_count) && fresh.unread_count >= 0) {
      seen = fresh.unread_count
      await $.fs.write(`${home}/.heyhed/claude-code/heyhed-local/notice/unread.json`, JSON.stringify({ unread: fresh.unread_count, at: new Date().toISOString(), why: 'panel' }))
      void look($, home)
    }
    // 「더 보기」로 읽어 둔 쓰레드는 남긴다.
    await update($, qa, cur => ({ status: 'ready' as const, view: refreshView(cur.view, fresh), problem: null, checkedAt: new Date().toISOString() }))
    // 화면에 보이는 펼쳐 둔 쓰레드에 새 메시지가 왔으면 읽음으로 바꾸고, 메시지 새 쪽을 다시 읽는다.
    // 읽음 바꾸기는 기다리지 않는다: 그 답을 기다리는 동안 다시 불러오기가 막히지 않게.
    void seeVisibleThreads($)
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
    await setLoad($, 'messages', threadId, { loading: false, problem: LOAD_FAILED })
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
    await setLoad($, 'threads', projectId, { loading: false, problem: LOAD_FAILED })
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
  void seeVisibleThreads($)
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

/** 읽음을 한 번 부탁한 대화와 그때의 안 읽은 수. 실패해도 새 메시지가 오기 전에는 2초마다 다시 부르지 않는다. */
const seeing = new Map<string, number>()
/** 화면에 보이는 펼쳐 둔 대화의 새 메시지를 읽음으로 바꾼다. 패널이 다른 탭 뒤에 있거나 「알림」 탭이면 그대로 둔다. */
async function seeVisibleThreads($: EngineInterface): Promise<void> {
  const candidates = visibleUnreadThreads({
    shown: true,
    tab: await read($, paneTab),
    view: (await read($, qa)).view,
    open: await read($, qaOpen),
    projectToggles: await read($, qaProjectToggles),
  }).filter(t => seeing.get(t.thread_id) !== t.unread_count)
  if (candidates.length === 0 || !(await paneIsShown($))) return
  for (const thread of candidates) {
    seeing.set(thread.thread_id, thread.unread_count)
    await markSeen($, thread.thread_id)
    if (findThread((await read($, qa)).view, thread.thread_id)?.thread.unread_count === 0) seeing.delete(thread.thread_id)
  }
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

/** 알림 탭에 보일 것을 서버에 묻는다. 작업 폴더 연결과 상관없이 내 알림 전부다. */
/** `asked`는 사람이 탭을 열거나 새로고침한 것. 신호로 다시 불러올 때는 false다. */
/** 로그아웃 · 다른 계정: 앞사람의 알림과 펼친 내용을 남기지 않는다. */
/** 비운 횟수와 마지막으로 시작한 목록 읽기. 그 전에 보낸 요청의 답이 늦게 오면 버린다(앞 계정의 알림이 다시 보이지 않게). */
let inboxEpoch = 0
let inboxLoad = 0
/** 사람이 열거나 새로고침한 읽기의 답을 아직 못 받았다. 뒤에 시작한 조용한 읽기가 이어받는다. */
let inboxAsked = false

/** 로그인 · 연결이 없어 실패했으면 목록을 비우고 패널을 다시 묻는다. 그랬으면 true. */
async function lostLogin($: EngineInterface, code: string): Promise<boolean> {
  if (!isLoginCode(code)) return false
  await dropInbox($, panelProblemKey(code))
  void loadPanel($)
  return true
}

async function dropInbox($: EngineInterface, problem: string | null): Promise<void> {
  inboxEpoch += 1
  inboxAsked = false
  await update($, inbox, () => ({ loading: false, view: null, problem }))
  await update($, inboxDetails, () => ({}))
  await update($, inboxOpen, () => [])
  await update($, inboxLoads, () => ({}))
  await update($, inboxSections, () => ({}))
  await update($, inboxMarkable, () => null)
}

async function loadInbox($: EngineInterface, asked = false): Promise<void> {
  const load = ++inboxLoad
  const epoch = inboxEpoch
  if (asked) inboxAsked = true
  const environment_id = await environmentId($)
  if (!environment_id) {
    await dropInbox($, 'no-environment')
    return
  }
  await update($, inbox, cur => (asked ? { ...cur, loading: true, stale: true, problem: null } : { ...cur, loading: true }))
  const answer = await callAddon($, NOTICES_TOOL, { environment_id })
  // 그 사이 비웠거나 더 새 읽기가 시작됐으면 이 답은 쓰지 않는다.
  if (load !== inboxLoad || epoch !== inboxEpoch) return
  if ('code' in answer) {
    const key = panelProblemKey(answer.code)
    const problem = isLoginCode(key) ? key : INBOX_FAILED
    // 통신만 안 된 것이면 지난 내용은 그대로 보인다. 로그아웃이면 내용을 지운다.
    if (answer.code === 'unreachable') await update($, inbox, cur => ({ ...cur, loading: false, problem }))
    else await dropInbox($, problem)
    return
  }
  const view = answer.value as InboxViewData
  const before = (await read($, inbox)).view
  if (before && isOtherViewer(before, view)) await dropInbox($, null)
  await update($, inbox, cur => ({ loading: false, view: keepInboxPages(cur.view, view), problem: null }))
  const unreadNow = [view.removals, view.invitations, ...view.projects].flatMap(g => g?.unread_ids ?? [])
  const fresh = inboxAsked
  inboxAsked = false
  await update($, inboxMarkable, cur => (fresh || cur === null ? unreadNow : cur))
  await update($, inboxSections, cur => ({ ...Object.fromEntries(view.projects.filter(p => p.unread_ids.length > 0).map(p => [p.project_id, true])), ...cur }))
}

async function showTab($: EngineInterface, tab: PaneTab): Promise<void> {
  await update($, paneTab, () => tab)
  if (tab === 'notice') await loadInbox($, true)
  else await seeVisibleThreads($)
}

/** 읽음으로 바꾼 뒤 남은 수를 패널과 입력칸 위 알림에도 맞춘다. */
async function noticesRead($: EngineInterface, ids: readonly string[], left: unknown): Promise<void> {
  await update($, inbox, cur => (cur.view ? { ...cur, view: markInboxRead(cur.view, ids) } : cur))
  const home = await homeDir($)
  if (!home || typeof left !== 'number') return
  await update($, qa, cur => {
    if (!cur.view) return cur
    const gone = Math.max(0, cur.view.unread_count - left)
    return { ...cur, view: { ...cur.view, unread_count: left, other_unread_count: Math.max(0, cur.view.other_unread_count - gone) } }
  })
  seen = left
  await $.fs.write(`${home}/.heyhed/claude-code/heyhed-local/notice/unread.json`, JSON.stringify({ unread: left, at: new Date().toISOString(), why: 'notice-read' }))
  void look($, home)
}

/** 알림을 펼치거나 접는다. 펼치면 그 알림만 읽음이 되고 카드 내용을 받는다. */
async function toggleNotice($: EngineInterface, noticeId: string): Promise<void> {
  if ((await read($, inboxOpen)).includes(noticeId)) {
    await update($, inboxOpen, list => list.filter(id => id !== noticeId))
    return
  }
  await update($, inboxOpen, list => [...list, noticeId])
  const environment_id = await environmentId($)
  if (!environment_id) return
  await update($, inboxDetails, cur => ({ ...cur, [noticeId]: 'loading' as const }))
  const epoch = inboxEpoch
  const answer = await callAddon($, NOTICE_OPEN_TOOL, await openArgs($, environment_id, noticeId))
  if (epoch !== inboxEpoch) return
  if ('code' in answer) {
    if (await lostLogin($, answer.code)) return
    await update($, inboxDetails, cur => ({ ...cur, [noticeId]: 'failed' as const }))
    return
  }
  const got = answer.value as InboxDetailData & { unread_count?: unknown }
  await update($, inboxDetails, cur => ({ ...cur, [noticeId]: { type: got.type, url: got.url, card: got.card, message: got.message } }))
  await noticesRead($, [noticeId], got.unread_count)
}

/** 알림 열기에 보낼 값. 프로젝트를 알면 함께 보낸다. */
async function openArgs($: EngineInterface, environment_id: string, noticeId: string): Promise<Record<string, string>> {
  const project_id = noticeProjectId((await read($, inbox)).view, noticeId)
  return { environment_id, notice_id: noticeId, ...(project_id ? { project_id } : {}) }
}

/** 「✓ 읽음」: 펼치지도 옮기지도 않고 그 알림만 읽음으로 바꾼다. */
async function readOneNotice($: EngineInterface, noticeId: string): Promise<void> {
  await readAllNotices($, [noticeId])
}

/** 「↗」: 그 알림의 웹 상세 화면을 연다. 여는 것으로 읽음이 된다. */
async function openNoticeWeb($: EngineInterface, noticeId: string): Promise<void> {
  const known = (await read($, inboxDetails))[noticeId]
  let url = typeof known === 'object' ? known.url : null
  const unread = !(await read($, inboxOpen)).includes(noticeId) || !url
  if (unread) {
    const environment_id = await environmentId($)
    if (!environment_id) return
    const epoch = inboxEpoch
    const answer = await callAddon($, NOTICE_OPEN_TOOL, await openArgs($, environment_id, noticeId))
    if (epoch !== inboxEpoch) return
    if ('code' in answer) {
      if (await lostLogin($, answer.code)) return
      await update($, inbox, cur => ({ ...cur, problem: INBOX_FAILED }))
      return
    }
    const got = answer.value as InboxDetailData & { unread_count?: unknown }
    url = got.url
    await update($, inboxDetails, cur => ({ ...cur, [noticeId]: { type: got.type, url: got.url, card: got.card, message: got.message } }))
    await noticesRead($, [noticeId], got.unread_count)
  }
  if (url) await openUrl($, url)
  // 갈 곳이 없는 알림은 펼쳐서 까닭을 보인다.
  else await update($, inboxOpen, list => (list.includes(noticeId) ? list : [...list, noticeId]))
}

async function readAllNotices($: EngineInterface, ids: readonly string[]): Promise<void> {
  const environment_id = await environmentId($)
  if (!environment_id || ids.length === 0) return
  const epoch = inboxEpoch
  const answer = await callAddon($, NOTICES_READ_TOOL, { environment_id, notice_ids: ids.slice(0, 1000) })
  if (epoch !== inboxEpoch) return
  if ('code' in answer) {
    if (await lostLogin($, answer.code)) return
    await update($, inbox, cur => ({ ...cur, problem: INBOX_FAILED }))
    return
  }
  await noticesRead($, ids.slice(0, 1000), (answer.value as { unread_count?: unknown }).unread_count)
}

async function moreNotices($: EngineInterface, projectId: string): Promise<void> {
  if ((await read($, inboxLoads))[projectId]?.loading) return
  const cursor = (await read($, inbox)).view?.projects.find(p => p.project_id === projectId)?.next_cursor
  const environment_id = await environmentId($)
  if (!cursor || !environment_id) return
  await update($, inboxLoads, cur => ({ ...cur, [projectId]: { loading: true, problem: null } }))
  const epoch = inboxEpoch
  const answer = await callAddon($, NOTICES_MORE_TOOL, { environment_id, project_id: projectId, cursor })
  if (epoch !== inboxEpoch) return
  if ('code' in answer) {
    if (await lostLogin($, answer.code)) return
    await update($, inboxLoads, cur => ({ ...cur, [projectId]: { loading: false, problem: LOAD_FAILED } }))
    return
  }
  const page = answer.value as { items: InboxItemData[]; next_cursor: string | null }
  await update($, inbox, cur => (cur.view ? { ...cur, view: addInboxPage(cur.view, projectId, page, cursor) } : cur))
  await update($, inboxLoads, cur => ({ ...cur, [projectId]: { loading: false, problem: null } }))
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

/**
 * 답장하기의 글 둘. `line`은 입력칸에 채워 사용자가 보는 말(대화 ID 없음), `context`는 보낼 때 AI만 읽는 글이다.
 * `head`는 보낸 글이 채운 글 그대로인지 가리는 첫 문장이다(뒤에 말을 덧붙여도 남는다).
 */
type Reply = { head: string; line: string; context: string }

function replyOf(found: NonNullable<ReturnType<typeof findThread>>, locale: PanelLocale): Reply {
  const { project, thread } = found
  const text = panelText(locale)
  // 입력칸에 채우는 말은 사용자의 언어로 쓴다. `context`는 개인 AI만 읽는 글이라 한 벌(한국어)로 둔다.
  const head = text.replyHead(nameInPrompt(thread.counterpart_name))
  return {
    head,
    line: text.replyLine(head),
    context: `HEYHED 답장 대상 대화: thread_id ${nameInPrompt(thread.thread_id)}, 프로젝트 ‘${nameInPrompt(project.name)} #${nameInPrompt(project.identifier)}’. thread_id는 tool에만 쓰고 사용자에게 보여 주지 않는다.`,
  }
}

/** 입력칸을 채우고, 이 세션에서 다음에 보낼 글에 붙일 것을 남긴다. */
/** 입력칸을 채운다. 앱이 채우지 못하면(새 대화 등) 말없이 끝내지 않고 알린다. */
async function fillPrompt($: EngineInterface, text: string): Promise<boolean> {
  const done = await $.prompt.fill({ text }).catch(() => ({ isFilled: false }))
  if (!done.isFilled) $.ui.toast(panelText(await localeNow($)).fillFailedNewSession)
  return done.isFilled
}

async function fillReply($: EngineInterface, reply: Reply, self: string | null): Promise<void> {
  if (!(await fillPrompt($, reply.line))) return
  await $.store.set(`qa-armed-${self ?? ''}`, { head: reply.head, context: reply.context })
}

/** 지금 이 세션의 입력칸을 채우고, 이 세션을 그 쓰레드의 세션으로 남긴다. */
async function replyHere($: EngineInterface, threadId: string): Promise<void> {
  const found = findThread((await read($, qa)).view, threadId)
  if (!found) return
  const self = await thisSession($)
  await fillReply($, replyOf(found, await localeNow($)), self)
  await bindThread($, threadId, self)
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
  await $.store.set('qa-pending', { target, from: (await thisSession($)) ?? '', threadId, reply: replyOf(found, await localeNow($)), at: Date.now() })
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
  const pending = (await $.store.get('qa-pending')) as { target?: string; from?: string; threadId?: string; reply?: Reply; at?: number } | undefined
  if (!pending || typeof pending.at !== 'number' || typeof pending.reply?.line !== 'string' || typeof pending.threadId !== 'string') return
  const age = Date.now() - pending.at
  if (pending.target === self) {
    await $.store.delete('qa-pending')
    if (age > PENDING_MAX_MS) return
    await fillReply($, pending.reply, self)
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
 * 사람이 패널을 연다고 할 때(입력칸 위의 「대화·알림 보기」, `/heyhed-panel`): 패널을 열고 내용을 다시 불러온다.
 * 이미 열린 id로 `$.ui.open`을 부르면 앱은 제목만 바꾸고 패널을 앞으로 꺼내지 않는다. 그래서 앱을 다시 켜서 되살아난 패널,
 * 패널 자리를 숨겼거나 다른 탭 뒤에 있는 패널은 눌러도 보이지 않았다. 이미 열려 있으면 닫았다가 다시 연다.
 * 사람이 누른 뒤의 열기라 앱이 너비와 관계없이 새로 자리를 잡는다. 패널의 내용(펼친 쓰레드 등)은 세션 메모리에 있어 그대로다.
 */
async function openPane($: EngineInterface): Promise<boolean> {
  if (await paneIsOpen($)) await $.ui.close({ id: PANE }).catch(() => undefined)
  // 열 때는 「대화」 탭부터 보인다.
  await update($, paneTab, () => 'qa' as const)
  const opened = await $.ui.open({ id: PANE, title: panelText(await localeNow($)).paneTitle(BRAND) })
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
  // 사람이 다시 보라고 한 때에 이 컴퓨터의 언어도 다시 읽는다(운영체제의 언어를 바꿨을 수 있다).
  void loadLang($).catch(() => undefined)
  void loadPanel($, true)
}

async function run($: EngineInterface): Promise<void> {
  const found = await findNode($)
  if (!found) {
    $.ui.log('HEYHED: Node.js 22 이상을 찾지 못해 신호 수신 프로그램을 띄우지 않았다', { to: 'debug' })
    if (await findFolderId($, await $.session.root(), null)) await update($, notice, () => ({ linked: true, down: 'node-missing', unread: null }))
    return
  }
  const { node, home } = found
  runStartedAt = Date.now()
  await look($, home)
  $.clock.every(2000, () => {
    // 뒤에 있던 패널을 다시 앞으로 가져온 것은 알려 주는 일이 없어, 여기서 함께 살핀다.
    void seeVisibleThreads($)
    return look($, home)
  })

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
  foldFill: '#FFFFFF14', // 여닫는 프로젝트 줄의 면(alpha-white-48)
  foldFillHover: '#FFFFFF24',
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
export const register: Register = on => {
  // 입력칸 위 한 줄: 연결한 작업 폴더의 세션에서, 읽지 않은 알림이 있을 때 · 실시간으로 받지 못할 때만 보인다.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const n = await read($, notice)
    if (e.props.hasSurvey || !n.linked) return next(e)
    // 새 알림이 있거나 실시간 연결이 끊겼을 때만 한 줄: 문장 하나와 「대화·알림 보기」 버튼 하나(HEYHED 대화·알림을 연다).
    const below = await next(e)
    if (n.down === null && (n.unread ?? 0) === 0) return below
    const locale = await localeNow($)
    const openLabel = panelText(locale).openPane
    const table = $.ui.resolve(e)
    const { Box, Text, Button } = table
    const Svg = 'Svg' in table ? table.Svg : null // 터미널에는 그림이 없다
    const GLASS = '#22292B' // glass-default 칠을 page 바탕에 겹친 색(흐림은 플러그인에서 안 된다)
    const open = () => void openPane($)
    return (
      <Box flexDirection="column">
        {below}
        <Box width="100%" backgroundColor={GLASS} borderStyle="round" borderColor={DS.rim} paddingX="md" gap={1} justifyContent="space-between" alignItems="center">
          <Box gap={1} alignItems="center">
            <Text color={DS.brass}>▎</Text>
            {Svg
              ? <Svg key="brand" source={BRAND_SVG} alt="HEYHED" width={22} height={22} />
              : <Text weight="bold" color={DS.brass}>H</Text>}
            <Text weight="bold" color={DS.text}>{bandText(downOf(n), locale)}</Text>
          </Box>
          <Button key="panel" label={openLabel} plain onPress={open}>
            <Box key="panel-face" backgroundColor={DS.card} borderStyle="round" borderColor={DS.panelRim} hover={{ borderColor: DS.brass }} paddingX="md">
              <Text size="caption" weight="bold" color={DS.brassText}>{openLabel}</Text>
            </Box>
          </Button>
        </Box>
      </Box>
    )
  }).catch(() => undefined)

  // 대화를 오른쪽 클릭한 메뉴의 「HEYHED 대화·알림 열기」(데스크톱 앱만 이 메뉴를 그린다). 연결하지 않은 폴더의 세션에도 둔다.
  // 입력칸 위 한 줄은 알림이 없으면 사라지므로, 알림이 없을 때도 `/heyhed-panel`을 치지 않고 여는 길이다.
  // 앱의 오른쪽 패널 「+」 목록에는 플러그인이 항목을 넣을 수 없어(엔진 API에 없다) 이 메뉴를 쓴다.
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const n = await read($, notice)
    // 연결하지 않은 폴더에서도 대화·알림을 열 수 있게 둔다(처음 쓰는 사람은 명령 이름을 모른다).
    const { Button, Text } = $.ui.resolve(e)
    const locale = await localeNow($)
    const text = panelText(locale)
    const note = !n.linked ? text.off : n.down !== null ? downCountLine(n.unread, n.unreadAt ?? null, new Date().toISOString(), locale) : n.unread ? text.unreadCount(countLabel(n.unread)) : text.menuNote
    return (
      <Button key="heyhed-panel" onPress={() => void openPane($)}>
        {text.menuOpen(BRAND)} <Text dimColor>{note}</Text>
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
  // - Svg는 로고 하나만. Svg가 여럿이면 데스크톱 앱이 패널 높이를 잘못 재 맨 아래에서 떨리고 잘린다.
  // - JSX가 전역 h로 그려지므로 변수 이름 h를 쓰지 않는다.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button, Link } = els
    // 로고만 Svg로 그린다. Svg가 없는 화면은 로고를 뺀다. 새로고침은 글자(↻)다.
    const Svg = 'Svg' in els ? els.Svg : null
    const panel = await read($, qa)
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
    const locale = await localeNow($)
    const PANEL_TEXT = panelText(locale)
    const INBOX_TEXT = inboxText(locale)
    const down = downOf(n)
    // 받지 못한 까닭은 값으로 들고 있다가 그릴 때 그 언어의 문장으로 바꾼다.
    const loginProblem = panel.problem !== null && isLoginCode(panel.problem)

    const model = buildPanel({
      locale,
      view: panel.view,
      loading: panel.status === 'loading',
      problem: panel.problem === null ? null : problemText(panel.problem, locale, true),
      checkedAt: panel.checkedAt,
      // 실시간 알림이 끊긴 까닭은 패널의 안내에 보인다(띠는 「실시간 알림 끊김」 한 줄).
      live: !n.linked ? 'off' : n.down !== null ? 'down' : 'live',
      liveReason: down,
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
    const connect = model.connect ?? (panel.view === null && loginProblem ? PANEL_TEXT.connect : null)
    // 로그인 전이면 볼 것이 없다. 안내 상자 · 탭 · 목록 대신 말 한 번과 「연결하기」 하나만 보인다.
    const elsewhere = down === 'logged-out' || panel.problem === 'environment_logged_out'
    const signedOut = loginProblem || (panel.view === null && (down === 'logged-out' || down === 'app-signed-out'))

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
        <Box key={`${key}-face`} backgroundColor={active ? DS.primaryFill : DS.panel} borderStyle="round" borderColor={active ? DS.primaryRim : DS.panelRim} hover={{ borderColor: DS.brass }} paddingX="md" paddingY="xs">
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
          const topic = isTopicLabel(part.label)
          const none = isNoneOnly(part.lines)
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
            {m.erased ? (
              // 지운 메시지: 메시지가 아니라 지워졌다는 안내라 옅은 글 한 줄로만 보인다.
              <Text key={`erased-${m.id}`} size="footnote" color={DS.text3}>
                {m.body}
              </Text>
            ) : (
              body(m.id, m.body, m.mine)
            )}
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

    const tab = await read($, paneTab)
    const box = await read($, inbox)
    const notices =
      tab === 'notice'
        ? buildInbox({
            view: box.view,
            stale: box.stale,
            loading: box.loading,
            locale,
            problem: box.problem === null ? null : box.problem === INBOX_FAILED ? INBOX_TEXT.failed : problemText(box.problem, locale, true),
            filter: await read($, inboxFilter),
            markable: await read($, inboxMarkable),
            open: await read($, inboxOpen),
            details: await read($, inboxDetails),
            openState: await read($, inboxSections),
            moreLoads: await read($, inboxLoads),
            hereProjectId: panel.view?.here.project_id ?? null,
          })
        : null
    // 탭 옆의 수: 「대화」는 대화의 안 읽은 메시지, 「알림」은 웹 종과 같은 수.
    const talkUnread = panel.view ? Math.max(0, panel.view.unread_count - panel.view.other_unread_count) : null
    const noticeUnread = panel.view ? panel.view.other_unread_count : null
    const TONE: Record<InboxTone, string> = { determined: '#9FD3A8', comment: '#E2C3AF', published: '#9CC3E6', discarded: '#F09A93', other: '#C9C5BE' }
    const READ_TONE = '#8B8A86'

    const paneTabButton = (key: string, label: string, active: boolean, press: () => void) => (
      <Box key={`${key}-slot`} flexGrow={1} flexDirection="column">
        <Button key={key} label={label} plain onPress={press}>
          <Box key={`${key}-face`} justifyContent="center" backgroundColor={active ? DS.brass : DS.panel} borderStyle="round" borderColor={active ? DS.brass : DS.panelRim} hover={{ borderColor: DS.brass }} paddingY="xs">
            <Text weight="bold" color={active ? DS.page : DS.text2}>
              {label}
            </Text>
          </Box>
        </Button>
      </Box>
    )

    const paragraph = (key: string, text: string, color: string) => (
      <Text key={key} size="footnote" color={color}>
        {text}
      </Text>
    )

    // 펼친 카드의 칸 하나: 작은 이름 아래에 내용.
    const panelBox = (key: string, label: string, children: RenderChildren) => (
      <Box key={key} flexDirection="column" backgroundColor={DS.panel} borderStyle="round" borderColor={DS.panelRim} paddingX="md" paddingY="sm">
        {mark(`${key}-t`, label, DS.text3)}
        {children}
      </Box>
    )

    const noticeWeb = (c: InboxCard) =>
      c.canOpenWeb ? (
        <Button key={`web-${c.id}`} label={INBOX_TEXT.goWeb} plain onPress={() => void openNoticeWeb($, c.id)}>
          <Box key={`webf-${c.id}`} flexShrink={0} hover={{ backgroundColor: '#F0D7BE34' }} paddingX="sm">
            <Text size="footnote" weight="bold" color={DS.brass}>
              {INBOX_TEXT.goWeb}
            </Text>
          </Box>
        </Button>
      ) : null

    // 알림 상자는 ↗ · 읽음 · AI와 이어서를 빼고 어디를 눌러도 펼치고 접힌다. 버튼 안에는 다른 버튼을 넣지 못해 조각마다 감싼다.
    const noticePress = (c: InboxCard, key: string, children: Parameters<typeof h>[2], gap: 'xs' | 'sm' = 'xs') => (
      <Button key={key} label={`${c.kind} ${c.title}`} plain onPress={() => void toggleNotice($, c.id)}>
        <Box key={`${key}-face`} width="100%" flexDirection="column" gap={gap} paddingX="md">
          {children}
        </Box>
      </Button>
    )

    const noticeDetail = (c: InboxCard, d: NonNullable<InboxCard['detail']>) => {
      const comments = d.commentsLabel
        ? panelBox(`nc-${c.id}`, d.commentsLabel, d.comments.map(m => paragraph(`ncm-${m.id}`, m.line, m.deleted ? DS.text3 : DS.text)))
        : null
      if (!d.heading) {
        return (
          <Box key={`nd-${c.id}`} flexDirection="column">
            {d.note ? noticePress(c, `nrown-${c.id}`, paragraph(`nn-${c.id}`, d.note, DS.text2)) : null}
          </Box>
        )
      }
      return (
        <Box key={`nd-${c.id}`} flexDirection="column" gap="sm">
          <Box width="100%" justifyContent="space-between" alignItems="flex-start">
            <Box flexDirection="column" flexGrow={1} flexShrink={1}>
              {noticePress(c, `nhead-${c.id}`, [
                <Box key={`ns-${c.id}`} gap="sm" alignItems="center">
                  {d.status ? (
                    <Text key={`nsb-${c.id}`} size="caption" weight="bold" color={DS.brassText} backgroundColor={DS.primaryFill}>
                      {`\u00a0\u00a0${d.status}\u00a0\u00a0`}
                    </Text>
                  ) : null}
                  {d.statusNote ? paragraph(`nsn-${c.id}`, d.statusNote, DS.text2) : null}
                </Box>,
                <Text key={`nh-${c.id}`} size="heading" weight="bold" color={DS.text}>
                  {d.heading}
                </Text>,
              ])}
            </Box>
            {c.canOpenWeb ? (
              <Box flexShrink={0} paddingX="md">
                {noticeWeb(c)}
              </Box>
            ) : null}
          </Box>
          {noticePress(c, `nrowc-${c.id}`, [
            d.meta.length > 0 ? (
              <Box key={`nms-${c.id}`} flexDirection="column">
                {d.meta.map((line, i) => (
                  <Text key={`nm-${c.id}-${i}`} size="caption" color={DS.text3}>
                    {line}
                  </Text>
                ))}
              </Box>
            ) : null,
            d.commentsFirst ? comments : null,
            ...d.lines.map((line, i) => panelBox(`nl-${c.id}-${i}`, line.label, paragraph(`nlt-${c.id}-${i}`, line.text, DS.text))),
            d.links.length > 0 ? panelBox(`nk-${c.id}`, INBOX_TEXT.linked, d.links.map((line, i) => paragraph(`nkt-${c.id}-${i}`, line, DS.text2))) : null,
            d.commentsFirst ? null : comments,
          ], 'sm')}
          {d.resume ? (
            <Box key={`nr-${c.id}`} width="100%" justifyContent="flex-end" paddingX="md" paddingY="xs">
              {btn(`resume-${c.id}`, INBOX_TEXT.resume, 'primary', () => void fillPrompt($, d.resume ?? ''))}
            </Box>
          ) : null}
          {d.resumeNote
            ? noticePress(c, `nrowd-${c.id}`, [
                // 다른 프로젝트: 누를 수 없는 흐린 모양만 보인다.
                <Box key={`nrdb-${c.id}`} justifyContent="flex-end">
                  <Box key={`nrdf-${c.id}`} borderStyle="round" borderColor={DS.panelRim} paddingX="md">
                    <Text size="footnote" color={DS.text3}>
                      {INBOX_TEXT.resume}
                    </Text>
                  </Box>
                </Box>,
                paragraph(`nrn-${c.id}`, d.resumeNote, DS.text3),
              ])
            : null}
        </Box>
      )
    }

    // 안 읽은 알림만 밝은 면과 테두리, 읽은 알림은 펼쳐 두어도 바닥색으로 가라앉힌다.
    const noticeTop = (c: InboxCard) => (
      <Box gap="sm" alignItems="center" flexShrink={1}>
        {mark(`nkind-${c.id}`, c.unread ? `${c.tone === 'determined' ? '✓' : '●'} ${c.kind}` : c.kind, c.unread ? TONE[c.tone] : READ_TONE)}
        {c.badge ? (
          <Box key={`nbadge-${c.id}`} flexShrink={0}>
            <Text size="caption" weight="bold" color={DS.page} backgroundColor={DS.brass}>
              {`\u00a0${c.badge.split(' | ')[0]}\u00a0`}
            </Text>
            <Text size="caption" weight="bold" color="#F2D2B6" backgroundColor={DS.primaryFill}>
              {`\u00a0${c.badge.split(' | ').slice(1).join(' | ')}\u00a0`}
            </Text>
          </Box>
        ) : null}
        <Text size="caption" color={DS.text3} wrap="truncate-end">
          {c.target}
        </Text>
      </Box>
    )

    const noticeCard = (c: InboxCard) => (
      <Box
        key={`n-${c.id}`}
        flexDirection="column"
        backgroundColor={c.unread ? DS.cardOpen : DS.page}
        borderStyle="round"
        borderColor={c.unread ? DS.rimOpen : DS.rim}
        hover={{ backgroundColor: DS.cardHover, borderColor: DS.rimOpen }}
        paddingY="xs"
      >
        {/* 카드 상세를 펼치면 알림 부분은 빼고 상세만 보인다. */}
        {c.detail?.heading ? null : (
          <Box key={`nbody-${c.id}`} flexDirection="column">
            <Box width="100%" justifyContent="space-between" alignItems="flex-start">
              <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                {noticePress(c, `nrow-${c.id}`, [
                  noticeTop(c),
                  <Text key={`nrowt-${c.id}`} weight={c.unread ? 'bold' : 'medium'} color={c.unread ? DS.text : DS.text2}>
                    {c.title}
                  </Text>,
                  c.unread ? null : (
                    <Text key={`nrowf-${c.id}`} size="caption" color={DS.text3}>
                      {c.body}
                    </Text>
                  ),
                ])}
              </Box>
              {c.canOpenWeb ? (
                <Box flexShrink={0} paddingX="md">
                  {noticeWeb(c)}
                </Box>
              ) : null}
            </Box>
            {/* 안 읽은 알림은 설명 줄 옆에 「✓ 읽음」을 둔다. 설명 줄도 누르는 곳이라 아랫부분을 눌러도 펼쳐진다. */}
            {c.unread ? (
              <Box key={`nur-${c.id}`} width="100%" justifyContent="space-between" alignItems="center">
                <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                  {noticePress(
                    c,
                    `nrowb-${c.id}`,
                    <Text size="caption" color={DS.text3}>
                      {c.body}
                    </Text>,
                  )}
                </Box>
                <Box flexShrink={0} paddingX="md">
                  <Button key={`one-${c.id}`} label={INBOX_TEXT.markOne} plain onPress={() => void readOneNotice($, c.id)}>
                    <Box key={`onef-${c.id}`} flexShrink={0} paddingX="sm" hover={{ backgroundColor: '#F0D7BE34' }}>
                      <Text size="caption" weight="bold" color={DS.brass}>
                        {INBOX_TEXT.markOne}
                      </Text>
                    </Box>
                  </Button>
                </Box>
              </Box>
            ) : null}
          </Box>
        )}
        {c.detail ? noticeDetail(c, c.detail) : null}
      </Box>
    )

    // 안 읽은 수는 식별자 바로 옆의 파란 「● 2」다. 작은 상자는 데스크톱 앱에서 네모지게 커져서 글자로만 보인다.
    // 눌러서 여닫는 프로젝트 줄의 면(웹 알림함의 묶음 머리). 열려 있으면 놋쇠색 테두리.
    const foldFace = (key: string, open: boolean, children: RenderChildren) => (
      <Box key={key} backgroundColor={DS.foldFill} borderStyle="round" borderColor={open ? DS.primaryRim : DS.panelRim} hover={{ backgroundColor: DS.foldFillHover, borderColor: DS.brass }} paddingX="md" paddingY="xs" justifyContent="space-between" alignItems="center" gap="sm">
        {children}
      </Box>
    )

    const sectionHead = (s: InboxModel['sections'][number]) => (
      <Box key={`nghf-${s.id}`} gap="sm" alignItems="center">
        <Text weight="bold" color={DS.text} wrap="truncate-end">
          {s.name}
        </Text>
        <Text size="caption" color={DS.text3}>
          {s.identifier}
        </Text>
        {s.unread ? mark(`nsu-${s.id}`, `● ${s.unread}`, '#6FA0E8') : null}
        {s.badge ? mark(`nbg-${s.id}`, `· ${s.badge}`, s.here ? DS.brass : DS.text3) : null}
      </Box>
    )

    const noticeBody = (m: InboxModel) => (
      <Box key="inbox" flexDirection="column" gap="lg">
        <Box key="inbox-filter" justifyContent="space-between" alignItems="center" gap="sm">
          <Box gap="xs">
            {chip('n-all', m.filter.allLabel, m.filter.active === 'all', () => void update($, inboxFilter, () => 'all' as const))}
            {chip('n-unread', m.filter.unreadLabel, m.filter.active === 'unread', () => void update($, inboxFilter, () => 'unread' as const))}
          </Box>
          {m.unreadIds.length > 0 ? btn('read-all', INBOX_TEXT.markAll, 'tertiary', () => void readAllNotices($, m.unreadIds)) : null}
        </Box>
        {m.notice ? paragraph('inbox-note', m.notice, DS.text2) : null}
        {m.empty ? paragraph('inbox-empty', m.empty, DS.text2) : null}
        {m.sections.map(s => (
          <Box key={`ng-${s.id}`} flexDirection="column" gap="sm">
            {s.headless ? null : s.foldable ? (
              <Button key={`ngh-${s.id}`} label={PANEL_TEXT.fold(s.name, s.open)} plain onPress={() => void update($, inboxSections, cur => ({ ...cur, [s.id]: !s.open }))}>
                {foldFace(`ngf-${s.id}`, s.open, sectionHead(s))}
              </Button>
            ) : (
              sectionHead(s)
            )}
            {s.open && s.empty ? paragraph(`nge-${s.id}`, s.empty, DS.text3) : null}
            {s.open ? s.cards.map(noticeCard) : null}
            {s.open && s.more ? moreButton(`nmore-${s.id}`, s.more, () => void moreNotices($, s.id)) : null}
          </Box>
        ))}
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
          paddingY="xs"
          justifyContent="center"
          alignItems="center"
        >
          {/* 새로고침은 글자로 그린다. 패널에 Svg가 둘이면 맨 아래에서 화면이 떨리고 잘렸다. */}
          <Text size="heading" weight="bold" color={strong ? DS.brassText : DS.text2}>
            ↻
          </Text>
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
                {!signedOut && model.header.checkedLabel ? (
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

          {signedOut ? (
            <Box key="signed-out" flexDirection="column" alignItems="center" gap="md" paddingY="xl">
              <Text size="heading" weight="bold" color={DS.text}>
                {PANEL_TEXT.signedOutTitle}
              </Text>
              <Text size="footnote" color={DS.text2}>
                {elsewhere ? PANEL_TEXT.signedOutElsewhere : PANEL_TEXT.signedOutBody}
              </Text>
              {btn('connect', PANEL_TEXT.connect.label, 'primary', () => void $.prompt.fill({ text: PANEL_TEXT.connect.prompt }))}
              <Text size="caption" color={DS.text3}>
                {PANEL_TEXT.signedOutHint}
              </Text>
            </Box>
          ) : (
            <Box key="pane-body" flexDirection="column" gap="lg">
            <Box key="pane-tabs" gap="xs">
              {paneTabButton('tab-qa', tabLabel(INBOX_TEXT.qaTab, talkUnread), tab === 'qa', () => void showTab($, 'qa'))}
              {paneTabButton('tab-notice', tabLabel(INBOX_TEXT.tab, noticeUnread), tab === 'notice', () => void showTab($, 'notice'))}
            </Box>
            <Box key="pane-tabs-line" height={0.15} width="100%" backgroundColor={DS.brass} />

            {/* 끊김 · 연결 안 함 안내. 알림 탭이 같은 글을 이미 보이면 뺀다. 「연결하기」는 왜 연결하는지 적힌 안내 상자 안에 둔다. */}
            {model.notices.filter(item => item.text !== notices?.notice && !(tab === 'notice' && item.talkOnly)).map((item, i) => (
              <Box
                key={`notice-${i}`}
                backgroundColor={item.tone === 'warning' ? DS.errorFill : DS.infoFill}
                borderStyle="round"
                borderColor={item.tone === 'warning' ? DS.errorRim : DS.panelRim}
                paddingX="md"
                paddingY="sm"
                flexDirection="column"
                gap="sm"
              >
                <Text size="footnote" color={item.tone === 'warning' ? DS.errorText : DS.text2}>
                  {item.text}
                </Text>
                {connect && item.talkOnly ? (
                  <Box key="notice-connect" justifyContent="flex-end">
                    {chip('connect', connect.label, true, () => void $.prompt.fill({ text: connect.prompt }))}
                  </Box>
                ) : null}
              </Box>
            ))}

            {/* 위에서 이미 못 불러온 까닭을 알렸고 보일 알림도 없으면, 필터와 두 번째 안내를 덧붙이지 않는다. */}
              {notices && !(box.view === null && !box.loading && model.notices.some(item => item.tone === 'warning')) ? noticeBody(notices) : null}

            {!notices && model.tabs ? (
              <Box key="tabs" gap="xs" alignItems="center">
                {chip('f-all', model.tabs.allLabel, model.tabs.active === 'all', () => void update($, qaFilter, () => 'all' as const))}
                {chip('f-unread', tabLabel(INBOX_TEXT.unreadOnly, talkUnread), model.tabs.active === 'unread', () => void update($, qaFilter, () => 'unread' as const))}
              </Box>
            ) : null}

            {!notices && model.empty ? (
              <Text size="footnote" color={DS.text2}>
                {model.empty}
              </Text>
            ) : null}

            {!notices && model.ask ? (
              <Box key="start-ask">{btn('ask', model.ask.label, 'primary', () => void $.prompt.fill({ text: model.ask?.prompt ?? '' }))}</Box>
            ) : null}

            {(notices ? [] : model.sections).map(section => (
              <Box key={`p-${section.id}`} flexDirection="column" gap="sm">
                {/* 프로젝트 줄을 누르면 그 프로젝트의 쓰레드를 접고 펼친다. 눌리는 줄로 보이게 색 면을 둔다. */}
                <Button key={`ph-${section.id}`} label={PANEL_TEXT.fold(section.name, section.open)} plain onPress={() => void toggleProject($, section.id)}>
                {foldFace(`phf-${section.id}`, section.open, [
                  <Box key={`phl-${section.id}`} gap="sm" alignItems="center" flexShrink={1}>
                    <Text weight="bold" color={DS.text} wrap="truncate-end">
                      {section.name}
                    </Text>
                    <Text size="caption" color={DS.text3}>
                      {section.identifier}
                    </Text>
                    {mark(`c-${section.id}`, `· ${section.badge.text}`, section.badge.kind === 'here' ? DS.brass : DS.text3)}
                  </Box>,
                  section.unread ? (
                    <Text size="caption" weight="semibold" color={DS.taupe}>
                      {section.unread}
                    </Text>
                  ) : null,
                ])}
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
          )}
        </Box>
      </Box>
    )
  }).catch(() => undefined)

  // 패널 끝까지 스크롤하면 마지막 프로젝트의 다음 쓰레드 쪽을 읽는다. 이 알림을 보내지 않는 앱에서는 「이전 쓰레드 더 보기」를 누른다.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const result = await next(e)
    if ((await read($, paneTab)) === 'qa' && e.contentRows > e.bodyRows && e.offset + e.bodyRows >= e.contentRows - 2) {
      const last = (await read($, qa)).view?.projects.at(-1)
      // 접힌 프로젝트는 더 읽지 않는다.
      if (last?.next_cursor && projectOpen({ projectToggles: await read($, qaProjectToggles) }, last)) void moreThreads($, last.project_id)
    }
    return result
  }).catch(() => ({}))

  // 답장하기로 채운 글을 보낼 때, 대화 ID를 화면에 보이지 않게 붙인다. 채운 글을 지우고 다른 말을 보내면 붙이지 않고 잊는다.
  on('prompt.submit', async ($, e, next) => {
    if (e.command || e.isMeta) return next(e)
    const key = `qa-armed-${(await thisSession($)) ?? ''}`
    const armed = (await $.store.get(key)) as { head?: string; context?: string } | undefined
    if (!armed || typeof armed.head !== 'string' || typeof armed.context !== 'string') return next(e)
    await $.store.delete(key)
    return next(e.text.includes(armed.head) ? { ...e, context: [...(e.context ?? []), armed.context] } : e)
  }).catch((_$, e, next) => next(e))

  on('command.run', { command: 'heyhed-panel' }, async $ => {
    // 이미 열린 패널(앱을 다시 켜서 되살아난 패널, 숨겨진 패널)도 openPane이 닫았다가 다시 열어 보이게 한다.
    const placed = await openPane($)
    const text = panelText(await localeNow($))
    return { text: placed ? text.paneOpened(BRAND) : text.paneNotDrawn(BRAND) }
  }).catch(() => ({ text: panelText(lastLocale).paneOpenFailed(BRAND) }))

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
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_notices' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_notices_more' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_notice_open' }, () => ({
    isOffered: false,
  })).catch(() => ({ isOffered: false }))
  on('tool.offer', { tool: 'mcp__plugin_heyhed-local_heyhed-addon__heyhed_addon_notices_read' }, () => ({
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
    $.clock.every(1500, () => takePending($))
    void run($).catch(() => {})
    // 이전 판이 남긴 문장(지금은 까닭을 값으로 든다)은 버리고, 대화·알림이 열려 있으면 다시 묻는다.
    const old = (value: string | null): boolean => value !== null && value !== INBOX_FAILED && !isPanelProblem(value)
    if (old((await read($, qa)).problem) || old((await read($, inbox)).problem)) {
      await update($, qa, cur => (old(cur.problem) ? { ...cur, problem: null } : cur))
      await update($, inbox, cur => (old(cur.problem) ? { ...cur, problem: null } : cur))
      if (await paneIsOpen($)) void loadPanel($)
    }
    // 명령의 설명은 등록할 때의 언어로 남는다. 그래서 언어를 먼저 읽는다(남겨 둔 계정의 언어 → 이 컴퓨터의 언어).
    // 수신 프로그램은 위에서 이미 띄웠다. 운영체제에 언어를 묻는 동안 알림이 늦어지지 않게 하려는 것이다.
    await loadLang($).catch(() => undefined)
    await $.command.register({ name: 'heyhed-panel', description: panelText(await localeNow($)).commandNote(BRAND) }).catch(() => undefined)
    return started
  })
}
