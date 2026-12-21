// 빌드 결과다. 직접 고치지 않는다.
// HEYHED 패널이 「무엇을 보일지」를 정한다. 앱마다 「어떻게 그릴지」는 따로 둔다.
// - 서버가 준 정보와 이 컴퓨터의 상태(펼친 쓰레드 · 답장 물음 · 이전 세션)를 받아,
//   화면에 놓을 것(머리 · 안내 · 프로젝트 묶음 · 쓰레드 카드 · 아래 줄)과 그 문구를 만든다.
// - 화면을 그리는 코드(Claude 플러그인의 `hooks/register.tsx`, Codex 플러그인의 패널 화면)는 이것을 받아 그리기만 한다.
//   다른 환경이 생기면 그리는 쪽만 새로 만든다.
// - 쓰레드가 많을 수 있어 나눠 읽는다. 패널을 열면 프로젝트마다 쓰레드 첫 쪽(`heyhed_addon_qa_panel`),
//   「이전 쓰레드 더 보기」로 다음 쪽(`heyhed_addon_qa_threads`), 쓰레드를 펼치면 메시지 새 쪽,
//   「이전 메시지 더 보기」로 더 오래된 쪽(`heyhed_addon_qa_messages`)을 읽는다. 받은 쪽을 합치는 것도 여기서 한다.
// - 앱의 API · DOM · Node를 쓰지 않는다. Claude 플러그인 폴더에는 빌드가 이 파일을 그대로 복사하고, Codex 패널에는 묶어 넣는다.

/** 서버가 주는 메시지 한 건. */
export type PanelMessageData = {
  message_id: string;
  from_me: boolean;
  sender_name: string;
  body: string;
  shared_summary: string | null;
  saved_at: string;
};

/** 서버가 주는 쓰레드 한 건(목록용, 메시지 없이). */
export type PanelThreadData = {
  thread_id: string;
  made_by_me: boolean;
  counterpart_name: string;
  created_at: string;
  last_activity_at: string;
  unread_count: number;
  message_count: number;
  /** 첫 메시지(질문)의 앞부분. */
  title: string;
};

/** 쓰레드 목록의 한 쪽(`heyhed_addon_qa_threads`의 응답). */
export type PanelThreadPageData = { threads: PanelThreadData[]; next_cursor: string | null };

/** 메시지의 한 쪽(`heyhed_addon_qa_messages`의 응답). 오래된 것이 앞이다. */
export type PanelMessagePageData = { messages: PanelMessageData[]; older_cursor: string | null };

export type PanelProjectData = {
  project_id: string;
  name: string;
  identifier: string;
  is_here: boolean;
} & PanelThreadPageData;

export type PanelViewData = {
  here: { state: string; project_id: string | null };
  projects: PanelProjectData[];
  other_unread_count: number;
  unread_count: number;
  /** HEYHED 웹의 주소. 서버가 보내지 않으면 없다. */
  web_url?: string;
};

/**
 * 웹 알림함(웹 화면 오른쪽 위 종 아이콘)의 주소. 서버가 알려 준 웹 주소(`web_url`)를 쓰고,
 * 아직 받지 못했거나 모양이 틀리면 플러그인을 빌드할 때 넣은 주소(`fallback`)를 쓴다.
 */
export function webInboxUrl(view: { web_url?: unknown } | null | undefined, fallback: string): string {
  const base = serverUrl(view?.web_url);
  return base === null ? fallback : `${base}/projects`;
}

/**
 * 서버가 알려 준 주소(웹 주소 · 실시간 알림 주소)를 쓸 수 있으면 끝의 `/`를 뗀 주소, 아니면 null.
 * 오가는 길에서 바꿔치기되지 않게 https만 받는다. 이 컴퓨터에서 띄운 서버(localhost · 127.0.0.1 · [::1])만 http도 받는다.
 * 사용자 정보 · 물음(`?`) · 조각(`#`)이 붙은 주소와, 영문 · 숫자 · 주소 기호 밖의 글자가 든 주소는 받지 않는다
 * (Windows에서 주소를 열 때 명령 줄의 특수 문자로 읽히지 않게 한다).
 */
