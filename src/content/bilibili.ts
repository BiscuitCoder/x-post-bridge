type Post = {
  title: string;
  body: string;
  topics: string[];
  bili: { zone: string; season: string; source: string };
  fillOnly?: boolean;
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function find<T extends HTMLElement = HTMLElement>(
  selector: string,
  label?: string,
) {
  return [...document.querySelectorAll<T>(selector)].find(
    (e) =>
      e.getClientRects().length && (!label || e.innerText.trim() === label),
  );
}
async function wait<T>(get: () => T, field: string, ms = 8000) {
  const end = Date.now() + ms;
  do {
    if (/上传失败|上传出错/.test(document.body.innerText))
      throw Error("B 站视频上传失败");
    const value = get();
    if (value) return value;
    await pause(300);
  } while (Date.now() < end);
  throw Error("未确认" + field + "，请在 B 站投稿页手动核对");
}
const videoInput = () =>
  document.querySelector<HTMLInputElement>(
    ".bcc-upload-wrapper input[type=file][multiple],input[type=file][accept*=video]",
  );
const title = () =>
  find<HTMLInputElement>("input[placeholder*=标题],.video-title input");
const source = () =>
  find<HTMLInputElement>(
    "input[placeholder*=来源],input[placeholder*=出处],input[placeholder*=转载],.source-input input",
  );
const description = () =>
  find<HTMLElement>(
    ".ql-editor[contenteditable=true],.desc-v2-container [contenteditable=true],textarea[placeholder*=简介],.desc-container textarea",
  );
const zone = () =>
  find(
    ".select-controller,.type-container .bcc-select,.partition-select,[data-label=分区]",
  );
function selectedZone() {
  const el = zone();
  const value = (
    el?.querySelector("input")?.value ||
    el?.innerText ||
    ""
  ).trim();
  if (!value || /选择|推荐分区|^分区$/.test(value)) return "";
  return (
    value
      .split(/[/＞>\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .at(-1) ?? ""
  );
}
const seasonSelected = (biliSeason: string) =>
  find(".season-enter-text-name", biliSeason);
let confirmedZone = "";
let confirmedCover = "";
function coverPreview() {
  const slot = find(".cover-main .cover-slot");
  if (!slot || find(".cover-main .cover-empty")) return "";
  const img = find<HTMLImageElement>(
    ".cover-main .cover-slot img[src]:not([alt=add])",
  );
  if (img?.complete && img.naturalWidth) return img.currentSrc;
  const background = getComputedStyle(
    slot.querySelector("[style*=background-image]") ?? slot,
  ).backgroundImage;
  return background.startsWith("url(") ? background : "";
}
const submit = () => find("button,.submit-add,[role=button]", "立即投稿");
const posted = () => !!find("h1,h2,h3,.success-title,div,span", "投稿成功");
function input(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    el instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
function upload(el: HTMLInputElement, file: File) {
  const dt = new DataTransfer();
  dt.items.add(file);
  el.files = dt.files;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
function hasTag(name: string) {
  return !!find(
    ".label-item-v2-content,.label-item .label-item-content,.label-item,.tag-item,.bcc-tag,.tag-container .tag",
    name,
  );
}
const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
function valid(m: Post) {
  const desc = description(),
    button = submit();
  return (
    title()?.value === m.title &&
    source()?.value === m.bili.source &&
    normalize(
      desc instanceof HTMLTextAreaElement
        ? desc.value
        : (desc?.innerText ?? ""),
    ) === normalize(m.body) &&
    (!confirmedCover || coverPreview() === confirmedCover) &&
    !!confirmedZone &&
    !!seasonSelected(m.bili.season) &&
    selectedZone() === confirmedZone &&
    m.topics.length > 0 &&
    m.topics.every(hasTag) &&
    !!button &&
    !button.matches(":disabled,.disabled,[aria-disabled=true]") &&
    !find("[role=dialog],iframe[src*=captcha]") &&
    /上传完成|上传成功|上传完毕/.test(document.body.innerText)
  );
}
export function biliReady() {
  return !!videoInput() && !title();
}
export { posted };
export async function fillBili(m: Post, video: File, cover?: File) {
  const picker = videoInput();
  if (
    !picker ||
    !biliReady() ||
    !video.type.startsWith("video/") ||
    !m.bili?.source
  )
    throw Error("请打开空白视频投稿页");
  upload(picker, video);
  const heading = await wait(title, "视频标题", 60000);
  input(heading, m.title);
  const desc = await wait(description, "视频简介");
  if (desc instanceof HTMLTextAreaElement) input(desc, m.body);
  else {
    desc.focus();
    getSelection()?.selectAllChildren(desc);
    document.execCommand("insertText", false, m.body);
    desc.blur();
  }
  const declaration = find<HTMLInputElement>("input[placeholder*=创作声明]");
  if (declaration && declaration.value !== "内容为转载") {
    declaration.click();
    (
      await wait(
        () => find(".bcc-option span,.bcc-option,.bcc-option *", "内容为转载"),
        "转载声明",
      )
    ).click();
    await wait(() => declaration.value === "内容为转载", "创作声明选中状态");
  } else if (!source())
    find("label,.check-radio,.radio-item,[role=radio],span", "转载")?.click();
  const origin = await wait(source, "转载来源输入框");
  input(origin, m.bili.source);
  if (m.bili.zone && selectedZone() !== m.bili.zone) {
    const select = await wait(zone, "分区选择器");
    select.click();
    const option = await wait(
      () =>
        find(
          ".drop-list-v2-item .item-cont-main,.drop-list-v2-item,.drop-list-v2-item-name,.bcc-option,[role=option],.type-list-item",
          m.bili.zone,
        ),
      "分区「" + m.bili.zone + "」",
    );
    option.click();
    await wait(
      () => selectedZone() === m.bili.zone,
      "分区「" + m.bili.zone + "」选中状态",
    );
  }
  const biliSeason = m.bili.season;
  const season = await wait(() => find(".season-enter"), "加入合集入口");
  if (!seasonSelected(m.bili.season)) {
    season.click();
    (
      await wait(
        () => find(".season-item-title", biliSeason),
        "合集「" + biliSeason + "」",
      )
    ).click();
    await wait(
      () => seasonSelected(m.bili.season),
      "合集「" + biliSeason + "」选中状态",
    );
  }
  confirmedCover = "";
  if (cover) {
    // 等视频处理完再替换封面，避免系统推荐图在上传结束时覆盖选帧。
    await wait(
      () => /上传完成|上传成功|上传完毕/.test(document.body.innerText),
      "视频上传完成",
      300000,
    );
    const slot = await wait(
      () => find(".cover-main .cover-slot"),
      "投稿封面入口",
    );
    const previous = coverPreview();
    slot.scrollIntoView({ block: "center" });
    for (const type of ["mouseover", "mouseenter"])
      slot.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    await pause(250);
    const entry =
      find(".cover-main .cover-empty-pill") ??
      [...slot.querySelectorAll<HTMLElement>("button,span,div")].find(
        (e) =>
          e.getClientRects().length &&
          /^(更换|修改|编辑|添加)封面$/.test(e.innerText.trim()),
      ) ??
      slot;
    entry.click();
    const editor = await wait(() => find(".cover-editor"), "封面制作窗口");
    const picker = await wait(
      () =>
        editor.querySelector<HTMLInputElement>(
          ".cover-upload input[type=file],.upload-area ~ input[type=file],input[type=file][accept*=image]",
        ),
      "封面制作中的上传封面入口",
    );
    const file =
      cover.type === "image/jpeg"
        ? new File([cover], "cover.jpg", { type: cover.type })
        : cover;
    upload(picker, file);
    // 上传后编辑器会重新绘制裁剪预览，完成按钮可能稍后才可用。
    await pause(1200);
    const done = await wait(
      () => {
        const button = find(
          ".cover-editor .cover-editor-button .submit:not(.disabled):not([disabled]):not([aria-disabled=true])",
          "完成",
        );
        return button &&
          getComputedStyle(button).pointerEvents !== "none" &&
          !find(".cover-editor [aria-busy=true],.cover-editor .loading")
          ? button
          : undefined;
      },
      "封面完成按钮",
      20000,
    );
    done.click();
    confirmedCover = await wait(
      () => {
        if (editor.getClientRects().length) return "";
        const next = coverPreview();
        return next !== previous ? next : "";
      },
      "投稿页封面更新",
      30000,
    );
  }
  for (const name of m.topics) {
    for (let attempt = 0; attempt < 2 && !hasTag(name); attempt++) {
      const field = await wait(
        () =>
          find<HTMLInputElement>(
            "input[placeholder*=标签],.tag-container input,.label-input input",
          ),
        "标签输入框",
      );
      if (hasTag(name)) break;
      field.focus();
      input(field, name);
      await pause(250);
      if (hasTag(name)) break;
      if (field.isConnected && field.value === name) {
        for (const type of ["keydown", "keypress", "keyup"]) {
          if (type === "keypress" && field.value !== name) continue;
          field.dispatchEvent(
            new KeyboardEvent(type, {
              key: "Enter",
              code: "Enter",
              keyCode: 13,
              which: 13,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
      }
      // 视频识别完成时，B 站可能重建标签栏并用推荐标签覆盖输入。
      if (!attempt) await pause(900);
    }
    await wait(() => hasTag(name), "标签「" + name + "」", 3000);
  }
  await wait(
    () =>
      seasonSelected(m.bili.season) &&
      selectedZone() &&
      (!m.bili.zone || selectedZone() === m.bili.zone),
    "分区和合集",
  );
  if (title()?.value !== m.title || source()?.value !== m.bili.source)
    throw Error("请核对标题与转载来源");
  if (m.fillOnly) return;
  if (!cover)
    await wait(
      () => /上传完成|上传成功|上传完毕/.test(document.body.innerText),
      "视频上传完成",
      300000,
    );
  confirmedZone = m.bili.zone || (await wait(selectedZone, "B 站自动分区"));
  await wait(() => valid(m), "稿件内容、分区和投稿按钮");
}
export async function submitBili(m: Post) {
  if (!valid(m) || posted()) return "failed";
  submit()!.click();
  await wait(posted, "投稿结果", 45000);
  return "success";
}
