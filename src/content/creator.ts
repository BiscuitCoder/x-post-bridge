import { biliReady, fillBili, submitBili, posted } from "./bilibili";
const bili = location.hostname === "member.bilibili.com";
const visible = (e: HTMLElement) =>
  !!e.getClientRects().length &&
  getComputedStyle(e).visibility !== "hidden" &&
  e.getBoundingClientRect().right > 0;
function find<T extends HTMLElement = HTMLElement>(
  selector: string,
  re?: RegExp,
) {
  return [...document.querySelectorAll<T>(selector)].find(
    (e) => visible(e) && (!re || re.test(e.innerText.trim())),
  );
}
const pause = (n: number) => new Promise((r) => setTimeout(r, n));
async function until<T>(read: () => T, message: string, ms = 20000) {
  const end = Date.now() + ms;
  do {
    const v = read();
    if (v) return v;
    await pause(350);
  } while (Date.now() < end);
  throw Error(message);
}
let chunks: BlobPart[] = [],
  files: File[] = [],
  cover: File | undefined,
  video = false,
  phase = "idle";
const tabs = ".creator-tab,.tab-item,[role=tab],button,span";
const titleInput = () =>
  find<HTMLInputElement>(
    'input[placeholder*="标题"],.title-container input,.d-input input[type=text]',
  );
const editor = () =>
  find(
    ".tiptap[contenteditable=true],.ql-editor[contenteditable=true],[contenteditable=true][role=textbox],.ProseMirror[contenteditable=true]",
  );
function submitButton() {
  const host = document.querySelector<HTMLElement>("xhs-publish-btn");
  if (!host) return find<HTMLButtonElement>("button,.publishBtn", /^发布$/);
  if (
    host.getAttribute("submit-disabled") === "true" ||
    host.getAttribute("submit-loading") === "true" ||
    host.getAttribute("is-publish") === "false"
  )
    return;
  const root = chrome.dom.openOrClosedShadowRoot(host) ?? host;
  // 同一组件还包含暂存按钮，不能按按钮顺序或坐标选择。
  const matches = [
    ...root.querySelectorAll<HTMLElement>(
      "button,[role=button],.publishBtn,.publish-btn,span,div",
    ),
  ].filter((e) => visible(e) && e.innerText.replace(/\s/g, "") === "发布");
  const target =
    matches.find((e) => e.matches("button,[role=button]")) ?? matches.at(-1);
  if (target && !target.closest("[disabled],[aria-disabled=true]"))
    return target as HTMLButtonElement;
}
function feedback(re: RegExp) {
  return [
    ...document.querySelectorAll<HTMLElement>(
      "[role=alert],[role=status],.d-message,.el-message,.toast,h1,h2,h3,button,span,p,div",
    ),
  ].some(
    (e) =>
      !e.closest("[contenteditable]") &&
      e.childElementCount === 0 &&
      re.test(e.textContent?.trim() || "") &&
      visible(e),
  );
}
const success = () => feedback(/^(发布成功|笔记已发布|笔记发布成功)[！!。]?$/);
const blocked = () =>
  find(
    "iframe[src*=captcha],.captcha-container,[class*=captcha-modal],.login-container",
  ) || feedback(/^(请完成验证|请先登录|安全验证)$/);
const normalize = (s: string) =>
  s
    .replace(/[\u200b\r]/g, "")
    .replace(/\n+/g, "\n")
    .trim();