export function serverUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return null;
  const out = `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  return /^[A-Za-z0-9.:/[\]_~%-]+$/.test(out) ? out : null;
}

/** 답장하기를 누른 뒤의 물음. */
export type PanelAskKind = "choose" | "blocked" | "lost" | "moving";

/** 한 쓰레드에 대해 이 컴퓨터가 지금까지 읽은 메시지. 앱이 쓰레드 id마다 들고 있는다. */
export type PanelThreadMessages = {
  /** 오래된 것이 앞. */
  list: PanelMessageData[];
  /** 더 오래된 쪽을 읽을 자리. 없으면 처음까지 다 읽은 것. */
  older: string | null;
  /** 읽은 때의 쓰레드 메시지 수. 목록의 수가 이보다 커지면 새 쪽을 다시 읽는다. */
  seenCount: number;
};

/** 서버에 한 쪽을 묻는 중이거나 묻지 못한 것. */
export type PanelLoad = { loading: boolean; problem: string | null };

/** 앱이 넘기는 것: 서버 정보와 이 컴퓨터의 상태. */
export type PanelInput = {
  view: PanelViewData | null;
  /** 서버에 묻는 중이면 true. */
  loading: boolean;
  /** 서버에서 받지 못한 까닭(화면 문구). 없으면 null. */
  problem: string | null;
  /** 마지막으로 받은 때(ISO). */
  checkedAt: string | null;
  /** 실시간 알림. `down`이면 새로고침 버튼을 강조한다(이름은 늘 「새로고침」). */
  live: "live" | "starting" | "down" | "off";
  /** `down`의 까닭을 패널에도 적을 때(Codex처럼 따로 띠가 없는 앱). 없으면 null. */
  liveReason: string | null;
  /** 이 대화의 폴더를 아는가. Codex의 새 대화는 메시지를 한 번 보내기 전에는 모른다. */
  folderKnown: boolean;
  /** 펼친 쓰레드 id. */
  open: readonly string[];
  /** 쓰레드 id → 답장 물음. */
  asks: Readonly<Record<string, PanelAskKind>>;
  /** 쓰레드 id → 그 쓰레드로 이전에 대화한 세션이 이 세션(`here`)인지 다른 세션(`elsewhere`)인지. */
  bound: Readonly<Record<string, "here" | "elsewhere">>;
  /** 쓰레드 id → 읽은 메시지. 펼쳤는데 없으면 아직 읽기 전이다. */
  messages: Readonly<Record<string, PanelThreadMessages>>;
  /** 쓰레드 id → 메시지 쪽을 묻는 상태. */
  messageLoads: Readonly<Record<string, PanelLoad>>;
  /** 프로젝트 id → 다음 쓰레드 쪽을 묻는 상태. */
  threadLoads: Readonly<Record<string, PanelLoad>>;
  /** 「전체」 · 「안 읽음」 거르기. 없으면 전체. */
  filter?: PanelFilter;
  /** 사람이 기본과 다르게 접거나 펼친 프로젝트 id. 기본은 현재 작업 폴더의 프로젝트만 펼친다. 없으면 모두 기본. */
  projectToggles?: readonly string[];
  /** 지금(ISO). 「5분 전」 · 「오늘」 같은 상대 시각의 기준. 없으면 이 컴퓨터의 지금. */
  now?: string;
};

export type PanelFilter = "all" | "unread";

export type PanelHeader = {
  title: string;
  /** 읽지 않은 알림 수(쓰레드 · 그 밖 모두). 모르면 null이고 숫자를 보이지 않는다. */
  count: number | null;
  countLabel: string;
  checkedLabel: string;
  refreshLabel: string;
  /** 실시간 알림이 끊겨 새로고침 버튼을 눈에 띄게 그릴 때. */
  refreshStrong: boolean;
  /** 제목 아래 상태 점의 뜻. `live`: 받는 중 · `wait`: 묻는 중이거나 준비 중 · `down`: 받지 못함 · `off`: 연결 안 됨. */
  state: "live" | "wait" | "down" | "off";
};

/** 머리 아래 요약 칸 둘: 새 메시지(쓰레드의 읽지 않은 알림) · 그 밖의 알림(웹 알림함). */
export type PanelSummary = {
  newMessages: { label: string; value: number; valueLabel: string };
  others: { label: string; value: number; valueLabel: string; linkLabel: string };
};

/** 「전체」 · 「안 읽음 N」 거르기 버튼. */
export type PanelTabs = { active: PanelFilter; allLabel: string; unreadLabel: string };

export type PanelNotice = { tone: "warning" | "muted"; text: string };

export type PanelMessage = {
  id: string;
  mine: boolean;
  who: string;
  /** 「오후 3:12」. */
  time: string;
  /** 마크다운. 그릴 수 있는 앱은 마크다운으로 그린다. */
  body: string;
  /** 이 메시지에서 날이 바뀌면 그날(「오늘」 · 「어제」 · 「12월 11일」), 아니면 null. */
  dayBreak: string | null;
};

/** 펼친 카드 아래의 동작 칸. */
export type PanelAction =
  | { kind: "reply"; label: string }
  | { kind: "choose"; question: string; thereLabel: string; hereLabel: string; cancelLabel: string }
  | { kind: "wait"; text: string }
  | { kind: "retry"; text: string; hereLabel: string; cancelLabel: string }
  | { kind: "note"; text: string };

/** 「더 보기」 버튼. 누르면 앱이 다음 쪽을 묻는다. */
export type PanelMore = {
  label: string;
  /** 묻는 중이면 true(버튼을 누를 수 없게 그린다). */
  loading: boolean;
  /** 묻지 못했을 때의 문구. */
  problem: string | null;
};

export type PanelCard = {
  id: string;
  unread: boolean;
  /** 쓰레드의 첫 메시지 앞부분(마크다운 기호를 뺀 한 줄). */
  title: string;
  /** 이니셜 동그라미: 상대 이름의 첫 글자와 그 사람의 색. */
  initial: string;
  hue: string;
  /** 제목 아래 줄: 상대 · 메시지 수 · 내가 만든 쓰레드 · 이 세션에서 대화함. */
  sub: string;
  /** 마지막 활동(「5분 전」 · 「어제」 · 「12월 11일」). */
  when: string;
  /** 새 메시지 배지(「2」 · 「9+」). 없으면 null. */
  badge: string | null;
  open: boolean;
  /** 펼쳤을 때 메시지 위에 두는 「이전 메시지 더 보기」. 처음까지 읽었으면 null. */
  older: PanelMore | null;
  /** 펼쳤는데 메시지를 아직 읽지 못했을 때의 문구(불러오는 중 · 못 읽은 까닭). */
  status: string | null;
  messages: PanelMessage[];
  action: PanelAction;
};

export type PanelSection = {
  id: string;
  /** 「이름 #식별자」. */
  title: string;
  name: string;
  /** 「#식별자」. */
  identifier: string;
  /** 이 대화의 폴더에 연결된 프로젝트면 그 표시. */
  hereLabel: string | null;
  /** 이름 옆 표시: 현재 작업 폴더(`here`) 또는 다른 작업 폴더라 여기서는 답할 수 없음(`readOnly`). */
  badge: { kind: "here" | "readOnly"; text: string };
  /** 오른쪽 끝: 「안 읽음 2」. 이 프로젝트에 읽지 않은 메시지가 없으면 null. */
  unread: string | null;
  /** 쓰레드를 펼쳐 보일지. 프로젝트 줄을 누르면 바뀐다(`projectToggles`). 접혀 있어도 `cards`는 채운다. */
  open: boolean;
  empty: string | null;
  cards: PanelCard[];
  /** 마지막 카드 아래의 「이전 쓰레드 더 보기」. 다 읽었으면 null. */
  more: PanelMore | null;
};

export type PanelModel = {
  header: PanelHeader;
  notices: PanelNotice[];
  /** 서버에서 받은 뒤에만 있다. */
  summary: PanelSummary | null;
  tabs: PanelTabs | null;
  /** 프로젝트가 하나도 없을 때의 문구. */
  empty: string | null;
  sections: PanelSection[];
};

export const PANEL_TEXT = {
  title: "질의응답",
  refresh: "새로고침",
  loading: "불러오는 중…",
  checked: "마지막 확인",
  liveDown: "실시간 알림을 받지 못하고 있어요. 새 메시지는 새로고침으로 불러오세요.",
  liveStarting: "알림을 받을 준비 중이에요.",
  folderUnknown: "새 대화는 메시지를 한 번 보낸 뒤에 이 대화의 폴더를 알 수 있어요. 그 전에는 쓰레드를 볼 수만 있어요.",
  notLinked: "이 폴더는 HEYHED 프로젝트에 연결되어 있지 않아요. 쓰레드는 볼 수 있고, 답장은 그 프로젝트에 연결된 폴더의 대화에서 해요.",
  noProjects: "아직 주고받은 질의응답 쓰레드가 없어요.",
  noThreads: "아직 쓰레드가 없어요.",
  untitled: "(내용 없음)",
  messageCount: "메시지",
  moreThreads: "이전 쓰레드 더 보기",
  olderMessages: "이전 메시지 더 보기",
  loadingMore: "불러오는 중…",
  loadFailed: "불러오지 못했어요. 다시 눌러 주세요.",
  here: "현재 작업 폴더",
  newMessages: "새 메시지",
  talkedHere: "이 세션에서 대화함",
  me: "나",
  reply: "답장하기",
  replyElsewhere: "이 프로젝트에 연결된 폴더의 대화에서 답할 수 있어요.",
  choose: "어느 세션에서 답할까요?",
  there: "이전에 대화하던 세션",
  hereSession: "지금 이 세션",
  hereSessionReply: "지금 이 세션에서 답하기",
  cancel: "취소",
  moving: "이전에 대화하던 세션으로 옮기는 중…",
  blocked: "이전 세션을 열 수 없어요(보관됐거나 지워졌어요). 지금 이 세션에서 답할까요?",
  lost: "이전 세션으로 옮기지 못했어요. 지금 이 세션에서 답할까요?",
  others: "그 밖의 알림",
  openInbox: "웹 알림함 →",
  all: "전체",
  unreadOnly: "안 읽음",
  noUnread: "안 읽은 쓰레드가 없어요.",
  readOnly: "다른 작업 폴더(읽기 전용)",
  madeByMe: "내가 만든 쓰레드",
  live: "실시간 알림 받는 중",
  off: "연결 안 됨",
  down: "실시간 알림 끊김",
} as const;

/** 이니셜 동그라미의 색(디자인 시스템의 space-convoy · huddle-talk · vintage-charm · 그 사이). 이름마다 늘 같은 색이다. */
const HUES = ["#724B39", "#A47A62", "#3A3534", "#5A4A42"] as const;
export function hueOf(name: string): string {
  let n = 0;
  for (const ch of name) n = (n + (ch.codePointAt(0) ?? 0)) % 9973;
  return HUES[n % HUES.length] ?? HUES[0];
}

/** 메시지 본문의 한 칸: 제목(`## 주제` 등)과 그 아래 줄들. 제목이 없는 글은 `label`이 null인 한 칸이다. */
export type BodyPart = { label: string | null; lines: string[] };

