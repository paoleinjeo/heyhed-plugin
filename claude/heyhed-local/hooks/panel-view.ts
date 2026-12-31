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
  /** 운영자가 지운 메시지에만 붙는다. `body`에는 서버가 읽는 사람의 언어로 만든 「삭제된 메시지입니다」가 들어 있다. */
  erased?: boolean;
};

/** 서버가 주는 쓰레드 한 건(목록용, 메시지 없이). */
export type PanelThreadData = {
  /** 읽기만 할 수 있는 대화(본인이나 상대가 프로젝트를 나감). */
  read_only?: boolean;
  read_only_reason?: "you_left" | "counterpart_left" | null;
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
  /** 나갔거나 내보내진 프로젝트. 지난 대화를 읽기만 한다. */
  left?: boolean;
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
/** `problem`: 못 읽었으면 까닭의 표시(무엇이든 빈 글이 아닌 값). 화면의 문장은 `buildPanel` · `buildInbox`가 그 언어로 만든다. */
export type PanelLoad = { loading: boolean; problem: string | null };

/** 앱이 넘기는 것: 서버 정보와 이 컴퓨터의 상태. */
export type PanelInput = {
  view: PanelViewData | null;
  /** 서버에 묻는 중이면 true. */
  loading: boolean;
  /** 화면 글의 언어. 없으면 한국어. */
  locale?: PanelLocale;
  /** 서버에서 받지 못한 까닭(화면 문구, `problemText`로 만든 것). 없으면 null. */
  problem: string | null;
  /** 마지막으로 받은 때(ISO). */
  checkedAt: string | null;
  /** 실시간 알림. `down`이면 새로고침 버튼을 강조한다(이름은 늘 「새로고침」). */
  live: "live" | "starting" | "down" | "off";
  /** `down`의 까닭. 사용자가 할 일이 있는 까닭이면 패널에 문장으로 적는다. 없으면 null. */
  liveReason: DownReason | null;
  /** 까닭의 문장을 앱이 직접 줄 때(까닭의 값에 없는 일, 예: 플러그인이 새 판으로 바뀜). 있으면 `liveReason`의 문장 대신 이것을 적는다. */
  liveNote?: string | null;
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

/** `talkOnly`: 대화 이야기라 「알림」 탭에는 보이지 않는다. */
export type PanelNotice = { tone: "warning" | "muted"; text: string; talkOnly?: boolean };

export type PanelMessage = {
  id: string;
  mine: boolean;
  who: string;
  /** 「오후 3:12」. */
  time: string;
  /** 마크다운. 그릴 수 있는 앱은 마크다운으로 그린다. */
  body: string;
  /** 지운 메시지다. `body`는 메시지가 아니라 지워졌다는 안내라, 칸으로 나누지 않고 옅은 글 한 줄로 그린다. */
  erased: boolean;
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

export type PanelStart = { label: string; prompt: string };

export type PanelModel = {
  header: PanelHeader;
  notices: PanelNotice[];
  /** 처음 쓰는 사람에게 다음 할 일을 알리는 버튼. 누르면 `prompt`를 입력칸에 채우기만 한다(보내는 것은 사람). */
  connect: PanelStart | null;
  ask: PanelStart | null;
  /** 서버에서 받은 뒤에만 있다. */
  summary: PanelSummary | null;
  tabs: PanelTabs | null;
  /** 프로젝트가 하나도 없을 때의 문구. */
  empty: string | null;
  sections: PanelSection[];
};

// ---------------------------------------------------------------------------
// 화면 글의 언어. 이 화면의 글(버튼 · 제목 · 안내)은 한국어 · 영어 두 벌을 이 파일에 둔다.
// 서버가 만들어 주는 글(알림 문장 · 「나간 멤버」 같은 표시)은 서버가 같은 언어로 만든다. 팀원이 쓴 글은 번역하지 않는다.

export type PanelLocale = "ko" | "en";

/** 서버가 알려 준 계정의 언어(`viewer_locale`)가 쓸 수 있는 언어면 그 언어, 아니면 null(고른 적 없음). */
export function toPanelLocale(value: unknown): PanelLocale | null {
  return value === "ko" || value === "en" ? value : null;
}

/** 기기의 언어(`ko-KR` · `en_US.UTF-8` 같은 값)를 화면 글의 언어로 바꾼다. 한국어가 아니면 영어다. 읽지 못했으면 null. */
export function deviceLocale(value: unknown): PanelLocale | null {
  if (typeof value !== "string") return null;
  const tag = value.trim();
  if (tag === "" || /^(?:c|posix)(?:\.|$)/i.test(tag)) return null;
  return /^ko(?:[-_.]|$)/i.test(tag) ? "ko" : "en";
}

/** 화면 글의 언어: 사용자가 계정에 고른 언어 → 기기의 언어 → 한국어(서버가 만들어 주는 글의 기본과 같다). */
export function pickLocale(account: unknown, device: unknown): PanelLocale {
  return toPanelLocale(account) ?? deviceLocale(device) ?? "ko";
}

const PANEL_KO = {
  title: "HEYHED 대화·알림",
  refresh: "새로고침",
  loading: "불러오는 중…",
  checked: "마지막 확인",
  liveDown: "실시간 알림을 받지 못하고 있어요. 새 메시지는 새로고침으로 불러오세요.",
  liveStarting: "알림을 받을 준비 중이에요.",
  folderUnknown: "새 세션은 메시지를 한 번 보낸 뒤에 이 세션의 폴더를 알 수 있어요. 그 전에는 대화를 볼 수만 있어요.",
  notLinked: "이 폴더는 HEYHED 프로젝트에 연결되어 있지 않아요. 대화는 볼 수 있고, 답장하려면 연결해 주세요.",
  noAccess: "이 폴더에 연결된 프로젝트에 더 이상 접근할 수 없어요. 지난 대화는 볼 수 있어요.",
  connect: { label: "연결하기", prompt: "HEYHED에 연결해 줘" },
  signedOutTitle: "로그인이 필요해요",
  signedOutBody: "로그인하면 대화와 알림을 볼 수 있어요.",
  signedOutElsewhere: "다른 앱에서 로그인해 여기서는 로그아웃됐어요.",
  signedOutHint: "로그인했는데도 이렇게 보이면 /mcp에서 「서버 다시 로드」를 누르세요.",
  ask: { label: "질문 보내기", prompt: "HEYHED로 팀원에게 질문 보내 줘" },
  noProjects: "아직 대화가 없어요.",
  noProjectsHere: "아직 대화가 없어요. 팀원에게 물어볼 것이 있나요?",
  noThreads: "아직 대화가 없어요.",
  untitled: "(내용 없음)",
  messageCount: (count: number): string => `메시지 ${count}`,
  moreThreads: "이전 대화 더 보기",
  olderMessages: "이전 메시지 더 보기",
  loadingMore: "불러오는 중…",
  loadFailed: "불러오지 못했어요. 다시 눌러 주세요.",
  here: "현재 작업 폴더",
  newMessages: "새 메시지",
  talkedHere: "이 세션에서 대화함",
  me: "나",
  reply: "답장하기",
  replyElsewhere: "이 프로젝트에 연결된 폴더의 세션에서 답할 수 있어요.",
  youLeft: "이 프로젝트를 나가 이 대화는 읽기만 할 수 있어요.",
  counterpartLeft: "상대가 프로젝트를 나가 이 대화는 읽기만 할 수 있어요.",
  leftProject: "나간 프로젝트(읽기 전용)",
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
  noUnread: "안 읽은 대화가 없어요.",
  readOnly: "다른 작업 폴더(읽기 전용)",
  madeByMe: "내가 만든 대화",
  live: "실시간 알림 받는 중",
  off: "연결 안 됨",
  down: "실시간 알림 끊김",
  notLinkedLabel: "연결 안 함",
  noAccessLabel: "읽기 전용",
  /** 띠 · 메뉴의 한 줄. `when`은 수를 받은 때(없으면 빈 글). */
  unreadCount: (count: string): string => `읽지 않은 알림 ${count}`,
  asOf: (when: string): string => `(${when} 기준)`,
  /** 여닫는 프로젝트 줄의 읽어 주는 이름. */
  fold: (name: string, open: boolean): string => `${name} ${open ? "접기" : "펼치기"}`,
  /** 답장하기가 입력칸에 채우는 문장. 사용자가 자기 개인 AI에게 보내는 말이라 사용자의 언어로 쓴다. */
  replyPrompt: (project: string, identifier: string, counterpart: string, threadId: string): string =>
    `HEYHED 질의응답 대화에 답장하려고 해. ‘${project} #${identifier}’ 프로젝트에서 ${counterpart}님과 주고받은 대화야(thread_id: ${threadId}). 대화를 읽고 답장을 같이 정리해 줘.`,
  /** 대화 id를 보이지 않게 붙이는 앱의 답장하기: 첫 문장(`replyHead`)과 입력칸에 채우는 말 전체(`replyLine`). */
  replyHead: (counterpart: string): string => `HEYHED 질의응답에서 ${counterpart}님에게 답장하려고 해.`,
  replyLine: (head: string): string => `${head} 대화를 읽고 답장을 같이 정리해 줘.`,
  // 아래는 화면 밖의 글이다: 입력칸 위 한 줄, 메뉴, 명령, 잠깐 떴다 사라지는 알림. `brand`는 플러그인의 이름이다.
  paneTitle: (brand: string): string => `${brand} 대화·알림`,
  openPane: "대화·알림 보기",
  menuOpen: (brand: string): string => `${brand} 대화·알림 열기`,
  menuNote: "질의응답 대화 · 알림",
  commandNote: (brand: string): string => `${brand} 대화·알림 열기 (질의응답 대화 · 알림)`,
  paneOpened: (brand: string): string => `${brand} 대화·알림을 열었습니다.`,
  paneNotDrawn: (brand: string): string => `${brand} 대화·알림을 이 화면에 그릴 수 없습니다.`,
  paneOpenFailed: (brand: string): string => `${brand} 대화·알림을 열지 못했습니다.`,
  /** 입력칸 위 한 줄의 문장. 기다려도 풀리지 않는 까닭은 「끊겼어요」라고 하지 않고 할 일을 알린다. */
  band: {
    news: "새로운 알림이 있어요",
    signIn: "HEYHED에 다시 로그인해 주세요",
    notLinked: "이 폴더는 HEYHED에 연결되어 있지 않아요",
    notMember: "이 프로젝트의 멤버가 아니에요",
    cannotReceive: "알림을 받을 수 없어요",
    down: "실시간 알림이 끊겼어요",
  },
  fillFailed: "입력칸을 채우지 못했어요.",
  fillFailedNewSession: "입력칸을 채우지 못했어요. 이 대화에 메시지를 한 번 보낸 뒤 다시 눌러 주세요.",
  filled: "입력칸을 채웠어요. 확인하고 보내세요.",
  movedThere: "이전에 대화하던 세션으로 옮겼어요. 그 세션의 입력칸을 확인하고 보내세요.",
  linkFailed: "링크를 열지 못했어요.",
  pluginReplaced: (app: string): string => `HEYHED 플러그인이 새 판으로 바뀌었습니다. ${app}를 완전히 끝냈다가 다시 켜 주세요.`,
};

/** 화면 글 한 벌의 모양. 영어 벌은 한국어 벌과 같은 칸을 모두 채운다. */
export type PanelText = typeof PANEL_KO;

const PANEL_EN: PanelText = {
  title: "HEYHED Conversations & Notifications",
  refresh: "Refresh",
  loading: "Loading…",
  checked: "Last checked",
  liveDown: "Real-time notifications aren't coming through. Use Refresh to load new messages.",
  liveStarting: "Getting ready to receive notifications.",
  folderUnknown: "A new session's folder is known only after you send one message. Until then you can only read conversations.",
  notLinked: "This folder isn't linked to a HEYHED project. You can read conversations. To reply, link the folder.",
  noAccess: "You no longer have access to the project linked to this folder. You can still read past conversations.",
  connect: { label: "Connect", prompt: "Connect me to HEYHED" },
  signedOutTitle: "Sign-in required",
  signedOutBody: "Sign in to see your conversations and notifications.",
  signedOutElsewhere: "You signed in from another app, so this one was signed out.",
  signedOutHint: "If you still see this after signing in, reload the server from /mcp.",
  ask: { label: "Ask a question", prompt: "Send a question to a teammate through HEYHED" },
  noProjects: "No conversations yet.",
  noProjectsHere: "No conversations yet. Is there anything you want to ask a teammate?",
  noThreads: "No conversations yet.",
  untitled: "(No content)",
  messageCount: (count: number): string => (count === 1 ? "1 message" : `${count} messages`),
  moreThreads: "Show earlier conversations",
  olderMessages: "Show earlier messages",
  loadingMore: "Loading…",
  loadFailed: "Couldn't load. Press again.",
  here: "Current work folder",
  newMessages: "New messages",
  talkedHere: "Discussed in this session",
  me: "Me",
  reply: "Reply",
  replyElsewhere: "You can reply from a session in the folder linked to this project.",
  youLeft: "You left this project, so this conversation is read-only.",
  counterpartLeft: "The other member left the project, so this conversation is read-only.",
  leftProject: "Project you left (read-only)",
  choose: "Which session do you want to reply in?",
  there: "Earlier session",
  hereSession: "This session",
  hereSessionReply: "Reply in this session",
  cancel: "Cancel",
  moving: "Moving to the earlier session…",
  blocked: "The earlier session can't be opened (it was archived or deleted). Reply in this session?",
  lost: "Couldn't move to the earlier session. Reply in this session?",
  others: "Other notifications",
  openInbox: "Web Notifications →",
  all: "All",
  unreadOnly: "Unread",
  noUnread: "No unread conversations.",
  readOnly: "Other work folders (read-only)",
  madeByMe: "Started by me",
  live: "Receiving real-time notifications",
  off: "Not connected",
  down: "Real-time notifications disconnected",
  notLinkedLabel: "Not linked",
  noAccessLabel: "Read-only",
  unreadCount: (count: string): string => `Unread notifications ${count}`,
  asOf: (when: string): string => ` (as of ${when})`,
  fold: (name: string, open: boolean): string => `${open ? "Collapse" : "Expand"} ${name}`,
  replyPrompt: (project: string, identifier: string, counterpart: string, threadId: string): string =>
    `I want to reply to a HEYHED Q&A conversation. It's my conversation with ${counterpart} in the project ‘${project} #${identifier}’ (thread_id: ${threadId}). Read the conversation and help me draft the reply.`,
  replyHead: (counterpart: string): string => `I want to reply to ${counterpart} in HEYHED Q&A.`,
  replyLine: (head: string): string => `${head} Read the conversation and help me draft the reply.`,
  paneTitle: (brand: string): string => `${brand} Conversations & Notifications`,
  openPane: "Open Conversations & Notifications",
  menuOpen: (brand: string): string => `Open ${brand} Conversations & Notifications`,
  menuNote: "Q&A conversations · notifications",
  commandNote: (brand: string): string => `Open ${brand} Conversations & Notifications (Q&A conversations · notifications)`,
  paneOpened: (brand: string): string => `Opened ${brand} Conversations & Notifications.`,
  paneNotDrawn: (brand: string): string => `${brand} Conversations & Notifications can't be shown on this screen.`,
  paneOpenFailed: (brand: string): string => `Couldn't open ${brand} Conversations & Notifications.`,
  band: {
    news: "You have new notifications",
    signIn: "Sign in to HEYHED again",
    notLinked: "This folder isn't linked to HEYHED",
    notMember: "You aren't a member of this project",
    cannotReceive: "Notifications can't be received",
    down: "Real-time notifications disconnected",
  },
  fillFailed: "Couldn't fill the input box.",
  fillFailedNewSession: "Couldn't fill the input box. Send one message in this session, then press again.",
  filled: "The input box is filled. Check it and send.",
  movedThere: "Moved to the earlier session. Check that session's input box and send.",
  linkFailed: "Couldn't open the link.",
  pluginReplaced: (app: string): string => `The HEYHED plugin was replaced with a new version. Quit ${app} completely and open it again.`,
};

const PANEL_TEXTS: Record<PanelLocale, PanelText> = { ko: PANEL_KO, en: PANEL_EN };

/** 그 언어의 화면 글. */
export function panelText(locale: PanelLocale = "ko"): PanelText {
  return PANEL_TEXTS[locale];
}

/** 실시간 알림을 받지 못하는 까닭. 수신 프로그램이 상태 파일에 적는 값이고, 화면은 `reasonText`로 보인다. */
export type DownReason =
  | "logged-out"
  | "app-signed-out"
  | "not-linked-here"
  | "not-member"
  | "server-unreachable"
  | "realtime-unreachable"
  | "receiver-stopped"
  | "node-missing";

/** 까닭의 문장(합니다체, 웹의 알림 문구와 같게). */
const REASON_TEXTS: Record<PanelLocale, Record<DownReason, string>> = {
  ko: {
    "logged-out": "이 앱은 HEYHED에서 로그아웃되어 있습니다. 다른 개인 AI 작업 환경에서 로그인하면 이쪽은 로그아웃됩니다. 다시 쓰려면 AI에게 HEYHED 연결을 부탁하세요.",
    "app-signed-out": "이 앱이 HEYHED 서버에 로그인되어 있지 않습니다. AI에게 HEYHED 연결을 부탁하세요.",
    "not-linked-here": "이 작업 폴더의 HEYHED 연결이 이 앱에 없습니다. 다른 앱에서 연결했거나 연결이 풀렸습니다. 이 앱에서 쓰려면 AI에게 작업 폴더 연결을 부탁하세요.",
    "not-member": "더 이상 접근할 수 없는 프로젝트입니다.",
    "server-unreachable": "HEYHED 서버와 통신할 수 없습니다. 통신이 되면 다시 받습니다.",
    "realtime-unreachable": "실시간 알림 서버에 연결하지 못하고 있습니다. 연결되면 다시 받습니다.",
    "receiver-stopped": "알림을 받는 프로그램이 돌고 있지 않습니다. 앱을 다시 켜 보세요.",
    "node-missing": "이 컴퓨터에 Node.js 22 이상이 없어 알림을 받는 프로그램을 띄우지 못했습니다.",
  },
  en: {
    "logged-out": "This app is signed out of HEYHED. Signing in from another personal AI app signs this one out. To use it again, ask your AI to connect to HEYHED.",
    "app-signed-out": "This app isn't signed in to the HEYHED server. Ask your AI to connect to HEYHED.",
    "not-linked-here": "This app has no HEYHED link for this work folder. It was linked from another app, or the link was removed. To use it here, ask your AI to link the work folder.",
    "not-member": "You no longer have access to this project.",
    "server-unreachable": "Can't reach the HEYHED server. Notifications resume once it's reachable.",
    "realtime-unreachable": "Can't connect to the real-time notification server. Notifications resume once it connects.",
    "receiver-stopped": "The program that receives notifications isn't running. Try restarting the app.",
    "node-missing": "Node.js 22 or later isn't installed on this computer, so the program that receives notifications couldn't start.",
  },
};

/** 상태 파일 · 화면 상태에 적힌 값이 아는 까닭인가. */
export function isDownReason(value: unknown): value is DownReason {
  return typeof value === "string" && Object.hasOwn(REASON_TEXTS.ko, value);
}

/** 까닭을 그 언어의 문장으로. */
export function reasonText(reason: DownReason, locale: PanelLocale = "ko"): string {
  return REASON_TEXTS[locale][reason];
}

/** 입력칸 위 한 줄의 문장. `reason`이 null이면 받는 중이다(새 알림이 있다). */
export function bandText(reason: DownReason | null, locale: PanelLocale = "ko"): string {
  const band = panelText(locale).band;
  if (reason === null) return band.news;
  if (reason === "logged-out" || reason === "app-signed-out") return band.signIn;
  if (reason === "not-linked-here") return band.notLinked;
  if (reason === "not-member") return band.notMember;
  if (reason === "node-missing" || reason === "receiver-stopped") return band.cannotReceive;
  return band.down;
}

/** 기다리면 저절로 풀리는 끊김. 머리의 표시와 ↻가 알리고, 안내 상자는 두지 않는다. */
const QUIET_REASONS: readonly DownReason[] = ["server-unreachable", "realtime-unreachable"];
/** 대화 탭의 안내(연결 안 함 · 읽기 전용)가 따로 알리는 까닭. 같은 말을 상자로 한 번 더 두지 않는다. */
const FOLDER_REASONS: readonly DownReason[] = ["not-linked-here", "not-member"];

/** 대화 · 알림을 서버에서 받지 못한 까닭(패널 tool이 거절한 코드를 `panelProblemKey`로 맞춘 것). */
export type PanelProblem = "no-environment" | "environment_logged_out" | "not-connected" | "unreachable";

const PROBLEM_TEXTS: Record<PanelLocale, Record<PanelProblem, string>> = {
  ko: {
    "no-environment": "이 앱은 아직 HEYHED에 연결되어 있지 않아요. AI에게 「HEYHED 연결해 줘」라고 부탁하세요.",
    environment_logged_out: "이 앱은 HEYHED에서 로그아웃되어 있어요. 다른 개인 AI 작업 환경에서 로그인하면 이쪽은 로그아웃돼요. 다시 쓰려면 AI에게 「HEYHED 연결해 줘」라고 부탁하세요.",
    "not-connected": "이 앱이 HEYHED 서버와 연결되어 있지 않아요. 로그인 전이면 AI에게 「HEYHED 연결해 줘」라고 부탁하세요.",
    unreachable: "HEYHED 서버와 통신하지 못했어요. 잠시 뒤 새로고침해 주세요.",
  },
  en: {
    "no-environment": "This app isn't connected to HEYHED yet. Ask your AI: “Connect me to HEYHED”.",
    environment_logged_out: "This app is signed out of HEYHED. Signing in from another personal AI app signs this one out. To use it again, ask your AI: “Connect me to HEYHED”.",
    "not-connected": "This app isn't connected to the HEYHED server. If you haven't signed in yet, ask your AI: “Connect me to HEYHED”.",
    unreachable: "Couldn't reach the HEYHED server. Refresh in a moment.",
  },
};

/** 서버를 다시 붙이는 자리가 있는 앱에서 `not-connected`에 쓰는 문장. 로그인 전인지 연결이 끊긴 채인지는 여기서 가려지지 않아 둘 다 알린다. */
const NOT_CONNECTED_WITH_RELOAD: Record<PanelLocale, string> = {
  ko: "이 앱이 HEYHED 서버와 연결되어 있지 않아요. 로그인 전이면 AI에게 「HEYHED 연결해 줘」라고 부탁하고, 로그인했는데도 이렇게 나오면 /mcp에서 「서버 다시 로드」를 누르세요.",
  en: "This app isn't connected to the HEYHED server. If you haven't signed in yet, ask your AI: “Connect me to HEYHED”. If you still see this after signing in, reload the server from /mcp.",
};

/** 받지 못한 까닭의 값인가. 이전 판이 남긴 문장은 값이 아니다. */
export function isPanelProblem(value: unknown): value is PanelProblem {
  return typeof value === "string" && Object.hasOwn(PROBLEM_TEXTS.ko, value);
}

/** 받지 못한 까닭의 문장. 모르는 코드는 「통신하지 못했다」로 보인다. `reloadHint`: 서버를 다시 붙이는 법도 알린다. */
export function problemText(problem: string, locale: PanelLocale = "ko", reloadHint = false): string {
  if (problem === "not-connected" && reloadHint) return NOT_CONNECTED_WITH_RELOAD[locale];
  return PROBLEM_TEXTS[locale][isPanelProblem(problem) ? problem : "unreachable"];
}

/** 이니셜 동그라미의 색(디자인 시스템의 space-convoy · huddle-talk · vintage-charm · 그 사이). 이름마다 늘 같은 색이다. */
const HUES = ["#724B39", "#A47A62", "#3A3534", "#5A4A42"] as const;
export function hueOf(name: string): string {
  let n = 0;
  for (const ch of name) n = (n + (ch.codePointAt(0) ?? 0)) % 9973;
  return HUES[n % HUES.length] ?? HUES[0];
}

/** 메시지 본문의 한 칸: 제목(`## 주제` 등)과 그 아래 줄들. 제목이 없는 글은 `label`이 null인 한 칸이다. */
export type BodyPart = { label: string | null; lines: string[] };

// 질의응답의 세 칸 틀은 쓴 사람의 언어로 저장된다(한국어 `## 주제 · ## 근거 · ## 확인 불가`, 영어 `## Topic · ## Evidence · ## Could not confirm`).
// 칸 이름과 내용은 저장된 그대로 보이고, 아래 둘은 어느 언어로 쓴 틀이든 같은 칸으로 알아보는 데만 쓴다.
const TOPIC_LABELS: readonly string[] = ["주제", "topic"];
const NONE_LINES: readonly string[] = ["없음", "none"];

/** 묻는 내용의 칸(`주제` · `Topic`)인가. 이 칸을 다른 칸보다 크게 그린다. */
export function isTopicLabel(label: string | null): boolean {
  return label !== null && TOPIC_LABELS.includes(label.trim().toLowerCase());
}

/** 칸의 내용이 「없음」(`없음` · `None`) 하나뿐인가. 옅게 그린다. */
export function isNoneOnly(lines: readonly string[]): boolean {
  return lines.length === 1 && NONE_LINES.includes((lines[0] ?? "").trim().toLowerCase());
}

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
export function downCountLine(unread: number | null, at: string | null, now: string, locale: PanelLocale = "ko"): string {
  const t = panelText(locale);
  if (unread === null) return t.down;
  const k = at ? kstParts(at) : null;
  const today = kstParts(now)?.date;
  const when = k ? t.asOf(k.date === today ? k.time : `${k.date} ${k.time}`) : "";
  return `${t.unreadCount(countLabel(unread))}${when} · ${t.down}`;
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
export function threadTitle(thread: PanelThreadData, max = 40, locale: PanelLocale = "ko"): string {
  const first = plainLine(thread.title);
  if (first === "") return panelText(locale).untitled;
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
export function replyText(project: PanelProjectData, thread: PanelThreadData, locale: PanelLocale = "ko"): string {
  return panelText(locale).replyPrompt(nameInPrompt(project.name), nameInPrompt(project.identifier), nameInPrompt(thread.counterpart_name), nameInPrompt(thread.thread_id));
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

/** 로그인 · 연결이 없어 생긴 실패인가. 이때만 앞서 받은 알림을 지운다(다른 실패는 목록을 그대로 둔다). */
export function isLoginCode(code: string): boolean {
  return ["no-environment", "environment_logged_out", "not-connected"].includes(panelProblemKey(code));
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
  const text = panelText(input.locale);
  if (thread.read_only) return { kind: "note", text: thread.read_only_reason === "you_left" ? text.youLeft : text.counterpartLeft };
  if (!project.is_here) return { kind: "note", text: text.replyElsewhere };
  const ask = input.asks[thread.thread_id];
  if (ask === "choose") {
    return { kind: "choose", question: text.choose, thereLabel: text.there, hereLabel: text.hereSession, cancelLabel: text.cancel };
  }
  if (ask === "moving") return { kind: "wait", text: text.moving };
  if (ask === "blocked" || ask === "lost") {
    return { kind: "retry", text: ask === "blocked" ? text.blocked : text.lost, hereLabel: text.hereSessionReply, cancelLabel: text.cancel };
  }
  return { kind: "reply", label: text.reply };
}

function moreOf(load: PanelLoad | undefined, label: string, locale: PanelLocale | undefined): PanelMore {
  return {
    label: load?.loading ? panelText(locale).loadingMore : label,
    loading: Boolean(load?.loading),
    problem: load?.problem ? panelText(locale).loadFailed : null,
  };
}

function cardOf(input: PanelInput, project: PanelProjectData, thread: PanelThreadData): PanelCard {
  const text = panelText(input.locale);
  const unread = thread.unread_count > 0;
  const sub = [
    thread.counterpart_name,
    thread.message_count > 0 ? text.messageCount(thread.message_count) : null,
    thread.made_by_me ? text.madeByMe : null,
    input.bound[thread.thread_id] === "here" ? text.talkedHere : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const open = input.open.includes(thread.thread_id);
  const have = open ? input.messages[thread.thread_id] : undefined;
  const load = input.messageLoads[thread.thread_id];
  let status: string | null = null;
  // 못 읽었다는 것은 표시(`PanelLoad.problem`)로 오고, 문장은 여기서 그 언어로 만든다.
  if (open && !have) status = load?.problem ? text.loadFailed : text.loadingMore;
  let lastDay = "";
  return {
    id: thread.thread_id,
    unread,
    title: threadTitle(thread, 40, input.locale),
    initial: initialOf(thread.counterpart_name),
    hue: hueOf(thread.counterpart_name),
    sub,
    when: dateTimeLabel(thread.last_activity_at),
    badge: unread ? countLabel(thread.unread_count) : null,
    open,
    older: have && have.older ? moreOf(load, text.olderMessages, input.locale) : null,
    status,
    messages: have
      ? have.list.map((m) => {
          const day = dayLabel(m.saved_at);
          const dayBreak = day !== lastDay ? day : null;
          lastDay = day;
          return {
            id: m.message_id,
            mine: m.from_me,
            who: m.from_me ? text.me : m.sender_name,
            time: clockLabel(m.saved_at),
            body: m.body,
            erased: m.erased === true,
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

/**
 * 지금 화면에 보이는 대화 가운데 안 읽은 것. 저절로 읽음으로 바꾸는 것은 이것뿐이다:
 * 패널이 앞에 있고, 「대화」 탭이고, 프로젝트와 대화를 펼쳐 둔 경우. 앱 창이 가려진 것까지는 알 수 없다.
 */
export function visibleUnreadThreads(input: {
  shown: boolean;
  tab: string;
  view: PanelViewData | null;
  open: readonly string[];
  projectToggles?: readonly string[];
}): { thread_id: string; unread_count: number }[] {
  if (!input.shown || input.tab !== "qa" || !input.view) return [];
  return input.view.projects
    .filter((project) => projectOpen(input, project))
    .flatMap((project) => project.threads.filter((t) => t.unread_count > 0 && input.open.includes(t.thread_id)))
    .map((t) => ({ thread_id: t.thread_id, unread_count: t.unread_count }));
}

/** 패널에 놓을 것을 만든다. 이 폴더의 프로젝트를 맨 위에, 나머지는 최근 활동 순으로 둔다. */
export function buildPanel(input: PanelInput): PanelModel {
  const text = panelText(input.locale);
  const view = input.view;
  const down = input.live === "down";
  const count = view ? view.unread_count : null;
  const header: PanelHeader = {
    title: text.title,
    count,
    countLabel: count === null ? "" : countLabel(count),
    checkedLabel: input.loading
      ? text.loading
      : [input.live === "live" ? text.live : input.live === "down" ? text.down : input.live === "off" ? text.off : null, input.checkedAt ? `${text.checked} ${dateTimeLabel(input.checkedAt)}` : null]
          .filter((part): part is string => Boolean(part))
          .join(" · "),
    refreshLabel: text.refresh,
    refreshStrong: down,
    state: input.loading || input.live === "starting" ? "wait" : down || input.problem ? "down" : input.live === "off" ? "off" : "live",
  };

  const notices: PanelNotice[] = [];
  // 프로젝트를 나갔거나 내보내진 폴더. 연결이 없는 것과 달리 「읽기 전용」이다.
  const noAccess = input.folderKnown && view?.here.state === "not_project_member";
  const notLinked = input.folderKnown && !!view && !noAccess && view.here.state !== "linked";
  if (noAccess || notLinked) {
    header.checkedLabel = noAccess ? text.noAccessLabel : text.notLinkedLabel;
    if (!input.problem) header.state = "off";
  }
  // 끊김은 머리의 표시와 ↻가 알린다. 상자는 사용자가 할 일이 있는 까닭일 때만 둔다.
  const reason = down ? input.liveReason : null;
  if (down && input.liveNote) notices.push({ tone: "warning", text: input.liveNote });
  else if (reason && !QUIET_REASONS.includes(reason) && !FOLDER_REASONS.includes(reason)) notices.push({ tone: "warning", text: reasonText(reason, input.locale) });
  if (input.live === "starting") notices.push({ tone: "muted", text: text.liveStarting });
  if (input.problem) notices.push({ tone: "warning", text: input.problem });
  if (view && !input.folderKnown) notices.push({ tone: "muted", text: text.folderUnknown, talkOnly: true });
  else if (noAccess) notices.push({ tone: "muted", text: text.noAccess, talkOnly: true });
  else if (notLinked) notices.push({ tone: "muted", text: text.notLinked, talkOnly: true });

  if (!view) return { header, notices, connect: null, ask: null, summary: null, tabs: null, empty: null, sections: [] };

  // 쓰레드의 읽지 않은 알림 = 모든 읽지 않은 알림 - 쓰레드 밖의 것(아직 읽지 않은 쪽의 쓰레드까지 센다).
  const threadUnread = Math.max(0, view.unread_count - view.other_unread_count);
  const filter: PanelFilter = input.filter ?? "all";
  const summary: PanelSummary = {
    newMessages: { label: text.newMessages, value: threadUnread, valueLabel: String(threadUnread) },
    others: { label: text.others, value: view.other_unread_count, valueLabel: String(view.other_unread_count), linkLabel: text.openInbox },
  };
  const tabs: PanelTabs = { active: filter, allLabel: text.all, unreadLabel: `${text.unreadOnly} ${countLabel(threadUnread)}` };

  const newest = (p: PanelProjectData) => p.threads.reduce((max, t) => (latest(t) > max ? latest(t) : max), "");
  const projects = [...view.projects].sort((a, b) => Number(b.is_here) - Number(a.is_here) || newest(b).localeCompare(newest(a)));
  const sections = projects.map((project) => {
    const unread = project.threads.reduce((n, t) => n + t.unread_count, 0);
    // 펼쳐 둔 대화는 읽음이 돼도 접기 전까지 남긴다(누르자마자 사라지면 읽을 수 없다).
    const shown = filter === "unread" ? project.threads.filter((t) => t.unread_count > 0 || input.open.includes(t.thread_id)) : project.threads;
    return {
      id: project.project_id,
      title: `${project.name} #${project.identifier}`,
      name: project.name,
      identifier: `#${project.identifier}`,
      hereLabel: project.is_here ? text.here : null,
      badge: project.is_here ? { kind: "here" as const, text: text.here } : { kind: "readOnly" as const, text: project.left ? text.leftProject : text.readOnly },
      unread: unread > 0 ? `${text.unreadOnly} ${countLabel(unread)}` : null,
      open: projectOpen(input, project),
      empty: project.threads.length === 0 ? text.noThreads : shown.length === 0 ? text.noUnread : null,
      cards: [...shown].sort((a, b) => latest(b).localeCompare(latest(a))).map((thread) => cardOf(input, project, thread)),
      // 「안 읽음」으로 거를 때도 둔다: 아직 읽지 않은 쪽에 안 읽은 쓰레드가 있을 수 있다.
      more: project.next_cursor ? moreOf(input.threadLoads[project.project_id], text.moreThreads, input.locale) : null,
    };
  });

  // 처음 쓰는 사람용: 연결 안 한 폴더에는 「연결하기」, 연결했는데 이 프로젝트의 대화가 없으면 「질문 보내기」.
  const linked = input.folderKnown && view.here.state === "linked";
  const noTalkHere = linked && !projects.some((p) => p.is_here && (p.threads.length > 0 || p.next_cursor));

  return {
    header,
    notices,
    connect: input.folderKnown && view.here.state !== "linked" ? text.connect : null,
    ask: noTalkHere ? text.ask : null,
    summary,
    tabs,
    empty: projects.length === 0 ? (linked ? text.noProjectsHere : text.noProjects) : null,
    sections,
  };
}

// ---------------------------------------------------------------------------
// 알림 탭: 웹 알림함과 같은 알림(받은 초대 · 프로젝트별 디시전카드와 프로젝트 알림)을 보인다.
// 알림 하나를 펼치거나 「✓ 읽음」 · 「↗」를 누르면 그것만 읽음이 된다. 목록을 여는 것만으로는 읽음이 되지 않는다.

/** 알림이 가리키는 것. */
export type InboxSubject =
  | { type: "card"; number: number; title: string }
  | { type: "project"; name: string; identifier: string }
  | { type: "group"; name: string };

/** 서버가 주는 알림 한 건. */
export type InboxItemData = {
  notice_id: string;
  /** 알림이 생긴 프로젝트. 열 때 함께 보낸다. */
  project_id?: string;
  kind: string;
  kind_label: string;
  badge: { label: string; group_name: string } | null;
  subject: InboxSubject;
  body: string;
  created_at: string;
  read: boolean;
};

export type InboxProjectData = {
  project_id: string;
  name: string;
  identifier: string;
  unread_ids: string[];
  total: number;
  items: InboxItemData[];
  /** 첫 쪽 밖의 안 읽은 알림. 「안 읽음」에서만 쓴다. */
  unread_more?: InboxItemData[];
  next_cursor: string | null;
};

export type InboxViewData = {
  /** 이 목록의 주인(화면에 보이지 않는다). */
  viewer_id?: string;
  /** 「프로젝트 제외」 알림. 묶음 제목 없이 알림 맨 위에 보인다. */
  removals?: { unread_ids: string[]; items: InboxItemData[] };
  invitations: { unread_ids: string[]; items: InboxItemData[] };
  projects: InboxProjectData[];
  web_url?: string;
};

export type InboxLinkData = { number: number; title: string };

export type InboxCommentData = {
  comment_id: string;
  author_name: string | null;
  created_at: string;
  body: string | null;
  deleted: boolean;
};

export type InboxCardData = {
  number: number;
  title: string;
  status: string;
  decision: string | null;
  rationale: string | null;
  scope: string | null;
  approval_group_name: string | null;
  participant_group_names: string[];
  publisher_name: string | null;
  published_at: string;
  is_standard: boolean;
  previous: InboxLinkData | null;
  pending_change: InboxLinkData | null;
  comments: InboxCommentData[];
};

/** 알림 하나를 열어 받은 것. `card`가 아니면 카드 내용은 없다. */
export type InboxDetailData = { type: string; url: string | null; card: InboxCardData | null; message?: string };

const INBOX_KO = {
  qaTab: "대화",
  tab: "알림",
  invitations: "받은 초대",
  all: "전체",
  unreadOnly: "안 읽음",
  markAll: "모두 읽음",
  markOne: "읽음으로 표시",
  goWeb: "↗",
  openWeb: "웹에서 열기",
  more: "더 보기",
  empty: "알림이 없습니다",
  noUnread: "읽지 않은 알림이 없습니다",
  loading: "알림을 불러오는 중이에요.",
  failed: "알림을 불러오지 못했어요. 새로고침(↻)해 주세요.",
  openFailed: "내용을 불러오지 못했어요. 접었다가 다시 펼쳐 주세요.",
  unavailable: "지금은 확인할 수 없는 내용입니다",
  here: "현재 작업 폴더",
  elsewhere: "다른 작업 폴더(읽기 전용)",
  decision: "결정 사항",
  rationale: "근거",
  scope: "적용 범위",
  standard: "지금 적용할 기준",
  pending: "확정 대기 중인 변경 있음",
  linked: "연결된 디시전카드",
  comments: "댓글",
  /** 탈퇴한 사람이 쓴 댓글은 이름이 비어 온다. 웹과 같은 말로 보인다. */
  leftMember: "나간 멤버",
  deletedComment: "삭제된 댓글입니다",
  resume: "AI와 이어서",
  resumeElsewhere: "이 프로젝트 폴더에서 열면 쓸 수 있어요",
  status: { draft: "초안", determined: "확정", discard: "폐기", deprecated: "사용 안 함" } as Record<string, string>,
  commentCount: (count: number): string => `댓글 ${count}`,
  approvalGroup: (name: string): string => `승인 그룹 ${name}`,
  participantGroups: (names: string): string => `참여 그룹 ${names}`,
  published: (publisher: string, when: string): string => `발행 ${publisher} · ${when}`,
  previousCard: (card: string): string => `직전 ${card}`,
  pendingCard: (card: string): string => `진행 중인 초안 ${card}`,
  /** 알림이 가리키는 것: 「디시전카드 #002」 · 「그룹」. */
  cardTarget: (number: string): string => `디시전카드 ${number}`,
  groupTarget: "그룹",
  /** 내보내진 프로젝트의 알림: 서버 문장 앞에 프로젝트 이름을 붙인다. */
  removedBody: (project: string, body: string): string => `‘${project}’ ${body}`,
  /** 「AI와 이어서」가 입력칸에 채우는 문장. 사용자가 자기 개인 AI에게 보내는 말이라 사용자의 언어로 쓴다. */
  resumePrompt: (project: string, number: string, title: string): string => `‘${project}’ 프로젝트의 디시전카드 ${number} 「${title}」을 읽고 같이 이어서 정리해 줘.`,
};

/** 알림 탭 글 한 벌의 모양. */
export type InboxText = typeof INBOX_KO;

const INBOX_EN: InboxText = {
  qaTab: "Conversations",
  tab: "Notifications",
  invitations: "Invitations",
  all: "All",
  unreadOnly: "Unread",
  markAll: "Mark all read",
  markOne: "Mark as read",
  goWeb: "↗",
  openWeb: "Open on the web",
  more: "Show more",
  empty: "No notifications",
  noUnread: "No unread notifications",
  loading: "Loading notifications.",
  failed: "Couldn't load notifications. Refresh (↻) to try again.",
  openFailed: "Couldn't load the content. Collapse it and expand it again.",
  unavailable: "This content isn't available right now",
  here: "Current work folder",
  elsewhere: "Other work folders (read-only)",
  decision: "Decision",
  rationale: "Rationale",
  scope: "Scope",
  standard: "Current standard",
  pending: "A change is pending approval",
  linked: "Linked cards",
  comments: "Comments",
  leftMember: "Former member",
  deletedComment: "This comment was deleted",
  resume: "Continue with AI",
  resumeElsewhere: "Available when you open this in the project's folder",
  status: { draft: "Draft", determined: "Determined", discard: "Discard", deprecated: "Deprecated" },
  commentCount: (count: number): string => `Comments ${count}`,
  approvalGroup: (name: string): string => `Approving Group: ${name}`,
  participantGroups: (names: string): string => `Participating Groups: ${names}`,
  published: (publisher: string, when: string): string => `Publisher: ${publisher} · ${when}`,
  previousCard: (card: string): string => `Previous ${card}`,
  pendingCard: (card: string): string => `Draft in progress ${card}`,
  cardTarget: (number: string): string => `Decision Card ${number}`,
  groupTarget: "Group",
  removedBody: (project: string, body: string): string => `‘${project}’: ${body}`,
  resumePrompt: (project: string, number: string, title: string): string =>
    `Read Decision Card ${number} “${title}” in the project ‘${project}’ and help me continue working on it.`,
};

const INBOX_TEXTS: Record<PanelLocale, InboxText> = { ko: INBOX_KO, en: INBOX_EN };

/** 그 언어의 알림 탭 글. */
export function inboxText(locale: PanelLocale = "ko"): InboxText {
  return INBOX_TEXTS[locale];
}

/** 이름표의 색 갈래. 색만으로 나누지 않고 이름표 글자를 함께 둔다. */
export type InboxTone = "determined" | "comment" | "published" | "discarded" | "other";

const TONES: Record<string, InboxTone> = {
  "decision.determined": "determined",
  "decision.commented": "comment",
  "decision.published": "published",
  "decision.discarded": "discarded",
};

/** 웹 알림함과 같은 「MM-DD HH:MM」. */
function noticeTime(iso: string): string {
  return dateTimeLabel(iso).slice(5);
}

const cardNumber = (n: number) => `#${String(n).padStart(3, "0")}`;

/** 펼친 알림의 내용. 아직 받지 못했으면 `loading`, 받지 못했으면 `failed`. */
export type InboxDetailState = InboxDetailData | "loading" | "failed";

export type InboxInput = {
  /** 화면 글의 언어. 없으면 한국어. */
  locale?: PanelLocale;
  /** 들고 있는 목록이 다시 받기 전의 것인지. */
  stale?: boolean;
  view: InboxViewData | null;
  loading: boolean;
  problem: string | null;
  filter: PanelFilter;
  open: readonly string[];
  details: Readonly<Record<string, InboxDetailState>>;
  /** 프로젝트마다 정해진 펼침. 없으면 연결한 프로젝트와 안 읽은 알림이 있는 프로젝트를 펼친다. */
  openState: Readonly<Record<string, boolean>>;
  moreLoads: Readonly<Record<string, PanelLoad>>;
  /** 이 대화의 폴더에 연결된 프로젝트. 없으면 null. */
  hereProjectId: string | null;
  /** 사람이 알림 탭을 열거나 새로고침한 때의 안 읽은 알림 id. 「모두 읽음」은 이것만 바꾼다. */
  markable?: readonly string[] | null;
};

export type InboxDetail = {
  /** 내용 대신 보이는 안내(불러오는 중 · 볼 수 없음 · 초대). */
  note: string | null;
  /** 「#012 제목」. 카드가 아니면 null. */
  heading: string | null;
  /** 상태 이름표(초안 · 확정 · 폐기 · 사용 안 함). */
  status: string | null;
  statusNote: string | null;
  meta: string[];
  lines: { label: string; text: string }[];
  links: string[];
  commentsLabel: string | null;
  comments: { id: string; line: string; deleted: boolean }[];
  /** 「새 댓글」 알림은 댓글을 본문보다 위에 둔다. */
  commentsFirst: boolean;
  /** 「AI와 이어서」가 입력칸에 채울 말. 다른 프로젝트이거나 카드가 아니면 null. */
  resume: string | null;
  resumeNote: string | null;
};

export type InboxCard = {
  id: string;
  unread: boolean;
  tone: InboxTone;
  /** 「새 댓글」 · 「발행」. */
  kind: string;
  /** 발행 알림의 꼬리표 「승인 | 기획」. */
  badge: string | null;
  /** 「디시전카드 #002」 · 「그룹」. 초대는 없음. */
  target: string;
  title: string;
  body: string;
  /** 「↗」를 둘 수 있는가(그룹 삭제 · 볼 수 없는 알림은 없다). */
  canOpenWeb: boolean;
  open: boolean;
  detail: InboxDetail | null;
};

export type InboxSection = {
  /** 제목 줄 없이 알림만 보이는 묶음. */
  headless: boolean;
  id: string;
  name: string;
  identifier: string;
  badge: string | null;
  here: boolean;
  unread: string | null;
  /** 받은 초대는 접지 않는다. */
  foldable: boolean;
  open: boolean;
  empty: string | null;
  cards: InboxCard[];
  more: PanelMore | null;
};

export type InboxModel = {
  notice: string | null;
  empty: string | null;
  filter: { active: PanelFilter; allLabel: string; unreadLabel: string };
  /** 「모두 읽음」이 바꿀 알림 id. 비어 있으면 버튼을 두지 않는다. */
  unreadIds: string[];
  sections: InboxSection[];
};

/** 탭 이름 옆의 안 읽은 수. 0이거나 모르면 이름만. */
export function tabLabel(name: string, unread: number | null): string {
  return unread && unread > 0 ? `${name} ${countLabel(unread)}` : name;
}

function inboxDetail(
  state: InboxDetailState | undefined,
  item: InboxItemData,
  project: { name: string; here: boolean },
  locale: PanelLocale | undefined,
): InboxDetail {
  const text = inboxText(locale);
  const base: InboxDetail = { note: null, heading: null, status: null, statusNote: null, meta: [], lines: [], links: [], commentsLabel: null, comments: [], commentsFirst: false, resume: null, resumeNote: null };
  // 받는 동안에는 아무것도 덧붙이지 않는다. 문구가 끼었다가 상세로 바뀌면 상자가 두 번 움직인다.
  if (state === undefined || state === "loading") return base;
  if (state === "failed") return { ...base, note: text.openFailed };
  if (state.type === "removed") return { ...base, note: state.message ?? text.unavailable };
  if (state.type === "unavailable" || state.type === "project-gone") return { ...base, note: text.unavailable };
  // 갈 곳은 ↗가 보여 준다. 누르면 읽음만 되고 안내 문장은 덧붙이지 않는다(웹 알림함과 같다).
  if (state.type === "members") return base;
  if (item.kind === "project.invited") return base;
  const card = state.card;
  if (!card) return base;
  const statusNote = [card.is_standard ? text.standard : null, card.pending_change ? text.pending : null].filter(Boolean).join(" · ");
  const groups = [
    card.approval_group_name ? text.approvalGroup(card.approval_group_name) : null,
    card.participant_group_names.length > 0 ? text.participantGroups(card.participant_group_names.join(", ")) : null,
  ].filter(Boolean);
  const link = (label: (card: string) => string, to: InboxLinkData | null) => (to ? [label(`${cardNumber(to.number)} ${to.title}`)] : []);
  return {
    ...base,
    heading: `${cardNumber(card.number)} ${card.title}`,
    status: text.status[card.status] ?? card.status,
    statusNote: statusNote || null,
    meta: [text.published(card.publisher_name ?? "-", noticeTime(card.published_at)), groups.join(" · ")].filter(Boolean),
    lines: [
      { label: text.decision, text: card.decision ?? "" },
      { label: text.rationale, text: card.rationale ?? "" },
      { label: text.scope, text: card.scope ?? "" },
    ].filter((line) => line.text),
    links: [...link(text.previousCard, card.previous), ...link(text.pendingCard, card.pending_change)],
    commentsLabel: card.comments.length > 0 ? text.commentCount(card.comments.length) : null,
    comments: card.comments.map((c) => {
      const deleted = c.deleted || c.body === null;
      return { id: c.comment_id, line: deleted ? text.deletedComment : `${c.author_name?.trim() ? c.author_name : text.leftMember}: ${c.body}`, deleted };
    }),
    commentsFirst: item.kind === "decision.commented",
    resume: project.here
      ? text.resumePrompt(project.name, cardNumber(card.number), card.title)
      : null,
    resumeNote: project.here ? null : text.resumeElsewhere,
  };
}

/** 알림 탭에 놓을 것을 만든다. 받은 초대를 맨 위에, 연결한 프로젝트를 그다음에, 나머지는 최근 알림 순으로 둔다. */
export function buildInbox(input: InboxInput): InboxModel {
  const text = inboxText(input.locale);
  // 탭을 열거나 새로고침해 다시 받는 동안(받지 못한 때도)에는 지난 목록을 보이지 않는다. 그 사이 계정이 바뀌었으면 앞사람의 것이다.
  const view = input.stale ? null : input.view;
  const filterOf = (count: number) => ({
    active: input.filter,
    allLabel: text.all as string,
    unreadLabel: tabLabel(text.unreadOnly, count),
  });
  if (!view) return { notice: input.problem ?? (input.loading ? text.loading : null), empty: null, filter: filterOf(0), unreadIds: [], sections: [] };
  const newestOf = (p: InboxProjectData) => p.items.reduce((max, i) => (i.created_at > max ? i.created_at : max), "");
  const projects = [...view.projects].sort(
    (a, b) => Number(b.project_id === input.hereProjectId) - Number(a.project_id === input.hereProjectId) || newestOf(b).localeCompare(newestOf(a)),
  );
  const flat = { identifier: "", invitation: true, unread_more: [] as InboxItemData[], next_cursor: null as string | null };
  const groups = [
    { ...flat, id: "removals", name: "", unread_ids: view.removals?.unread_ids ?? [], items: view.removals?.items ?? [] },
    { id: "invitations", name: text.invitations as string, identifier: "", invitation: true, unread_ids: view.invitations.unread_ids, items: view.invitations.items, unread_more: [] as InboxItemData[], next_cursor: null as string | null },
    ...projects.map((p) => ({ id: p.project_id, name: p.name, identifier: `#${p.identifier}`, invitation: false, unread_ids: p.unread_ids, items: p.items, unread_more: p.unread_more ?? [], next_cursor: p.next_cursor })),
  ].filter((g) => g.items.length > 0 || g.unread_ids.length > 0);
  const unreadIds = groups.flatMap((g) => g.unread_ids);
  const sections = groups.map((g): InboxSection => {
    const here = !g.invitation && g.id === input.hereProjectId;
    // 펼쳐 둔 알림은 읽음이 되어도 「안 읽음」에서 바로 사라지지 않는다.
    const shown = input.filter === "unread" ? withHidden(g.items, g.unread_more).filter((i) => !i.read || input.open.includes(i.notice_id)) : g.items;
    const byDefault = here || g.unread_ids.length > 0;
    return {
      id: g.id,
      name: g.name,
      identifier: g.identifier,
      badge: g.invitation ? null : here ? text.here : text.elsewhere,
      here,
      unread: !g.invitation && g.unread_ids.length > 0 ? countLabel(g.unread_ids.length) : null,
      foldable: !g.invitation,
      headless: g.id === "removals",
      open: g.invitation || (input.openState[g.id] ?? byDefault),
      empty: shown.length === 0 ? text.noUnread : null,
      cards: shown.map((item) => {
        const open = input.open.includes(item.notice_id);
        const state = input.details[item.notice_id];
        const subject = item.subject;
        const unavailable = typeof state === "object" && ["unavailable", "removed", "project-gone"].includes(state.type);
        return {
          id: item.notice_id,
          unread: !item.read,
          tone: TONES[item.kind] ?? "other",
          kind: item.kind_label,
          badge: item.badge ? `${item.badge.label} | ${item.badge.group_name}` : null,
          target: subject.type === "card" ? text.cardTarget(cardNumber(subject.number)) : subject.type === "group" && item.kind === "project.group-deleted" ? text.groupTarget : "",
          title: subject.type === "card" ? subject.title : subject.name,
          // 내보내진 프로젝트는 문장에 프로젝트 이름을 넣는다. 서버 문장은 웹 알림함과 같아 이름이 없다.
          body: `${item.kind === "project.member-removed" && item.subject.type === "project" ? text.removedBody(item.subject.name, item.body) : item.body} · ${noticeTime(item.created_at)}`,
          canOpenWeb: item.kind !== "project.group-deleted" && item.kind !== "project.member-removed" && !unavailable,
          open,
          detail: open ? inboxDetail(state, item, { name: g.name, here }, input.locale) : null,
        };
      }),
      more: g.next_cursor && input.filter === "all" ? moreOf(input.moreLoads[g.id], text.more, input.locale) : null,
    };
  });
  // 「안 읽음」은 보일 알림이 있는 묶음만 두고, 하나도 없으면 안내한다.
  const unreadView = input.filter === "unread";
  const shownSections = unreadView ? sections.filter((s) => s.cards.length > 0) : sections;
  const markable = input.markable ? new Set(input.markable) : null;
  return {
    notice: input.problem,
    empty: unreadView ? (shownSections.length === 0 ? text.noUnread : null) : groups.length === 0 ? text.empty : null,
    filter: filterOf(unreadIds.length),
    unreadIds: markable ? unreadIds.filter((id) => markable.has(id)) : unreadIds,
    sections: shownSections,
  };
}

/** 첫 쪽에 첫 쪽 밖의 안 읽은 알림을 더해 최신순으로 둔다. */
function withHidden(items: InboxItemData[], hidden: readonly InboxItemData[] = []): InboxItemData[] {
  const seen = new Set(items.map((i) => i.notice_id));
  return [...items, ...hidden.filter((i) => !seen.has(i.notice_id))].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** 다시 불러올 때 「더 보기」로 펼쳐 둔 것은 남긴다. 남긴 알림의 읽음은 새로 받은 안 읽은 id로 맞춘다. */
export function keepInboxPages(prev: InboxViewData | null, next: InboxViewData): InboxViewData {
  if (!prev || isOtherViewer(prev, next)) return next;
  return {
    ...next,
    projects: next.projects.map((p) => {
      const old = prev.projects.find((o) => o.project_id === p.project_id);
      if (!old || old.items.length <= p.items.length) return p;
      const fresh = new Set(p.items.map((i) => i.notice_id));
      // 새 첫 쪽이 보던 목록과 이어지지 않으면 사이에 빠진 알림이 있다. 첫 쪽부터 다시 보인다.
      if (!old.items.some((i) => fresh.has(i.notice_id))) return p;
      const unread = new Set(p.unread_ids);
      const kept = old.items.filter((i) => !fresh.has(i.notice_id)).map((i) => ({ ...i, read: !unread.has(i.notice_id) }));
      return { ...p, items: [...p.items, ...kept], next_cursor: old.next_cursor };
    }),
  };
}

/** 다른 사람의 목록인지. 그러면 보던 목록 · 펼친 내용을 버린다. */
export function isOtherViewer(prev: InboxViewData, next: InboxViewData): boolean {
  return prev.viewer_id !== next.viewer_id;
}

/** 읽음으로 바뀐 알림을 화면 값에 반영한다. */
export function markInboxRead(view: InboxViewData, ids: readonly string[]): InboxViewData {
  const done = new Set(ids);
  const group = <T extends { unread_ids: string[]; items: InboxItemData[] }>(g: T): T => ({
    ...g,
    unread_ids: g.unread_ids.filter((id) => !done.has(id)),
    items: g.items.map((i) => (done.has(i.notice_id) ? { ...i, read: true } : i)),
    ...("unread_more" in g ? { unread_more: (g.unread_more as InboxItemData[]).map((i) => (done.has(i.notice_id) ? { ...i, read: true } : i)) } : {}),
  });
  return {
    ...view,
    ...(view.removals ? { removals: group(view.removals) } : {}),
    invitations: group(view.invitations),
    projects: view.projects.map(group),
  };
}

/** 「이전 알림 더 보기」로 받은 쪽을 붙인다. */
/** `asked`: 이 쪽을 물을 때의 자리. 그 사이 목록이 첫 쪽부터 다시 시작했으면 늦게 온 쪽은 붙이지 않는다. */
export function addInboxPage(view: InboxViewData, projectId: string, page: { items: InboxItemData[]; next_cursor: string | null }, asked: string): InboxViewData {
  return {
    ...view,
    projects: view.projects.map((p) => {
      if (p.project_id !== projectId || p.next_cursor !== asked) return p;
      const seen = new Set(p.items.map((i) => i.notice_id));
      return { ...p, items: [...p.items, ...page.items.filter((i) => !seen.has(i.notice_id))], next_cursor: page.next_cursor };
    }),
  };
}

/** 알림이 생긴 프로젝트. 그 사이 지워진 알림의 까닭을 서버가 가리게 함께 보낸다. */
export function noticeProjectId(view: InboxViewData | null, noticeId: string): string | undefined {
  if (!view) return undefined;
  const groups = [view.removals, view.invitations, ...view.projects];
  for (const g of groups) {
    if (!g) continue;
    const items = "unread_more" in g ? [...g.items, ...((g.unread_more as InboxItemData[]) ?? [])] : g.items;
    const found = items.find((i) => i.notice_id === noticeId);
    if (found) return found.project_id;
  }
  return undefined;
}