function linkedTopics(body: HTMLElement) {
  return [
    ...body.querySelectorAll<HTMLElement>("a.tiptap-topic[data-topic]"),
  ].map((el) => {
    const topic = JSON.parse(el.dataset.topic!);
    // 平台部分有效话题只有 ID，link 为空。
    return topic.id ? topic.name : null;
  });
}
function valid(title: string, content: string, topics: string[]) {
  const body = editor();
  if (!body || titleInput()?.value !== title) return false;
  const linked = linkedTopics(body);
  if (
    linked.length !== topics.length ||
    topics.some((name, i) => linked[i] !== name)
  )
    return false;
  const text = normalize(body.innerText.replace(/\u00a0/g, " "));
  const suffix = [
    ...body.querySelectorAll<HTMLElement>("a.tiptap-topic[data-topic]"),
  ]
    .map(
      (e, i) =>
        "#" + topics[i] + (e.innerText.endsWith("[话题]#") ? "[话题]#" : ""),
    )
    .join(" ");
  return (
    text.endsWith(suffix) &&
    normalize(text.slice(0, text.length - suffix.length)) === normalize(content)
  );
}
async function linkTopics(body: HTMLElement, topics: string[]) {
  for (const [index, name] of topics.entries()) {
    const message =
      "未能关联 #" + name + "，已暂停发布，请在创作页手动选择话题";
    body.focus();
    const range = document.createRange();
    // 光标必须位于末段内，否则编辑器会沿用上一段的 @ 提及位置。
    const last = body.lastElementChild ?? body;
    range.selectNodeContents(last);
    if (last.lastChild?.nodeName === "BR") range.setEndBefore(last.lastChild);
    range.collapse(false);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    if (index && !/\s$/.test(body.textContent || ""))
      document.execCommand("insertText", false, " ");
    await pause(300);

    const button = find("#topicBtn");
    if (!button) throw Error(message);
    button.click();
    await until(
      () => body.querySelector(".suggestion")?.textContent === "#",
      message,
      2500,
    );
    document.execCommand("insertText", false, name);
    const option = await until(
      () =>
        [...document.querySelectorAll<HTMLElement>(".items .item .name")]
          .find((e) => visible(e) && e.innerText.trim() === "#" + name)
          ?.closest<HTMLElement>(".item"),
      message,
      5000,
    );
    option.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    if (option.isConnected && linkedTopics(body).length === index)
      option.click();
    await until(() => linkedTopics(body)[index] === name, message, 3000);
  }
}
function upload(input: HTMLInputElement, items: File[]) {
  const dt = new DataTransfer();
  items.forEach((f) => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
function mediaReady(count: number) {
  if (blocked() || feedback(/^(上传中|正在上传|处理中|转码中)/)) return false;
  if (video)
    return (
      !!find("video,.video-preview,.stage .cover-container,.cover-container") ||
      feedback(/^(重新上传|上传成功)$/)
    );
  for (const selector of [
    ".img-preview-area .pr",
    ".img-preview-item",
    ".img-preview-area .img-item",
    ".image-item",
    ".upload-list-item",
  ]) {
    const previews = [
      ...document.querySelectorAll<HTMLElement>(selector),
    ].filter(visible);
    if (previews.length) return previews.length === count;
  }
  return false;
}
let uploadCount = 0;
async function handle(m: any) {
  if (m.type === "success") return bili ? posted() : success();
  if (bili && m.type === "ready") return biliReady();
  if (m.type === "ready")
    return (
      location.pathname.startsWith("/publish") &&
      !blocked() &&
      !!(
        find(tabs, /上传图文|上传视频/) ||
        document.querySelector("input[type=file]")
      )
    );
  if (m.type === "begin") {
    if (
      phase !== "idle" ||
      (bili
        ? !biliReady() || !m.video
        : !location.pathname.startsWith("/publish"))
    )
      throw Error("该页面已有任务");
    phase = "receiving";
    video = m.video;
    if (bili) return;
    find(tabs, video ? /^上传视频$/ : /^上传图文$/)?.click();
    await pause(500);
    return;
  }
  if (phase === "receiving") {
    if (m.type === "chunk") {
      chunks.push(Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0)));
      return;
    }
    if (m.type === "file") {
      const file = new File(
        chunks,
        "media-" + files.length + "." + m.mime.split("/")[1],
        { type: m.mime },
      );
      chunks = [];
      if (!file.size || file.size !== m.size) throw Error("素材传输不完整");
      if (m.cover) cover = file;
      else files.push(file);
      return;
    }
    if (m.type === "fill" && files.length) {
      phase = "uploading";
      if (bili) {
        try {
          await fillBili(m, files[0], cover);
          phase = m.fillOnly ? "filled" : "checked";
          return;
        } finally {
          files = [];
          cover = undefined;
        }
      }
      const input = await until(
        () =>
          [
            ...document.querySelectorAll<HTMLInputElement>("input[type=file]"),
          ].find(
            (e) =>
              (video ? /video|mp4/i : /image|jpg|png/i).test(e.accept) &&
              !e.closest("[hidden]"),
          ),
        "未找到对应上传入口",
      );
      if (titleInput()?.value || editor()?.innerText.trim())
        throw Error("创作页已有内容，请核查草稿");
      upload(input, files);
      await until(
        () => {
          if (/上传失败|格式不支持|上传出错/.test(document.body.innerText))
            throw Error("素材上传失败");
          return titleInput() && editor() && mediaReady(files.length);
        },
        "未能确认全部素材上传，请核查创作页",
        240000,
      );
      uploadCount = files.length;
      files = [];

      const title = titleInput()!,
        body = editor()!;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(title, m.title);
      title.dispatchEvent(new Event("input", { bubbles: true }));
      title.dispatchEvent(new Event("change", { bubbles: true }));
      body.focus();
      const selection = getSelection()!;
      selection.selectAllChildren(body);
      document.execCommand(
        "insertText",
        false,
        m.body + (m.topics.length ? "\n\n " : ""),
      );
      body.blur();
      await pause(800);
      if (cover) {
        const edit =
          document.querySelector<HTMLElement>(
            ".cover-plugin-preview .cover-edit-entry",
          ) ?? find("button,span", /^(编辑封面|修改封面)$/);
        if (!edit) throw Error("未找到视频封面入口，请手动设置");
        const preview = edit.closest<HTMLElement>(".default--ai-cover-layout");
        const original = preview?.style.backgroundImage;
        preview?.scrollIntoView({ block: "center" });
        preview?.dispatchEvent(new MouseEvent("mouseenter"));
        await pause(400);
        edit.click();
        await pause(500);
        if (!document.querySelector(".cover-choose-container"))
          find(tabs, /^上传封面$/)?.click();
        await pause(1200);
        if (
          !document.querySelector(
            ".mojito-container,.cover-editor,[role=dialog],.cover-choose-container",
          )
        )
          preview?.querySelector<HTMLElement>(".operator")?.click();
        const picker = await until(
          () =>
            document.querySelector<HTMLInputElement>(
              ".cover-choose-container .upload-btn input[type=file],.cover-editor input[type=file],[role=dialog] input[type=file][accept*=image]",
            ),
          "封面编辑器未打开，请在创作页手动设置封面和话题",
        );
        upload(picker, [cover]);
        await pause(1500);
        const confirm = await until(
          () =>
            find(
              ".mojito-container .bottom-content button:enabled,[role=dialog] button:enabled,.cover-editor button:enabled",
              /^(确定|完成|保存)$/,
            ),
          "请手动确认封面",
        );
        confirm.click();
        await until(
          () =>
            !visible(confirm) && !visible(picker) && !find(".mojito-container"),
          "请检查封面上传结果",
        );
        if (original)
          await until(
            () =>
              preview?.style.backgroundImage &&
              preview.style.backgroundImage !== original,
            "未确认封面更新，请人工检查",
          );
        if (feedback(/^(封面上传失败|上传失败)/))
          throw Error("封面上传失败，请检查创作页");
      }
      cover = undefined;
      body.focus();
      await linkTopics(body, m.topics);
      body.blur();
      if (m.fillOnly) return;
      submitButton()?.scrollIntoView({ block: "nearest" });
      await pause(1000);
      await until(
        () =>
          mediaReady(uploadCount) &&
          valid(m.title, m.body, m.topics) &&
          submitButton() &&
          !submitButton()?.disabled,
        "未能确认可发布状态，请检查创作页",
        60000,
      );
      phase = "checked";
      return;
    }
  }
  if (m.type === "submit" && phase === "checked") {
    if (bili) {
      phase = "submitted";
      return submitBili(m);
    }
    const button = submitButton();
    if (
      !button ||
      button.disabled ||
      button.getAttribute("aria-disabled") === "true" ||
      !mediaReady(uploadCount) ||
      success() ||
      !valid(m.title, m.body, m.topics)
    )
      return "failed";
    phase = "submitted";
    button.click();
    return until(
      () => (success() ? "success" : feedback(/^发布失败/) ? "failed" : null),
      "提交结果未知",
      45000,
    );
  }
  throw Error("发布页面状态已变化，请核查");
}
chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (
    from.id !== chrome.runtime.id ||
    !from.url?.startsWith(chrome.runtime.getURL("index.html")) ||
    !["success", "ready", "begin", "chunk", "file", "fill", "submit"].includes(
      m.type,
    )
  )
    return;
  handle(m).then(
    (value) => reply({ value }),
    (e) => reply({ error: e.message }),
  );
  return true;
});