/**
 * 메시지 본문을 제목(#)마다 나눈다. 세 칸 틀(## 주제 · ## 근거 · ## 확인 불가)을 칸 이름이 붙은 블록으로 그리려고 쓴다.
 * 목록 기호는 「•」로 바꾸고 굵게 · 코드 표시는 뺀다. 빈 줄은 버린다. 두 앱의 패널이 같게 그린다.
 */
export function bodyParts(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let cur: BodyPart = { label: null, lines: [] };
  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const head = /^\s{0,3}#{1,6}\s+(.+?)\s*$/.exec(raw);
    if (head) {
      if (cur.label !== null || cur.lines.length > 0) parts.push(cur);
      cur = { label: head[1] ?? "", lines: [] };
      continue;
    }
    const line = raw.replace(/\*\*|__|`/g, "").replace(/^\s*[-*+]\s+/, "• ").trimEnd();
    if (line.trim() !== "") cur.lines.push(line);
  }
  if (cur.label !== null || cur.lines.length > 0) parts.push(cur);
  return parts;
}

/** 이니셜: 이름의 첫 글자(영문은 대문자). */
export function initialOf(name: string): string {
  const first = [...name.trim()][0] ?? "?";
  return first.toUpperCase();
}

/** 한국 표준시로 본 날짜 · 시각의 칸. 지금은 보는 사람의 시간대를 판단하지 않아 늘 한국 표준시다(웹과 같다). */
function kstParts(iso: string): { date: string; time: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const k = new Date(d.getTime() + 9 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())}`,
    time: `${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`,
  };
}

