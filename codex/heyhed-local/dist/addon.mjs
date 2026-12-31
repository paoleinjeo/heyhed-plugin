// 빌드 결과다. 직접 고치지 않는다.

// src/codex/addon-main.ts
import { execFileSync as execFileSync2, spawn as spawn2 } from "node:child_process";
import { existsSync, readlinkSync } from "node:fs";
import { basename, isAbsolute, join as join4 } from "node:path";
import { createInterface as createInterface2 } from "node:readline";
import { fileURLToPath } from "node:url";

// src/codex/app-server.ts
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
var APP_LOGIN_STORE = ["-c", "features.secret_auth_storage=true"];
async function openAppServer(codex, folder, clientVersion) {
  const child = spawn(codex, [...APP_LOGIN_STORE, "app-server", "--listen", "stdio://"], { cwd: folder, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  const waiting = /* @__PURE__ */ new Map();
  let sequence = 0;
  let exited = false;
  const send = (message) => {
    if (!exited) child.stdin.write(`${JSON.stringify(message)}
`);
  };
  child.stdin.on("error", () => {
  });
  child.on("error", () => {
    exited = true;
  });
  child.on("exit", () => {
    exited = true;
    for (const answer of waiting.values()) answer({ error: { code: "app-server-exited" } });
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    let frame;
    try {
      frame = JSON.parse(line);
    } catch {
      return;
    }
    if (frame.method) {
      if (frame.id !== void 0) {
        send(
          frame.method === "mcpServer/elicitation/request" ? { id: frame.id, result: { action: "decline", content: null } } : { id: frame.id, error: { code: -32601, message: "No approval UI" } }
        );
      }
      return;
    }
    if (typeof frame.id === "number") waiting.get(frame.id)?.(frame);
  });
  const request = (method, params) => new Promise((resolve2, reject) => {
    if (exited) {
      reject(new Error(`${method}:app-server-exited`));
      return;
    }
    const id = ++sequence;
    const timer = setTimeout(() => waiting.get(id)?.({ error: { code: "timeout" } }), 3e4);
    waiting.set(id, ({ result, error }) => {
      clearTimeout(timer);
      waiting.delete(id);
      if (error) reject(new Error(`${method}:rpc:${String(error.code)}`));
      else resolve2(result);
    });
    send({ id, method, params });
  });
  await request("initialize", { clientInfo: { name: "heyhed-local", version: clientVersion } });
  send({ method: "initialized" });
  const { thread } = await request("thread/start", { cwd: folder, ephemeral: true, approvalPolicy: "on-request" });
  return {
    pid: child.pid,
    isAlive: () => !exited,
    async findAddonServer(pluginName, tool) {
      let cursor;
      do {
        const page = await request("mcpServerStatus/list", {
          threadId: thread.id,
          detail: "toolsAndAuthOnly",
          cursor
        });
        const found = page.data.find((s) => s.pluginId?.split("@")[0] === pluginName && Object.hasOwn(s.tools ?? {}, tool));
        if (found) return { name: found.name, ...found.environmentId ? { environmentId: found.environmentId } : {} };
        cursor = page.nextCursor;
      } while (cursor);
      return null;
    },
    async call(server2, tool, args) {
      try {
        const result = await request(
          "mcpServer/tool/call",
          { threadId: thread.id, server: server2.name, ...server2.environmentId ? { environmentId: server2.environmentId } : {}, tool, arguments: args }
        );
        const text = result?.content?.find((block) => block.type === "text")?.text ?? "null";
        let body = null;
        try {
          body = result?.structuredContent ?? JSON.parse(text);
        } catch {
          body = null;
        }
        if (result?.isError) {
          const code = body?.error;
          return { ok: false, reason: `tool:${typeof code === "string" ? code : "unreachable"}` };
        }
        return body ? { ok: true, value: body } : { ok: false, reason: "tool:empty" };
      } catch (error) {
        return { ok: false, reason: `threw:${String(error.message).slice(0, 100)}` };
      }
    },
    stop() {
      exited = true;
      try {
        child.stdin.end();
      } catch {
      }
      setTimeout(() => child.kill(), 300).unref();
    }
  };
}

// src/codex/qa-local.ts
import { readdirSync, readFileSync as readFileSync3, statSync as statSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join3 } from "node:path";

// src/core/ids.ts
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var isLowerUuid = (value) => typeof value === "string" && UUID.test(value);
function readId(path, key) {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"))[key];
    return isLowerUuid(value) ? value : null;
  } catch {
    return null;
  }
}
var appHome = (app, home = homedir()) => join(home, ".heyhed", app);
var LOCAL_PLUGIN = "heyhed-local";
var pluginHome = (app, home = homedir()) => join(appHome(app, home), LOCAL_PLUGIN);
var environmentId = (app, home = homedir()) => readId(join(appHome(app, home), "environment.json"), "environment_id");
function findFolder(start2, home = homedir()) {
  const stop = resolve(home);
  let dir = resolve(start2);
  for (; ; ) {
    const folderId = readId(join(dir, ".heyhed", "folder.json"), "folder_id");
    if (folderId) return { folderId, root: dir };
    const up = dirname(dir);
    if (dir === stop || up === dir) return null;
    dir = up;
  }
}

// src/core/notice.ts
import { mkdirSync, readFileSync as readFileSync2, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname as dirname2, join as join2 } from "node:path";

// src/core/panel-view.ts
function webInboxUrl(view, fallback) {
  const base = serverUrl(view?.web_url);
  return base === null ? fallback : `${base}/projects`;
}
function serverUrl(value) {
  if (typeof value !== "string") return null;
  let url;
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
function toPanelLocale(value) {
  return value === "ko" || value === "en" ? value : null;
}
function deviceLocale(value) {
  if (typeof value !== "string") return null;
  const tag = value.trim();
  if (tag === "" || /^(?:c|posix)(?:\.|$)/i.test(tag)) return null;
  return /^ko(?:[-_.]|$)/i.test(tag) ? "ko" : "en";
}
function pickLocale(account, device) {
  return toPanelLocale(account) ?? deviceLocale(device) ?? "ko";
}
var PANEL_KO = {
  title: "HEYHED \uB300\uD654\xB7\uC54C\uB9BC",
  refresh: "\uC0C8\uB85C\uACE0\uCE68",
  loading: "\uBD88\uB7EC\uC624\uB294 \uC911\u2026",
  checked: "\uB9C8\uC9C0\uB9C9 \uD655\uC778",
  liveDown: "\uC2E4\uC2DC\uAC04 \uC54C\uB9BC\uC744 \uBC1B\uC9C0 \uBABB\uD558\uACE0 \uC788\uC5B4\uC694. \uC0C8 \uBA54\uC2DC\uC9C0\uB294 \uC0C8\uB85C\uACE0\uCE68\uC73C\uB85C \uBD88\uB7EC\uC624\uC138\uC694.",
  liveStarting: "\uC54C\uB9BC\uC744 \uBC1B\uC744 \uC900\uBE44 \uC911\uC774\uC5D0\uC694.",
  folderUnknown: "\uC0C8 \uC138\uC158\uC740 \uBA54\uC2DC\uC9C0\uB97C \uD55C \uBC88 \uBCF4\uB0B8 \uB4A4\uC5D0 \uC774 \uC138\uC158\uC758 \uD3F4\uB354\uB97C \uC54C \uC218 \uC788\uC5B4\uC694. \uADF8 \uC804\uC5D0\uB294 \uB300\uD654\uB97C \uBCFC \uC218\uB9CC \uC788\uC5B4\uC694.",
  notLinked: "\uC774 \uD3F4\uB354\uB294 HEYHED \uD504\uB85C\uC81D\uD2B8\uC5D0 \uC5F0\uACB0\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC544\uC694. \uB300\uD654\uB294 \uBCFC \uC218 \uC788\uACE0, \uB2F5\uC7A5\uD558\uB824\uBA74 \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.",
  noAccess: "\uC774 \uD3F4\uB354\uC5D0 \uC5F0\uACB0\uB41C \uD504\uB85C\uC81D\uD2B8\uC5D0 \uB354 \uC774\uC0C1 \uC811\uADFC\uD560 \uC218 \uC5C6\uC5B4\uC694. \uC9C0\uB09C \uB300\uD654\uB294 \uBCFC \uC218 \uC788\uC5B4\uC694.",
  connect: { label: "\uC5F0\uACB0\uD558\uAE30", prompt: "HEYHED\uC5D0 \uC5F0\uACB0\uD574 \uC918" },
  signedOutTitle: "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694",
  signedOutBody: "\uB85C\uADF8\uC778\uD558\uBA74 \uB300\uD654\uC640 \uC54C\uB9BC\uC744 \uBCFC \uC218 \uC788\uC5B4\uC694.",
  signedOutElsewhere: "\uB2E4\uB978 \uC571\uC5D0\uC11C \uB85C\uADF8\uC778\uD574 \uC5EC\uAE30\uC11C\uB294 \uB85C\uADF8\uC544\uC6C3\uB410\uC5B4\uC694.",
  signedOutHint: "\uB85C\uADF8\uC778\uD588\uB294\uB370\uB3C4 \uC774\uB807\uAC8C \uBCF4\uC774\uBA74 /mcp\uC5D0\uC11C \u300C\uC11C\uBC84 \uB2E4\uC2DC \uB85C\uB4DC\u300D\uB97C \uB204\uB974\uC138\uC694.",
  ask: { label: "\uC9C8\uBB38 \uBCF4\uB0B4\uAE30", prompt: "HEYHED\uB85C \uD300\uC6D0\uC5D0\uAC8C \uC9C8\uBB38 \uBCF4\uB0B4 \uC918" },
  noProjects: "\uC544\uC9C1 \uB300\uD654\uAC00 \uC5C6\uC5B4\uC694.",
  noProjectsHere: "\uC544\uC9C1 \uB300\uD654\uAC00 \uC5C6\uC5B4\uC694. \uD300\uC6D0\uC5D0\uAC8C \uBB3C\uC5B4\uBCFC \uAC83\uC774 \uC788\uB098\uC694?",
  noThreads: "\uC544\uC9C1 \uB300\uD654\uAC00 \uC5C6\uC5B4\uC694.",
  untitled: "(\uB0B4\uC6A9 \uC5C6\uC74C)",
  messageCount: (count) => `\uBA54\uC2DC\uC9C0 ${count}`,
  moreThreads: "\uC774\uC804 \uB300\uD654 \uB354 \uBCF4\uAE30",
  olderMessages: "\uC774\uC804 \uBA54\uC2DC\uC9C0 \uB354 \uBCF4\uAE30",
  loadingMore: "\uBD88\uB7EC\uC624\uB294 \uC911\u2026",
  loadFailed: "\uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC5B4\uC694. \uB2E4\uC2DC \uB20C\uB7EC \uC8FC\uC138\uC694.",
  here: "\uD604\uC7AC \uC791\uC5C5 \uD3F4\uB354",
  newMessages: "\uC0C8 \uBA54\uC2DC\uC9C0",
  talkedHere: "\uC774 \uC138\uC158\uC5D0\uC11C \uB300\uD654\uD568",
  me: "\uB098",
  reply: "\uB2F5\uC7A5\uD558\uAE30",
  replyElsewhere: "\uC774 \uD504\uB85C\uC81D\uD2B8\uC5D0 \uC5F0\uACB0\uB41C \uD3F4\uB354\uC758 \uC138\uC158\uC5D0\uC11C \uB2F5\uD560 \uC218 \uC788\uC5B4\uC694.",
  youLeft: "\uC774 \uD504\uB85C\uC81D\uD2B8\uB97C \uB098\uAC00 \uC774 \uB300\uD654\uB294 \uC77D\uAE30\uB9CC \uD560 \uC218 \uC788\uC5B4\uC694.",
  counterpartLeft: "\uC0C1\uB300\uAC00 \uD504\uB85C\uC81D\uD2B8\uB97C \uB098\uAC00 \uC774 \uB300\uD654\uB294 \uC77D\uAE30\uB9CC \uD560 \uC218 \uC788\uC5B4\uC694.",
  leftProject: "\uB098\uAC04 \uD504\uB85C\uC81D\uD2B8(\uC77D\uAE30 \uC804\uC6A9)",
  choose: "\uC5B4\uB290 \uC138\uC158\uC5D0\uC11C \uB2F5\uD560\uAE4C\uC694?",
  there: "\uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uC138\uC158",
  hereSession: "\uC9C0\uAE08 \uC774 \uC138\uC158",
  hereSessionReply: "\uC9C0\uAE08 \uC774 \uC138\uC158\uC5D0\uC11C \uB2F5\uD558\uAE30",
  cancel: "\uCDE8\uC18C",
  moving: "\uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uC138\uC158\uC73C\uB85C \uC62E\uAE30\uB294 \uC911\u2026",
  blocked: "\uC774\uC804 \uC138\uC158\uC744 \uC5F4 \uC218 \uC5C6\uC5B4\uC694(\uBCF4\uAD00\uB410\uAC70\uB098 \uC9C0\uC6CC\uC84C\uC5B4\uC694). \uC9C0\uAE08 \uC774 \uC138\uC158\uC5D0\uC11C \uB2F5\uD560\uAE4C\uC694?",
  lost: "\uC774\uC804 \uC138\uC158\uC73C\uB85C \uC62E\uAE30\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC9C0\uAE08 \uC774 \uC138\uC158\uC5D0\uC11C \uB2F5\uD560\uAE4C\uC694?",
  others: "\uADF8 \uBC16\uC758 \uC54C\uB9BC",
  openInbox: "\uC6F9 \uC54C\uB9BC\uD568 \u2192",
  all: "\uC804\uCCB4",
  unreadOnly: "\uC548 \uC77D\uC74C",
  noUnread: "\uC548 \uC77D\uC740 \uB300\uD654\uAC00 \uC5C6\uC5B4\uC694.",
  readOnly: "\uB2E4\uB978 \uC791\uC5C5 \uD3F4\uB354(\uC77D\uAE30 \uC804\uC6A9)",
  madeByMe: "\uB0B4\uAC00 \uB9CC\uB4E0 \uB300\uD654",
  live: "\uC2E4\uC2DC\uAC04 \uC54C\uB9BC \uBC1B\uB294 \uC911",
  off: "\uC5F0\uACB0 \uC548 \uB428",
  down: "\uC2E4\uC2DC\uAC04 \uC54C\uB9BC \uB04A\uAE40",
  notLinkedLabel: "\uC5F0\uACB0 \uC548 \uD568",
  noAccessLabel: "\uC77D\uAE30 \uC804\uC6A9",
  /** 띠 · 메뉴의 한 줄. `when`은 수를 받은 때(없으면 빈 글). */
  unreadCount: (count) => `\uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC ${count}`,
  asOf: (when) => `(${when} \uAE30\uC900)`,
  /** 여닫는 프로젝트 줄의 읽어 주는 이름. */
  fold: (name, open) => `${name} ${open ? "\uC811\uAE30" : "\uD3BC\uCE58\uAE30"}`,
  /** 답장하기가 입력칸에 채우는 문장. 사용자가 자기 개인 AI에게 보내는 말이라 사용자의 언어로 쓴다. */
  replyPrompt: (project, identifier, counterpart, threadId) => `HEYHED \uC9C8\uC758\uC751\uB2F5 \uB300\uD654\uC5D0 \uB2F5\uC7A5\uD558\uB824\uACE0 \uD574. \u2018${project} #${identifier}\u2019 \uD504\uB85C\uC81D\uD2B8\uC5D0\uC11C ${counterpart}\uB2D8\uACFC \uC8FC\uACE0\uBC1B\uC740 \uB300\uD654\uC57C(thread_id: ${threadId}). \uB300\uD654\uB97C \uC77D\uACE0 \uB2F5\uC7A5\uC744 \uAC19\uC774 \uC815\uB9AC\uD574 \uC918.`,
  /** 대화 id를 보이지 않게 붙이는 앱의 답장하기: 첫 문장(`replyHead`)과 입력칸에 채우는 말 전체(`replyLine`). */
  replyHead: (counterpart) => `HEYHED \uC9C8\uC758\uC751\uB2F5\uC5D0\uC11C ${counterpart}\uB2D8\uC5D0\uAC8C \uB2F5\uC7A5\uD558\uB824\uACE0 \uD574.`,
  replyLine: (head) => `${head} \uB300\uD654\uB97C \uC77D\uACE0 \uB2F5\uC7A5\uC744 \uAC19\uC774 \uC815\uB9AC\uD574 \uC918.`,
  // 아래는 화면 밖의 글이다: 입력칸 위 한 줄, 메뉴, 명령, 잠깐 떴다 사라지는 알림. `brand`는 플러그인의 이름이다.
  paneTitle: (brand) => `${brand} \uB300\uD654\xB7\uC54C\uB9BC`,
  openPane: "\uB300\uD654\xB7\uC54C\uB9BC \uBCF4\uAE30",
  menuOpen: (brand) => `${brand} \uB300\uD654\xB7\uC54C\uB9BC \uC5F4\uAE30`,
  menuNote: "\uC9C8\uC758\uC751\uB2F5 \uB300\uD654 \xB7 \uC54C\uB9BC",
  commandNote: (brand) => `${brand} \uB300\uD654\xB7\uC54C\uB9BC \uC5F4\uAE30 (\uC9C8\uC758\uC751\uB2F5 \uB300\uD654 \xB7 \uC54C\uB9BC)`,
  paneOpened: (brand) => `${brand} \uB300\uD654\xB7\uC54C\uB9BC\uC744 \uC5F4\uC5C8\uC2B5\uB2C8\uB2E4.`,
  paneNotDrawn: (brand) => `${brand} \uB300\uD654\xB7\uC54C\uB9BC\uC744 \uC774 \uD654\uBA74\uC5D0 \uADF8\uB9B4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.`,
  paneOpenFailed: (brand) => `${brand} \uB300\uD654\xB7\uC54C\uB9BC\uC744 \uC5F4\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.`,
  /** 입력칸 위 한 줄의 문장. 기다려도 풀리지 않는 까닭은 「끊겼어요」라고 하지 않고 할 일을 알린다. */
  band: {
    news: "\uC0C8\uB85C\uC6B4 \uC54C\uB9BC\uC774 \uC788\uC5B4\uC694",
    signIn: "HEYHED\uC5D0 \uB2E4\uC2DC \uB85C\uADF8\uC778\uD574 \uC8FC\uC138\uC694",
    notLinked: "\uC774 \uD3F4\uB354\uB294 HEYHED\uC5D0 \uC5F0\uACB0\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC544\uC694",
    notMember: "\uC774 \uD504\uB85C\uC81D\uD2B8\uC758 \uBA64\uBC84\uAC00 \uC544\uB2C8\uC5D0\uC694",
    cannotReceive: "\uC54C\uB9BC\uC744 \uBC1B\uC744 \uC218 \uC5C6\uC5B4\uC694",
    down: "\uC2E4\uC2DC\uAC04 \uC54C\uB9BC\uC774 \uB04A\uACBC\uC5B4\uC694"
  },
  fillFailed: "\uC785\uB825\uCE78\uC744 \uCC44\uC6B0\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  fillFailedNewSession: "\uC785\uB825\uCE78\uC744 \uCC44\uC6B0\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC774 \uB300\uD654\uC5D0 \uBA54\uC2DC\uC9C0\uB97C \uD55C \uBC88 \uBCF4\uB0B8 \uB4A4 \uB2E4\uC2DC \uB20C\uB7EC \uC8FC\uC138\uC694.",
  filled: "\uC785\uB825\uCE78\uC744 \uCC44\uC6E0\uC5B4\uC694. \uD655\uC778\uD558\uACE0 \uBCF4\uB0B4\uC138\uC694.",
  movedThere: "\uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uC138\uC158\uC73C\uB85C \uC62E\uACBC\uC5B4\uC694. \uADF8 \uC138\uC158\uC758 \uC785\uB825\uCE78\uC744 \uD655\uC778\uD558\uACE0 \uBCF4\uB0B4\uC138\uC694.",
  linkFailed: "\uB9C1\uD06C\uB97C \uC5F4\uC9C0 \uBABB\uD588\uC5B4\uC694.",
  pluginReplaced: (app) => `HEYHED \uD50C\uB7EC\uADF8\uC778\uC774 \uC0C8 \uD310\uC73C\uB85C \uBC14\uB00C\uC5C8\uC2B5\uB2C8\uB2E4. ${app}\uB97C \uC644\uC804\uD788 \uB05D\uB0C8\uB2E4\uAC00 \uB2E4\uC2DC \uCF1C \uC8FC\uC138\uC694.`
};
var PANEL_EN = {
  title: "HEYHED Conversations & Notifications",
  refresh: "Refresh",
  loading: "Loading\u2026",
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
  messageCount: (count) => count === 1 ? "1 message" : `${count} messages`,
  moreThreads: "Show earlier conversations",
  olderMessages: "Show earlier messages",
  loadingMore: "Loading\u2026",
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
  moving: "Moving to the earlier session\u2026",
  blocked: "The earlier session can't be opened (it was archived or deleted). Reply in this session?",
  lost: "Couldn't move to the earlier session. Reply in this session?",
  others: "Other notifications",
  openInbox: "Web Notifications \u2192",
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
  unreadCount: (count) => `Unread notifications ${count}`,
  asOf: (when) => ` (as of ${when})`,
  fold: (name, open) => `${open ? "Collapse" : "Expand"} ${name}`,
  replyPrompt: (project, identifier, counterpart, threadId) => `I want to reply to a HEYHED Q&A conversation. It's my conversation with ${counterpart} in the project \u2018${project} #${identifier}\u2019 (thread_id: ${threadId}). Read the conversation and help me draft the reply.`,
  replyHead: (counterpart) => `I want to reply to ${counterpart} in HEYHED Q&A.`,
  replyLine: (head) => `${head} Read the conversation and help me draft the reply.`,
  paneTitle: (brand) => `${brand} Conversations & Notifications`,
  openPane: "Open Conversations & Notifications",
  menuOpen: (brand) => `Open ${brand} Conversations & Notifications`,
  menuNote: "Q&A conversations \xB7 notifications",
  commandNote: (brand) => `Open ${brand} Conversations & Notifications (Q&A conversations \xB7 notifications)`,
  paneOpened: (brand) => `Opened ${brand} Conversations & Notifications.`,
  paneNotDrawn: (brand) => `${brand} Conversations & Notifications can't be shown on this screen.`,
  paneOpenFailed: (brand) => `Couldn't open ${brand} Conversations & Notifications.`,
  band: {
    news: "You have new notifications",
    signIn: "Sign in to HEYHED again",
    notLinked: "This folder isn't linked to HEYHED",
    notMember: "You aren't a member of this project",
    cannotReceive: "Notifications can't be received",
    down: "Real-time notifications disconnected"
  },
  fillFailed: "Couldn't fill the input box.",
  fillFailedNewSession: "Couldn't fill the input box. Send one message in this session, then press again.",
  filled: "The input box is filled. Check it and send.",
  movedThere: "Moved to the earlier session. Check that session's input box and send.",
  linkFailed: "Couldn't open the link.",
  pluginReplaced: (app) => `The HEYHED plugin was replaced with a new version. Quit ${app} completely and open it again.`
};
var PANEL_TEXTS = { ko: PANEL_KO, en: PANEL_EN };
function panelText(locale = "ko") {
  return PANEL_TEXTS[locale];
}
var REASON_TEXTS = {
  ko: {
    "logged-out": "\uC774 \uC571\uC740 HEYHED\uC5D0\uC11C \uB85C\uADF8\uC544\uC6C3\uB418\uC5B4 \uC788\uC2B5\uB2C8\uB2E4. \uB2E4\uB978 \uAC1C\uC778 AI \uC791\uC5C5 \uD658\uACBD\uC5D0\uC11C \uB85C\uADF8\uC778\uD558\uBA74 \uC774\uCABD\uC740 \uB85C\uADF8\uC544\uC6C3\uB429\uB2C8\uB2E4. \uB2E4\uC2DC \uC4F0\uB824\uBA74 AI\uC5D0\uAC8C HEYHED \uC5F0\uACB0\uC744 \uBD80\uD0C1\uD558\uC138\uC694.",
    "app-signed-out": "\uC774 \uC571\uC774 HEYHED \uC11C\uBC84\uC5D0 \uB85C\uADF8\uC778\uB418\uC5B4 \uC788\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. AI\uC5D0\uAC8C HEYHED \uC5F0\uACB0\uC744 \uBD80\uD0C1\uD558\uC138\uC694.",
    "not-linked-here": "\uC774 \uC791\uC5C5 \uD3F4\uB354\uC758 HEYHED \uC5F0\uACB0\uC774 \uC774 \uC571\uC5D0 \uC5C6\uC2B5\uB2C8\uB2E4. \uB2E4\uB978 \uC571\uC5D0\uC11C \uC5F0\uACB0\uD588\uAC70\uB098 \uC5F0\uACB0\uC774 \uD480\uB838\uC2B5\uB2C8\uB2E4. \uC774 \uC571\uC5D0\uC11C \uC4F0\uB824\uBA74 AI\uC5D0\uAC8C \uC791\uC5C5 \uD3F4\uB354 \uC5F0\uACB0\uC744 \uBD80\uD0C1\uD558\uC138\uC694.",
    "not-member": "\uB354 \uC774\uC0C1 \uC811\uADFC\uD560 \uC218 \uC5C6\uB294 \uD504\uB85C\uC81D\uD2B8\uC785\uB2C8\uB2E4.",
    "server-unreachable": "HEYHED \uC11C\uBC84\uC640 \uD1B5\uC2E0\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uD1B5\uC2E0\uC774 \uB418\uBA74 \uB2E4\uC2DC \uBC1B\uC2B5\uB2C8\uB2E4.",
    "realtime-unreachable": "\uC2E4\uC2DC\uAC04 \uC54C\uB9BC \uC11C\uBC84\uC5D0 \uC5F0\uACB0\uD558\uC9C0 \uBABB\uD558\uACE0 \uC788\uC2B5\uB2C8\uB2E4. \uC5F0\uACB0\uB418\uBA74 \uB2E4\uC2DC \uBC1B\uC2B5\uB2C8\uB2E4.",
    "receiver-stopped": "\uC54C\uB9BC\uC744 \uBC1B\uB294 \uD504\uB85C\uADF8\uB7A8\uC774 \uB3CC\uACE0 \uC788\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. \uC571\uC744 \uB2E4\uC2DC \uCF1C \uBCF4\uC138\uC694.",
    "node-missing": "\uC774 \uCEF4\uD4E8\uD130\uC5D0 Node.js 22 \uC774\uC0C1\uC774 \uC5C6\uC5B4 \uC54C\uB9BC\uC744 \uBC1B\uB294 \uD504\uB85C\uADF8\uB7A8\uC744 \uB744\uC6B0\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."
  },
  en: {
    "logged-out": "This app is signed out of HEYHED. Signing in from another personal AI app signs this one out. To use it again, ask your AI to connect to HEYHED.",
    "app-signed-out": "This app isn't signed in to the HEYHED server. Ask your AI to connect to HEYHED.",
    "not-linked-here": "This app has no HEYHED link for this work folder. It was linked from another app, or the link was removed. To use it here, ask your AI to link the work folder.",
    "not-member": "You no longer have access to this project.",
    "server-unreachable": "Can't reach the HEYHED server. Notifications resume once it's reachable.",
    "realtime-unreachable": "Can't connect to the real-time notification server. Notifications resume once it connects.",
    "receiver-stopped": "The program that receives notifications isn't running. Try restarting the app.",
    "node-missing": "Node.js 22 or later isn't installed on this computer, so the program that receives notifications couldn't start."
  }
};
function isDownReason(value) {
  return typeof value === "string" && Object.hasOwn(REASON_TEXTS.ko, value);
}
function panelProblemKey(code) {
  return code === "environment_not_connected" || code === "environment_expired" ? "environment_logged_out" : code;
}
function isLoginCode(code) {
  return ["no-environment", "environment_logged_out", "not-connected"].includes(panelProblemKey(code));
}

// src/core/notice.ts
var isFinal = (reason) => reason === "logged-out" || reason === "app-signed-out" || reason === "not-linked-here" || reason === "not-member";
var noticeDir = (app, home) => join2(pluginHome(app, home), "notice");
var statePath = (app, folderId, home) => join2(noticeDir(app, home), `${folderId}.json`);
var askPath = (app, folderId, home) => join2(noticeDir(app, home), `${folderId}.ask`);
var unreadPath = (app, home) => join2(noticeDir(app, home), "unread.json");
var localePath = (app, home) => join2(noticeDir(app, home), "locale.json");
function writeJson(path, value) {
  try {
    mkdirSync(dirname2(path), { recursive: true, mode: 448 });
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(value), { mode: 384 });
    renameSync(temp, path);
  } catch {
  }
}
function readState(path) {
  try {
    const v = JSON.parse(readFileSync2(path, "utf8"));
    if (typeof v.pid !== "number" || typeof v.at !== "string") return null;
    if (v.live === true) return { live: true, pid: v.pid, at: v.at };
    if (v.live === false && isDownReason(v.reason)) return { live: false, reason: v.reason, pid: v.pid, at: v.at };
    return null;
  } catch {
    return null;
  }
}
function readUnread(path) {
  try {
    const v = JSON.parse(readFileSync2(path, "utf8"));
    return typeof v.unread === "number" && Number.isInteger(v.unread) && v.unread >= 0 && typeof v.at === "string" ? { unread: v.unread, at: v.at, why: typeof v.why === "string" ? v.why : "" } : null;
  } catch {
    return null;
  }
}
function readAccountLocale(path) {
  try {
    return toPanelLocale(JSON.parse(readFileSync2(path, "utf8")).locale);
  } catch {
    return null;
  }
}
function noteAccountLocale(path, answer) {
  if (!answer || typeof answer !== "object" || !("viewer_locale" in answer)) return;
  const locale = toPanelLocale(answer.viewer_locale);
  if (readAccountLocale(path) === locale) return;
  writeJson(path, { locale, at: (/* @__PURE__ */ new Date()).toISOString() });
}
var countLabel = (n) => n > 9 ? "9+" : String(n);

// src/codex/qa-local.ts
var UUID2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var FIRST_SCAN_MS = 14 * 24 * 60 * 6e4;
var TOOLS = /^heyhed_(post_message|ask_question)$/;
var codexHome = (env = process.env, home = homedir2()) => env.CODEX_HOME || join3(home, ".codex");
var boundPath = (home) => join3(pluginHome("codex", home), "qa-bound.json");
function readBound(home) {
  try {
    const value = JSON.parse(readFileSync3(boundPath(home), "utf8"));
    return { bound: value.bound && typeof value.bound === "object" ? value.bound : {}, scannedAt: typeof value.scannedAt === "number" ? value.scannedAt : 0 };
  } catch {
    return { bound: {}, scannedAt: 0 };
  }
}
function bind(file, threadId, session, at) {
  if (!UUID2.test(threadId)) return false;
  if (session === null) {
    if (!(threadId in file.bound)) return false;
    delete file.bound[threadId];
    return true;
  }
  const current = file.bound[threadId];
  if (current && current.at >= at) return false;
  file.bound[threadId] = { session, at };
  return true;
}
function saveBound(file, home) {
  writeJson(boundPath(home), file);
}
function sentFrom(line) {
  if (!line.includes('"McpToolCall"') || !/heyhed_(post_message|ask_question)/.test(line)) return null;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return null;
  }
  const item = entry.payload?.item;
  if (entry.payload?.type !== "item_completed" || item?.type !== "McpToolCall" || !TOOLS.test(item.tool ?? "")) return null;
  if (item.status !== "completed" || item.result?.isError) return null;
  let threadId = item.arguments?.thread_id;
  if (typeof threadId !== "string") {
    try {
      threadId = JSON.parse(item.result?.content?.find((block) => block.type === "text")?.text ?? "null")?.thread_id;
    } catch {
      threadId = void 0;
    }
  }
  const session = entry.payload?.thread_id;
  if (typeof threadId !== "string" || !UUID2.test(threadId) || typeof session !== "string" || !entry.timestamp) return null;
  return { threadId, session, at: entry.timestamp };
}
function* rolloutFiles(dir, since) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const path = join3(dir, name);
    let stat;
    try {
      stat = statSync2(path);
    } catch {
      continue;
    }
    if (stat.isDirectory()) yield* rolloutFiles(path, since);
    else if (name.startsWith("rollout-") && name.endsWith(".jsonl") && stat.mtimeMs > since) yield path;
  }
}
function scanSent(file, now, codex = codexHome(), home) {
  const since = file.scannedAt > 0 ? file.scannedAt - 5e3 : now - FIRST_SCAN_MS;
  for (const path of rolloutFiles(join3(codex, "sessions"), since)) {
    let text;
    try {
      text = readFileSync3(path, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      const sent = sentFrom(line);
      if (sent) bind(file, sent.threadId, sent.session, sent.at);
    }
  }
  file.scannedAt = now;
  saveBound(file, home);
}
function findRollout(dir, session) {
  const suffix = `-${session}.jsonl`;
  for (const path of rolloutFiles(dir, 0)) if (path.endsWith(suffix)) return path;
  return null;
}
var hasRollout = (dir, session) => findRollout(dir, session) !== null;
function metaFolder(firstLine) {
  try {
    const entry = JSON.parse(firstLine);
    return entry.type === "session_meta" && typeof entry.payload?.cwd === "string" && entry.payload.cwd ? entry.payload.cwd : null;
  } catch {
    return null;
  }
}
var folders = /* @__PURE__ */ new Map();
function threadFolder(session, codex = codexHome()) {
  const known = folders.get(session);
  if (known) return known;
  const path = findRollout(join3(codex, "sessions"), session) ?? findRollout(join3(codex, "archived_sessions"), session);
  if (!path) return null;
  let first = "";
  try {
    const text = readFileSync3(path, "utf8");
    const end = text.indexOf("\n");
    first = end < 0 ? text : text.slice(0, end);
  } catch {
    return null;
  }
  const folder = metaFolder(first);
  if (folder) folders.set(session, folder);
  return folder;
}
function sessionStatus(session, codex = codexHome()) {
  try {
    statSync2(codex);
  } catch {
    return "unknown";
  }
  if (hasRollout(join3(codex, "sessions"), session)) return "ok";
  if (hasRollout(join3(codex, "archived_sessions"), session)) return "archived";
  return "missing";
}

// src/core/lock.ts
function isAlive(pid) {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

// src/core/system-path.ts
import { win32 } from "node:path";
function windowsSystemProgram(relative, systemRoot = process.env.SystemRoot) {
  const root = systemRoot && win32.isAbsolute(systemRoot) && /^[a-z]:\\/i.test(systemRoot) ? systemRoot : "C:\\Windows";
  return win32.join(root, "System32", relative);
}

// src/core/log.ts
import { appendFileSync, mkdirSync as mkdirSync2, renameSync as renameSync2, statSync as statSync3 } from "node:fs";
import { dirname as dirname3 } from "node:path";
var JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g;
function redact(fields) {
  return JSON.parse(JSON.stringify(fields, (_key, value) => typeof value === "string" ? value.replace(JWT, "<\uAC00\uB9BC>") : value));
}
function fileLogger(path, maxBytes = 512 * 1024) {
  try {
    mkdirSync2(dirname3(path), { recursive: true, mode: 448 });
  } catch {
  }
  return (event, fields = {}) => {
    try {
      try {
        if (statSync3(path).size > maxBytes) renameSync2(path, `${path}.1`);
      } catch {
      }
      const line = JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), pid: process.pid, event, ...redact(fields) });
      appendFileSync(path, `${line}
`, { mode: 384 });
    } catch {
    }
  };
}

