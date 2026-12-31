// heyhed-local이 세션에 두는 값(`$.state`)의 모양.
// 이 파일은 다른 파일을 import할 수 없다(Claude 플러그인 검사). 그래서 아래 질의응답 모양은
// 두 앱이 같이 쓰는 `hooks/panel-view.ts`의 같은 이름 타입을 옮겨 적은 것이다.
// register.tsx가 이 값을 panel-view의 함수에 그대로 넘기므로, 모양이 어긋나면 register.tsx의 타입 검사에서 걸린다.

/** 입력칸 위 건수(띠)에 보일 것. `linked`가 false면 아무것도 보이지 않는다. */
export type Notice = {
  /** 이 세션의 폴더가 HEYHED 프로젝트에 연결되어 있다(`.heyhed/folder.json`). */
  linked: boolean
  /** 실시간 알림을 받는 중이면 null, 아니면 까닭의 값(`logged-out` 등, panel-view의 DownReason). 화면의 문장은 그릴 때 그 언어로 만든다. */
  down: string | null
  /** 읽지 않은 알림 수. 아직 모르거나, 기다려도 풀리지 않는 까닭(로그아웃 등)으로 끊겼으면 null. */
  unread: number | null
  /** 그 수를 받은 때(ISO). 실시간 알림이 끊긴 동안 「11:40 기준」으로 보인다. 이전 판이 남긴 값에는 없다. */
  unreadAt?: string | null
}

/** 서버가 주는 메시지 한 건. */
export type PanelMessageData = {
  message_id: string
  from_me: boolean
  sender_name: string
  body: string
  shared_summary: string | null
  saved_at: string
  /** 운영자가 지운 메시지에만 붙는다. `body`에는 서버가 만든 지워졌다는 안내가 들어 있다. */
  erased?: boolean
}

/** 서버가 주는 쓰레드 한 건(목록용, 메시지 없이). */
export type PanelThreadData = {
  thread_id: string
  made_by_me: boolean
  counterpart_name: string
  created_at: string
  last_activity_at: string
  unread_count: number
  message_count: number
  title: string
}

export type PanelProjectData = {
  project_id: string
  name: string
  identifier: string
  is_here: boolean
  threads: PanelThreadData[]
  next_cursor: string | null
}

/** 서버 `heyhed_addon_qa_panel`의 응답. 「더 보기」로 받은 쓰레드는 프로젝트 뒤에 붙인다. */
export type QaView = {
  here: { state: string; project_id: string | null }
  projects: PanelProjectData[]
  other_unread_count: number
  unread_count: number
  /** HEYHED 웹의 주소. 서버가 보내지 않으면 없다. */
  web_url?: string
}

/** 한 쓰레드에 대해 지금까지 읽은 메시지(오래된 것이 앞)와 더 오래된 쪽을 읽을 자리. */
export type PanelThreadMessages = { list: PanelMessageData[]; older: string | null; seenCount: number }

/** 서버에 한 쪽을 묻는 중이거나 묻지 못한 것. `problem`은 못 읽었다는 표시이고, 화면의 문장은 그릴 때 그 언어로 만든다. */
export type PanelLoad = { loading: boolean; problem: string | null }

/** 질의응답 패널이 그릴 것. 내용은 이 세션의 메모리(`$.state`)에만 둔다. 파일에 쓰지 않는다. */
export type QaPanel = {
  /** `loading`: 묻는 중 · `ready`: 받음 · `problem`: 받지 못함(`problem`에 까닭) · `idle`: 아직 묻지 않음. */
  status: 'idle' | 'loading' | 'ready' | 'problem'
  view: QaView | null
  /** 받지 못한 까닭의 값(`no-environment` 등, 서버의 거절 코드를 panel-view의 `panelProblemKey`로 맞춘 것). */
  problem: string | null
  /** 마지막으로 받은 때(ISO). */
  checkedAt: string | null
}

/**
 * 답장하기를 누른 뒤의 물음 하나.
 * - `choose`: 이전에 대화하던 세션과 지금 이 세션 가운데 고른다.
 * - `blocked`: 이전 세션이 보관됐거나 지워져 열 수 없다.
 * - `lost`: 이전 세션으로 옮기려 했는데 그 세션에 닿았다는 표시가 없다.
 * - `moving`: 이전 세션으로 옮기는 중.
 */
export type QaAsk = { threadId: string; kind: 'choose' | 'blocked' | 'lost' | 'moving' } | null

/** 패널의 「전체」 · 「안 읽음」 거르기(panel-view의 PanelFilter와 같다). */
export type QaFilter = 'all' | 'unread'

/** 쓰레드 id → 나눠 읽은 메시지. 세션 메모리에만 둔다. */
export type QaMessages = Record<string, PanelThreadMessages>

/** 다음 쓰레드 쪽(프로젝트 id마다) · 메시지 쪽(쓰레드 id마다)을 묻는 상태. */
export type QaLoads = { threads: Record<string, PanelLoad>; messages: Record<string, PanelLoad> }

/** 알림이 가리키는 것. */
export type InboxSubject =
  | { type: "card"; number: number; title: string }
  | { type: "project"; name: string; identifier: string }
  | { type: "group"; name: string };

/** 서버가 주는 알림 한 건. */
export type InboxItemData = {
  notice_id: string;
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
  next_cursor: string | null;
};

export type InboxViewData = {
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
  next: InboxLinkData | null;
  pending_change: InboxLinkData | null;
  comments: InboxCommentData[];
};

/** 알림 하나를 열어 받은 것. `card`가 아니면 카드 내용은 없다. */
export type InboxDetailData = { type: string; url: string | null; card: InboxCardData | null };

/** 펼친 알림의 내용. 아직 받지 못했으면 `loading`, 받지 못했으면 `failed`. */
export type InboxDetailState = InboxDetailData | 'loading' | 'failed'

/** 알림 탭이 그릴 것. 세션 메모리에만 둔다. `problem`은 받지 못한 까닭의 값이다(문장이 아니다). */
export type InboxPanel = { loading: boolean; view: InboxViewData | null; problem: string | null; stale?: boolean }

/** 패널의 탭. */
export type PaneTab = 'qa' | 'notice'

/**
 * 화면 글의 언어를 정하는 두 값.
 * - `account`: 사용자가 계정에 고른 언어(서버의 응답 `viewer_locale`). 고른 적이 없거나 아직 모르면 null.
 * - `device`: 이 컴퓨터의 언어(`ko-KR` 같은 값). 읽지 못했으면 null.
 * 계정의 언어가 있으면 그 언어, 없으면 이 컴퓨터의 언어, 둘 다 없으면 한국어로 보인다.
 */
export type Lang = { account: 'ko' | 'en' | null; device: string | null }

declare module 'claude-code' {
  interface PluginState {
    'heyhed-local': {
      notice: Notice
      qa: QaPanel
      qaOpen: string[]
      qaAsk: QaAsk
      qaMessages: QaMessages
      qaLoads: QaLoads
      qaFilter: QaFilter
      /** 기본(현재 작업 폴더의 프로젝트만 펼침)과 다르게 접거나 펼친 프로젝트 id. */
      qaProjectToggles: string[]
      paneTab: PaneTab
      inbox: InboxPanel
      inboxOpen: string[]
      inboxDetails: Record<string, InboxDetailState>
      inboxSections: Record<string, boolean>
      inboxFilter: QaFilter
      inboxMarkable: string[] | null
      inboxLoads: Record<string, PanelLoad>
      lang: Lang
    }
  }
}