/**
 * 실시간 알림이 끊긴 동안 띠 · 메뉴에 보일 읽지 않은 알림 한 줄. 끊긴 것이 실시간 알림뿐임을 밝힌다(데이터는 새로고침으로 받는다).
 * 수는 패널을 열거나 새로고침할 때 받은 것이라 그때의 시각을 붙인다: 같은 날이면 「11:40 기준」, 아니면 「2026-12-16 11:40 기준」.
 * 수를 한 번도 받지 못했으면 끊김만 보인다.
 */
export function downCountLine(unread: number | null, at: string | null, now: string): string {
  if (unread === null) return PANEL_TEXT.down;
  const k = at ? kstParts(at) : null;
  const today = kstParts(now)?.date;
  const when = k ? `(${k.date === today ? k.time : `${k.date} ${k.time}`} 기준)` : "";
  return `읽지 않은 알림 ${countLabel(unread)}${when} · ${PANEL_TEXT.down}`;
}

/** 「2026-12-16」. 날이 바뀌는 메시지 위의 날짜 구분에 쓴다. 「오늘」 · 「어제」 같은 상대 표현은 쓰지 않는다. */
export function dayLabel(iso: string): string {
  return kstParts(iso)?.date ?? "";
}

/** 「14:35」. 메시지 시각에 쓴다. 날짜는 메시지 위의 날짜 구분(dayLabel)이 보인다. */
export function clockLabel(iso: string): string {
  return kstParts(iso)?.time ?? "";
}