// src/core/device-language.ts
import { execFile, execFileSync } from "node:child_process";
function firstLanguageTag(output) {
  return /[A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*/.exec(output)?.[0] ?? null;
}
function systemCommand(platform) {
  if (platform === "darwin") return ["/usr/bin/defaults", ["read", "-g", "AppleLanguages"]];
  if (platform === "win32") return [windowsSystemProgram("WindowsPowerShell\\v1.0\\powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", "(Get-UICulture).Name"]];
  return null;
}
var OPTIONS = { encoding: "utf8", timeout: 5e3, windowsHide: true };
function askSystem(platform) {
  try {
    const command = systemCommand(platform);
    if (command) return firstLanguageTag(execFileSync(command[0], command[1], OPTIONS));
  } catch {
  }
  return null;
}
function refreshDeviceLanguage(platform = process.platform) {
  return new Promise((resolve2) => {
    try {
      const command = systemCommand(platform);
      if (!command) return resolve2(null);
      execFile(command[0], command[1], OPTIONS, (error, stdout) => resolve2(error ? null : firstLanguageTag(String(stdout))));
    } catch {
      resolve2(null);
    }
  });
}
function readDeviceLanguage(env = process.env, platform = process.platform, ask = askSystem) {
  const asked = ask(platform);
  if (asked) return asked;
  return [env.LC_ALL, env.LC_MESSAGES, env.LANG].find((value) => deviceLocale(value) !== null) ?? null;
}

// src/codex/addon-main.ts
var log = fileLogger(join4(pluginHome("codex"), "logs", "addon.jsonl"));
var WORKER = fileURLToPath(new URL("./worker.mjs", import.meta.url));
function codexExecutable() {
  const fromEnv = process.env.HEYHED_CODEX_BIN;
  const candidates = [fromEnv ?? null];
  try {
    if (process.platform === "linux") candidates.push(readlinkSync(`/proc/${process.ppid}/exe`));
    else if (process.platform === "win32")
      candidates.push(
        execFileSync2(windowsSystemProgram("WindowsPowerShell\\v1.0\\powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${process.ppid}).Path`], {
          encoding: "utf8",
          timeout: 1e4,
          windowsHide: true
        }).trim()
      );
    else candidates.push(execFileSync2("/bin/ps", ["-p", String(process.ppid), "-o", "comm="], { encoding: "utf8", timeout: 5e3 }).trim());
  } catch {
  }
  return candidates.find((path) => !!path && isAbsolute(path) && /^codex(\.exe)?$/i.test(basename(path)) && existsSync(path)) ?? null;
}
var workerPids = /* @__PURE__ */ new Map();
var pluginReplaced = () => !existsSync(WORKER);
function start(folder) {
  const running = workerPids.get(folder);
  if (running !== void 0 && isAlive(running)) return;
  workerPids.delete(folder);
  if (pluginReplaced()) {
    log("plugin-replaced", { cwd: folder });
    return;
  }
  if (Number(process.versions.node.split(".")[0]) < 22) {
    log("node-too-old", { node: process.versions.node });
    return;
  }
  const codex = codexExecutable();
  if (!codex) {
    log("codex-not-found", { platform: process.platform });
    return;
  }
  try {
    const worker = spawn2(process.execPath, [WORKER, "--cwd", folder, "--codex", codex, "--owner", String(process.ppid)], {
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    worker.unref();
    if (worker.pid !== void 0) workerPids.set(folder, worker.pid);
    log("worker-spawned", { workerPid: worker.pid, cwd: folder });
  } catch (error) {
    log("worker-spawn-failed", { code: error.code ?? "unknown" });
  }
}
var VERSION = true ? "0.2.34" : "dev";
var PANEL_HTML = (true ? '<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>HEYHED</title>\n<!--\n  Codex HEYHED \uD328\uB110.\n  - \u300C\uBB34\uC5C7\uC744 \uBCF4\uC77C\uC9C0\u300D\uB294 \uB450 \uC571\uC774 \uAC19\uC774 \uC4F0\uB294 panel-view\uAC00 \uC815\uD55C\uB2E4(\uBE4C\uB4DC\uAC00 \uC544\uB798 \uCCAB script \uC790\uB9AC\uC5D0 \uBB36\uC5B4 \uB123\uB294\uB2E4).\n    \uC5EC\uAE30\uC11C\uB294 \uADF8\uB9AC\uAE30\uC640 \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8(addon)\uC5D0\uAC8C \uBB3B\uAE30\uB9CC \uD55C\uB2E4. \uBAA8\uC591\uC740 Claude \uC571\uC758 \uD328\uB110\uACFC \uAC19\uAC8C \uB9DE\uCD98\uB2E4: \uC6F9 \uB514\uC790\uC778 \uC2DC\uC2A4\uD15C(Antique Brass \uB2E4\uD06C)\uC758\n    \uC0C9 \xB7 \uBC84\uD2BC, \uB85C\uACE0 \uBA38\uB9AC\uC640 \uC0C8\uB85C\uACE0\uCE68 \uC544\uC774\uCF58, \uC694\uC57D \uCE78, \uC804\uCCB4/\uC548 \uC77D\uC74C \uAC70\uB974\uAE30, \uB204\uB974\uBA74 \uC811\uACE0 \uD3B4\uB294 \uD504\uB85C\uC81D\uD2B8 \uC904, \uC774\uB2C8\uC15C \uCE74\uB4DC, \uC138 \uCE78 \uD2C0\uB85C \uB098\uB208 \uB9D0\uD48D\uC120.\n  - \uC218\uC2E0 \uC0C1\uD0DC \xB7 \uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC \uC218: \uAC19\uC740 \uD50C\uB7EC\uADF8\uC778\uC758 \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC5D0\uAC8C \uC774 \uCEF4\uD4E8\uD130\uC758 \uD30C\uC77C\uC744 \uC77D\uC5B4 \uB2EC\uB77C\uACE0 2\uCD08\uB9C8\uB2E4 \uBB3B\uB294\uB2E4(\uC11C\uBC84\uB97C \uBD80\uB974\uC9C0 \uC54A\uB294\uB2E4).\n  - \uC9C8\uC758\uC751\uB2F5 \uC4F0\uB808\uB4DC: \uC5F4 \uB54C \xB7 \uC0C8\uB85C\uACE0\uCE68\uC744 \uB204\uB97C \uB54C \xB7 \uD328\uB110\uC774 \uC5F4\uB9B0 \uB3D9\uC548 \uC54C\uB9BC \uC218\uAC00 \uBC14\uB014 \uB54C \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC5D0\uAC8C \uBB3B\uACE0, \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC774 \uC11C\uBC84\uC5D0 \uBB3B\uB294\uB2E4.\n    \uC4F0\uB808\uB4DC\uAC00 \uB9CE\uC744 \uC218 \uC788\uC5B4 \uB098\uB220 \uC77D\uB294\uB2E4: \uD504\uB85C\uC81D\uD2B8\uB9C8\uB2E4 \uCCAB \uCABD, \u300C\uC774\uC804 \uC4F0\uB808\uB4DC \uB354 \uBCF4\uAE30\u300D(\uADF8 \uBC84\uD2BC\uAE4C\uC9C0 \uC2A4\uD06C\uB864\uD574\uB3C4)\uB85C \uB2E4\uC74C \uCABD,\n    \uC4F0\uB808\uB4DC\uB97C \uD3BC\uCE60 \uB54C \uBA54\uC2DC\uC9C0 \uC0C8 \uCABD, \u300C\uC774\uC804 \uBA54\uC2DC\uC9C0 \uB354 \uBCF4\uAE30\u300D\uB85C \uB354 \uC624\uB798\uB41C \uCABD. \uB0B4\uC6A9\uC740 \uC774 \uD654\uBA74\uC758 \uBA54\uBAA8\uB9AC\uC5D0\uB9CC \uC788\uB2E4.\n  - \uC4F0\uB808\uB4DC\uB97C \uD3BC\uCE58\uBA74 \uADF8 \uC4F0\uB808\uB4DC\uC758 \uC54C\uB9BC\uC744 \uC77D\uC74C\uC73C\uB85C \uBC14\uAFBC\uB2E4. \uB2F5\uC7A5\uD558\uAE30\uB294 \uC774 \uB300\uD654\uC758 \uD3F4\uB354\uC5D0 \uC5F0\uACB0\uB41C \uD504\uB85C\uC81D\uD2B8\uC758 \uC4F0\uB808\uB4DC\uC5D0\uB9CC \uC788\uACE0, \uC785\uB825\uCE78\uC744 \uCC44\uC6B0\uAE30\uB9CC \uD55C\uB2E4(\uBCF4\uB0B4\uB294 \uAC83\uC740 \uC0AC\uB78C).\n  \u300C\uC2E4\uC2DC\uAC04 \uC54C\uB9BC \uB04A\uAE40\u300D\uC77C \uB54C\uB294 \uC0C8\uB85C\uACE0\uCE68\uC73C\uB85C, \uB610 \uD328\uB110\uC774 \uB2E4\uC2DC \uBCF4\uC77C \uB54C \uC800\uC808\uB85C, \uB05D\uB098 \uC788\uB358 \uC218\uC2E0 \uD504\uB85C\uADF8\uB7A8\uC744 \uB2E4\uC2DC \uB744\uC6CC \uC11C\uBC84\uC5D0 \uD55C \uBC88 \uBB3B\uAC8C \uD55C\uB2E4.\n  \uB04A\uAE34 \uB3D9\uC548\uC5D0\uB3C4 \uC0C8\uB85C\uACE0\uCE68\uC740 \uC11C\uBC84\uC5D0\uC11C \uB0B4\uC6A9\uACFC \uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC \uC218\uB97C \uBC1B\uB294\uB2E4. \uBC1B\uC740 \uC218\uB294 \uD0ED \uC774\uB984(\u300CHEYHED (3)\u300D)\uC5D0\uB3C4 \uB0A8\uB294\uB2E4.\n  MCP Apps(\uD654\uBA74 \u2194 \uC571) \uBA54\uC2DC\uC9C0\uB294 \uC758\uC874\uC131 \uC5C6\uC774 \uC9C1\uC811 \uC8FC\uACE0\uBC1B\uB294\uB2E4: ui/initialize \xB7 tools/call \xB7 ui/open-link \xB7 ui/message \xB7 ui/notifications/tool-result.\n-->\n<style>\n  /* \uC6F9 \uB514\uC790\uC778 \uC2DC\uC2A4\uD15C(Antique Brass \uB2E4\uD06C)\uC758 \uAC12. Claude \uC571 \uD328\uB110(register.tsx\uC758 DS)\uACFC \uAC19\uC740 \uAC12\uC744 \uC4F4\uB2E4. \uC571 \uD14C\uB9C8\uC640 \uC0C1\uAD00\uC5C6\uC774 \uB298 \uC5B4\uB461\uB2E4. */\n  :root { color-scheme: dark;\n    --page: #0C1519; --text: #F5F0EB; --text2: #C9C5BE; --text3: #C9C5BE99;\n    --brass: #CF9D7B; --brass-text: #F2D2B6; --taupe: #E2C3AF;\n    --card: #E6D7C81A; --card-hover: #E6D7C829; --card-open: #E6D7C821; --rim: #E9E5E03D; --rim-open: #CF9D7B59;\n    --panel: #FFFFFF0A; --panel-rim: #FFFFFF14;\n    --primary: #CF9D7B29; --primary-hover: #CF9D7B3D; --primary-rim: #DDB3948C;\n    --secondary: #162127B8; --secondary-hover: #162127F2;\n    --tertiary: #CF9D7B1A; --tertiary-hover: #CF9D7B24;\n    --mine: #CF9D7B24; --mine-rim: #CF9D7B4D; --their: #E6D7C814; --their-rim: #E9E5E029;\n    --error: #E47F7924; --error-rim: #E47F7973; --error-text: #FFB0AE; --info: #CF9D7B1F; }\n  html { background: var(--page); }\n  body { margin: 0; padding: 16px 14px 28px; font: 14px/1.55 -apple-system, "Apple SD Gothic Neo", "Segoe UI", "Malgun Gothic", sans-serif; color: var(--text); background: var(--page); }\n  [hidden] { display: none !important; }\n  .caption { color: var(--text3); font-size: 12px; }\n  .footnote { font-size: 13px; }\n  .ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }\n  button { font: inherit; color: inherit; background: transparent; border: 0; padding: 0; cursor: pointer; text-align: left; }\n  button:disabled { cursor: default; opacity: .6; }\n  /* \uC6F9\uC758 Primary \xB7 Secondary \xB7 Tertiary \uBC84\uD2BC: \uCE60 \xB7 \uD14C\uB450\uB9AC \xB7 \uAE00\uC790 \uC0C9\uC744 \uADF8\uB300\uB85C \uC4F4\uB2E4. \uB204\uB97C \uACF3 \uC704\uC5D0\uC11C\uB294 \uD14C\uB450\uB9AC\uAC00 \uB18B\uC1E0\uC0C9\uC774 \uB41C\uB2E4. */\n  .btn { font-size: 13px; font-weight: 600; padding: 5px 14px; border-radius: 10px; border: 1px solid transparent; text-align: center; }\n  .btn.primary { background: var(--primary); border-color: var(--primary-rim); color: var(--brass-text); }\n  .btn.primary:hover { background: var(--primary-hover); border-color: var(--brass); }\n  .btn.secondary { background: var(--secondary); border-color: var(--secondary); color: var(--text); }\n  .btn.secondary:hover { background: var(--secondary-hover); border-color: var(--brass); }\n  .btn.tertiary { background: var(--tertiary); border-color: var(--tertiary); color: var(--text2); }\n  .btn.tertiary:hover { background: var(--tertiary-hover); border-color: var(--brass); }\n  .chip { font-size: 12px; font-weight: 500; padding: 3px 12px; border-radius: 10px; background: var(--panel); border: 1px solid var(--panel-rim); color: var(--text2); }\n  .chip:hover { border-color: var(--brass); }\n  .chip.active { background: var(--primary); border-color: var(--primary-rim); color: var(--brass-text); font-weight: 700; }\n  .refresh { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--secondary); border: 1px solid var(--secondary); flex: none; }\n  .refresh:hover { background: var(--secondary-hover); border-color: var(--brass); }\n  .refresh.strong { background: var(--primary); border-color: var(--primary-rim); }\n  .refresh.strong:hover { background: var(--primary-hover); border-color: var(--brass); }\n  .refresh svg { display: block; }\n  .stack { display: flex; flex-direction: column; gap: 20px; }\n  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }\n  .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }\n  .logo { width: 30px; height: 30px; display: grid; place-items: center; flex: none; }\n  .logo svg { display: block; }\n  .brand .title { font-size: 18px; font-weight: 700; line-height: 1.2; }\n  .dot { font-size: 10px; margin-right: 5px; }\n  .notice { border-radius: 10px; padding: 8px 14px; font-size: 13px; background: var(--info); border: 1px solid var(--panel-rim); color: var(--text2); }\n  .notice.warning { background: var(--error); border-color: var(--error-rim); color: var(--error-text); }\n  .pane-tabs { display: flex; gap: 6px; border-bottom: 2px solid var(--brass); }\n  .ptab { flex: 1 1 0; text-align: center; font-weight: 700; padding: 7px 0; border-radius: 12px 12px 0 0; background: var(--panel); color: var(--text2); }\n  .ptab.active { background: var(--brass); color: var(--page); }\n  .nfilter { display: flex; align-items: center; justify-content: space-between; gap: 8px; }\n  .nsection-title { display: flex; align-items: center; gap: 8px; width: 100%; padding: 2px 0; }\n  .nsection-title .name { font-weight: 700; }\n  .npill { background: #3B76D4; color: #fff; font-size: 11px; font-weight: 700; border-radius: 999px; padding: 0 7px; line-height: 17px; }\n  .ncard { border-radius: 12px; padding: 10px 14px; border: 1px solid var(--rim); display: flex; flex-direction: column; gap: 6px; }\n  .ncard.unread { background: var(--card-open); border-color: var(--rim-open); }\n  .ncard:hover { border-color: var(--rim-open); }\n  .ncard { cursor: pointer; }\n  .ntop, .nhead { display: flex; align-items: center; gap: 8px; min-width: 0; }\n  .ntop { justify-content: space-between; }\n  .nkind { font-size: 12px; font-weight: 700; white-space: nowrap; }\n  .nkind.determined { color: #9FD3A8; } .nkind.comment { color: #E2C3AF; } .nkind.published { color: #9CC3E6; }\n  .nkind.discarded { color: #F09A93; } .nkind.other { color: #C9C5BE; } .nkind.read { color: #8B8A86; }\n  .ngo { flex: none; margin-left: auto; font-size: 12px; font-weight: 700; color: #cf9d7b; border: 0; background: none; padding: 2px 4px; cursor: pointer; }\n  .nrow { display: flex; flex-direction: column; width: 100%; }\n  .ntitle { font-weight: 500; color: var(--text2); }\n  .ncard.unread .ntitle { font-weight: 700; color: var(--text); }\n  .nread { font-size: 12px; font-weight: 700; color: #cf9d7b; border: 0; background: none; padding: 2px 4px; cursor: pointer; }\n  .actions .nread { margin-left: auto; }\n  .ngo:hover { background: rgb(240 215 190 / 0.203); }\n  .nread:hover { background: rgb(240 215 190 / 0.203); color: var(--text); }\n  .nbox { border-radius: 10px; padding: 8px 14px; background: var(--panel); border: 1px solid var(--panel-rim); }\n  .nbox .label { font-size: 12px; font-weight: 700; color: var(--text3); }\n  .ntext { font-size: 13px; white-space: pre-wrap; word-break: break-word; }\n  .ntext.sub { color: var(--text2); } .ntext.gone { color: var(--text3); }\n  .nstatus { display: flex; align-items: center; gap: 8px; }\n  .ntag { font-size: 12px; font-weight: 700; color: var(--brass-text); background: var(--primary); border: 1px solid var(--primary-rim); border-radius: 8px; padding: 0 10px; }\n  .nbadge { display: inline-flex; flex: none; border: 1px solid #cf9d7b; border-radius: 4px; overflow: hidden; font-size: 11px; font-weight: 700; }\n  .nbadge span { padding: 0 6px; color: #f2d2b6; }\n  .nbadge span:first-child { background: #cf9d7b; color: #0c1519; }\n  .tabs { display: flex; gap: 6px; }\n  .section { display: flex; flex-direction: column; gap: 8px; }\n  /* \uD504\uB85C\uC81D\uD2B8 \uC904: \uB204\uB974\uBA74 \uADF8 \uD504\uB85C\uC81D\uD2B8\uC758 \uC4F0\uB808\uB4DC\uB97C \uC811\uACE0 \uD3BC\uCE5C\uB2E4. \uB20C\uB9AC\uB294 \uC904\uB85C \uBCF4\uC774\uAC8C \uC0C9 \uBA74\uC744 \uB454\uB2E4(\uC5F4\uB9AC\uBA74 \uB18B\uC1E0\uC0C9 \uD14C\uB450\uB9AC). */\n  button.section-title, button.nsection-title { background: #FFFFFF14; border: 1px solid var(--panel-rim); border-radius: 10px; padding: 6px 12px; cursor: pointer; }\n  button.section-title:hover, button.nsection-title:hover { background: #FFFFFF24; border-color: var(--brass); }\n  button.section-title[aria-expanded="true"], button.nsection-title[aria-expanded="true"] { border-color: var(--primary-rim); }\n  .section-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 2px 0; }\n  .section-title .left { display: flex; align-items: baseline; gap: 8px; min-width: 0; }\n  .section-title .name { font-weight: 700; color: var(--text); }\n  .mark { font-size: 12px; font-weight: 700; color: var(--text3); white-space: nowrap; }\n  .mark.here { color: var(--brass); }\n  .section-title .unread { font-size: 12px; font-weight: 600; color: var(--taupe); white-space: nowrap; }\n  .empty { border-radius: 10px; padding: 8px; background: var(--panel); border: 1px solid var(--panel-rim); text-align: center; font-size: 13px; color: var(--text3); }\n  .muted-line { font-size: 13px; color: var(--text2); }\n  .card { border-radius: 12px; padding: 10px 14px; background: var(--card); border: 1px solid var(--rim); display: flex; flex-direction: column; gap: 14px; }\n  .card:hover { background: var(--card-hover); border-color: var(--rim-open); }\n  .card.open { background: var(--card-open); border-color: var(--rim-open); }\n  .card > .row { display: flex; align-items: center; gap: 14px; width: 100%; }\n  .avatar { width: 38px; height: 38px; border-radius: 50%; color: var(--text); font-weight: 700; display: grid; place-items: center; flex: none; box-sizing: border-box; border: 2px solid transparent; }\n  .row .body { display: flex; flex-direction: column; flex: 1; min-width: 0; }\n  .row .line { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }\n  .row .title { font-weight: 600; color: var(--text); }\n  .card.unread .row .title { font-weight: 700; }\n  .row .sub { font-size: 13px; color: var(--text2); }\n  .row .when { font-size: 12px; color: var(--text3); white-space: nowrap; font-variant-numeric: tabular-nums; }\n  .card.unread .when { color: var(--taupe); }\n  .badge { display: flex; align-items: center; gap: 4px; flex: none; font-size: 12px; font-weight: 700; color: var(--brass-text); font-variant-numeric: tabular-nums; }\n  .badge::before { content: "\u25CF"; color: var(--brass); font-size: 10px; }\n  .open-body { display: flex; flex-direction: column; gap: 14px; }\n  .day { align-self: center; font-size: 12px; font-weight: 700; color: var(--text3); }\n  .msg { display: flex; flex-direction: column; gap: 4px; max-width: 92%; align-self: flex-start; align-items: flex-start; }\n  .msg.mine { align-self: flex-end; align-items: flex-end; }\n  .msg .meta { display: flex; gap: 8px; font-size: 12px; }\n  .msg .who { font-weight: 600; color: var(--text2); }\n  .msg.mine .who { color: var(--brass-text); }\n  .msg .time { color: var(--text3); font-variant-numeric: tabular-nums; }\n  .bubble { border-radius: 12px; padding: 8px 14px; background: var(--their); border: 1px solid var(--their-rim); word-break: break-word; display: flex; flex-direction: column; gap: 8px; }\n  .msg.mine .bubble { background: var(--mine); border-color: var(--mine-rim); }\n  /* \uBA54\uC2DC\uC9C0 \uBCF8\uBB38: \uC138 \uCE78 \uD2C0(## \uC8FC\uC81C \xB7 ## \uADFC\uAC70 \xB7 ## \uD655\uC778 \uBD88\uAC00)\uC744 \uCE78 \uC774\uB984\uC774 \uBD99\uC740 \uBE14\uB85D\uC73C\uB85C \uB098\uB220 \uADF8\uB9B0\uB2E4. \uD2C0\uC774 \uC5C6\uB294 \uAE00\uC740 \uADF8\uB300\uB85C. */\n  .part .label { font-size: 12px; font-weight: 700; color: var(--text3); }\n  .part.topic .label { color: var(--taupe); }\n  .msg.mine .part.topic .label { color: var(--brass-text); }\n  .part .text { font-size: 13px; color: var(--text2); white-space: pre-wrap; }\n  .part.topic .text, .part.plain .text { font-size: 14px; color: var(--text); }\n  .part .text.none { color: var(--text3); }\n  .bubble .erased { font-size: 13px; color: var(--text3); }\n  .part a { color: var(--brass); }\n  .action { border-radius: 10px; padding: 8px 14px; background: var(--panel); border: 1px solid var(--panel-rim); display: flex; flex-direction: column; gap: 8px; }\n  .action .question { font-size: 13px; color: var(--text); }\n  .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; }\n  .action-note { font-size: 13px; color: var(--text3); }\n  .more { display: flex; flex-direction: column; gap: 4px; align-items: center; }\n  .more .problem { font-size: 12px; color: var(--error-text); }\n  #status { color: var(--text3); font-size: 12px; min-height: 1em; margin-top: 8px; }\n</style>\n</head>\n<body>\n<div id="root" class="stack"></div>\n<div id="status"></div>\n<script>"use strict";\nvar HeyhedPanelView = (() => {\n  var __defProp = Object.defineProperty;\n  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;\n  var __getOwnPropNames = Object.getOwnPropertyNames;\n  var __hasOwnProp = Object.prototype.hasOwnProperty;\n  var __export = (target, all) => {\n    for (var name in all)\n      __defProp(target, name, { get: all[name], enumerable: true });\n  };\n  var __copyProps = (to, from, except, desc) => {\n    if (from && typeof from === "object" || typeof from === "function") {\n      for (let key of __getOwnPropNames(from))\n        if (!__hasOwnProp.call(to, key) && key !== except)\n          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });\n    }\n    return to;\n  };\n  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);\n\n  var panel_view_exports = {};\n  __export(panel_view_exports, {\n    NAME_IN_PROMPT_MAX: () => NAME_IN_PROMPT_MAX,\n    addInboxPage: () => addInboxPage,\n    addMessagePage: () => addMessagePage,\n    addThreadPage: () => addThreadPage,\n    bandText: () => bandText,\n    bodyParts: () => bodyParts,\n    buildInbox: () => buildInbox,\n    buildPanel: () => buildPanel,\n    clockLabel: () => clockLabel,\n    countLabel: () => countLabel,\n    dateTimeLabel: () => dateTimeLabel,\n    dayLabel: () => dayLabel,\n    deviceLocale: () => deviceLocale,\n    downCountLine: () => downCountLine,\n    findThread: () => findThread,\n    hueOf: () => hueOf,\n    inboxText: () => inboxText,\n    initialOf: () => initialOf,\n    isDownReason: () => isDownReason,\n    isLoginCode: () => isLoginCode,\n    isNoneOnly: () => isNoneOnly,\n    isOtherViewer: () => isOtherViewer,\n    isPanelProblem: () => isPanelProblem,\n    isTopicLabel: () => isTopicLabel,\n    keepInboxPages: () => keepInboxPages,\n    markInboxRead: () => markInboxRead,\n    markThreadSeen: () => markThreadSeen,\n    nameInPrompt: () => nameInPrompt,\n    noticeProjectId: () => noticeProjectId,\n    panelProblemKey: () => panelProblemKey,\n    panelText: () => panelText,\n    pickLocale: () => pickLocale,\n    plainLine: () => plainLine,\n    problemText: () => problemText,\n    projectOpen: () => projectOpen,\n    reasonText: () => reasonText,\n    refreshView: () => refreshView,\n    replyText: () => replyText,\n    serverUrl: () => serverUrl,\n    shownTime: () => shownTime,\n    tabLabel: () => tabLabel,\n    threadTitle: () => threadTitle,\n    threadsToRead: () => threadsToRead,\n    toPanelLocale: () => toPanelLocale,\n    visibleUnreadThreads: () => visibleUnreadThreads,\n    webInboxUrl: () => webInboxUrl\n  });\n  function webInboxUrl(view, fallback) {\n    const base = serverUrl(view?.web_url);\n    return base === null ? fallback : `${base}/projects`;\n  }\n  function serverUrl(value) {\n    if (typeof value !== "string") return null;\n    let url;\n    try {\n      url = new URL(value);\n    } catch {\n      return null;\n    }\n    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";\n    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;\n    if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return null;\n    const out = `${url.origin}${url.pathname}`.replace(/\\/+$/, "");\n    return /^[A-Za-z0-9.:/[\\]_~%-]+$/.test(out) ? out : null;\n  }\n  function toPanelLocale(value) {\n    return value === "ko" || value === "en" ? value : null;\n  }\n  function deviceLocale(value) {\n    if (typeof value !== "string") return null;\n    const tag = value.trim();\n    if (tag === "" || /^(?:c|posix)(?:\\.|$)/i.test(tag)) return null;\n    return /^ko(?:[-_.]|$)/i.test(tag) ? "ko" : "en";\n  }\n  function pickLocale(account, device) {\n    return toPanelLocale(account) ?? deviceLocale(device) ?? "ko";\n  }\n  var PANEL_KO = {\n    title: "HEYHED \\uB300\\uD654\\xB7\\uC54C\\uB9BC",\n    refresh: "\\uC0C8\\uB85C\\uACE0\\uCE68",\n    loading: "\\uBD88\\uB7EC\\uC624\\uB294 \\uC911\\u2026",\n    checked: "\\uB9C8\\uC9C0\\uB9C9 \\uD655\\uC778",\n    liveDown: "\\uC2E4\\uC2DC\\uAC04 \\uC54C\\uB9BC\\uC744 \\uBC1B\\uC9C0 \\uBABB\\uD558\\uACE0 \\uC788\\uC5B4\\uC694. \\uC0C8 \\uBA54\\uC2DC\\uC9C0\\uB294 \\uC0C8\\uB85C\\uACE0\\uCE68\\uC73C\\uB85C \\uBD88\\uB7EC\\uC624\\uC138\\uC694.",\n    liveStarting: "\\uC54C\\uB9BC\\uC744 \\uBC1B\\uC744 \\uC900\\uBE44 \\uC911\\uC774\\uC5D0\\uC694.",\n    folderUnknown: "\\uC0C8 \\uC138\\uC158\\uC740 \\uBA54\\uC2DC\\uC9C0\\uB97C \\uD55C \\uBC88 \\uBCF4\\uB0B8 \\uB4A4\\uC5D0 \\uC774 \\uC138\\uC158\\uC758 \\uD3F4\\uB354\\uB97C \\uC54C \\uC218 \\uC788\\uC5B4\\uC694. \\uADF8 \\uC804\\uC5D0\\uB294 \\uB300\\uD654\\uB97C \\uBCFC \\uC218\\uB9CC \\uC788\\uC5B4\\uC694.",\n    notLinked: "\\uC774 \\uD3F4\\uB354\\uB294 HEYHED \\uD504\\uB85C\\uC81D\\uD2B8\\uC5D0 \\uC5F0\\uACB0\\uB418\\uC5B4 \\uC788\\uC9C0 \\uC54A\\uC544\\uC694. \\uB300\\uD654\\uB294 \\uBCFC \\uC218 \\uC788\\uACE0, \\uB2F5\\uC7A5\\uD558\\uB824\\uBA74 \\uC5F0\\uACB0\\uD574 \\uC8FC\\uC138\\uC694.",\n    noAccess: "\\uC774 \\uD3F4\\uB354\\uC5D0 \\uC5F0\\uACB0\\uB41C \\uD504\\uB85C\\uC81D\\uD2B8\\uC5D0 \\uB354 \\uC774\\uC0C1 \\uC811\\uADFC\\uD560 \\uC218 \\uC5C6\\uC5B4\\uC694. \\uC9C0\\uB09C \\uB300\\uD654\\uB294 \\uBCFC \\uC218 \\uC788\\uC5B4\\uC694.",\n    connect: { label: "\\uC5F0\\uACB0\\uD558\\uAE30", prompt: "HEYHED\\uC5D0 \\uC5F0\\uACB0\\uD574 \\uC918" },\n    signedOutTitle: "\\uB85C\\uADF8\\uC778\\uC774 \\uD544\\uC694\\uD574\\uC694",\n    signedOutBody: "\\uB85C\\uADF8\\uC778\\uD558\\uBA74 \\uB300\\uD654\\uC640 \\uC54C\\uB9BC\\uC744 \\uBCFC \\uC218 \\uC788\\uC5B4\\uC694.",\n    signedOutElsewhere: "\\uB2E4\\uB978 \\uC571\\uC5D0\\uC11C \\uB85C\\uADF8\\uC778\\uD574 \\uC5EC\\uAE30\\uC11C\\uB294 \\uB85C\\uADF8\\uC544\\uC6C3\\uB410\\uC5B4\\uC694.",\n    signedOutHint: "\\uB85C\\uADF8\\uC778\\uD588\\uB294\\uB370\\uB3C4 \\uC774\\uB807\\uAC8C \\uBCF4\\uC774\\uBA74 /mcp\\uC5D0\\uC11C \\u300C\\uC11C\\uBC84 \\uB2E4\\uC2DC \\uB85C\\uB4DC\\u300D\\uB97C \\uB204\\uB974\\uC138\\uC694.",\n    ask: { label: "\\uC9C8\\uBB38 \\uBCF4\\uB0B4\\uAE30", prompt: "HEYHED\\uB85C \\uD300\\uC6D0\\uC5D0\\uAC8C \\uC9C8\\uBB38 \\uBCF4\\uB0B4 \\uC918" },\n    noProjects: "\\uC544\\uC9C1 \\uB300\\uD654\\uAC00 \\uC5C6\\uC5B4\\uC694.",\n    noProjectsHere: "\\uC544\\uC9C1 \\uB300\\uD654\\uAC00 \\uC5C6\\uC5B4\\uC694. \\uD300\\uC6D0\\uC5D0\\uAC8C \\uBB3C\\uC5B4\\uBCFC \\uAC83\\uC774 \\uC788\\uB098\\uC694?",\n    noThreads: "\\uC544\\uC9C1 \\uB300\\uD654\\uAC00 \\uC5C6\\uC5B4\\uC694.",\n    untitled: "(\\uB0B4\\uC6A9 \\uC5C6\\uC74C)",\n    messageCount: (count) => `\\uBA54\\uC2DC\\uC9C0 ${count}`,\n    moreThreads: "\\uC774\\uC804 \\uB300\\uD654 \\uB354 \\uBCF4\\uAE30",\n    olderMessages: "\\uC774\\uC804 \\uBA54\\uC2DC\\uC9C0 \\uB354 \\uBCF4\\uAE30",\n    loadingMore: "\\uBD88\\uB7EC\\uC624\\uB294 \\uC911\\u2026",\n    loadFailed: "\\uBD88\\uB7EC\\uC624\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694. \\uB2E4\\uC2DC \\uB20C\\uB7EC \\uC8FC\\uC138\\uC694.",\n    here: "\\uD604\\uC7AC \\uC791\\uC5C5 \\uD3F4\\uB354",\n    newMessages: "\\uC0C8 \\uBA54\\uC2DC\\uC9C0",\n    talkedHere: "\\uC774 \\uC138\\uC158\\uC5D0\\uC11C \\uB300\\uD654\\uD568",\n    me: "\\uB098",\n    reply: "\\uB2F5\\uC7A5\\uD558\\uAE30",\n    replyElsewhere: "\\uC774 \\uD504\\uB85C\\uC81D\\uD2B8\\uC5D0 \\uC5F0\\uACB0\\uB41C \\uD3F4\\uB354\\uC758 \\uC138\\uC158\\uC5D0\\uC11C \\uB2F5\\uD560 \\uC218 \\uC788\\uC5B4\\uC694.",\n    youLeft: "\\uC774 \\uD504\\uB85C\\uC81D\\uD2B8\\uB97C \\uB098\\uAC00 \\uC774 \\uB300\\uD654\\uB294 \\uC77D\\uAE30\\uB9CC \\uD560 \\uC218 \\uC788\\uC5B4\\uC694.",\n    counterpartLeft: "\\uC0C1\\uB300\\uAC00 \\uD504\\uB85C\\uC81D\\uD2B8\\uB97C \\uB098\\uAC00 \\uC774 \\uB300\\uD654\\uB294 \\uC77D\\uAE30\\uB9CC \\uD560 \\uC218 \\uC788\\uC5B4\\uC694.",\n    leftProject: "\\uB098\\uAC04 \\uD504\\uB85C\\uC81D\\uD2B8(\\uC77D\\uAE30 \\uC804\\uC6A9)",\n    choose: "\\uC5B4\\uB290 \\uC138\\uC158\\uC5D0\\uC11C \\uB2F5\\uD560\\uAE4C\\uC694?",\n    there: "\\uC774\\uC804\\uC5D0 \\uB300\\uD654\\uD558\\uB358 \\uC138\\uC158",\n    hereSession: "\\uC9C0\\uAE08 \\uC774 \\uC138\\uC158",\n    hereSessionReply: "\\uC9C0\\uAE08 \\uC774 \\uC138\\uC158\\uC5D0\\uC11C \\uB2F5\\uD558\\uAE30",\n    cancel: "\\uCDE8\\uC18C",\n    moving: "\\uC774\\uC804\\uC5D0 \\uB300\\uD654\\uD558\\uB358 \\uC138\\uC158\\uC73C\\uB85C \\uC62E\\uAE30\\uB294 \\uC911\\u2026",\n    blocked: "\\uC774\\uC804 \\uC138\\uC158\\uC744 \\uC5F4 \\uC218 \\uC5C6\\uC5B4\\uC694(\\uBCF4\\uAD00\\uB410\\uAC70\\uB098 \\uC9C0\\uC6CC\\uC84C\\uC5B4\\uC694). \\uC9C0\\uAE08 \\uC774 \\uC138\\uC158\\uC5D0\\uC11C \\uB2F5\\uD560\\uAE4C\\uC694?",\n    lost: "\\uC774\\uC804 \\uC138\\uC158\\uC73C\\uB85C \\uC62E\\uAE30\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694. \\uC9C0\\uAE08 \\uC774 \\uC138\\uC158\\uC5D0\\uC11C \\uB2F5\\uD560\\uAE4C\\uC694?",\n    others: "\\uADF8 \\uBC16\\uC758 \\uC54C\\uB9BC",\n    openInbox: "\\uC6F9 \\uC54C\\uB9BC\\uD568 \\u2192",\n    all: "\\uC804\\uCCB4",\n    unreadOnly: "\\uC548 \\uC77D\\uC74C",\n    noUnread: "\\uC548 \\uC77D\\uC740 \\uB300\\uD654\\uAC00 \\uC5C6\\uC5B4\\uC694.",\n    readOnly: "\\uB2E4\\uB978 \\uC791\\uC5C5 \\uD3F4\\uB354(\\uC77D\\uAE30 \\uC804\\uC6A9)",\n    madeByMe: "\\uB0B4\\uAC00 \\uB9CC\\uB4E0 \\uB300\\uD654",\n    live: "\\uC2E4\\uC2DC\\uAC04 \\uC54C\\uB9BC \\uBC1B\\uB294 \\uC911",\n    off: "\\uC5F0\\uACB0 \\uC548 \\uB428",\n    down: "\\uC2E4\\uC2DC\\uAC04 \\uC54C\\uB9BC \\uB04A\\uAE40",\n    notLinkedLabel: "\\uC5F0\\uACB0 \\uC548 \\uD568",\n    noAccessLabel: "\\uC77D\\uAE30 \\uC804\\uC6A9",\n    /** \uB760 \xB7 \uBA54\uB274\uC758 \uD55C \uC904. `when`\uC740 \uC218\uB97C \uBC1B\uC740 \uB54C(\uC5C6\uC73C\uBA74 \uBE48 \uAE00). */\n    unreadCount: (count) => `\\uC77D\\uC9C0 \\uC54A\\uC740 \\uC54C\\uB9BC ${count}`,\n    asOf: (when) => `(${when} \\uAE30\\uC900)`,\n    /** \uC5EC\uB2EB\uB294 \uD504\uB85C\uC81D\uD2B8 \uC904\uC758 \uC77D\uC5B4 \uC8FC\uB294 \uC774\uB984. */\n    fold: (name, open) => `${name} ${open ? "\\uC811\\uAE30" : "\\uD3BC\\uCE58\\uAE30"}`,\n    /** \uB2F5\uC7A5\uD558\uAE30\uAC00 \uC785\uB825\uCE78\uC5D0 \uCC44\uC6B0\uB294 \uBB38\uC7A5. \uC0AC\uC6A9\uC790\uAC00 \uC790\uAE30 \uAC1C\uC778 AI\uC5D0\uAC8C \uBCF4\uB0B4\uB294 \uB9D0\uC774\uB77C \uC0AC\uC6A9\uC790\uC758 \uC5B8\uC5B4\uB85C \uC4F4\uB2E4. */\n    replyPrompt: (project, identifier, counterpart, threadId) => `HEYHED \\uC9C8\\uC758\\uC751\\uB2F5 \\uB300\\uD654\\uC5D0 \\uB2F5\\uC7A5\\uD558\\uB824\\uACE0 \\uD574. \\u2018${project} #${identifier}\\u2019 \\uD504\\uB85C\\uC81D\\uD2B8\\uC5D0\\uC11C ${counterpart}\\uB2D8\\uACFC \\uC8FC\\uACE0\\uBC1B\\uC740 \\uB300\\uD654\\uC57C(thread_id: ${threadId}). \\uB300\\uD654\\uB97C \\uC77D\\uACE0 \\uB2F5\\uC7A5\\uC744 \\uAC19\\uC774 \\uC815\\uB9AC\\uD574 \\uC918.`,\n    /** \uB300\uD654 id\uB97C \uBCF4\uC774\uC9C0 \uC54A\uAC8C \uBD99\uC774\uB294 \uC571\uC758 \uB2F5\uC7A5\uD558\uAE30: \uCCAB \uBB38\uC7A5(`replyHead`)\uACFC \uC785\uB825\uCE78\uC5D0 \uCC44\uC6B0\uB294 \uB9D0 \uC804\uCCB4(`replyLine`). */\n    replyHead: (counterpart) => `HEYHED \\uC9C8\\uC758\\uC751\\uB2F5\\uC5D0\\uC11C ${counterpart}\\uB2D8\\uC5D0\\uAC8C \\uB2F5\\uC7A5\\uD558\\uB824\\uACE0 \\uD574.`,\n    replyLine: (head) => `${head} \\uB300\\uD654\\uB97C \\uC77D\\uACE0 \\uB2F5\\uC7A5\\uC744 \\uAC19\\uC774 \\uC815\\uB9AC\\uD574 \\uC918.`,\n    // \uC544\uB798\uB294 \uD654\uBA74 \uBC16\uC758 \uAE00\uC774\uB2E4: \uC785\uB825\uCE78 \uC704 \uD55C \uC904, \uBA54\uB274, \uBA85\uB839, \uC7A0\uAE50 \uB5B4\uB2E4 \uC0AC\uB77C\uC9C0\uB294 \uC54C\uB9BC. `brand`\uB294 \uD50C\uB7EC\uADF8\uC778\uC758 \uC774\uB984\uC774\uB2E4.\n    paneTitle: (brand) => `${brand} \\uB300\\uD654\\xB7\\uC54C\\uB9BC`,\n    openPane: "\\uB300\\uD654\\xB7\\uC54C\\uB9BC \\uBCF4\\uAE30",\n    menuOpen: (brand) => `${brand} \\uB300\\uD654\\xB7\\uC54C\\uB9BC \\uC5F4\\uAE30`,\n    menuNote: "\\uC9C8\\uC758\\uC751\\uB2F5 \\uB300\\uD654 \\xB7 \\uC54C\\uB9BC",\n    commandNote: (brand) => `${brand} \\uB300\\uD654\\xB7\\uC54C\\uB9BC \\uC5F4\\uAE30 (\\uC9C8\\uC758\\uC751\\uB2F5 \\uB300\\uD654 \\xB7 \\uC54C\\uB9BC)`,\n    paneOpened: (brand) => `${brand} \\uB300\\uD654\\xB7\\uC54C\\uB9BC\\uC744 \\uC5F4\\uC5C8\\uC2B5\\uB2C8\\uB2E4.`,\n    paneNotDrawn: (brand) => `${brand} \\uB300\\uD654\\xB7\\uC54C\\uB9BC\\uC744 \\uC774 \\uD654\\uBA74\\uC5D0 \\uADF8\\uB9B4 \\uC218 \\uC5C6\\uC2B5\\uB2C8\\uB2E4.`,\n    paneOpenFailed: (brand) => `${brand} \\uB300\\uD654\\xB7\\uC54C\\uB9BC\\uC744 \\uC5F4\\uC9C0 \\uBABB\\uD588\\uC2B5\\uB2C8\\uB2E4.`,\n    /** \uC785\uB825\uCE78 \uC704 \uD55C \uC904\uC758 \uBB38\uC7A5. \uAE30\uB2E4\uB824\uB3C4 \uD480\uB9AC\uC9C0 \uC54A\uB294 \uAE4C\uB2ED\uC740 \u300C\uB04A\uACBC\uC5B4\uC694\u300D\uB77C\uACE0 \uD558\uC9C0 \uC54A\uACE0 \uD560 \uC77C\uC744 \uC54C\uB9B0\uB2E4. */\n    band: {\n      news: "\\uC0C8\\uB85C\\uC6B4 \\uC54C\\uB9BC\\uC774 \\uC788\\uC5B4\\uC694",\n      signIn: "HEYHED\\uC5D0 \\uB2E4\\uC2DC \\uB85C\\uADF8\\uC778\\uD574 \\uC8FC\\uC138\\uC694",\n      notLinked: "\\uC774 \\uD3F4\\uB354\\uB294 HEYHED\\uC5D0 \\uC5F0\\uACB0\\uB418\\uC5B4 \\uC788\\uC9C0 \\uC54A\\uC544\\uC694",\n      notMember: "\\uC774 \\uD504\\uB85C\\uC81D\\uD2B8\\uC758 \\uBA64\\uBC84\\uAC00 \\uC544\\uB2C8\\uC5D0\\uC694",\n      cannotReceive: "\\uC54C\\uB9BC\\uC744 \\uBC1B\\uC744 \\uC218 \\uC5C6\\uC5B4\\uC694",\n      down: "\\uC2E4\\uC2DC\\uAC04 \\uC54C\\uB9BC\\uC774 \\uB04A\\uACBC\\uC5B4\\uC694"\n    },\n    fillFailed: "\\uC785\\uB825\\uCE78\\uC744 \\uCC44\\uC6B0\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694.",\n    fillFailedNewSession: "\\uC785\\uB825\\uCE78\\uC744 \\uCC44\\uC6B0\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694. \\uC774 \\uB300\\uD654\\uC5D0 \\uBA54\\uC2DC\\uC9C0\\uB97C \\uD55C \\uBC88 \\uBCF4\\uB0B8 \\uB4A4 \\uB2E4\\uC2DC \\uB20C\\uB7EC \\uC8FC\\uC138\\uC694.",\n    filled: "\\uC785\\uB825\\uCE78\\uC744 \\uCC44\\uC6E0\\uC5B4\\uC694. \\uD655\\uC778\\uD558\\uACE0 \\uBCF4\\uB0B4\\uC138\\uC694.",\n    movedThere: "\\uC774\\uC804\\uC5D0 \\uB300\\uD654\\uD558\\uB358 \\uC138\\uC158\\uC73C\\uB85C \\uC62E\\uACBC\\uC5B4\\uC694. \\uADF8 \\uC138\\uC158\\uC758 \\uC785\\uB825\\uCE78\\uC744 \\uD655\\uC778\\uD558\\uACE0 \\uBCF4\\uB0B4\\uC138\\uC694.",\n    linkFailed: "\\uB9C1\\uD06C\\uB97C \\uC5F4\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694.",\n    pluginReplaced: (app) => `HEYHED \\uD50C\\uB7EC\\uADF8\\uC778\\uC774 \\uC0C8 \\uD310\\uC73C\\uB85C \\uBC14\\uB00C\\uC5C8\\uC2B5\\uB2C8\\uB2E4. ${app}\\uB97C \\uC644\\uC804\\uD788 \\uB05D\\uB0C8\\uB2E4\\uAC00 \\uB2E4\\uC2DC \\uCF1C \\uC8FC\\uC138\\uC694.`\n  };\n  var PANEL_EN = {\n    title: "HEYHED Conversations & Notifications",\n    refresh: "Refresh",\n    loading: "Loading\\u2026",\n    checked: "Last checked",\n    liveDown: "Real-time notifications aren\'t coming through. Use Refresh to load new messages.",\n    liveStarting: "Getting ready to receive notifications.",\n    folderUnknown: "A new session\'s folder is known only after you send one message. Until then you can only read conversations.",\n    notLinked: "This folder isn\'t linked to a HEYHED project. You can read conversations. To reply, link the folder.",\n    noAccess: "You no longer have access to the project linked to this folder. You can still read past conversations.",\n    connect: { label: "Connect", prompt: "Connect me to HEYHED" },\n    signedOutTitle: "Sign-in required",\n    signedOutBody: "Sign in to see your conversations and notifications.",\n    signedOutElsewhere: "You signed in from another app, so this one was signed out.",\n    signedOutHint: "If you still see this after signing in, reload the server from /mcp.",\n    ask: { label: "Ask a question", prompt: "Send a question to a teammate through HEYHED" },\n    noProjects: "No conversations yet.",\n    noProjectsHere: "No conversations yet. Is there anything you want to ask a teammate?",\n    noThreads: "No conversations yet.",\n    untitled: "(No content)",\n    messageCount: (count) => count === 1 ? "1 message" : `${count} messages`,\n    moreThreads: "Show earlier conversations",\n    olderMessages: "Show earlier messages",\n    loadingMore: "Loading\\u2026",\n    loadFailed: "Couldn\'t load. Press again.",\n    here: "Current work folder",\n    newMessages: "New messages",\n    talkedHere: "Discussed in this session",\n    me: "Me",\n    reply: "Reply",\n    replyElsewhere: "You can reply from a session in the folder linked to this project.",\n    youLeft: "You left this project, so this conversation is read-only.",\n    counterpartLeft: "The other member left the project, so this conversation is read-only.",\n    leftProject: "Project you left (read-only)",\n    choose: "Which session do you want to reply in?",\n    there: "Earlier session",\n    hereSession: "This session",\n    hereSessionReply: "Reply in this session",\n    cancel: "Cancel",\n    moving: "Moving to the earlier session\\u2026",\n    blocked: "The earlier session can\'t be opened (it was archived or deleted). Reply in this session?",\n    lost: "Couldn\'t move to the earlier session. Reply in this session?",\n    others: "Other notifications",\n    openInbox: "Web Notifications \\u2192",\n    all: "All",\n    unreadOnly: "Unread",\n    noUnread: "No unread conversations.",\n    readOnly: "Other work folders (read-only)",\n    madeByMe: "Started by me",\n    live: "Receiving real-time notifications",\n    off: "Not connected",\n    down: "Real-time notifications disconnected",\n    notLinkedLabel: "Not linked",\n    noAccessLabel: "Read-only",\n    unreadCount: (count) => `Unread notifications ${count}`,\n    asOf: (when) => ` (as of ${when})`,\n    fold: (name, open) => `${open ? "Collapse" : "Expand"} ${name}`,\n    replyPrompt: (project, identifier, counterpart, threadId) => `I want to reply to a HEYHED Q&A conversation. It\'s my conversation with ${counterpart} in the project \\u2018${project} #${identifier}\\u2019 (thread_id: ${threadId}). Read the conversation and help me draft the reply.`,\n    replyHead: (counterpart) => `I want to reply to ${counterpart} in HEYHED Q&A.`,\n    replyLine: (head) => `${head} Read the conversation and help me draft the reply.`,\n    paneTitle: (brand) => `${brand} Conversations & Notifications`,\n    openPane: "Open Conversations & Notifications",\n    menuOpen: (brand) => `Open ${brand} Conversations & Notifications`,\n    menuNote: "Q&A conversations \\xB7 notifications",\n    commandNote: (brand) => `Open ${brand} Conversations & Notifications (Q&A conversations \\xB7 notifications)`,\n    paneOpened: (brand) => `Opened ${brand} Conversations & Notifications.`,\n    paneNotDrawn: (brand) => `${brand} Conversations & Notifications can\'t be shown on this screen.`,\n    paneOpenFailed: (brand) => `Couldn\'t open ${brand} Conversations & Notifications.`,\n    band: {\n      news: "You have new notifications",\n      signIn: "Sign in to HEYHED again",\n      notLinked: "This folder isn\'t linked to HEYHED",\n      notMember: "You aren\'t a member of this project",\n      cannotReceive: "Notifications can\'t be received",\n      down: "Real-time notifications disconnected"\n    },\n    fillFailed: "Couldn\'t fill the input box.",\n    fillFailedNewSession: "Couldn\'t fill the input box. Send one message in this session, then press again.",\n    filled: "The input box is filled. Check it and send.",\n    movedThere: "Moved to the earlier session. Check that session\'s input box and send.",\n    linkFailed: "Couldn\'t open the link.",\n    pluginReplaced: (app) => `The HEYHED plugin was replaced with a new version. Quit ${app} completely and open it again.`\n  };\n  var PANEL_TEXTS = { ko: PANEL_KO, en: PANEL_EN };\n  function panelText(locale = "ko") {\n    return PANEL_TEXTS[locale];\n  }\n  var REASON_TEXTS = {\n    ko: {\n      "logged-out": "\\uC774 \\uC571\\uC740 HEYHED\\uC5D0\\uC11C \\uB85C\\uADF8\\uC544\\uC6C3\\uB418\\uC5B4 \\uC788\\uC2B5\\uB2C8\\uB2E4. \\uB2E4\\uB978 \\uAC1C\\uC778 AI \\uC791\\uC5C5 \\uD658\\uACBD\\uC5D0\\uC11C \\uB85C\\uADF8\\uC778\\uD558\\uBA74 \\uC774\\uCABD\\uC740 \\uB85C\\uADF8\\uC544\\uC6C3\\uB429\\uB2C8\\uB2E4. \\uB2E4\\uC2DC \\uC4F0\\uB824\\uBA74 AI\\uC5D0\\uAC8C HEYHED \\uC5F0\\uACB0\\uC744 \\uBD80\\uD0C1\\uD558\\uC138\\uC694.",\n      "app-signed-out": "\\uC774 \\uC571\\uC774 HEYHED \\uC11C\\uBC84\\uC5D0 \\uB85C\\uADF8\\uC778\\uB418\\uC5B4 \\uC788\\uC9C0 \\uC54A\\uC2B5\\uB2C8\\uB2E4. AI\\uC5D0\\uAC8C HEYHED \\uC5F0\\uACB0\\uC744 \\uBD80\\uD0C1\\uD558\\uC138\\uC694.",\n      "not-linked-here": "\\uC774 \\uC791\\uC5C5 \\uD3F4\\uB354\\uC758 HEYHED \\uC5F0\\uACB0\\uC774 \\uC774 \\uC571\\uC5D0 \\uC5C6\\uC2B5\\uB2C8\\uB2E4. \\uB2E4\\uB978 \\uC571\\uC5D0\\uC11C \\uC5F0\\uACB0\\uD588\\uAC70\\uB098 \\uC5F0\\uACB0\\uC774 \\uD480\\uB838\\uC2B5\\uB2C8\\uB2E4. \\uC774 \\uC571\\uC5D0\\uC11C \\uC4F0\\uB824\\uBA74 AI\\uC5D0\\uAC8C \\uC791\\uC5C5 \\uD3F4\\uB354 \\uC5F0\\uACB0\\uC744 \\uBD80\\uD0C1\\uD558\\uC138\\uC694.",\n      "not-member": "\\uB354 \\uC774\\uC0C1 \\uC811\\uADFC\\uD560 \\uC218 \\uC5C6\\uB294 \\uD504\\uB85C\\uC81D\\uD2B8\\uC785\\uB2C8\\uB2E4.",\n      "server-unreachable": "HEYHED \\uC11C\\uBC84\\uC640 \\uD1B5\\uC2E0\\uD560 \\uC218 \\uC5C6\\uC2B5\\uB2C8\\uB2E4. \\uD1B5\\uC2E0\\uC774 \\uB418\\uBA74 \\uB2E4\\uC2DC \\uBC1B\\uC2B5\\uB2C8\\uB2E4.",\n      "realtime-unreachable": "\\uC2E4\\uC2DC\\uAC04 \\uC54C\\uB9BC \\uC11C\\uBC84\\uC5D0 \\uC5F0\\uACB0\\uD558\\uC9C0 \\uBABB\\uD558\\uACE0 \\uC788\\uC2B5\\uB2C8\\uB2E4. \\uC5F0\\uACB0\\uB418\\uBA74 \\uB2E4\\uC2DC \\uBC1B\\uC2B5\\uB2C8\\uB2E4.",\n      "receiver-stopped": "\\uC54C\\uB9BC\\uC744 \\uBC1B\\uB294 \\uD504\\uB85C\\uADF8\\uB7A8\\uC774 \\uB3CC\\uACE0 \\uC788\\uC9C0 \\uC54A\\uC2B5\\uB2C8\\uB2E4. \\uC571\\uC744 \\uB2E4\\uC2DC \\uCF1C \\uBCF4\\uC138\\uC694.",\n      "node-missing": "\\uC774 \\uCEF4\\uD4E8\\uD130\\uC5D0 Node.js 22 \\uC774\\uC0C1\\uC774 \\uC5C6\\uC5B4 \\uC54C\\uB9BC\\uC744 \\uBC1B\\uB294 \\uD504\\uB85C\\uADF8\\uB7A8\\uC744 \\uB744\\uC6B0\\uC9C0 \\uBABB\\uD588\\uC2B5\\uB2C8\\uB2E4."\n    },\n    en: {\n      "logged-out": "This app is signed out of HEYHED. Signing in from another personal AI app signs this one out. To use it again, ask your AI to connect to HEYHED.",\n      "app-signed-out": "This app isn\'t signed in to the HEYHED server. Ask your AI to connect to HEYHED.",\n      "not-linked-here": "This app has no HEYHED link for this work folder. It was linked from another app, or the link was removed. To use it here, ask your AI to link the work folder.",\n      "not-member": "You no longer have access to this project.",\n      "server-unreachable": "Can\'t reach the HEYHED server. Notifications resume once it\'s reachable.",\n      "realtime-unreachable": "Can\'t connect to the real-time notification server. Notifications resume once it connects.",\n      "receiver-stopped": "The program that receives notifications isn\'t running. Try restarting the app.",\n      "node-missing": "Node.js 22 or later isn\'t installed on this computer, so the program that receives notifications couldn\'t start."\n    }\n  };\n  function isDownReason(value) {\n    return typeof value === "string" && Object.hasOwn(REASON_TEXTS.ko, value);\n  }\n  function reasonText(reason, locale = "ko") {\n    return REASON_TEXTS[locale][reason];\n  }\n  function bandText(reason, locale = "ko") {\n    const band = panelText(locale).band;\n    if (reason === null) return band.news;\n    if (reason === "logged-out" || reason === "app-signed-out") return band.signIn;\n    if (reason === "not-linked-here") return band.notLinked;\n    if (reason === "not-member") return band.notMember;\n    if (reason === "node-missing" || reason === "receiver-stopped") return band.cannotReceive;\n    return band.down;\n  }\n  var QUIET_REASONS = ["server-unreachable", "realtime-unreachable"];\n  var FOLDER_REASONS = ["not-linked-here", "not-member"];\n  var PROBLEM_TEXTS = {\n    ko: {\n      "no-environment": "\\uC774 \\uC571\\uC740 \\uC544\\uC9C1 HEYHED\\uC5D0 \\uC5F0\\uACB0\\uB418\\uC5B4 \\uC788\\uC9C0 \\uC54A\\uC544\\uC694. AI\\uC5D0\\uAC8C \\u300CHEYHED \\uC5F0\\uACB0\\uD574 \\uC918\\u300D\\uB77C\\uACE0 \\uBD80\\uD0C1\\uD558\\uC138\\uC694.",\n      environment_logged_out: "\\uC774 \\uC571\\uC740 HEYHED\\uC5D0\\uC11C \\uB85C\\uADF8\\uC544\\uC6C3\\uB418\\uC5B4 \\uC788\\uC5B4\\uC694. \\uB2E4\\uB978 \\uAC1C\\uC778 AI \\uC791\\uC5C5 \\uD658\\uACBD\\uC5D0\\uC11C \\uB85C\\uADF8\\uC778\\uD558\\uBA74 \\uC774\\uCABD\\uC740 \\uB85C\\uADF8\\uC544\\uC6C3\\uB3FC\\uC694. \\uB2E4\\uC2DC \\uC4F0\\uB824\\uBA74 AI\\uC5D0\\uAC8C \\u300CHEYHED \\uC5F0\\uACB0\\uD574 \\uC918\\u300D\\uB77C\\uACE0 \\uBD80\\uD0C1\\uD558\\uC138\\uC694.",\n      "not-connected": "\\uC774 \\uC571\\uC774 HEYHED \\uC11C\\uBC84\\uC640 \\uC5F0\\uACB0\\uB418\\uC5B4 \\uC788\\uC9C0 \\uC54A\\uC544\\uC694. \\uB85C\\uADF8\\uC778 \\uC804\\uC774\\uBA74 AI\\uC5D0\\uAC8C \\u300CHEYHED \\uC5F0\\uACB0\\uD574 \\uC918\\u300D\\uB77C\\uACE0 \\uBD80\\uD0C1\\uD558\\uC138\\uC694.",\n      unreachable: "HEYHED \\uC11C\\uBC84\\uC640 \\uD1B5\\uC2E0\\uD558\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694. \\uC7A0\\uC2DC \\uB4A4 \\uC0C8\\uB85C\\uACE0\\uCE68\\uD574 \\uC8FC\\uC138\\uC694."\n    },\n    en: {\n      "no-environment": "This app isn\'t connected to HEYHED yet. Ask your AI: \\u201CConnect me to HEYHED\\u201D.",\n      environment_logged_out: "This app is signed out of HEYHED. Signing in from another personal AI app signs this one out. To use it again, ask your AI: \\u201CConnect me to HEYHED\\u201D.",\n      "not-connected": "This app isn\'t connected to the HEYHED server. If you haven\'t signed in yet, ask your AI: \\u201CConnect me to HEYHED\\u201D.",\n      unreachable: "Couldn\'t reach the HEYHED server. Refresh in a moment."\n    }\n  };\n  var NOT_CONNECTED_WITH_RELOAD = {\n    ko: "\\uC774 \\uC571\\uC774 HEYHED \\uC11C\\uBC84\\uC640 \\uC5F0\\uACB0\\uB418\\uC5B4 \\uC788\\uC9C0 \\uC54A\\uC544\\uC694. \\uB85C\\uADF8\\uC778 \\uC804\\uC774\\uBA74 AI\\uC5D0\\uAC8C \\u300CHEYHED \\uC5F0\\uACB0\\uD574 \\uC918\\u300D\\uB77C\\uACE0 \\uBD80\\uD0C1\\uD558\\uACE0, \\uB85C\\uADF8\\uC778\\uD588\\uB294\\uB370\\uB3C4 \\uC774\\uB807\\uAC8C \\uB098\\uC624\\uBA74 /mcp\\uC5D0\\uC11C \\u300C\\uC11C\\uBC84 \\uB2E4\\uC2DC \\uB85C\\uB4DC\\u300D\\uB97C \\uB204\\uB974\\uC138\\uC694.",\n    en: "This app isn\'t connected to the HEYHED server. If you haven\'t signed in yet, ask your AI: \\u201CConnect me to HEYHED\\u201D. If you still see this after signing in, reload the server from /mcp."\n  };\n  function isPanelProblem(value) {\n    return typeof value === "string" && Object.hasOwn(PROBLEM_TEXTS.ko, value);\n  }\n  function problemText(problem, locale = "ko", reloadHint = false) {\n    if (problem === "not-connected" && reloadHint) return NOT_CONNECTED_WITH_RELOAD[locale];\n    return PROBLEM_TEXTS[locale][isPanelProblem(problem) ? problem : "unreachable"];\n  }\n  var HUES = ["#724B39", "#A47A62", "#3A3534", "#5A4A42"];\n  function hueOf(name) {\n    let n = 0;\n    for (const ch of name) n = (n + (ch.codePointAt(0) ?? 0)) % 9973;\n    return HUES[n % HUES.length] ?? HUES[0];\n  }\n  var TOPIC_LABELS = ["\\uC8FC\\uC81C", "topic"];\n  var NONE_LINES = ["\\uC5C6\\uC74C", "none"];\n  function isTopicLabel(label) {\n    return label !== null && TOPIC_LABELS.includes(label.trim().toLowerCase());\n  }\n  function isNoneOnly(lines) {\n    return lines.length === 1 && NONE_LINES.includes((lines[0] ?? "").trim().toLowerCase());\n  }\n  function bodyParts(body) {\n    const parts = [];\n    let cur = { label: null, lines: [] };\n    for (const raw of body.replace(/\\r\\n?/g, "\\n").split("\\n")) {\n      const head = /^\\s{0,3}#{1,6}\\s+(.+?)\\s*$/.exec(raw);\n      if (head) {\n        if (cur.label !== null || cur.lines.length > 0) parts.push(cur);\n        cur = { label: head[1] ?? "", lines: [] };\n        continue;\n      }\n      const line = raw.replace(/\\*\\*|__|`/g, "").replace(/^\\s*[-*+]\\s+/, "\\u2022 ").trimEnd();\n      if (line.trim() !== "") cur.lines.push(line);\n    }\n    if (cur.label !== null || cur.lines.length > 0) parts.push(cur);\n    return parts;\n  }\n  function initialOf(name) {\n    const first = [...name.trim()][0] ?? "?";\n    return first.toUpperCase();\n  }\n  function kstParts(iso) {\n    const d = new Date(iso);\n    if (Number.isNaN(d.getTime())) return null;\n    const k = new Date(d.getTime() + 9 * 36e5);\n    const p = (n) => String(n).padStart(2, "0");\n    return {\n      date: `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())}`,\n      time: `${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`\n    };\n  }\n  function downCountLine(unread, at, now, locale = "ko") {\n    const t = panelText(locale);\n    if (unread === null) return t.down;\n    const k = at ? kstParts(at) : null;\n    const today = kstParts(now)?.date;\n    const when = k ? t.asOf(k.date === today ? k.time : `${k.date} ${k.time}`) : "";\n    return `${t.unreadCount(countLabel(unread))}${when} \\xB7 ${t.down}`;\n  }\n  function dayLabel(iso) {\n    return kstParts(iso)?.date ?? "";\n  }\n  function clockLabel(iso) {\n    return kstParts(iso)?.time ?? "";\n  }\n  function dateTimeLabel(iso) {\n    const k = kstParts(iso);\n    return k ? `${k.date} ${k.time}` : "";\n  }\n  function plainLine(text) {\n    return text.replace(/```[^\\n]*\\n?/g, "").replace(/^\\s{0,3}(#{1,6}|>|[-*+]|\\d+\\.)\\s+/gm, "").replace(/\\*\\*|__|`/g, "").replace(/\\[([^\\]]*)\\]\\([^)]*\\)/g, "$1").replace(/\\s+/g, " ").trim();\n  }\n  function shownTime(iso) {\n    const d = new Date(iso);\n    if (Number.isNaN(d.getTime())) return "";\n    const p = (n) => String(n).padStart(2, "0");\n    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;\n  }\n  function countLabel(n) {\n    return n > 9 ? "9+" : String(n);\n  }\n  function threadTitle(thread, max = 40, locale = "ko") {\n    const first = plainLine(thread.title);\n    if (first === "") return panelText(locale).untitled;\n    return first.length > max ? `${first.slice(0, max)}\\u2026` : first;\n  }\n  var byId = (list, id) => new Map(list.map((item) => [id(item), item]));\n  function addThreadPage(view, projectId, page) {\n    return {\n      ...view,\n      projects: view.projects.map((project) => {\n        if (project.project_id !== projectId) return project;\n        const known = new Set(project.threads.map((t) => t.thread_id));\n        return {\n          ...project,\n          threads: [...project.threads, ...page.threads.filter((t) => !known.has(t.thread_id))],\n          next_cursor: page.next_cursor\n        };\n      })\n    };\n  }\n  function refreshView(prev, next) {\n    if (!prev) return next;\n    const before = byId(prev.projects, (p) => p.project_id);\n    return {\n      ...next,\n      projects: next.projects.map((project) => {\n        const old = before.get(project.project_id);\n        if (!old) return project;\n        const fresh = new Set(project.threads.map((t) => t.thread_id));\n        const kept = old.threads.filter((t) => !fresh.has(t.thread_id));\n        if (kept.length === 0) return project;\n        return { ...project, threads: [...project.threads, ...kept], next_cursor: old.next_cursor };\n      })\n    };\n  }\n  function addMessagePage(prev, page, kind, messageCount) {\n    const merged = byId([...prev?.list ?? [], ...page.messages], (m) => m.message_id);\n    const list = [...merged.values()].sort((a, b) => a.saved_at.localeCompare(b.saved_at) || a.message_id.localeCompare(b.message_id));\n    const older = kind === "older" || !prev ? page.older_cursor : prev.older;\n    return { list, older, seenCount: Math.max(messageCount, prev?.seenCount ?? 0) };\n  }\n  function threadsToRead(input) {\n    const wanted = [];\n    for (const id of input.open) {\n      if (input.messageLoads[id]?.loading) continue;\n      const found = findThread(input.view, id);\n      if (!found) continue;\n      const have = input.messages[id];\n      if (!have || found.thread.message_count > have.seenCount) wanted.push(id);\n    }\n    return wanted;\n  }\n  var NAME_IN_PROMPT_MAX = 50;\n  function nameInPrompt(value) {\n    const line = value.replace(/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]/gu, " ").replace(/\\s+/g, " ").trim().replace(/[\u2018\u2019]/g, "\'");\n    const chars = [...line];\n    return chars.length > NAME_IN_PROMPT_MAX ? `${chars.slice(0, NAME_IN_PROMPT_MAX).join("")}\\u2026` : line;\n  }\n  function replyText(project, thread, locale = "ko") {\n    return panelText(locale).replyPrompt(nameInPrompt(project.name), nameInPrompt(project.identifier), nameInPrompt(thread.counterpart_name), nameInPrompt(thread.thread_id));\n  }\n  function markThreadSeen(view, threadId, left) {\n    return {\n      ...view,\n      unread_count: typeof left.unread_count === "number" ? left.unread_count : view.unread_count,\n      other_unread_count: typeof left.other_unread_count === "number" ? left.other_unread_count : view.other_unread_count,\n      projects: view.projects.map((p) => ({\n        ...p,\n        threads: p.threads.map((t) => t.thread_id === threadId ? { ...t, unread_count: 0 } : t)\n      }))\n    };\n  }\n  function panelProblemKey(code) {\n    return code === "environment_not_connected" || code === "environment_expired" ? "environment_logged_out" : code;\n  }\n  function isLoginCode(code) {\n    return ["no-environment", "environment_logged_out", "not-connected"].includes(panelProblemKey(code));\n  }\n  function findThread(view, threadId) {\n    for (const project of view?.projects ?? []) {\n      const thread = project.threads.find((t) => t.thread_id === threadId);\n      if (thread) return { project, thread };\n    }\n    return null;\n  }\n  var latest = (t) => t.last_activity_at;\n  function actionOf(input, project, thread) {\n    const text = panelText(input.locale);\n    if (thread.read_only) return { kind: "note", text: thread.read_only_reason === "you_left" ? text.youLeft : text.counterpartLeft };\n    if (!project.is_here) return { kind: "note", text: text.replyElsewhere };\n    const ask = input.asks[thread.thread_id];\n    if (ask === "choose") {\n      return { kind: "choose", question: text.choose, thereLabel: text.there, hereLabel: text.hereSession, cancelLabel: text.cancel };\n    }\n    if (ask === "moving") return { kind: "wait", text: text.moving };\n    if (ask === "blocked" || ask === "lost") {\n      return { kind: "retry", text: ask === "blocked" ? text.blocked : text.lost, hereLabel: text.hereSessionReply, cancelLabel: text.cancel };\n    }\n    return { kind: "reply", label: text.reply };\n  }\n  function moreOf(load, label, locale) {\n    return {\n      label: load?.loading ? panelText(locale).loadingMore : label,\n      loading: Boolean(load?.loading),\n      problem: load?.problem ? panelText(locale).loadFailed : null\n    };\n  }\n  function cardOf(input, project, thread) {\n    const text = panelText(input.locale);\n    const unread = thread.unread_count > 0;\n    const sub = [\n      thread.counterpart_name,\n      thread.message_count > 0 ? text.messageCount(thread.message_count) : null,\n      thread.made_by_me ? text.madeByMe : null,\n      input.bound[thread.thread_id] === "here" ? text.talkedHere : null\n    ].filter((part) => Boolean(part)).join(" \\xB7 ");\n    const open = input.open.includes(thread.thread_id);\n    const have = open ? input.messages[thread.thread_id] : void 0;\n    const load = input.messageLoads[thread.thread_id];\n    let status = null;\n    if (open && !have) status = load?.problem ? text.loadFailed : text.loadingMore;\n    let lastDay = "";\n    return {\n      id: thread.thread_id,\n      unread,\n      title: threadTitle(thread, 40, input.locale),\n      initial: initialOf(thread.counterpart_name),\n      hue: hueOf(thread.counterpart_name),\n      sub,\n      when: dateTimeLabel(thread.last_activity_at),\n      badge: unread ? countLabel(thread.unread_count) : null,\n      open,\n      older: have && have.older ? moreOf(load, text.olderMessages, input.locale) : null,\n      status,\n      messages: have ? have.list.map((m) => {\n        const day = dayLabel(m.saved_at);\n        const dayBreak = day !== lastDay ? day : null;\n        lastDay = day;\n        return {\n          id: m.message_id,\n          mine: m.from_me,\n          who: m.from_me ? text.me : m.sender_name,\n          time: clockLabel(m.saved_at),\n          body: m.body,\n          erased: m.erased === true,\n          dayBreak\n        };\n      }) : [],\n      action: actionOf(input, project, thread)\n    };\n  }\n  function projectOpen(input, project) {\n    return project.is_here !== (input.projectToggles ?? []).includes(project.project_id);\n  }\n  function visibleUnreadThreads(input) {\n    if (!input.shown || input.tab !== "qa" || !input.view) return [];\n    return input.view.projects.filter((project) => projectOpen(input, project)).flatMap((project) => project.threads.filter((t) => t.unread_count > 0 && input.open.includes(t.thread_id))).map((t) => ({ thread_id: t.thread_id, unread_count: t.unread_count }));\n  }\n  function buildPanel(input) {\n    const text = panelText(input.locale);\n    const view = input.view;\n    const down = input.live === "down";\n    const count = view ? view.unread_count : null;\n    const header = {\n      title: text.title,\n      count,\n      countLabel: count === null ? "" : countLabel(count),\n      checkedLabel: input.loading ? text.loading : [input.live === "live" ? text.live : input.live === "down" ? text.down : input.live === "off" ? text.off : null, input.checkedAt ? `${text.checked} ${dateTimeLabel(input.checkedAt)}` : null].filter((part) => Boolean(part)).join(" \\xB7 "),\n      refreshLabel: text.refresh,\n      refreshStrong: down,\n      state: input.loading || input.live === "starting" ? "wait" : down || input.problem ? "down" : input.live === "off" ? "off" : "live"\n    };\n    const notices = [];\n    const noAccess = input.folderKnown && view?.here.state === "not_project_member";\n    const notLinked = input.folderKnown && !!view && !noAccess && view.here.state !== "linked";\n    if (noAccess || notLinked) {\n      header.checkedLabel = noAccess ? text.noAccessLabel : text.notLinkedLabel;\n      if (!input.problem) header.state = "off";\n    }\n    const reason = down ? input.liveReason : null;\n    if (down && input.liveNote) notices.push({ tone: "warning", text: input.liveNote });\n    else if (reason && !QUIET_REASONS.includes(reason) && !FOLDER_REASONS.includes(reason)) notices.push({ tone: "warning", text: reasonText(reason, input.locale) });\n    if (input.live === "starting") notices.push({ tone: "muted", text: text.liveStarting });\n    if (input.problem) notices.push({ tone: "warning", text: input.problem });\n    if (view && !input.folderKnown) notices.push({ tone: "muted", text: text.folderUnknown, talkOnly: true });\n    else if (noAccess) notices.push({ tone: "muted", text: text.noAccess, talkOnly: true });\n    else if (notLinked) notices.push({ tone: "muted", text: text.notLinked, talkOnly: true });\n    if (!view) return { header, notices, connect: null, ask: null, summary: null, tabs: null, empty: null, sections: [] };\n    const threadUnread = Math.max(0, view.unread_count - view.other_unread_count);\n    const filter = input.filter ?? "all";\n    const summary = {\n      newMessages: { label: text.newMessages, value: threadUnread, valueLabel: String(threadUnread) },\n      others: { label: text.others, value: view.other_unread_count, valueLabel: String(view.other_unread_count), linkLabel: text.openInbox }\n    };\n    const tabs = { active: filter, allLabel: text.all, unreadLabel: `${text.unreadOnly} ${countLabel(threadUnread)}` };\n    const newest = (p) => p.threads.reduce((max, t) => latest(t) > max ? latest(t) : max, "");\n    const projects = [...view.projects].sort((a, b) => Number(b.is_here) - Number(a.is_here) || newest(b).localeCompare(newest(a)));\n    const sections = projects.map((project) => {\n      const unread = project.threads.reduce((n, t) => n + t.unread_count, 0);\n      const shown = filter === "unread" ? project.threads.filter((t) => t.unread_count > 0 || input.open.includes(t.thread_id)) : project.threads;\n      return {\n        id: project.project_id,\n        title: `${project.name} #${project.identifier}`,\n        name: project.name,\n        identifier: `#${project.identifier}`,\n        hereLabel: project.is_here ? text.here : null,\n        badge: project.is_here ? { kind: "here", text: text.here } : { kind: "readOnly", text: project.left ? text.leftProject : text.readOnly },\n        unread: unread > 0 ? `${text.unreadOnly} ${countLabel(unread)}` : null,\n        open: projectOpen(input, project),\n        empty: project.threads.length === 0 ? text.noThreads : shown.length === 0 ? text.noUnread : null,\n        cards: [...shown].sort((a, b) => latest(b).localeCompare(latest(a))).map((thread) => cardOf(input, project, thread)),\n        // \u300C\uC548 \uC77D\uC74C\u300D\uC73C\uB85C \uAC70\uB97C \uB54C\uB3C4 \uB454\uB2E4: \uC544\uC9C1 \uC77D\uC9C0 \uC54A\uC740 \uCABD\uC5D0 \uC548 \uC77D\uC740 \uC4F0\uB808\uB4DC\uAC00 \uC788\uC744 \uC218 \uC788\uB2E4.\n        more: project.next_cursor ? moreOf(input.threadLoads[project.project_id], text.moreThreads, input.locale) : null\n      };\n    });\n    const linked = input.folderKnown && view.here.state === "linked";\n    const noTalkHere = linked && !projects.some((p) => p.is_here && (p.threads.length > 0 || p.next_cursor));\n    return {\n      header,\n      notices,\n      connect: input.folderKnown && view.here.state !== "linked" ? text.connect : null,\n      ask: noTalkHere ? text.ask : null,\n      summary,\n      tabs,\n      empty: projects.length === 0 ? linked ? text.noProjectsHere : text.noProjects : null,\n      sections\n    };\n  }\n  var INBOX_KO = {\n    qaTab: "\\uB300\\uD654",\n    tab: "\\uC54C\\uB9BC",\n    invitations: "\\uBC1B\\uC740 \\uCD08\\uB300",\n    all: "\\uC804\\uCCB4",\n    unreadOnly: "\\uC548 \\uC77D\\uC74C",\n    markAll: "\\uBAA8\\uB450 \\uC77D\\uC74C",\n    markOne: "\\uC77D\\uC74C\\uC73C\\uB85C \\uD45C\\uC2DC",\n    goWeb: "\\u2197",\n    openWeb: "\\uC6F9\\uC5D0\\uC11C \\uC5F4\\uAE30",\n    more: "\\uB354 \\uBCF4\\uAE30",\n    empty: "\\uC54C\\uB9BC\\uC774 \\uC5C6\\uC2B5\\uB2C8\\uB2E4",\n    noUnread: "\\uC77D\\uC9C0 \\uC54A\\uC740 \\uC54C\\uB9BC\\uC774 \\uC5C6\\uC2B5\\uB2C8\\uB2E4",\n    loading: "\\uC54C\\uB9BC\\uC744 \\uBD88\\uB7EC\\uC624\\uB294 \\uC911\\uC774\\uC5D0\\uC694.",\n    failed: "\\uC54C\\uB9BC\\uC744 \\uBD88\\uB7EC\\uC624\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694. \\uC0C8\\uB85C\\uACE0\\uCE68(\\u21BB)\\uD574 \\uC8FC\\uC138\\uC694.",\n    openFailed: "\\uB0B4\\uC6A9\\uC744 \\uBD88\\uB7EC\\uC624\\uC9C0 \\uBABB\\uD588\\uC5B4\\uC694. \\uC811\\uC5C8\\uB2E4\\uAC00 \\uB2E4\\uC2DC \\uD3BC\\uCCD0 \\uC8FC\\uC138\\uC694.",\n    unavailable: "\\uC9C0\\uAE08\\uC740 \\uD655\\uC778\\uD560 \\uC218 \\uC5C6\\uB294 \\uB0B4\\uC6A9\\uC785\\uB2C8\\uB2E4",\n    here: "\\uD604\\uC7AC \\uC791\\uC5C5 \\uD3F4\\uB354",\n    elsewhere: "\\uB2E4\\uB978 \\uC791\\uC5C5 \\uD3F4\\uB354(\\uC77D\\uAE30 \\uC804\\uC6A9)",\n    decision: "\\uACB0\\uC815 \\uC0AC\\uD56D",\n    rationale: "\\uADFC\\uAC70",\n    scope: "\\uC801\\uC6A9 \\uBC94\\uC704",\n    standard: "\\uC9C0\\uAE08 \\uC801\\uC6A9\\uD560 \\uAE30\\uC900",\n    pending: "\\uD655\\uC815 \\uB300\\uAE30 \\uC911\\uC778 \\uBCC0\\uACBD \\uC788\\uC74C",\n    linked: "\\uC5F0\\uACB0\\uB41C \\uB514\\uC2DC\\uC804\\uCE74\\uB4DC",\n    comments: "\\uB313\\uAE00",\n    /** \uD0C8\uD1F4\uD55C \uC0AC\uB78C\uC774 \uC4F4 \uB313\uAE00\uC740 \uC774\uB984\uC774 \uBE44\uC5B4 \uC628\uB2E4. \uC6F9\uACFC \uAC19\uC740 \uB9D0\uB85C \uBCF4\uC778\uB2E4. */\n    leftMember: "\\uB098\\uAC04 \\uBA64\\uBC84",\n    deletedComment: "\\uC0AD\\uC81C\\uB41C \\uB313\\uAE00\\uC785\\uB2C8\\uB2E4",\n    resume: "AI\\uC640 \\uC774\\uC5B4\\uC11C",\n    resumeElsewhere: "\\uC774 \\uD504\\uB85C\\uC81D\\uD2B8 \\uD3F4\\uB354\\uC5D0\\uC11C \\uC5F4\\uBA74 \\uC4F8 \\uC218 \\uC788\\uC5B4\\uC694",\n    status: { draft: "\\uCD08\\uC548", determined: "\\uD655\\uC815", discard: "\\uD3D0\\uAE30", deprecated: "\\uC0AC\\uC6A9 \\uC548 \\uD568" },\n    commentCount: (count) => `\\uB313\\uAE00 ${count}`,\n    approvalGroup: (name) => `\\uC2B9\\uC778 \\uADF8\\uB8F9 ${name}`,\n    participantGroups: (names) => `\\uCC38\\uC5EC \\uADF8\\uB8F9 ${names}`,\n    published: (publisher, when) => `\\uBC1C\\uD589 ${publisher} \\xB7 ${when}`,\n    previousCard: (card) => `\\uC9C1\\uC804 ${card}`,\n    pendingCard: (card) => `\\uC9C4\\uD589 \\uC911\\uC778 \\uCD08\\uC548 ${card}`,\n    /** \uC54C\uB9BC\uC774 \uAC00\uB9AC\uD0A4\uB294 \uAC83: \u300C\uB514\uC2DC\uC804\uCE74\uB4DC #002\u300D \xB7 \u300C\uADF8\uB8F9\u300D. */\n    cardTarget: (number) => `\\uB514\\uC2DC\\uC804\\uCE74\\uB4DC ${number}`,\n    groupTarget: "\\uADF8\\uB8F9",\n    /** \uB0B4\uBCF4\uB0B4\uC9C4 \uD504\uB85C\uC81D\uD2B8\uC758 \uC54C\uB9BC: \uC11C\uBC84 \uBB38\uC7A5 \uC55E\uC5D0 \uD504\uB85C\uC81D\uD2B8 \uC774\uB984\uC744 \uBD99\uC778\uB2E4. */\n    removedBody: (project, body) => `\\u2018${project}\\u2019 ${body}`,\n    /** \u300CAI\uC640 \uC774\uC5B4\uC11C\u300D\uAC00 \uC785\uB825\uCE78\uC5D0 \uCC44\uC6B0\uB294 \uBB38\uC7A5. \uC0AC\uC6A9\uC790\uAC00 \uC790\uAE30 \uAC1C\uC778 AI\uC5D0\uAC8C \uBCF4\uB0B4\uB294 \uB9D0\uC774\uB77C \uC0AC\uC6A9\uC790\uC758 \uC5B8\uC5B4\uB85C \uC4F4\uB2E4. */\n    resumePrompt: (project, number, title) => `\\u2018${project}\\u2019 \\uD504\\uB85C\\uC81D\\uD2B8\\uC758 \\uB514\\uC2DC\\uC804\\uCE74\\uB4DC ${number} \\u300C${title}\\u300D\\uC744 \\uC77D\\uACE0 \\uAC19\\uC774 \\uC774\\uC5B4\\uC11C \\uC815\\uB9AC\\uD574 \\uC918.`\n  };\n  var INBOX_EN = {\n    qaTab: "Conversations",\n    tab: "Notifications",\n    invitations: "Invitations",\n    all: "All",\n    unreadOnly: "Unread",\n    markAll: "Mark all read",\n    markOne: "Mark as read",\n    goWeb: "\\u2197",\n    openWeb: "Open on the web",\n    more: "Show more",\n    empty: "No notifications",\n    noUnread: "No unread notifications",\n    loading: "Loading notifications.",\n    failed: "Couldn\'t load notifications. Refresh (\\u21BB) to try again.",\n    openFailed: "Couldn\'t load the content. Collapse it and expand it again.",\n    unavailable: "This content isn\'t available right now",\n    here: "Current work folder",\n    elsewhere: "Other work folders (read-only)",\n    decision: "Decision",\n    rationale: "Rationale",\n    scope: "Scope",\n    standard: "Current standard",\n    pending: "A change is pending approval",\n    linked: "Linked cards",\n    comments: "Comments",\n    leftMember: "Former member",\n    deletedComment: "This comment was deleted",\n    resume: "Continue with AI",\n    resumeElsewhere: "Available when you open this in the project\'s folder",\n    status: { draft: "Draft", determined: "Determined", discard: "Discard", deprecated: "Deprecated" },\n    commentCount: (count) => `Comments ${count}`,\n    approvalGroup: (name) => `Approving Group: ${name}`,\n    participantGroups: (names) => `Participating Groups: ${names}`,\n    published: (publisher, when) => `Publisher: ${publisher} \\xB7 ${when}`,\n    previousCard: (card) => `Previous ${card}`,\n    pendingCard: (card) => `Draft in progress ${card}`,\n    cardTarget: (number) => `Decision Card ${number}`,\n    groupTarget: "Group",\n    removedBody: (project, body) => `\\u2018${project}\\u2019: ${body}`,\n    resumePrompt: (project, number, title) => `Read Decision Card ${number} \\u201C${title}\\u201D in the project \\u2018${project}\\u2019 and help me continue working on it.`\n  };\n  var INBOX_TEXTS = { ko: INBOX_KO, en: INBOX_EN };\n  function inboxText(locale = "ko") {\n    return INBOX_TEXTS[locale];\n  }\n  var TONES = {\n    "decision.determined": "determined",\n    "decision.commented": "comment",\n    "decision.published": "published",\n    "decision.discarded": "discarded"\n  };\n  function noticeTime(iso) {\n    return dateTimeLabel(iso).slice(5);\n  }\n  var cardNumber = (n) => `#${String(n).padStart(3, "0")}`;\n  function tabLabel(name, unread) {\n    return unread && unread > 0 ? `${name} ${countLabel(unread)}` : name;\n  }\n  function inboxDetail(state, item, project, locale) {\n    const text = inboxText(locale);\n    const base = { note: null, heading: null, status: null, statusNote: null, meta: [], lines: [], links: [], commentsLabel: null, comments: [], commentsFirst: false, resume: null, resumeNote: null };\n    if (state === void 0 || state === "loading") return base;\n    if (state === "failed") return { ...base, note: text.openFailed };\n    if (state.type === "removed") return { ...base, note: state.message ?? text.unavailable };\n    if (state.type === "unavailable" || state.type === "project-gone") return { ...base, note: text.unavailable };\n    if (state.type === "members") return base;\n    if (item.kind === "project.invited") return base;\n    const card = state.card;\n    if (!card) return base;\n    const statusNote = [card.is_standard ? text.standard : null, card.pending_change ? text.pending : null].filter(Boolean).join(" \\xB7 ");\n    const groups = [\n      card.approval_group_name ? text.approvalGroup(card.approval_group_name) : null,\n      card.participant_group_names.length > 0 ? text.participantGroups(card.participant_group_names.join(", ")) : null\n    ].filter(Boolean);\n    const link = (label, to) => to ? [label(`${cardNumber(to.number)} ${to.title}`)] : [];\n    return {\n      ...base,\n      heading: `${cardNumber(card.number)} ${card.title}`,\n      status: text.status[card.status] ?? card.status,\n      statusNote: statusNote || null,\n      meta: [text.published(card.publisher_name ?? "-", noticeTime(card.published_at)), groups.join(" \\xB7 ")].filter(Boolean),\n      lines: [\n        { label: text.decision, text: card.decision ?? "" },\n        { label: text.rationale, text: card.rationale ?? "" },\n        { label: text.scope, text: card.scope ?? "" }\n      ].filter((line) => line.text),\n      links: [...link(text.previousCard, card.previous), ...link(text.pendingCard, card.pending_change)],\n      commentsLabel: card.comments.length > 0 ? text.commentCount(card.comments.length) : null,\n      comments: card.comments.map((c) => {\n        const deleted = c.deleted || c.body === null;\n        return { id: c.comment_id, line: deleted ? text.deletedComment : `${c.author_name?.trim() ? c.author_name : text.leftMember}: ${c.body}`, deleted };\n      }),\n      commentsFirst: item.kind === "decision.commented",\n      resume: project.here ? text.resumePrompt(project.name, cardNumber(card.number), card.title) : null,\n      resumeNote: project.here ? null : text.resumeElsewhere\n    };\n  }\n  function buildInbox(input) {\n    const text = inboxText(input.locale);\n    const view = input.stale ? null : input.view;\n    const filterOf = (count) => ({\n      active: input.filter,\n      allLabel: text.all,\n      unreadLabel: tabLabel(text.unreadOnly, count)\n    });\n    if (!view) return { notice: input.problem ?? (input.loading ? text.loading : null), empty: null, filter: filterOf(0), unreadIds: [], sections: [] };\n    const newestOf = (p) => p.items.reduce((max, i) => i.created_at > max ? i.created_at : max, "");\n    const projects = [...view.projects].sort(\n      (a, b) => Number(b.project_id === input.hereProjectId) - Number(a.project_id === input.hereProjectId) || newestOf(b).localeCompare(newestOf(a))\n    );\n    const flat = { identifier: "", invitation: true, unread_more: [], next_cursor: null };\n    const groups = [\n      { ...flat, id: "removals", name: "", unread_ids: view.removals?.unread_ids ?? [], items: view.removals?.items ?? [] },\n      { id: "invitations", name: text.invitations, identifier: "", invitation: true, unread_ids: view.invitations.unread_ids, items: view.invitations.items, unread_more: [], next_cursor: null },\n      ...projects.map((p) => ({ id: p.project_id, name: p.name, identifier: `#${p.identifier}`, invitation: false, unread_ids: p.unread_ids, items: p.items, unread_more: p.unread_more ?? [], next_cursor: p.next_cursor }))\n    ].filter((g) => g.items.length > 0 || g.unread_ids.length > 0);\n    const unreadIds = groups.flatMap((g) => g.unread_ids);\n    const sections = groups.map((g) => {\n      const here = !g.invitation && g.id === input.hereProjectId;\n      const shown = input.filter === "unread" ? withHidden(g.items, g.unread_more).filter((i) => !i.read || input.open.includes(i.notice_id)) : g.items;\n      const byDefault = here || g.unread_ids.length > 0;\n      return {\n        id: g.id,\n        name: g.name,\n        identifier: g.identifier,\n        badge: g.invitation ? null : here ? text.here : text.elsewhere,\n        here,\n        unread: !g.invitation && g.unread_ids.length > 0 ? countLabel(g.unread_ids.length) : null,\n        foldable: !g.invitation,\n        headless: g.id === "removals",\n        open: g.invitation || (input.openState[g.id] ?? byDefault),\n        empty: shown.length === 0 ? text.noUnread : null,\n        cards: shown.map((item) => {\n          const open = input.open.includes(item.notice_id);\n          const state = input.details[item.notice_id];\n          const subject = item.subject;\n          const unavailable = typeof state === "object" && ["unavailable", "removed", "project-gone"].includes(state.type);\n          return {\n            id: item.notice_id,\n            unread: !item.read,\n            tone: TONES[item.kind] ?? "other",\n            kind: item.kind_label,\n            badge: item.badge ? `${item.badge.label} | ${item.badge.group_name}` : null,\n            target: subject.type === "card" ? text.cardTarget(cardNumber(subject.number)) : subject.type === "group" && item.kind === "project.group-deleted" ? text.groupTarget : "",\n            title: subject.type === "card" ? subject.title : subject.name,\n            // \uB0B4\uBCF4\uB0B4\uC9C4 \uD504\uB85C\uC81D\uD2B8\uB294 \uBB38\uC7A5\uC5D0 \uD504\uB85C\uC81D\uD2B8 \uC774\uB984\uC744 \uB123\uB294\uB2E4. \uC11C\uBC84 \uBB38\uC7A5\uC740 \uC6F9 \uC54C\uB9BC\uD568\uACFC \uAC19\uC544 \uC774\uB984\uC774 \uC5C6\uB2E4.\n            body: `${item.kind === "project.member-removed" && item.subject.type === "project" ? text.removedBody(item.subject.name, item.body) : item.body} \\xB7 ${noticeTime(item.created_at)}`,\n            canOpenWeb: item.kind !== "project.group-deleted" && item.kind !== "project.member-removed" && !unavailable,\n            open,\n            detail: open ? inboxDetail(state, item, { name: g.name, here }, input.locale) : null\n          };\n        }),\n        more: g.next_cursor && input.filter === "all" ? moreOf(input.moreLoads[g.id], text.more, input.locale) : null\n      };\n    });\n    const unreadView = input.filter === "unread";\n    const shownSections = unreadView ? sections.filter((s) => s.cards.length > 0) : sections;\n    const markable = input.markable ? new Set(input.markable) : null;\n    return {\n      notice: input.problem,\n      empty: unreadView ? shownSections.length === 0 ? text.noUnread : null : groups.length === 0 ? text.empty : null,\n      filter: filterOf(unreadIds.length),\n      unreadIds: markable ? unreadIds.filter((id) => markable.has(id)) : unreadIds,\n      sections: shownSections\n    };\n  }\n  function withHidden(items, hidden = []) {\n    const seen = new Set(items.map((i) => i.notice_id));\n    return [...items, ...hidden.filter((i) => !seen.has(i.notice_id))].sort((a, b) => b.created_at.localeCompare(a.created_at));\n  }\n  function keepInboxPages(prev, next) {\n    if (!prev || isOtherViewer(prev, next)) return next;\n    return {\n      ...next,\n      projects: next.projects.map((p) => {\n        const old = prev.projects.find((o) => o.project_id === p.project_id);\n        if (!old || old.items.length <= p.items.length) return p;\n        const fresh = new Set(p.items.map((i) => i.notice_id));\n        if (!old.items.some((i) => fresh.has(i.notice_id))) return p;\n        const unread = new Set(p.unread_ids);\n        const kept = old.items.filter((i) => !fresh.has(i.notice_id)).map((i) => ({ ...i, read: !unread.has(i.notice_id) }));\n        return { ...p, items: [...p.items, ...kept], next_cursor: old.next_cursor };\n      })\n    };\n  }\n  function isOtherViewer(prev, next) {\n    return prev.viewer_id !== next.viewer_id;\n  }\n  function markInboxRead(view, ids) {\n    const done = new Set(ids);\n    const group = (g) => ({\n      ...g,\n      unread_ids: g.unread_ids.filter((id) => !done.has(id)),\n      items: g.items.map((i) => done.has(i.notice_id) ? { ...i, read: true } : i),\n      ..."unread_more" in g ? { unread_more: g.unread_more.map((i) => done.has(i.notice_id) ? { ...i, read: true } : i) } : {}\n    });\n    return {\n      ...view,\n      ...view.removals ? { removals: group(view.removals) } : {},\n      invitations: group(view.invitations),\n      projects: view.projects.map(group)\n    };\n  }\n  function addInboxPage(view, projectId, page, asked) {\n    return {\n      ...view,\n      projects: view.projects.map((p) => {\n        if (p.project_id !== projectId || p.next_cursor !== asked) return p;\n        const seen = new Set(p.items.map((i) => i.notice_id));\n        return { ...p, items: [...p.items, ...page.items.filter((i) => !seen.has(i.notice_id))], next_cursor: page.next_cursor };\n      })\n    };\n  }\n  function noticeProjectId(view, noticeId) {\n    if (!view) return void 0;\n    const groups = [view.removals, view.invitations, ...view.projects];\n    for (const g of groups) {\n      if (!g) continue;\n      const items = "unread_more" in g ? [...g.items, ...g.unread_more ?? []] : g.items;\n      const found = items.find((i) => i.notice_id === noticeId);\n      if (found) return found.project_id;\n    }\n    return void 0;\n  }\n  return __toCommonJS(panel_view_exports);\n})();\n</script>\n<script type="module">\nconst V = window.HeyhedPanelView;\nconst $ = (id) => document.getElementById(id);\nconst waiting = new Map();\nlet sequence = 0;\nconst send = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");\nconst request = (method, params, ms = 15000) =>\n  new Promise((resolve, reject) => {\n    const id = ++sequence;\n    waiting.set(id, { resolve, reject });\n    send({ id, method, params });\n    setTimeout(() => {\n      if (waiting.delete(id)) reject(new Error(`${method}: \uC751\uB2F5 \uC5C6\uC74C`));\n    }, ms);\n  });\nconst parse = (result) => {\n  if (result?.structuredContent) return result.structuredContent;\n  try {\n    return JSON.parse(result?.content?.find((block) => block.type === "text")?.text ?? "null");\n  } catch {\n    return null;\n  }\n};\nconst call = async (name, args = {}, ms) => parse(await request("tools/call", { name, arguments: args }, ms));\nconst el = (tag, props = {}, ...children) => {\n  const node = Object.assign(document.createElement(tag), props);\n  for (const child of children) if (child !== null && child !== undefined && child !== false) node.append(child);\n  return node;\n};\n\n// \u2500\u2500 \uD654\uBA74 \uAE00\uC758 \uC5B8\uC5B4 \u2500\u2500\n// \uC0AC\uC6A9\uC790\uAC00 \uACC4\uC815\uC5D0 \uACE0\uB978 \uC5B8\uC5B4(\uC11C\uBC84\uC758 \uC751\uB2F5 `viewer_locale`, \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC774 \uB0A8\uACA8 \uB454 \uAC12)\uAC00 \uC788\uC73C\uBA74 \uADF8 \uC5B8\uC5B4, \uC5C6\uC73C\uBA74 \uAE30\uAE30\uC758 \uC5B8\uC5B4\uB2E4.\n// \uAE30\uAE30\uC758 \uC5B8\uC5B4\uB294 \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC774 \uC6B4\uC601\uCCB4\uC81C\uC5D0 \uBB3C\uC740 \uAC12\uC774\uACE0, \uADF8 \uAC12\uC744 \uBC1B\uAE30 \uC804\uC774\uB098 \uC77D\uC9C0 \uBABB\uD55C \uB54C\uB9CC \uC774 \uD654\uBA74\uC758 \uC5B8\uC5B4\uB97C \uBCF8\uB2E4.\n// \uD654\uBA74\uC758 \uAE00\uC740 \uB450 \uC5B8\uC5B4 \uBAA8\uB450 panel-view\uC5D0 \uC788\uB2E4. \uC11C\uBC84\uAC00 \uB9CC\uB4E4\uC5B4 \uC8FC\uB294 \uAE00\uC740 \uC11C\uBC84\uAC00 \uAC19\uC740 \uAE30\uC900\uC73C\uB85C \uB9CC\uB4E0\uB2E4(\uAE30\uAE30\uC758 \uC5B8\uC5B4\uB97C `locale`\uB85C \uBCF4\uB0B8\uB2E4).\nlet accountLocale = null;\nlet deviceTag = null;\nconst deviceValue = () => V.deviceLocale(deviceTag) ?? V.deviceLocale(navigator.language);\nconst noteAccount = (answer) => {\n  if (answer && typeof answer === "object" && "viewer_locale" in answer) accountLocale = V.toPanelLocale(answer.viewer_locale);\n};\nconst locale = () => V.pickLocale(accountLocale, deviceValue());\nconst T = () => V.panelText(locale());\nconst I = () => V.inboxText(locale());\n/** \uC11C\uBC84\uC5D0 \uD568\uAED8 \uBCF4\uB0B4\uB294 \uAE30\uAE30\uC758 \uC5B8\uC5B4. */\nconst device = () => {\n  const value = deviceValue();\n  return value ? { locale: value } : {};\n};\n/** \uBABB \uC77D\uC5C8\uB2E4\uB294 \uD45C\uC2DC\uB4E4. \uBB38\uC7A5\uC740 \uADF8\uB9B4 \uB54C \uADF8 \uC5B8\uC5B4\uB85C \uB9CC\uB4E0\uB2E4. */\nconst LOAD_FAILED = "failed";\nconst INBOX_FAILED = "inbox-failed";\n/** \uBC1B\uC9C0 \uBABB\uD55C \uAE4C\uB2ED\uC758 \uAC12\uC744 \uADF8 \uC5B8\uC5B4\uC758 \uBB38\uC7A5\uC73C\uB85C. */\nconst problemLine = (key) => (key === null || key === undefined ? null : key === INBOX_FAILED ? I().failed : V.problemText(key, locale()));\n\n// \u2500\u2500 \uC0C1\uD0DC(\uC774 \uD654\uBA74\uC758 \uBA54\uBAA8\uB9AC\uC5D0\uB9CC) \u2500\u2500\nlet web = "";\n/** \uD30C\uC77C\uC5D0\uC11C \uC77D\uC740 \uC218\uC2E0 \uC0C1\uD0DC. `reason`\uC740 \uB04A\uAE34 \uAE4C\uB2ED\uC758 \uAC12, `replaced`\uB294 \uD50C\uB7EC\uADF8\uC778\uC774 \uC0C8 \uD310\uC73C\uB85C \uBC14\uB00C\uC5B4 \uC571\uC744 \uB2E4\uC2DC \uCF1C\uC57C \uD558\uB294 \uB54C\uB2E4. */\nlet live = { linked: false, live: false, starting: false, reason: null, replaced: false };\nlet lastUnread = null;\nlet view = null;\nlet problem = null;\nlet checkedAt = null;\nlet loading = false;\nlet folderKnown = true;\n/** \uC4F0\uB808\uB4DC id \u2192 { self: true } \uB610\uB294 { session, status }: \uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uB300\uD654. */\nlet bound = {};\nconst open = new Set();\n/** \u300C\uC804\uCCB4\u300D \xB7 \u300C\uC548 \uC77D\uC74C\u300D \uAC70\uB974\uAE30. */\nlet filter = "all";\n/** \uB204\uB978 \uD504\uB85C\uC81D\uD2B8 id. \uD604\uC7AC \uC791\uC5C5 \uD3F4\uB354\uC758 \uD504\uB85C\uC81D\uD2B8\uB9CC \uD3BC\uCE5C \uAC83\uC774 \uCC98\uC74C\uC774\uACE0, \uB204\uB978 \uD504\uB85C\uC81D\uD2B8\uB294 \uBC18\uB300\uB85C \uC811\uACE0 \uD3BC\uCE5C\uB2E4(V.projectOpen). */\nlet projectToggles = [];\n/** \uC4F0\uB808\uB4DC id \u2192 \uB2F5\uC7A5\uD558\uAE30 \uB4A4\uC758 \uBB3C\uC74C: choose \xB7 blocked \xB7 moving */\nconst asks = {};\n/** \u300C\uB300\uD654\u300D \xB7 \u300C\uC54C\uB9BC\u300D \uD0ED. */\nlet tab = "qa";\n/** \uC54C\uB9BC \uD0ED\uC758 \uB0B4\uC6A9\uACFC \uC0C1\uD0DC(\uC774 \uD654\uBA74\uC758 \uBA54\uBAA8\uB9AC\uC5D0\uB9CC). */\nlet inbox = { view: null, problem: null, loading: false };\nlet noticeFilter = "all";\nconst noticeOpen = new Set();\nconst noticeDetails = {};\n/** \uD504\uB85C\uC81D\uD2B8 id \u2192 \uD3BC\uCE68. \uC548 \uC77D\uC740 \uC54C\uB9BC\uC774 \uC788\uB358 \uD504\uB85C\uC81D\uD2B8\uB294 \uB2E4 \uC77D\uC5B4\uB3C4 \uD3BC\uCE5C \uCC44\uB85C \uB454\uB2E4. */\nlet noticeSections = {};\nconst noticeLoads = {};\n/** \uC54C\uB9BC \uD0ED\uC744 \uC5F4\uAC70\uB098 \uC0C8\uB85C\uACE0\uCE68\uD55C \uB54C\uC758 \uC548 \uC77D\uC740 id. \u300C\uBAA8\uB450 \uC77D\uC74C\u300D\uC740 \uC774\uAC83\uB9CC \uBC14\uAFBC\uB2E4. */\nlet markable = null;\n/** \uC4F0\uB808\uB4DC id \u2192 \uB098\uB220 \uC77D\uC740 \uBA54\uC2DC\uC9C0. */\nlet messages = {};\nconst messageLoads = {};\nconst threadLoads = {};\n\nfunction setStatus(text, ms = 0) {\n  $("status").textContent = text;\n  if (ms) setTimeout(() => ($("status").textContent === text ? ($("status").textContent = "") : null), ms);\n}\n\nconst liveKind = () => (!live.linked ? "off" : live.live ? "live" : live.starting ? "starting" : "down");\n\n// \u2500\u2500 \uC218\uC2E0 \uC0C1\uD0DC \xB7 \uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC \uC218(\uD30C\uC77C) \u2500\u2500\nfunction onNotice(state) {\n  if (!state) return;\n  web = state.web || web;\n  live = { linked: Boolean(state.linked), live: Boolean(state.live), starting: Boolean(state.starting), reason: V.isDownReason(state.reason) ? state.reason : null, replaced: Boolean(state.replaced) };\n  // \uC11C\uBC84\uC5D0 \uBB3B\uAE30 \uC804\uC5D0\uB294 \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC774 \uB0A8\uACA8 \uB454 \uACC4\uC815\uC758 \uC5B8\uC5B4\uB97C \uC4F4\uB2E4.\n  if ("account" in state && view === null && inbox.view === null) accountLocale = V.toPanelLocale(state.account);\n  if ("device" in state) deviceTag = state.device;\n  if (state.live && typeof state.unread === "number") {\n    // \uD328\uB110\uC774 \uC5F4\uB9B0 \uB3D9\uC548 \uC54C\uB9BC \uC218\uAC00 \uBC14\uB00C\uBA74 \uC4F0\uB808\uB4DC\uB97C \uB2E4\uC2DC \uBB3B\uB294\uB2E4.\n    if (lastUnread !== null && state.unread !== lastUnread) {\n      void loadQa();\n      if (tab === "notice") void loadInbox(false);\n    }\n    lastUnread = state.unread;\n  }\n  // \uB04A\uAE34 \uB3D9\uC548\uC5D0\uB3C4 \uB9C8\uC9C0\uB9C9\uC73C\uB85C \uBC1B\uC740 \uC218(\uD328\uB110\uC744 \uC5F4\uAC70\uB098 \uC0C8\uB85C\uACE0\uCE68\uD560 \uB54C \uBC1B\uC740 \uAC83)\uB97C \uBCF4\uC778\uB2E4. \uB04A\uAE34 \uAC83\uC740 \uD328\uB110 \uC548\uC5D0\uC11C \uBCF4\uC778\uB2E4.\n  document.title = state.linked && state.unread > 0 ? `HEYHED (${state.label})` : "HEYHED";\n  render();\n}\n\n// \u2500\u2500 \uC9C8\uC758\uC751\uB2F5 \u2500\u2500\nasync function loadQa() {\n  if (loading) return;\n  loading = true;\n  render();\n  try {\n    const answer = await call("heyhed_qa_state", device(), 60000);\n    if (!answer) throw new Error("\uBE48 \uC751\uB2F5");\n    web = answer.web || web;\n    if (answer.problem) {\n      problem = answer.problem;\n      if (!answer.keep) {\n        dropInbox(answer.problem);\n        view = null;\n        messages = {};\n        checkedAt = null;\n      }\n    } else {\n      problem = null;\n      noteAccount(answer.view);\n      // \uC774 \uC218\uB294 \uB85C\uCEEC \uD504\uB85C\uADF8\uB7A8\uC774 \uD30C\uC77C\uC5D0\uB3C4 \uC37C\uB2E4. 2\uCD08\uB9C8\uB2E4 \uC77D\uC744 \uB54C \uC774 \uC218\uB85C \uC4F0\uB808\uB4DC\uB97C \uB2E4\uC2DC \uBB3B\uC9C0 \uC54A\uAC8C \uB9DE\uCDB0 \uB454\uB2E4.\n      if (typeof answer.view.unread_count === "number") lastUnread = answer.view.unread_count;\n      // \u300C\uB354 \uBCF4\uAE30\u300D\uB85C \uC77D\uC5B4 \uB454 \uC4F0\uB808\uB4DC\uB294 \uB0A8\uAE34\uB2E4.\n      view = V.refreshView(view, answer.view);\n      bound = { ...bound, ...(answer.bound ?? {}) };\n      folderKnown = answer.folderKnown !== false;\n      checkedAt = new Date().toISOString();\n      // \uD654\uBA74\uC5D0 \uBCF4\uC774\uB294 \uD3BC\uCCD0 \uB454 \uC4F0\uB808\uB4DC\uC5D0 \uC0C8 \uBA54\uC2DC\uC9C0\uAC00 \uC654\uC73C\uBA74 \uC77D\uC74C\uC73C\uB85C \uBC14\uAFB8\uACE0, \uBA54\uC2DC\uC9C0 \uC0C8 \uCABD\uC744 \uB2E4\uC2DC \uC77D\uB294\uB2E4.\n      void seeVisibleThreads();\n      readOpenThreads();\n    }\n  } catch {\n    problem = "unreachable";\n  } finally {\n    loading = false;\n    render();\n  }\n}\n\nfunction readOpenThreads() {\n  for (const id of V.threadsToRead({ view, open: [...open], messages, messageLoads })) void loadMessages(id, "newest");\n}\n\n/** \uD55C \uC4F0\uB808\uB4DC\uC758 \uBA54\uC2DC\uC9C0 \uD55C \uCABD. `newest`: \uAC00\uC7A5 \uC0C8 \uCABD, `older`: \u300C\uC774\uC804 \uBA54\uC2DC\uC9C0 \uB354 \uBCF4\uAE30\u300D. */\nasync function loadMessages(threadId, kind) {\n  if (messageLoads[threadId]?.loading) return;\n  const before = kind === "older" ? messages[threadId]?.older : undefined;\n  if (kind === "older" && !before) return;\n  messageLoads[threadId] = { loading: true, problem: null };\n  render();\n  try {\n    const answer = await call("heyhed_qa_messages", { thread_id: threadId, ...(before ? { before } : {}), ...device() }, 60000);\n    if (!answer || answer.failed) throw new Error("\uBABB \uC77D\uC74C");\n    const count = V.findThread(view, threadId)?.thread.message_count ?? answer.page.messages.length;\n    messages[threadId] = V.addMessagePage(messages[threadId], answer.page, kind, count);\n    messageLoads[threadId] = { loading: false, problem: null };\n  } catch {\n    messageLoads[threadId] = { loading: false, problem: LOAD_FAILED };\n  }\n  render();\n}\n\n/** \u300C\uC774\uC804 \uC4F0\uB808\uB4DC \uB354 \uBCF4\uAE30\u300D: \uADF8 \uD504\uB85C\uC81D\uD2B8\uC758 \uB2E4\uC74C \uC4F0\uB808\uB4DC \uCABD\uC744 \uC77D\uC5B4 \uB4A4\uC5D0 \uBD99\uC778\uB2E4. */\nasync function moreThreads(projectId) {\n  if (threadLoads[projectId]?.loading) return;\n  const cursor = view?.projects.find((p) => p.project_id === projectId)?.next_cursor;\n  if (!cursor) return;\n  threadLoads[projectId] = { loading: true, problem: null };\n  render();\n  try {\n    const answer = await call("heyhed_qa_threads", { project_id: projectId, cursor, ...device() }, 60000);\n    if (!answer || answer.failed) throw new Error("\uBABB \uC77D\uC74C");\n    view = V.addThreadPage(view, projectId, answer.page);\n    bound = { ...bound, ...(answer.bound ?? {}) };\n    threadLoads[projectId] = { loading: false, problem: null };\n  } catch {\n    threadLoads[projectId] = { loading: false, problem: LOAD_FAILED };\n  }\n  render();\n}\n\nasync function toggle(threadId) {\n  if (open.has(threadId)) open.delete(threadId);\n  else open.add(threadId);\n  render();\n  if (!open.has(threadId)) return;\n  readOpenThreads();\n  if (V.findThread(view, threadId)?.thread.unread_count > 0) await markSeen(threadId);\n}\n\n/** \uADF8 \uC4F0\uB808\uB4DC\uC758 \uC54C\uB9BC\uC744 \uC77D\uC74C\uC73C\uB85C \uBC14\uAFB8\uACE0 \uC810\uACFC \uBA38\uB9AC\uC758 \uC218\uB97C \uBC14\uB85C \uB9DE\uCD98\uB2E4. */\nconst seeing = new Map();\n/** \uD654\uBA74\uC5D0 \uBCF4\uC774\uB294 \uD3BC\uCCD0 \uB454 \uB300\uD654\uC758 \uC0C8 \uBA54\uC2DC\uC9C0\uB97C \uC77D\uC74C\uC73C\uB85C \uBC14\uAFBC\uB2E4. \u300C\uC54C\uB9BC\u300D \uD0ED\uC774\uAC70\uB098 \uD654\uBA74\uC774 \uC548 \uBCF4\uC774\uBA74 \uADF8\uB300\uB85C \uB454\uB2E4. */\nasync function seeVisibleThreads() {\n  const threads = V.visibleUnreadThreads({ shown: document.visibilityState === "visible", tab, view, open: [...open], projectToggles });\n  for (const thread of threads) {\n    if (seeing.get(thread.thread_id) === thread.unread_count) continue;\n    seeing.set(thread.thread_id, thread.unread_count);\n    await markSeen(thread.thread_id);\n    if (V.findThread(view, thread.thread_id)?.thread.unread_count === 0) seeing.delete(thread.thread_id);\n  }\n}\nasync function markSeen(threadId) {\n  try {\n    const left = await call("heyhed_qa_seen", { thread_id: threadId });\n    if (left && !left.failed && view) {\n      view = {\n        ...view,\n        other_unread_count: typeof left.other_unread_count === "number" ? left.other_unread_count : view.other_unread_count,\n        unread_count: typeof left.unread_count === "number" ? left.unread_count : view.unread_count,\n        projects: view.projects.map((p) => ({ ...p, threads: p.threads.map((t) => (t.thread_id === threadId ? { ...t, unread_count: 0 } : t)) })),\n      };\n      render();\n    }\n  } catch {\n    // \uC810\uC740 \uB2E4\uC74C\uC5D0 \uD3BC\uCE60 \uB54C \uB2E4\uC2DC \uC9C0\uC6B4\uB2E4.\n  }\n}\n\n// \u2500\u2500 \uC54C\uB9BC \u2500\u2500\n/** `asked`\uB294 \uC0AC\uB78C\uC774 \uD0ED\uC744 \uC5F4\uAC70\uB098 \uC0C8\uB85C\uACE0\uCE68\uD55C \uAC83. \uC2E0\uD638\uB85C \uB2E4\uC2DC \uBD88\uB7EC\uC62C \uB54C\uB294 false\uB2E4. */\n/** \uB85C\uADF8\uC544\uC6C3 \xB7 \uB2E4\uB978 \uACC4\uC815: \uC55E\uC0AC\uB78C\uC758 \uC54C\uB9BC\uACFC \uD3BC\uCE5C \uB0B4\uC6A9\uC744 \uB0A8\uAE30\uC9C0 \uC54A\uB294\uB2E4. */\nfunction dropInbox(problem) {\n  inboxEpoch += 1;\n  inboxAsked = false;\n  inbox = { view: null, problem, loading: false };\n  noticeOpen.clear();\n  for (const id of Object.keys(noticeDetails)) delete noticeDetails[id];\n  for (const id of Object.keys(noticeLoads)) delete noticeLoads[id];\n  noticeSections = {};\n  markable = null;\n}\n\n/** \uBE44\uC6B4 \uD69F\uC218\uC640 \uB9C8\uC9C0\uB9C9\uC73C\uB85C \uC2DC\uC791\uD55C \uBAA9\uB85D \uC77D\uAE30. \uADF8 \uC804\uC5D0 \uBCF4\uB0B8 \uC694\uCCAD\uC758 \uB2F5\uC774 \uB2A6\uAC8C \uC624\uBA74 \uBC84\uB9B0\uB2E4(\uC55E \uACC4\uC815\uC758 \uC54C\uB9BC\uC774 \uB2E4\uC2DC \uBCF4\uC774\uC9C0 \uC54A\uAC8C). */\nlet inboxEpoch = 0;\nlet inboxLoad = 0;\nlet inboxAsked = false;\n\n/** \uB85C\uADF8\uC778 \xB7 \uC5F0\uACB0\uC774 \uC5C6\uC5B4 \uC2E4\uD328\uD588\uC73C\uBA74 \uBAA9\uB85D\uC744 \uBE44\uC6B0\uACE0 \uD328\uB110\uC744 \uB2E4\uC2DC \uBB3B\uB294\uB2E4. \uADF8\uB7AC\uC73C\uBA74 true. */\nfunction lostLogin(got) {\n  if (!got?.failed || !got.login) return false;\n  dropInbox(got.problem ?? INBOX_FAILED);\n  render();\n  void loadQa();\n  return true;\n}\n\nasync function loadInbox(asked) {\n  const load = ++inboxLoad;\n  const epoch = inboxEpoch;\n  if (asked) inboxAsked = true;\n  inbox = asked ? { ...inbox, loading: true, stale: true, problem: null } : { ...inbox, loading: true };\n  render();\n  try {\n    const answer = await call("heyhed_notices", device(), 60000);\n    // \uADF8 \uC0AC\uC774 \uBE44\uC6E0\uAC70\uB098 \uB354 \uC0C8 \uC77D\uAE30\uAC00 \uC2DC\uC791\uB410\uC73C\uBA74 \uC774 \uB2F5\uC740 \uC4F0\uC9C0 \uC54A\uB294\uB2E4.\n    if (load !== inboxLoad || epoch !== inboxEpoch) return;\n    if (answer?.failed && answer.keep === false) {\n      dropInbox(answer.problem ?? INBOX_FAILED);\n      render();\n      return;\n    }\n    if (!answer || answer.failed) throw new Error("\uBABB \uC77D\uC74C");\n    noteAccount(answer);\n    if (inbox.view && V.isOtherViewer(inbox.view, answer)) dropInbox(null);\n    inbox = { view: V.keepInboxPages(inbox.view, answer), problem: null, loading: false };\n    const unread = [answer.removals, answer.invitations, ...answer.projects].flatMap((g) => g?.unread_ids ?? []);\n    if (inboxAsked || markable === null) markable = unread;\n    inboxAsked = false;\n    noticeSections = { ...Object.fromEntries(answer.projects.filter((p) => p.unread_ids.length > 0).map((p) => [p.project_id, true])), ...noticeSections };\n  } catch {\n    if (load !== inboxLoad || epoch !== inboxEpoch) return;\n    inbox = { ...inbox, problem: INBOX_FAILED, loading: false };\n  }\n  render();\n}\n\nfunction showTab(next) {\n  tab = next;\n  render();\n  if (next === "notice") void loadInbox(true);\n  else void seeVisibleThreads();\n}\n\n/** \uC77D\uC74C\uC73C\uB85C \uBC14\uAFBC \uB4A4 \uD654\uBA74\uC758 \uC218\uB97C \uB9DE\uCD98\uB2E4. */\nfunction noticesRead(ids, left) {\n  if (inbox.view) inbox = { ...inbox, view: V.markInboxRead(inbox.view, ids) };\n  if (view && typeof left === "number") {\n    const gone = Math.max(0, view.unread_count - left);\n    view = { ...view, unread_count: left, other_unread_count: Math.max(0, view.other_unread_count - gone) };\n    lastUnread = left;\n  }\n  render();\n}\n\nasync function openNotice(id) {\n  noticeDetails[id] ??= "loading";\n  render();\n  const epoch = inboxEpoch;\n  try {\n    const projectId = V.noticeProjectId(inbox.view, id);\n    const got = await call("heyhed_notice_open", { notice_id: id, ...(projectId ? { project_id: projectId } : {}), ...device() }, 60000);\n    if (epoch !== inboxEpoch || lostLogin(got)) return;\n    if (!got || got.failed) throw new Error("\uBABB \uC77D\uC74C");\n    noticeDetails[id] = { type: got.type, url: got.url, card: got.card, message: got.message };\n    noticesRead([id], got.unread_count);\n  } catch {\n    if (epoch !== inboxEpoch) return;\n    noticeDetails[id] = "failed";\n    render();\n  }\n  return noticeDetails[id];\n}\n\nfunction toggleNotice(id) {\n  if (noticeOpen.has(id)) {\n    noticeOpen.delete(id);\n    render();\n    return;\n  }\n  noticeOpen.add(id);\n  delete noticeDetails[id];\n  void openNotice(id);\n}\n\nasync function readNotices(ids) {\n  if (ids.length === 0) return;\n  const epoch = inboxEpoch;\n  try {\n    const got = await call("heyhed_notices_read", { notice_ids: ids.slice(0, 1000) }, 60000);\n    if (epoch !== inboxEpoch || lostLogin(got)) return;\n    if (!got || got.failed) throw new Error("\uBABB \uBC14\uAFC8");\n    noticesRead(ids.slice(0, 1000), got.unread_count);\n  } catch {\n    if (epoch !== inboxEpoch) return;\n    setStatus(I().failed, 6000);\n  }\n}\n\nasync function openNoticeWeb(id) {\n  const known = noticeDetails[id];\n  const epoch = inboxEpoch;\n  const detail = noticeOpen.has(id) && typeof known === "object" && known.url ? known : await openNotice(id);\n  if (epoch !== inboxEpoch) return;\n  const url = typeof detail === "object" ? detail.url : null;\n  if (!url) {\n    // \uAC08 \uACF3\uC774 \uC5C6\uB294 \uC54C\uB9BC\uC740 \uD3BC\uCCD0\uC11C \uAE4C\uB2ED\uC744 \uBCF4\uC778\uB2E4.\n    noticeOpen.add(id);\n    render();\n    return;\n  }\n  if (!/^(https:\\/\\/|http:\\/\\/(localhost|127\\.0\\.0\\.1)[:\\/])/.test(url)) return;\n  try {\n    const result = await request("ui/open-link", { url });\n    if (result?.isError) setStatus(T().linkFailed, 6000);\n  } catch {\n    setStatus(T().linkFailed, 6000);\n  }\n}\n\nasync function moreNotices(projectId) {\n  if (noticeLoads[projectId]?.loading) return;\n  const cursor = inbox.view?.projects.find((p) => p.project_id === projectId)?.next_cursor;\n  if (!cursor) return;\n  noticeLoads[projectId] = { loading: true, problem: null };\n  render();\n  const epoch = inboxEpoch;\n  try {\n    const page = await call("heyhed_notices_more", { project_id: projectId, cursor, ...device() }, 60000);\n    if (epoch !== inboxEpoch || lostLogin(page)) return;\n    if (!page || page.failed) throw new Error("\uBABB \uC77D\uC74C");\n    inbox = { ...inbox, view: V.addInboxPage(inbox.view, projectId, page, cursor) };\n    noticeLoads[projectId] = { loading: false, problem: null };\n  } catch {\n    if (epoch !== inboxEpoch) return;\n    noticeLoads[projectId] = { loading: false, problem: LOAD_FAILED };\n  }\n  render();\n}\n\n/** \u300CAI\uC640 \uC774\uC5B4\uC11C\u300D: \uC9C0\uAE08 \uC774 \uB300\uD654\uC758 \uC785\uB825\uCE78\uC744 \uCC44\uC6B4\uB2E4(\uBCF4\uB0B4\uC9C0 \uC54A\uB294\uB2E4). */\nfunction resumeHere(text) {\n  request("ui/message", { role: "user", content: [{ type: "text", text }], _meta: { "openai/message": { send: false, target: "active" } } })\n    .then((r) => setStatus(r?.isError ? T().fillFailed : T().filled, 6000))\n    .catch(() => setStatus(T().fillFailed, 6000));\n}\n\nconst line = (className, text) => el("div", { className, textContent: text });\nconst panelBox = (label, ...children) => el("div", { className: "nbox" }, line("label", label), ...children);\n\nfunction noticeDetail(c) {\n  const d = c.detail;\n  const comments = d.commentsLabel ? panelBox(d.commentsLabel, ...d.comments.map((m) => line(`ntext${m.deleted ? " gone" : ""}`, m.line))) : null;\n  return el(\n    "div",\n    { className: "open-body" },\n    d.note ? line("muted-line", d.note) : null,\n    d.heading ? el("div", { className: "ntop" }, el("div", { className: "nstatus" }, d.status ? el("span", { className: "ntag", textContent: d.status }) : null, d.statusNote ? el("span", { className: "footnote", textContent: d.statusNote }) : null), noticeWeb(c)) : null,\n    d.heading ? el("button", { type: "button", className: "nrow nheading", onclick: () => toggleNotice(c.id) }, el("span", { textContent: d.heading })) : null,\n    d.meta.length > 0 ? el("div", {}, ...d.meta.map((text) => line("caption", text))) : null,\n    d.commentsFirst ? comments : null,\n    ...d.lines.map((item) => panelBox(item.label, line("ntext", item.text))),\n    d.links.length > 0 ? panelBox(I().linked, ...d.links.map((text) => line("ntext sub", text))) : null,\n    d.commentsFirst ? null : comments,\n    d.resume ? el("div", { className: "actions" }, button("btn primary", I().resume, () => resumeHere(d.resume))) : null,\n    d.resumeNote ? el("div", { className: "actions" }, button("btn tertiary", I().resume, null, { disabled: true })) : null,\n    d.resumeNote ? line("action-note", d.resumeNote) : null,\n  );\n}\n\nfunction noticeWeb(c) {\n  return c.canOpenWeb ? button("ngo", I().goWeb, () => void openNoticeWeb(c.id), { title: I().openWeb, ariaLabel: I().openWeb }) : null;\n}\n\nfunction noticeBlock(c) {\n  const card = buildNoticeBlock(c);\n  // \uBC84\uD2BC\uC744 \uBE7C\uACE0 \uC0C1\uC790 \uC5B4\uB514\uB97C \uB20C\uB7EC\uB3C4 \uD3BC\uCE58\uACE0 \uC811\uD78C\uB2E4. \uAE00\uC744 \uAE01\uC5B4 \uACE0\uB978 \uB54C\uB294 \uB450\uC9C0 \uC54A\uB294\uB2E4.\n  card.addEventListener("click", (event) => {\n    if (event.target.closest("button") || String(window.getSelection())) return;\n    void toggleNotice(c.id);\n  });\n  return card;\n}\n\nfunction buildNoticeBlock(c) {\n  const mark = c.unread ? `${c.tone === "determined" ? "\u2713" : "\u25CF"} ` : "";\n  const top = el("div", { className: "nhead" }, el("span", { className: `nkind ${c.unread ? c.tone : "read"}`, textContent: mark + c.kind }), c.badge ? el("span", { className: "nbadge" }, el("span", { textContent: c.badge.split(" | ")[0] }), el("span", { textContent: c.badge.split(" | ").slice(1).join(" | ") })) : null, el("span", { className: "caption ellipsis", textContent: c.target }));\n  // \uCE74\uB4DC \uC0C1\uC138\uB97C \uD3BC\uCE58\uBA74 \uC54C\uB9BC \uBD80\uBD84\uC740 \uBE7C\uACE0 \uC0C1\uC138\uB9CC \uBCF4\uC778\uB2E4. \uC0C1\uC138\uC758 \uC81C\uBAA9\uC744 \uB204\uB974\uBA74 \uC54C\uB9BC \uBAA8\uC591\uC73C\uB85C \uB3CC\uC544\uC628\uB2E4.\n  if (c.detail?.heading) return el("div", { className: `ncard${c.unread ? " unread" : ""}` }, noticeDetail(c));\n  return el(\n    "div",\n    { className: `ncard${c.unread ? " unread" : ""}` },\n    el(\n      "div",\n      { className: "ntop" },\n      top,\n      noticeWeb(c),\n    ),\n    el("button", { type: "button", className: "nrow", onclick: () => toggleNotice(c.id) }, el("span", { className: "ntitle", textContent: c.title }), el("span", { className: "caption", textContent: c.body })),\n    c.unread ? el("div", { className: "actions" }, button("nread", I().markOne, () => void readNotices([c.id]))) : null,\n    c.detail ? noticeDetail(c) : null,\n  );\n}\n\nfunction noticeBlocks(hereProjectId) {\n  const model = V.buildInbox({\n    locale: locale(),\n    view: inbox.view,\n    stale: inbox.stale,\n    loading: inbox.loading,\n    problem: problemLine(inbox.problem),\n    filter: noticeFilter,\n    open: [...noticeOpen],\n    details: noticeDetails,\n    openState: noticeSections,\n    moreLoads: noticeLoads,\n    hereProjectId,\n    markable,\n  });\n  const chip = (value, label) => button(`chip${model.filter.active === value ? " active" : ""}`, label, () => ((noticeFilter = value), render()));\n  const blocks = [\n    el(\n      "div",\n      { className: "nfilter" },\n      el("div", { className: "tabs" }, chip("all", model.filter.allLabel), chip("unread", model.filter.unreadLabel)),\n      model.unreadIds.length > 0 ? button("btn tertiary", I().markAll, () => void readNotices(model.unreadIds)) : null,\n    ),\n  ];\n  if (model.notice) blocks.push(line("muted-line", model.notice));\n  if (model.empty) blocks.push(line("muted-line", model.empty));\n  for (const s of model.sections) {\n    const head = el(\n      s.foldable ? "button" : "div",\n      { className: "nsection-title", ...(s.foldable ? { type: "button", ariaExpanded: String(s.open), onclick: () => ((noticeSections = { ...noticeSections, [s.id]: !s.open }), render()) } : {}) },\n      el("span", { className: "name ellipsis", textContent: s.name }),\n      s.identifier ? el("span", { className: "caption", textContent: s.identifier }) : null,\n      s.unread ? el("span", { className: "npill", textContent: s.unread }) : null,\n      s.badge ? el("span", { className: `mark${s.here ? " here" : ""}`, textContent: `\xB7 ${s.badge}` }) : null,\n    );\n    const box = s.headless ? el("section", { className: "section" }) : el("section", { className: "section" }, head);\n    if (s.open) {\n      if (s.empty) box.append(line("empty", s.empty));\n      for (const c of s.cards) box.append(noticeBlock(c));\n      if (s.more) box.append(moreBlock(s.more, () => void moreNotices(s.id), false));\n    }\n    blocks.push(box);\n  }\n  return blocks;\n}\n\n/** \uC9C0\uAE08 \uC774 \uB300\uD654\uC758 \uC785\uB825\uCE78\uC744 \uCC44\uC6B4\uB2E4(\uBCF4\uB0B4\uC9C0 \uC54A\uB294\uB2E4). \uC0AC\uB78C\uC774 \uB204\uB978 \uADF8 \uC21C\uAC04\uC5D0 \uBCF4\uB0B4\uC57C \uC571\uC774 \uBC1B\uB294\uB2E4. */\nfunction fillHere(threadId) {\n  const found = V.findThread(view, threadId);\n  if (!found) return;\n  request("ui/message", { role: "user", content: [{ type: "text", text: V.replyText(found.project, found.thread, locale()) }], _meta: { "openai/message": { send: false, target: "active" } } })\n    .then((r) => setStatus(r?.isError ? T().fillFailed : T().filled, 6000))\n    .catch(() => setStatus(T().fillFailed, 6000));\n  delete asks[threadId];\n  void call("heyhed_qa_reply", { thread_id: threadId, where: "here" }).then(() => {\n    bound[threadId] = { self: true };\n    render();\n  });\n  render();\n}\n\nasync function goThere(threadId) {\n  const found = V.findThread(view, threadId);\n  if (!found) return;\n  asks[threadId] = "moving";\n  render();\n  try {\n    const answer = await call("heyhed_qa_reply", { thread_id: threadId, where: "there", text: V.replyText(found.project, found.thread, locale()) });\n    if (answer?.done === "there") {\n      delete asks[threadId];\n      setStatus(T().movedThere, 8000);\n    } else {\n      asks[threadId] = "blocked";\n      delete bound[threadId];\n    }\n  } catch {\n    asks[threadId] = "blocked";\n  }\n  render();\n}\n\nfunction startReply(threadId) {\n  const where = bound[threadId];\n  if (where && !where.self) {\n    asks[threadId] = "choose";\n    render();\n  } else fillHere(threadId);\n}\n\n// \u2500\u2500 \uBA54\uC2DC\uC9C0 \uBCF8\uBB38 \u2500\u2500\n// \uC138 \uCE78 \uD2C0\uC744 \uCE78\uB9C8\uB2E4 \uB098\uB220(V.bodyParts, Claude \uD328\uB110\uACFC \uAC19\uB2E4) \uAE00\uC790\uB85C \uADF8\uB9B0\uB2E4. \uAE00\uC740 HTML\uB85C \uC774\uC2A4\uCF00\uC774\uD504\uD558\uACE0 https \uB9C1\uD06C\uB9CC \uB20C\uB7EC \uC5F4 \uC218 \uC788\uAC8C \uBD99\uC778\uB2E4.\nconst escapeHtml = (text) => text.replace(/[&<>"\']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", \'"\': "&quot;", "\'": "&#39;" })[c]);\nconst lineHtml = (text) => escapeHtml(text).replace(/\\[([^\\]]+)\\]\\((https:\\/\\/[^)\\s]+)\\)/g, (_, label, url) => `<a href="${url}" data-link="${url}">${label}</a>`);\n\nfunction bodyBlock(text) {\n  const box = el("div", { className: "parts" });\n  for (const part of V.bodyParts(text)) {\n    const topic = V.isTopicLabel(part.label);\n    const none = V.isNoneOnly(part.lines);\n    const node = el("div", { className: `part${topic ? " topic" : ""}${part.label ? "" : " plain"}` }, part.label ? el("div", { className: "label", textContent: part.label }) : null);\n    for (const line of part.lines) {\n      const row = el("div", { className: `text${none ? " none" : ""}` });\n      row.innerHTML = lineHtml(line);\n      node.append(row);\n    }\n    box.append(node);\n  }\n  for (const link of box.querySelectorAll("a[data-link]")) {\n    link.addEventListener("click", (event) => {\n      event.preventDefault();\n      void openLink(link.dataset.link);\n    });\n  }\n  return box;\n}\n\n// \u2500\u2500 \uADF8\uB9AC\uAE30 \u2500\u2500\nconst button = (className, label, onclick, extra = {}) => el("button", { type: "button", className, textContent: label, onclick, ...extra });\n\n/** `auto`: \uD654\uBA74\uC5D0 \uB4E4\uC5B4\uC624\uBA74 \uC800\uC808\uB85C \uB204\uB978\uB2E4(\uB300\uD654). \uC54C\uB9BC\uC758 \u300C\uB354 \uBCF4\uAE30\u300D\uB294 \uB204\uB97C \uB54C\uB9CC \uB354 \uBCF4\uC778\uB2E4. */\nfunction moreBlock(more, press, auto = true) {\n  return el(\n    "div",\n    { className: "more" },\n    button(`btn tertiary load-more${auto ? "" : " manual"}`, more.label, press, { disabled: more.loading }),\n    more.problem ? el("div", { className: "problem", textContent: more.problem }) : null,\n  );\n}\n\nfunction actionBlock(threadId, action) {\n  const cancel = (label) => button("btn tertiary", label, () => (delete asks[threadId], render()));\n  if (action.kind === "reply") {\n    return el("div", { className: "actions" }, button("btn primary", action.label, () => startReply(threadId)));\n  }\n  if (action.kind === "choose") {\n    return el(\n      "div",\n      { className: "action" },\n      el("div", { className: "question", textContent: action.question }),\n      el("div", { className: "actions" }, cancel(action.cancelLabel), button("btn secondary", action.hereLabel, () => fillHere(threadId)), button("btn primary", action.thereLabel, () => void goThere(threadId))),\n    );\n  }\n  if (action.kind === "retry") {\n    return el(\n      "div",\n      { className: "action" },\n      el("div", { className: "question", textContent: action.text }),\n      el("div", { className: "actions" }, cancel(action.cancelLabel), button("btn primary", action.hereLabel, () => fillHere(threadId))),\n    );\n  }\n  return el("div", { className: "action-note", textContent: action.text });\n}\n\nfunction messageBlock(m) {\n  // \uC9C0\uC6B4 \uBA54\uC2DC\uC9C0: \uBA54\uC2DC\uC9C0\uAC00 \uC544\uB2C8\uB77C \uC9C0\uC6CC\uC84C\uB2E4\uB294 \uC548\uB0B4\uB77C \uCE78\uC73C\uB85C \uB098\uB204\uC9C0 \uC54A\uACE0 \uC605\uC740 \uAE00 \uD55C \uC904\uB85C\uB9CC \uBCF4\uC778\uB2E4.\n  const bubble = el("div", { className: "bubble" }, m.erased ? el("div", { className: "erased", textContent: m.body }) : bodyBlock(m.body));\n  return [\n    m.dayBreak ? el("div", { className: "day", textContent: `\u2014 ${m.dayBreak} \u2014` }) : null,\n    el(\n      "div",\n      { className: `msg${m.mine ? " mine" : ""}` },\n      el("div", { className: "meta" }, el("span", { className: "who", textContent: m.who }), el("span", { className: "time", textContent: m.time })),\n      bubble,\n    ),\n  ];\n}\n\nfunction cardBlock(c) {\n  const avatar = el("span", { className: "avatar", textContent: c.initial });\n  avatar.style.background = c.hue;\n  avatar.style.borderColor = c.unread ? "var(--brass)" : c.hue;\n  const card = el(\n    "div",\n    { className: `card${c.unread ? " unread" : ""}${c.open ? " open" : ""}` },\n    el(\n      "button",\n      { type: "button", className: "row", onclick: () => void toggle(c.id) },\n      avatar,\n      el(\n        "span",\n        { className: "body" },\n        el("span", { className: "line" }, el("span", { className: "title ellipsis", textContent: c.title }), c.badge ? el("span", { className: "badge", textContent: c.badge }) : null),\n        el("span", { className: "line" }, el("span", { className: "sub ellipsis", textContent: c.sub }), el("span", { className: "when", textContent: c.when })),\n      ),\n    ),\n  );\n  if (c.open) {\n    const body = el("div", { className: "open-body" });\n    if (c.older) body.append(moreBlock(c.older, () => void loadMessages(c.id, "older")));\n    if (c.status) body.append(el("div", { className: "action-note", textContent: c.status }));\n    for (const m of c.messages) for (const node of messageBlock(m)) if (node) body.append(node);\n    body.append(actionBlock(c.id, c.action));\n    card.append(body);\n  }\n  return card;\n}\n\n// HEYHED \uC2EC\uBCFC(\uC5B4\uB450\uC6B4 \uBC14\uD0D5\uC6A9). \uC6D0\uBCF8: HEYHED \uC6F9\uC758 \uBE0C\uB79C\uB4DC \uC2EC\uBCFC(\uC5B4\uB450\uC6B4 \uBC14\uD0D5\uC6A9).\n// \uACE0\uC815\uB41C SVG \uAE00\uC790\uB77C \uADF8\uB300\uB85C \uB123\uB294\uB2E4. Claude \uD328\uB110\uB3C4 \uAC19\uC740 SVG\uB97C \uADF8\uB9B0\uB2E4(claude/heyhed-local/hooks/logo.ts).\nconst LOGO_SVG = `<svg width="30" height="30" aria-hidden="true" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><g transform="translate(7.572 7.572) scale(0.9624)"><path d="M18.2578 9.35156C18.2578 4.43278 14.2703 0.445312 9.35156 0.445312C4.43278 0.445312 0.445312 4.43278 0.445312 9.35156V41.4141C0.445312 46.3328 4.43278 50.3203 9.35156 50.3203C14.2703 50.3203 18.2578 46.3328 18.2578 41.4141V9.35156Z" fill="url(#hhsym0)" stroke-width="0.890625" stroke="#F1D6C1"/><path d="M50.3203 9.35156C50.3203 4.43278 46.3328 0.445312 41.4141 0.445312C36.4953 0.445312 32.5078 4.43278 32.5078 9.35156V41.4141C32.5078 46.3328 36.4953 50.3203 41.4141 50.3203C46.3328 50.3203 50.3203 46.3328 50.3203 41.4141V9.35156Z" fill="url(#hhsym1)" stroke-width="0.890625" stroke="#E4B297"/><path d="M36.0703 18.2578H14.6953C10.7603 18.2578 7.57031 21.4478 7.57031 25.3828C7.57031 29.3178 10.7603 32.5078 14.6953 32.5078H36.0703C40.0053 32.5078 43.1953 29.3178 43.1953 25.3828C43.1953 21.4478 40.0053 18.2578 36.0703 18.2578Z" fill="url(#hhsym2)" stroke-width="0.890625" stroke="#F5DFCD"/><path d="M13.8047 20.0391H36.0703" stroke-width="0.890625" stroke-linecap="round" stroke="#FFF3E9" stroke-opacity="0.72"/></g><defs><linearGradient id="hhsym0" x1="0.445312" y1="0.445312" x2="32.0403" y2="11.7292" gradientUnits="userSpaceOnUse"><stop stop-color="#F0E9E3"/><stop offset="1" stop-color="#9B9A97"/></linearGradient><linearGradient id="hhsym1" x1="32.5078" y1="0.445312" x2="64.1028" y2="11.7292" gradientUnits="userSpaceOnUse"><stop stop-color="#D6A280"/><stop offset="1" stop-color="#724B39"/></linearGradient><linearGradient id="hhsym2" x1="7.57031" y1="18.2578" x2="7.57031" y2="32.5078" gradientUnits="userSpaceOnUse"><stop stop-color="#FFF1E5" stop-opacity="0.89"/><stop offset="0.52" stop-color="#E3B28F" stop-opacity="0.79"/><stop offset="1" stop-color="#BB8160" stop-opacity="0.7"/></linearGradient></defs></svg>`;\nfunction logo() {\n  const box = el("span", { className: "logo", role: "img", ariaLabel: "HEYHED" });\n  box.innerHTML = LOGO_SVG;\n  return box;\n}\n\n/** \uC0C8\uB85C\uACE0\uCE68 \uC544\uC774\uCF58(\uC120 2px, \uB465\uADFC \uB05D). Claude \uD328\uB110\uACFC \uAC19\uC740 \uADF8\uB9BC\uC774\uB2E4. */\nconst refreshIcon = (color) =>\n  `<svg width="18" height="18" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`;\n\nfunction toggleProject(projectId) {\n  projectToggles = projectToggles.includes(projectId) ? projectToggles.filter((id) => id !== projectId) : [...projectToggles, projectId];\n  void seeVisibleThreads();\n  render();\n}\n\nfunction render() {\n  const self = Object.fromEntries(Object.entries(bound).map(([id, where]) => [id, where.self ? "here" : "elsewhere"]));\n  document.documentElement.lang = locale();\n  const model = V.buildPanel({\n    locale: locale(),\n    view,\n    loading,\n    problem: problemLine(problem),\n    checkedAt,\n    live: liveKind(),\n    // Codex\uC5D0\uB294 \uC785\uB825\uCE78 \uC704 \uB760\uAC00 \uC5C6\uC5B4 \uAE4C\uB2ED\uC744 \uD328\uB110\uC5D0 \uC801\uB294\uB2E4.\n    liveReason: live.reason,\n    liveNote: live.replaced ? T().pluginReplaced("Codex") : null,\n    folderKnown,\n    open: [...open],\n    asks,\n    bound: self,\n    messages,\n    messageLoads,\n    threadLoads,\n    filter,\n    projectToggles,\n    now: new Date().toISOString(),\n  });\n  const root = $("root");\n  // \uC81C\uBAA9 \uC544\uB798 \uC0C1\uD0DC \uC810: \uBC1B\uB294 \uC911(feedback-success) \xB7 \uAE30\uB2E4\uB9BC \xB7 \uB04A\uAE40(feedback-error) \xB7 \uC5F0\uACB0 \uC548 \uB428.\n  const stateColor = { live: "#A6DDC9", wait: "var(--text3)", down: "#E47F79", off: "var(--text3)" }[model.header.state];\n  const dot = el("span", { className: "dot", textContent: "\u25CF" });\n  dot.style.color = stateColor;\n  // \uC0C8\uB85C\uACE0\uCE68\uC740 \uC544\uC774\uCF58 \uD558\uB098. \uC2E4\uC2DC\uAC04 \uC54C\uB9BC\uC774 \uB04A\uACBC\uC744 \uB54C\uB9CC \uB18B\uC1E0\uC0C9 Primary\uB85C \uAC15\uC870\uD55C\uB2E4. \uBC84\uD2BC \uC774\uB984(\uB298 \u300C\uC0C8\uB85C\uACE0\uCE68\u300D)\uC740 \uD654\uBA74 \uC77D\uAE30\uC6A9\uC73C\uB85C \uB0A8\uAE34\uB2E4.\n  const strong = model.header.refreshStrong;\n  const refreshButton = el("button", { type: "button", className: `refresh${strong ? " strong" : ""}`, title: model.header.refreshLabel, ariaLabel: model.header.refreshLabel, onclick: refresh });\n  refreshButton.innerHTML = refreshIcon(strong ? "#F2D2B6" : "#C9C5BE");\n  const head = el(\n    "div",\n    { className: "head" },\n    el(\n      "div",\n      { className: "brand" },\n      logo(),\n      el("div", {}, el("div", { className: "title", textContent: model.header.title }), model.header.checkedLabel ? el("div", { className: "caption" }, dot, model.header.checkedLabel) : null),\n    ),\n    refreshButton,\n  );\n  const blocks = [head];\n  for (const item of model.notices.filter((item) => !(tab === "notice" && item.talkOnly))) blocks.push(el("div", { className: `notice${item.tone === "warning" ? " warning" : ""}`, textContent: item.text }));\n  // \u300C\uB300\uD654\u300D \xB7 \u300C\uC54C\uB9BC\u300D \uD070 \uD0ED. \u300C\uB300\uD654\u300D\uC758 \uC218\uB294 \uC548 \uC77D\uC740 \uBA54\uC2DC\uC9C0, \u300C\uC54C\uB9BC\u300D\uC740 \uC6F9 \uC885\uACFC \uAC19\uC740 \uC218.\n  const talk = view ? Math.max(0, view.unread_count - view.other_unread_count) : null;\n  const tabButton = (value, label) => button(`ptab${tab === value ? " active" : ""}`, label, () => showTab(value), { ariaPressed: String(tab === value) });\n  blocks.push(el("div", { className: "pane-tabs" }, tabButton("qa", V.tabLabel(I().qaTab, talk)), tabButton("notice", V.tabLabel(I().tab, view ? view.other_unread_count : null))));\n  if (tab === "notice") {\n    blocks.push(...noticeBlocks(view?.here.project_id ?? null));\n    paint(root, blocks);\n    return;\n  }\n  if (model.tabs) {\n    const tab = (value, label) => button(`chip${model.tabs.active === value ? " active" : ""}`, label, () => ((filter = value), render()));\n    blocks.push(el("div", { className: "tabs" }, tab("all", model.tabs.allLabel), tab("unread", V.tabLabel(I().unreadOnly, talk))));\n  }\n  if (model.empty) blocks.push(el("div", { className: "muted-line", textContent: model.empty }));\n  for (const section of model.sections) {\n    const box = el(\n      "section",\n      { className: "section" },\n      el(\n        "button",\n        { type: "button", className: "section-title", ariaLabel: T().fold(section.name, section.open), ariaExpanded: String(section.open), onclick: () => toggleProject(section.id) },\n        el(\n          "span",\n          { className: "left" },\n          el("span", { className: "name ellipsis", textContent: section.name }),\n          el("span", { className: "caption", textContent: section.identifier }),\n          el("span", { className: `mark${section.badge.kind === "here" ? " here" : ""}`, textContent: `\xB7 ${section.badge.text}` }),\n        ),\n        section.unread ? el("span", { className: "unread", textContent: section.unread }) : null,\n      ),\n    );\n    if (section.open) {\n      if (section.empty) box.append(el("div", { className: "empty", textContent: section.empty }));\n      for (const c of section.cards) box.append(cardBlock(c));\n      if (section.more) box.append(moreBlock(section.more, () => void moreThreads(section.id)));\n    }\n    blocks.push(box);\n  }\n  paint(root, blocks);\n}\n\n/** \uB2E4\uC2DC \uADF8\uB824\uB3C4 \uBCF4\uB358 \uC790\uB9AC\uB97C \uC9C0\uD0A8\uB2E4. */\nfunction paint(root, blocks) {\n  const y = window.scrollY;\n  root.replaceChildren(...blocks);\n  window.scrollTo(0, y);\n}\n\n/** \uBA54\uC2DC\uC9C0 \uBCF8\uBB38\uC758 \uB9C1\uD06C(https\uB9CC)\uB97C \uC571\uC5D0 \uC5F4\uC5B4 \uB2EC\uB77C\uACE0 \uD55C\uB2E4. */\nasync function openLink(url) {\n  if (!/^https:\\/\\//.test(url)) return;\n  try {\n    const result = await request("ui/open-link", { url });\n    if (result?.isError) setStatus(T().linkFailed, 6000);\n  } catch {\n    setStatus(T().linkFailed, 6000);\n  }\n}\n\n// \uC2A4\uD06C\uB864\uD574\uC11C \u300C\uB354 \uBCF4\uAE30\u300D \uBC84\uD2BC\uC774 \uBCF4\uC774\uBA74 \uC800\uC808\uB85C \uB204\uB978\uB2E4(\uC2A4\uD06C\uB864\uD560 \uB54C\uB9CC. \uCC98\uC74C\uBD80\uD130 \uBCF4\uC774\uB294 \uBC84\uD2BC\uC740 \uC0AC\uB78C\uC774 \uB204\uB978\uB2E4).\nlet scrollQueued = false;\naddEventListener("scroll", () => {\n  if (scrollQueued) return;\n  scrollQueued = true;\n  requestAnimationFrame(() => {\n    scrollQueued = false;\n    for (const button of document.querySelectorAll("button.load-more:not(.manual)")) {\n      if (button.disabled || button.nextElementSibling) continue; // \uBB3B\uB294 \uC911\uC774\uAC70\uB098 \uBABB \uBC1B\uC558\uC73C\uBA74(\uB2E4\uC2DC \uB204\uB974\uAC8C) \uADF8\uB300\uB85C \uB454\uB2E4\n      if (button.getBoundingClientRect().top < window.innerHeight + 40) button.click();\n    }\n  });\n});\n\n// \u2500\u2500 \uC571\uACFC \uC8FC\uACE0\uBC1B\uAE30 \u2500\u2500\naddEventListener("message", (event) => {\n  if (event.source !== window.parent) return;\n  const message = event.data;\n  if (!message || message.jsonrpc !== "2.0") return;\n  if (message.method) {\n    // \uC571\uC774 \uBCF4\uB0B8 \uC694\uCCAD\uC5D0\uB294 \uBE48 \uACB0\uACFC\uB85C \uB2F5\uD55C\uB2E4(ping \xB7 ui/resource-teardown \uB4F1).\n    if (message.id !== undefined) send({ id: message.id, result: {} });\n    if (message.method === "ui/notifications/tool-result") onNotice(parse(message.params));\n    return;\n  }\n  const pending = waiting.get(message.id);\n  if (!pending) return;\n  waiting.delete(message.id);\n  if (message.error) pending.reject(new Error(message.error.message ?? "\uC624\uB958"));\n  else pending.resolve(message.result);\n});\n\nlet lastRecheck = 0;\nasync function recheck(byHand) {\n  // \uD328\uB110\uC774 \uBCF4\uC77C \uB54C\uB9C8\uB2E4 \uC800\uC808\uB85C \uBB3B\uC9C0 \uC54A\uAC8C, \uC800\uC808\uB85C\uB294 10\uCD08\uC5D0 \uD55C \uBC88\uAE4C\uC9C0\uB9CC.\n  if (!byHand && Date.now() - lastRecheck < 10_000) return;\n  lastRecheck = Date.now();\n  try {\n    onNotice(await call("heyhed_notice_recheck"));\n  } catch {\n    // 2\uCD08\uB9C8\uB2E4 \uC77D\uB294 \uAC83\uC774 \uD654\uBA74\uC744 \uBC14\uAFBC\uB2E4.\n  }\n}\nfunction refresh() {\n  if (liveKind() === "down") void recheck(true);\n  void loadQa();\n  if (tab === "notice") void loadInbox(true);\n}\ndocument.addEventListener("visibilitychange", () => {\n  if (document.visibilityState === "visible" && liveKind() === "down") void recheck(false);\n  if (document.visibilityState === "visible") void seeVisibleThreads();\n});\n\nasync function poll() {\n  try {\n    onNotice(await call("heyhed_notice_state"));\n  } catch {\n    // \uB2E4\uC74C\uC5D0 \uB2E4\uC2DC \uC77D\uB294\uB2E4.\n  }\n}\n\nrender();\nawait request("ui/initialize", { appInfo: { name: "heyhed-local", version: "__VERSION__" }, appCapabilities: {}, protocolVersion: "2026-01-26" });\nsend({ method: "ui/notifications/initialized", params: {} });\nawait poll();\nsetInterval(poll, 2000);\nvoid loadQa();\n</script>\n</body>\n</html>\n' : "<p>panel</p>").replace("__VERSION__", VERSION);
var WEB_URL = true ? "https://heyhed.co.kr/projects" : "";
var webInbox = WEB_URL;
var startedAt = Date.now();
var nodeOk = Number(process.versions.node.split(".")[0]) >= 22;
var PANEL_URI = "ui://heyhed-local/panel-v2";
var PANEL_MIME = "text/html;profile=mcp-app";
var readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
var BRAND = "HEYHED";
var deviceLanguage = readDeviceLanguage();
var deviceReadAt = Date.now();
var deviceNow = () => {
  if (Date.now() - deviceReadAt > 6e4) {
    deviceReadAt = Date.now();
    void refreshDeviceLanguage().then((value) => {
      if (value) deviceLanguage = value;
    });
  }
  return deviceLanguage;
};
var localeNow = () => pickLocale(readAccountLocale(localePath("codex")), deviceNow());
var deviceArg = (args) => {
  const locale = deviceLocale(args.locale) ?? deviceLocale(deviceNow());
  return locale ? { locale } : {};
};
var TITLES = {
  ko: {
    server: "HEYHED \uB85C\uCEEC",
    heyhed_notice_state: "HEYHED \uB300\uD654\xB7\uC54C\uB9BC \uC54C\uB9BC \uC0C1\uD0DC",
    heyhed_notice_recheck: "HEYHED \uC54C\uB9BC \uB2E4\uC2DC \uD655\uC778",
    heyhed_qa_state: "HEYHED \uC9C8\uC758\uC751\uB2F5 \uB300\uD654\xB7\uC54C\uB9BC \uB0B4\uC6A9",
    heyhed_qa_threads: "HEYHED \uC9C8\uC758\uC751\uB2F5 \uB2E4\uC74C \uB300\uD654",
    heyhed_qa_messages: "HEYHED \uC9C8\uC758\uC751\uB2F5 \uBA54\uC2DC\uC9C0",
    heyhed_qa_seen: "HEYHED \uB300\uD654 \uC54C\uB9BC \uC77D\uC74C",
    heyhed_notices: "HEYHED \uC54C\uB9BC \uBAA9\uB85D",
    heyhed_notices_more: "HEYHED \uC774\uC804 \uC54C\uB9BC",
    heyhed_notice_open: "HEYHED \uC54C\uB9BC \uC5F4\uAE30",
    heyhed_notices_read: "HEYHED \uC54C\uB9BC \uC77D\uC74C",
    heyhed_qa_reply: "HEYHED \uB2F5\uC7A5\uD560 \uC138\uC158"
  },
  en: {
    server: "HEYHED Local",
    heyhed_notice_state: "HEYHED notification status",
    heyhed_notice_recheck: "Check HEYHED notifications again",
    heyhed_qa_state: "HEYHED Q&A conversations",
    heyhed_qa_threads: "HEYHED Q&A: more conversations",
    heyhed_qa_messages: "HEYHED Q&A messages",
    heyhed_qa_seen: "Mark HEYHED conversation notifications read",
    heyhed_notices: "HEYHED notifications",
    heyhed_notices_more: "HEYHED notifications: earlier",
    heyhed_notice_open: "Open a HEYHED notification",
    heyhed_notices_read: "Mark HEYHED notifications read",
    heyhed_qa_reply: "HEYHED session to reply in"
  }
};
var titleOf = (name, locale) => name === "heyhed_panel" ? panelText(locale).paneTitle(BRAND) : TITLES[locale][name] ?? name;
var LOCALE_INPUT = { locale: { type: "string" } };
var tools = [
  {
    name: "heyhed_panel",
    description: "\uC774 \uC138\uC158 \uC606\uC5D0 HEYHED \uB300\uD654\xB7\uC54C\uB9BC\uC744 \uC5F0\uB2E4: \uCC38\uC5EC\uD55C \uD504\uB85C\uC81D\uD2B8\uC758 \uC9C8\uC758\uC751\uB2F5 \uB300\uD654(\uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC\uC774 \uC788\uB294 \uB300\uD654\uC5D0 \uC810), \uB514\uC2DC\uC804\uCE74\uB4DC \xB7 \uD504\uB85C\uC81D\uD2B8 \uC54C\uB9BC. \uC0AC\uC6A9\uC790\uAC00 HEYHED \uB300\uD654\xB7\uC54C\uB9BC \xB7 \uB300\uD654\xB7\uC54C\uB9BC \xB7 \uC9C8\uC758\uC751\uB2F5 \uB300\uD654\uB97C \uBCF4\uC790\uACE0 \uD560 \uB54C\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: readOnly,
    _meta: { ui: { resourceUri: PANEL_URI }, "openai/ui": { entrypoints: [{ type: "thread" }] } }
  },
  {
    name: "heyhed_notice_state",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC774 \uC774 \uCEF4\uD4E8\uD130\uC758 \uD30C\uC77C\uC5D0\uC11C \uC218\uC2E0 \uC0C1\uD0DC\uC640 \uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC \uC218\uB97C \uC77D\uB294\uB2E4. \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: readOnly,
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "heyhed_notice_recheck",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC774 \u300C\uC2E4\uC2DC\uAC04 \uC54C\uB9BC \uB04A\uAE40\u300D\uC77C \uB54C, \uB05D\uB098 \uC788\uB358 \uC218\uC2E0 \uD504\uB85C\uADF8\uB7A8\uC744 \uB2E4\uC2DC \uB744\uC6CC \uC11C\uBC84\uC5D0 \uD55C \uBC88 \uBB3B\uAC8C \uD55C\uB2E4(\uB2E4\uC2DC \uB85C\uADF8\uC778 \xB7 \uC791\uC5C5 \uD3F4\uB354 \uC5F0\uACB0 \uB4A4). \uB04A\uAE34 \uB3D9\uC548 \uB300\uD654\xB7\uC54C\uB9BC\uC758 \uC0C8\uB85C\uACE0\uCE68 \uBC84\uD2BC\uACFC, \uB300\uD654\xB7\uC54C\uB9BC\uC774 \uB2E4\uC2DC \uBCF4\uC77C \uB54C\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: readOnly,
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "heyhed_qa_state",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC774 \uC11C\uBC84\uC5D0\uC11C \uC9C8\uC758\uC751\uB2F5 \uB300\uD654\uB97C \uC77D\uC5B4 \uC628\uB2E4. \uB300\uD654\uB9C8\uB2E4 \uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uC138\uC158\uACFC \uADF8 \uC138\uC158\uC744 \uC5F4 \uC218 \uC788\uB294\uC9C0\uB3C4 \uC900\uB2E4. \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: { type: "object", properties: { ...LOCALE_INPUT }, additionalProperties: false },
    annotations: readOnly,
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "heyhed_qa_threads",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC758 \u300C\uC774\uC804 \uB300\uD654 \uB354 \uBCF4\uAE30\u300D: \uD55C \uD504\uB85C\uC81D\uD2B8\uC758 \uB300\uD654 \uB2E4\uC74C \uCABD\uC744 \uC11C\uBC84\uC5D0\uC11C \uC77D\uB294\uB2E4. \uB300\uD654\uB9C8\uB2E4 \uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uC138\uC158\uB3C4 \uC900\uB2E4. \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, cursor: { type: "string" }, ...LOCALE_INPUT },
      required: ["project_id", "cursor"],
      additionalProperties: false
    },
    annotations: readOnly,
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "heyhed_qa_messages",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC5D0\uC11C \uB300\uD654\uB97C \uD3BC\uCE58\uAC70\uB098 \u300C\uC774\uC804 \uBA54\uC2DC\uC9C0 \uB354 \uBCF4\uAE30\u300D\uB97C \uB20C\uB800\uC744 \uB54C \uADF8 \uB300\uD654\uC758 \uBA54\uC2DC\uC9C0 \uD55C \uCABD\uC744 \uC11C\uBC84\uC5D0\uC11C \uC77D\uB294\uB2E4. \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: {
      type: "object",
      properties: { thread_id: { type: "string" }, before: { type: "string" }, ...LOCALE_INPUT },
      required: ["thread_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "heyhed_qa_seen",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC5D0\uC11C \uB300\uD654\uB97C \uD3BC\uCCE4\uC744 \uB54C \uADF8 \uB300\uD654\uC758 \uC77D\uC9C0 \uC54A\uC740 \uC54C\uB9BC\uC744 \uC77D\uC74C\uC73C\uB85C \uBC14\uAFBC\uB2E4. \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: { type: "object", properties: { thread_id: { type: "string" } }, required: ["thread_id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ["app"] } }
  },
  ...[
    ["heyhed_notices", "\uB300\uD654\xB7\uC54C\uB9BC\uC758 \u300C\uC54C\uB9BC\u300D \uD0ED \uB0B4\uC6A9\uC744 \uC11C\uBC84\uC5D0\uC11C \uC77D\uB294\uB2E4(\uC77D\uC74C\uC73C\uB85C \uBC14\uAFB8\uC9C0 \uC54A\uB294\uB2E4).", { ...LOCALE_INPUT }, []],
    ["heyhed_notices_more", "\uB300\uD654\xB7\uC54C\uB9BC\uC758 \u300C\uB354 \uBCF4\uAE30\u300D: \uD55C \uD504\uB85C\uC81D\uD2B8\uC758 \uB2E4\uC74C \uC54C\uB9BC\uC744 \uC77D\uB294\uB2E4.", { project_id: { type: "string" }, cursor: { type: "string" }, ...LOCALE_INPUT }, ["project_id", "cursor"]],
    ["heyhed_notice_open", "\uB300\uD654\xB7\uC54C\uB9BC\uC5D0\uC11C \uC54C\uB9BC \uD558\uB098\uB97C \uD3BC\uCE58\uAC70\uB098 \u2197\uB97C \uB20C\uB800\uC744 \uB54C: \uADF8 \uC54C\uB9BC\uC744 \uC77D\uC74C\uC73C\uB85C \uBC14\uAFB8\uACE0 \uB0B4\uC6A9\uACFC \uC6F9 \uC8FC\uC18C\uB97C \uBC1B\uB294\uB2E4.", { notice_id: { type: "string" }, project_id: { type: "string" }, ...LOCALE_INPUT }, ["notice_id"]],
    ["heyhed_notices_read", "\uB300\uD654\xB7\uC54C\uB9BC\uC758 \u300C\u2713 \uC77D\uC74C\u300D \xB7 \u300C\uBAA8\uB450 \uC77D\uC74C\u300D: \uACE0\uB978 \uC54C\uB9BC\uC744 \uC77D\uC74C\uC73C\uB85C \uBC14\uAFBC\uB2E4.", { notice_ids: { type: "array", items: { type: "string" } } }, ["notice_ids"]]
  ].map(([name, description, properties, required]) => ({
    name,
    description: `${description} \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.`,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
    annotations: { readOnlyHint: name === "heyhed_notices" || name === "heyhed_notices_more", destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ["app"] } }
  })),
  {
    name: "heyhed_qa_reply",
    description: "\uB300\uD654\xB7\uC54C\uB9BC\uC758 \uB2F5\uC7A5\uD558\uAE30: `here`\uBA74 \uC9C0\uAE08 \uC774 \uC138\uC158\uC744 \uADF8 \uB300\uD654\uC758 \uC138\uC158\uC73C\uB85C \uB0A8\uAE34\uB2E4(\uC785\uB825\uCE78\uC740 \uB300\uD654\xB7\uC54C\uB9BC\uC774 \uCC44\uC6B4\uB2E4). `there`\uBA74 \uC774\uC804\uC5D0 \uB300\uD654\uD558\uB358 \uC138\uC158\uC744 \uC5F4 \uC218 \uC788\uB294\uC9C0 \uBCF4\uACE0, \uC5F4 \uC218 \uC788\uC73C\uBA74 \uADF8 \uC138\uC158\uC73C\uB85C \uC62E\uACA8 \uC785\uB825\uCE78\uC744 \uCC44\uC6B4\uB2E4. \uB300\uD654\xB7\uC54C\uB9BC\uB9CC \uBD80\uB978\uB2E4.",
    inputSchema: {
      type: "object",
      properties: { thread_id: { type: "string" }, where: { type: "string", enum: ["here", "there"] }, text: { type: "string" } },
      required: ["thread_id", "where"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ["app"] } }
  }
];
var PLUGIN_NAME = LOCAL_PLUGIN;
var QA_PANEL_TOOL = "heyhed_addon_qa_panel";
var QA_SEEN_TOOL = "heyhed_addon_qa_thread_seen";
var QA_THREADS_TOOL = "heyhed_addon_qa_threads";
var QA_MESSAGES_TOOL = "heyhed_addon_qa_messages";
var NOTICE_TOOLS = {
  heyhed_notices: "heyhed_addon_notices",
  heyhed_notices_more: "heyhed_addon_notices_more",
  heyhed_notice_open: "heyhed_addon_notice_open",
  heyhed_notices_read: "heyhed_addon_notices_read"
};
var IDLE_MS = 10 * 6e4;
var rpc = null;
var server = null;
var idle = null;
async function addonServer() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    rpc?.stop();
    rpc = null;
    server = null;
  }, IDLE_MS);
  idle.unref();
  if (!rpc || !rpc.isAlive()) {
    server = null;
    const codex = codexExecutable();
    if (!codex) return null;
    rpc = await openAppServer(codex, process.cwd(), VERSION);
  }
  server ??= await rpc.findAddonServer(PLUGIN_NAME, QA_PANEL_TOOL);
  return server ? { rpc, server } : null;
}
async function callAddon(tool, args) {
  const environment_id = environmentId("codex");
  if (!environment_id) return { code: "no-environment" };
  try {
    const found = await addonServer();
    if (!found) return { code: "not-connected" };
    const answer = await found.rpc.call(found.server, tool, { environment_id, ...args });
    if (answer.ok) {
      noteAccountLocale(localePath("codex"), answer.value);
      return { value: answer.value };
    }
    if (answer.reason.startsWith("threw:")) server = null;
    return { code: answer.reason.startsWith("tool:") ? answer.reason.slice(5) : "unreachable" };
  } catch {
    server = null;
    return { code: "unreachable" };
  }
}
function boundFor(threads, self) {
  const file = readBound();
  scanSent(file, Date.now());
  const bound = {};
  for (const thread of threads) {
    const entry = file.bound[thread.thread_id];
    if (!entry) continue;
    bound[thread.thread_id] = entry.session === self ? { self: true } : { session: entry.session, status: sessionStatus(entry.session) };
  }
  return bound;
}
var qaProblem = (code) => ({ problem: panelProblemKey(code), keep: code === "unreachable", web: webInbox });
async function qaState(self, dir, device) {
  const folder = dir ? findFolder(dir) : null;
  const answer = await callAddon(QA_PANEL_TOOL, folder ? { folder_id: folder.folderId, ...device } : { ...device });
  if ("code" in answer) return qaProblem(answer.code);
  const view = answer.value;
  if (typeof view.unread_count === "number" && Number.isInteger(view.unread_count) && view.unread_count >= 0) {
    writeJson(unreadPath("codex"), { unread: view.unread_count, at: (/* @__PURE__ */ new Date()).toISOString(), why: "panel" });
  }
  webInbox = webInboxUrl(view, webInbox);
  const bound = boundFor((view.projects ?? []).flatMap((project) => project.threads ?? []), self);
  return { view, bound, self, folderKnown: dir !== null, web: webInbox };
}
async function qaThreads(self, projectId, cursor, device) {
  const answer = await callAddon(QA_THREADS_TOOL, { project_id: projectId, cursor, ...device });
  if ("code" in answer) return { failed: true, code: answer.code };
  const page = answer.value;
  return { page, bound: boundFor(page.threads ?? [], self) };
}
function openUrl(url) {
  try {
    if (process.platform === "win32") spawn2(windowsSystemProgram("cmd.exe"), ["/c", "start", '""', url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    else spawn2(process.platform === "darwin" ? "/usr/bin/open" : "xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    return true;
  } catch {
    return false;
  }
}
function qaReply(self, threadId, where, text) {
  const file = readBound();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (where === "here") {
    if (self && bind(file, threadId, self, now)) saveBound(file);
    return { done: "here" };
  }
  const target = file.bound[threadId]?.session;
  if (!target) return { blocked: "missing" };
  const status = sessionStatus(target);
  if (status === "archived" || status === "missing") {
    if (bind(file, threadId, null, now)) saveBound(file);
    return { blocked: status };
  }
  const moved = openUrl(`codex://threads/${encodeURIComponent(target)}?prompt=${encodeURIComponent(text)}`);
  if (moved && bind(file, threadId, target, now)) saveBound(file);
  return moved ? { done: "there" } : { blocked: "open-failed" };
}
function panelState(dir) {
  if (dir === null) return { linked: false, folderKnown: false, web: webInbox };
  const folder = findFolder(dir);
  if (!folder) return { linked: false, web: webInbox };
  const down = (reason, starting = false, replaced = false) => {
    const unread2 = isFinal(reason) ? null : readUnread(unreadPath("codex"));
    return { linked: true, live: false, starting, reason, replaced, unread: unread2?.unread ?? null, label: unread2 ? countLabel(unread2.unread) : null, at: unread2?.at ?? null, web: webInbox };
  };
  if (pluginReplaced()) return down("receiver-stopped", false, true);
  if (!nodeOk) return down("node-missing");
  if (!environmentId("codex")) return down("logged-out");
  const state = readState(statePath("codex", folder.folderId));
  if (state && !state.live && isFinal(state.reason)) return down(state.reason);
  if (!state || !isAlive(state.pid)) return down("receiver-stopped", Date.now() - startedAt < 3e4);
  if (!state.live) return down(state.reason);
  const unread = readUnread(unreadPath("codex"));
  return { linked: true, live: true, unread: unread?.unread ?? null, label: unread ? countLabel(unread.unread) : null, at: unread?.at ?? null, web: webInbox };
}
function askAgain(dir) {
  const folder = dir ? findFolder(dir) : null;
  if (folder) writeJson(askPath("codex", folder.folderId), { at: (/* @__PURE__ */ new Date()).toISOString() });
}
var noticeState = (dir) => ({ ...panelState(dir), account: readAccountLocale(localePath("codex")), device: deviceNow() });
var toolResult = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
var write = (frame) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...frame })}
`);
var input = createInterface2({ input: process.stdin });
var quit = () => {
  rpc?.stop();
  setTimeout(() => process.exit(0), 100);
};
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.once(signal, quit);
input.on("close", quit);
input.on("line", (line) => void handle(line));
async function handle(line) {
  let frame;
  try {
    frame = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = frame;
  if (method === "notifications/initialized" || method === "tools/list") start(process.cwd());
  if (id === void 0) return;
  let result;
  let error;
  switch (method) {
    case "initialize":
      result = {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        serverInfo: { name: "heyhed-local", title: TITLES[localeNow()].server, version: VERSION },
        capabilities: { tools: {}, resources: {} }
      };
      break;
    case "ping":
      result = {};
      break;
    case "tools/list": {
      const locale = localeNow();
      result = { tools: tools.map((tool) => ({ ...tool, title: titleOf(tool.name, locale) })) };
      break;
    }
    case "tools/call": {
      const meta = params?._meta ?? {};
      const self = typeof meta.thread_id === "string" ? meta.thread_id : typeof meta.threadId === "string" ? meta.threadId : null;
      const args = params?.arguments ?? {};
      const dir = self ? threadFolder(self) : process.cwd();
      if (params?.name === "heyhed_panel") {
        if (dir) start(dir);
        askAgain(dir);
        result = toolResult(noticeState(dir));
      } else if (params?.name === "heyhed_notice_state") {
        result = toolResult(noticeState(dir));
      } else if (params?.name === "heyhed_notice_recheck") {
        if (dir) start(dir);
        askAgain(dir);
        result = toolResult(noticeState(dir));
      } else if (params?.name === "heyhed_qa_state") {
        result = toolResult(await qaState(self, dir, deviceArg(args)));
      } else if (params?.name === "heyhed_qa_threads" && typeof args.project_id === "string" && typeof args.cursor === "string") {
        result = toolResult(await qaThreads(self, args.project_id, args.cursor, deviceArg(args)));
      } else if (params?.name === "heyhed_qa_messages" && typeof args.thread_id === "string") {
        const answer = await callAddon(QA_MESSAGES_TOOL, { thread_id: args.thread_id, ...typeof args.before === "string" ? { before: args.before } : {}, ...deviceArg(args) });
        result = toolResult("code" in answer ? { failed: true, code: answer.code } : { page: answer.value });
      } else if (params?.name === "heyhed_qa_seen" && typeof args.thread_id === "string") {
        const answer = await callAddon(QA_SEEN_TOOL, { thread_id: args.thread_id });
        result = toolResult("code" in answer ? { failed: true } : answer.value);
      } else if (params?.name && NOTICE_TOOLS[params.name]) {
        const { locale: _panelLocale, ...rest } = args;
        const answer = await callAddon(NOTICE_TOOLS[params.name], params.name === "heyhed_notices_read" ? rest : { ...rest, ...deviceArg(args) });
        const failed = !("code" in answer) ? {} : isLoginCode(answer.code) ? { ...qaProblem(answer.code), login: true } : params.name === "heyhed_notices" ? qaProblem(answer.code) : {};
        result = toolResult("code" in answer ? { failed: true, code: answer.code, ...failed } : answer.value);
      } else if (params?.name === "heyhed_qa_reply" && typeof args.thread_id === "string" && typeof args.where === "string") {
        result = toolResult(qaReply(self, args.thread_id, args.where, typeof args.text === "string" ? args.text : ""));
      } else error = { code: -32602, message: "Unknown tool" };
      break;
    }
    case "resources/list":
      result = { resources: [{ uri: PANEL_URI, name: "heyhed-panel", title: panelText(localeNow()).paneTitle(BRAND), mimeType: PANEL_MIME }] };
      break;
    case "resources/read":
      if (params?.uri === PANEL_URI) {
        result = {
          contents: [
            {
              uri: PANEL_URI,
              mimeType: PANEL_MIME,
              text: PANEL_HTML,
              _meta: { "openai/ui": { preferredDisplayMode: "fullscreen", availableDisplayModes: ["fullscreen"] } }
            }
          ]
        };
      } else error = { code: -32602, message: "Unknown resource" };
      break;
    default:
      error = { code: -32601, message: "Unsupported method" };
  }
  write(error ? { id, error } : { id, result });
}