/** 「2026-12-16 14:35」. 쓰레드의 마지막 활동 · 마지막 확인 시각에 쓴다. 「5분 전」 같은 상대 시간은 쓰지 않는다. */
export function dateTimeLabel(iso: string): string {
  const k = kstParts(iso);
  return k ? `${k.date} ${k.time}` : "";
}

/** 한 줄로 보일 때 마크다운 기호를 뺀다(굵게 · 기울임 · 코드 · 제목 · 인용 · 목록 머리). */
export function plainLine(text: string): string {
  return text
    .replace(/```[^\n]*\n?/g, "")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** 웹 알림함과 같은 「YYYY-MM-DD HH:MM」(이 컴퓨터의 시간대). */
export function shownTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 9개까지 숫자, 그 위는 「9+」(띠 · 웹 알림 아이콘과 같다). */
export function countLabel(n: number): string {
  return n > 9 ? "9+" : String(n);
}

/** 쓰레드의 첫 메시지 앞부분(목록의 제목). */
export function threadTitle(thread: PanelThreadData, max = 40): string {
  const first = plainLine(thread.title);
  if (first === "") return PANEL_TEXT.untitled;
  return first.length > max ? `${first.slice(0, max)}…` : first;
}

const byId = <T,>(list: readonly T[], id: (item: T) => string) => new Map(list.map((item) => [id(item), item]));

/**
 * 「이전 쓰레드 더 보기」로 받은 쪽을 그 프로젝트 뒤에 붙인다. 그사이 앞으로 올라온 쓰레드는 겹치지 않게 앞의 것을 둔다.
 */
export function addThreadPage(view: PanelViewData, projectId: string, page: PanelThreadPageData): PanelViewData {
  return {
    ...view,
    projects: view.projects.map((project) => {
      if (project.project_id !== projectId) return project;
      const known = new Set(project.threads.map((t) => t.thread_id));
      return {
        ...project,
        threads: [...project.threads, ...page.threads.filter((t) => !known.has(t.thread_id))],
        next_cursor: page.next_cursor,
      };
    }),
  };
}

/**
 * 패널을 다시 읽었을 때(새로고침 · 새 알림): 새 첫 쪽을 쓰되, 앞에서 읽은 쓰레드 가운데 새 첫 쪽에 없는 것은 뒤에 남긴다.
 * 남긴 것이 있으면 다음 자리도 앞의 것을 둔다. 다음 자리는 「마지막으로 읽은 쓰레드 다음」이라,
 * 새 첫 쪽에서 밀려난 쓰레드는 남긴 것에 들어 있고 그다음부터 이어 읽으면 빠지거나 겹치지 않는다.
 */
export function refreshView(prev: PanelViewData | null, next: PanelViewData): PanelViewData {
  if (!prev) return next;
  const before = byId(prev.projects, (p) => p.project_id);
  return {
    ...next,
    projects: next.projects.map((project) => {
      const old = before.get(project.project_id);
      if (!old) return project;
      const fresh = new Set(project.threads.map((t) => t.thread_id));
      const kept = old.threads.filter((t) => !fresh.has(t.thread_id));
      if (kept.length === 0) return project;
      return { ...project, threads: [...project.threads, ...kept], next_cursor: old.next_cursor };
    }),
  };
}

/**
 * 받은 메시지 쪽을 합친다. `newest`는 가장 새 쪽(펼칠 때 · 새 메시지가 왔을 때), `older`는 「이전 메시지 더 보기」.
 * 겹치는 메시지는 하나로, 오래된 것이 앞이다.
 */
export function addMessagePage(
  prev: PanelThreadMessages | undefined,
  page: PanelMessagePageData,
  kind: "newest" | "older",
  messageCount: number,
): PanelThreadMessages {
  const merged = byId([...(prev?.list ?? []), ...page.messages], (m) => m.message_id);
  const list = [...merged.values()].sort((a, b) => a.saved_at.localeCompare(b.saved_at) || a.message_id.localeCompare(b.message_id));
  // 새 쪽을 다시 읽어도 앞에서 더 오래된 쪽까지 읽었으면 그 자리를 둔다.
  const older = kind === "older" || !prev ? page.older_cursor : prev.older;
  return { list, older, seenCount: Math.max(messageCount, prev?.seenCount ?? 0) };
}

/** 펼친 쓰레드 가운데 메시지 새 쪽을 (다시) 읽어야 하는 것: 아직 읽지 않았거나, 그 뒤로 메시지가 늘어난 것. */
export function threadsToRead(input: Pick<PanelInput, "view" | "open" | "messages" | "messageLoads">): string[] {
  const wanted: string[] = [];
  for (const id of input.open) {
    if (input.messageLoads[id]?.loading) continue;
    const found = findThread(input.view, id);
    if (!found) continue;
    const have = input.messages[id];
    if (!have || found.thread.message_count > have.seenCount) wanted.push(id);
  }
  return wanted;
}

/** 입력칸에 넣는 팀원 · 프로젝트 이름의 최대 길이. 넘으면 자르고 「…」를 붙인다. */
export const NAME_IN_PROMPT_MAX = 50;

/**
 * 입력칸에 넣는 이름(팀원이 정한 글)을 한 줄로 편다. 줄바꿈 · 보이지 않는 글자를 빈칸으로 바꾸고 길이를 줄여,
 * 사용자가 입력칸에서 보는 글과 개인 AI가 받는 글이 같게 한다. 작은따옴표(‘ ’)는 감싼 따옴표를 닫지 못하게 '로 바꾼다.
 */
export function nameInPrompt(value: string): string {
  const line = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().replace(/[‘’]/g, "'");
  const chars = [...line];
  return chars.length > NAME_IN_PROMPT_MAX ? `${chars.slice(0, NAME_IN_PROMPT_MAX).join("")}…` : line;
}

/** 답장하기가 입력칸에 채우는 문장(보내지 않는다). 사용자가 읽고 보내므로 이름은 그대로 보이되 한 줄로 편다(`nameInPrompt`). */
export function replyText(project: PanelProjectData, thread: PanelThreadData): string {
  return `HEYHED 질의응답 쓰레드에 답장하려고 해. ‘${nameInPrompt(project.name)} #${nameInPrompt(project.identifier)}’ 프로젝트에서 ${nameInPrompt(thread.counterpart_name)}님과 주고받은 쓰레드야(thread_id: ${nameInPrompt(thread.thread_id)}). 쓰레드를 읽고 답장을 같이 정리해 줘.`;
}

/**
 * 쓰레드를 펼쳐 그 쓰레드의 알림을 읽음으로 바꾼 뒤의 화면 값. 서버가 돌려준 남은 수(`unread_count` 모두 · `other_unread_count` 쓰레드 밖)로
 * 머리의 수와 「그 밖의 알림」 수를 맞추고, 그 쓰레드의 점을 지운다. 서버가 수를 주지 않았으면 그 수는 그대로 둔다.
 */
export function markThreadSeen(view: PanelViewData, threadId: string, left: { unread_count?: unknown; other_unread_count?: unknown }): PanelViewData {
  return {
    ...view,
    unread_count: typeof left.unread_count === "number" ? left.unread_count : view.unread_count,
    other_unread_count: typeof left.other_unread_count === "number" ? left.other_unread_count : view.other_unread_count,
    projects: view.projects.map((p) => ({
      ...p,
      threads: p.threads.map((t) => (t.thread_id === threadId ? { ...t, unread_count: 0 } : t)),
    })),
  };
}

/**
 * 패널 tool이 거절한 코드를 패널 안내 글의 키로 바꾼다. 직접 로그아웃(`environment_not_connected`) · 30일 만료(`environment_expired`)도
 * 다른 환경 로그인(`environment_logged_out`)과 같은 로그아웃 안내로 본다. 띠에 보이는 까닭과 같은 기준이다.
 */
export function panelProblemKey(code: string): string {
  return code === "environment_not_connected" || code === "environment_expired" ? "environment_logged_out" : code;
}

export function findThread(view: PanelViewData | null, threadId: string): { project: PanelProjectData; thread: PanelThreadData } | null {
  for (const project of view?.projects ?? []) {
    const thread = project.threads.find((t) => t.thread_id === threadId);
    if (thread) return { project, thread };
  }
  return null;
}

const latest = (t: PanelThreadData) => t.last_activity_at;

function actionOf(input: PanelInput, project: PanelProjectData, thread: PanelThreadData): PanelAction {
  if (!project.is_here) return { kind: "note", text: PANEL_TEXT.replyElsewhere };
  const ask = input.asks[thread.thread_id];
  if (ask === "choose") {
    return { kind: "choose", question: PANEL_TEXT.choose, thereLabel: PANEL_TEXT.there, hereLabel: PANEL_TEXT.hereSession, cancelLabel: PANEL_TEXT.cancel };
  }
  if (ask === "moving") return { kind: "wait", text: PANEL_TEXT.moving };
  if (ask === "blocked" || ask === "lost") {
    return { kind: "retry", text: ask === "blocked" ? PANEL_TEXT.blocked : PANEL_TEXT.lost, hereLabel: PANEL_TEXT.hereSessionReply, cancelLabel: PANEL_TEXT.cancel };
  }
  return { kind: "reply", label: PANEL_TEXT.reply };
}

function moreOf(load: PanelLoad | undefined, label: string): PanelMore {
  return {
    label: load?.loading ? PANEL_TEXT.loadingMore : label,
    loading: Boolean(load?.loading),
    problem: load?.problem ?? null,
  };
}

function cardOf(input: PanelInput, project: PanelProjectData, thread: PanelThreadData): PanelCard {
  const unread = thread.unread_count > 0;
  const sub = [
    thread.counterpart_name,
    thread.message_count > 0 ? `${PANEL_TEXT.messageCount} ${thread.message_count}` : null,
    thread.made_by_me ? PANEL_TEXT.madeByMe : null,
    input.bound[thread.thread_id] === "here" ? PANEL_TEXT.talkedHere : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const open = input.open.includes(thread.thread_id);
  const have = open ? input.messages[thread.thread_id] : undefined;
  const load = input.messageLoads[thread.thread_id];
  let status: string | null = null;
  if (open && !have) status = load?.problem ?? PANEL_TEXT.loadingMore;
  let lastDay = "";
  return {
    id: thread.thread_id,
    unread,
    title: threadTitle(thread),
    initial: initialOf(thread.counterpart_name),
    hue: hueOf(thread.counterpart_name),
    sub,
    when: dateTimeLabel(thread.last_activity_at),
    badge: unread ? countLabel(thread.unread_count) : null,
    open,
    older: have && have.older ? moreOf(load, PANEL_TEXT.olderMessages) : null,
    status,
    messages: have
      ? have.list.map((m) => {
          const day = dayLabel(m.saved_at);
          const dayBreak = day !== lastDay ? day : null;
          lastDay = day;
          return {
            id: m.message_id,
            mine: m.from_me,
            who: m.from_me ? PANEL_TEXT.me : m.sender_name,
            time: clockLabel(m.saved_at),
            body: m.body,
            dayBreak,
          };
        })
      : [],
    action: actionOf(input, project, thread),
  };
}

/** 프로젝트를 펼쳐 보일지. 기본은 현재 작업 폴더의 프로젝트만 펼치고, 사람이 누른 프로젝트는 그 반대다. */
export function projectOpen(input: Pick<PanelInput, "projectToggles">, project: Pick<PanelProjectData, "project_id" | "is_here">): boolean {
  return project.is_here !== (input.projectToggles ?? []).includes(project.project_id);
}

/** 패널에 놓을 것을 만든다. 이 폴더의 프로젝트를 맨 위에, 나머지는 최근 활동 순으로 둔다. */
export function buildPanel(input: PanelInput): PanelModel {
  const view = input.view;
  const down = input.live === "down";
  const count = view ? view.unread_count : null;
  const header: PanelHeader = {
    title: PANEL_TEXT.title,
    count,
    countLabel: count === null ? "" : countLabel(count),
    checkedLabel: input.loading
      ? PANEL_TEXT.loading
      : [input.live === "live" ? PANEL_TEXT.live : input.live === "down" ? PANEL_TEXT.down : input.live === "off" ? PANEL_TEXT.off : null, input.checkedAt ? `${PANEL_TEXT.checked} ${dateTimeLabel(input.checkedAt)}` : null]
          .filter((part): part is string => Boolean(part))
          .join(" · "),
    refreshLabel: PANEL_TEXT.refresh,
    refreshStrong: down,
    state: input.loading || input.live === "starting" ? "wait" : down || input.problem ? "down" : input.live === "off" ? "off" : "live",
  };

  const notices: PanelNotice[] = [];
  if (down) notices.push({ tone: "warning", text: input.liveReason ? `${PANEL_TEXT.liveDown} ${input.liveReason}` : PANEL_TEXT.liveDown });
  if (input.live === "starting") notices.push({ tone: "muted", text: PANEL_TEXT.liveStarting });
  if (input.problem) notices.push({ tone: "warning", text: input.problem });
  if (view && !input.folderKnown) notices.push({ tone: "muted", text: PANEL_TEXT.folderUnknown });
  else if (view && view.here.state !== "linked") notices.push({ tone: "muted", text: PANEL_TEXT.notLinked });

  if (!view) return { header, notices, summary: null, tabs: null, empty: null, sections: [] };

  // 쓰레드의 읽지 않은 알림 = 모든 읽지 않은 알림 - 쓰레드 밖의 것(아직 읽지 않은 쪽의 쓰레드까지 센다).
  const threadUnread = Math.max(0, view.unread_count - view.other_unread_count);
  const filter: PanelFilter = input.filter ?? "all";
  const summary: PanelSummary = {
    newMessages: { label: PANEL_TEXT.newMessages, value: threadUnread, valueLabel: String(threadUnread) },
    others: { label: PANEL_TEXT.others, value: view.other_unread_count, valueLabel: String(view.other_unread_count), linkLabel: PANEL_TEXT.openInbox },
  };
  const tabs: PanelTabs = { active: filter, allLabel: PANEL_TEXT.all, unreadLabel: `${PANEL_TEXT.unreadOnly} ${countLabel(threadUnread)}` };

  const newest = (p: PanelProjectData) => p.threads.reduce((max, t) => (latest(t) > max ? latest(t) : max), "");
  const projects = [...view.projects].sort((a, b) => Number(b.is_here) - Number(a.is_here) || newest(b).localeCompare(newest(a)));
  const sections = projects.map((project) => {
    const unread = project.threads.reduce((n, t) => n + t.unread_count, 0);
    const shown = filter === "unread" ? project.threads.filter((t) => t.unread_count > 0) : project.threads;
    return {
      id: project.project_id,
      title: `${project.name} #${project.identifier}`,
      name: project.name,
      identifier: `#${project.identifier}`,
      hereLabel: project.is_here ? PANEL_TEXT.here : null,
      badge: project.is_here ? { kind: "here" as const, text: PANEL_TEXT.here } : { kind: "readOnly" as const, text: PANEL_TEXT.readOnly },
      unread: unread > 0 ? `${PANEL_TEXT.unreadOnly} ${countLabel(unread)}` : null,
      open: projectOpen(input, project),
      empty: project.threads.length === 0 ? PANEL_TEXT.noThreads : shown.length === 0 ? PANEL_TEXT.noUnread : null,
      cards: [...shown].sort((a, b) => latest(b).localeCompare(latest(a))).map((thread) => cardOf(input, project, thread)),
      // 「안 읽음」으로 거를 때도 둔다: 아직 읽지 않은 쪽에 안 읽은 쓰레드가 있을 수 있다.
      more: project.next_cursor ? moreOf(input.threadLoads[project.project_id], PANEL_TEXT.moreThreads) : null,
    };
  });

  return {
    header,
    notices,
    summary,
    tabs,
    empty: projects.length === 0 ? PANEL_TEXT.noProjects : null,
    sections,
  };
}
