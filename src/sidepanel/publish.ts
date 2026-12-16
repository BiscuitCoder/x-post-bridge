const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function publish(
  files: Blob[],
  cover: Blob | null,
  title: string,
  body: string,
  topics: string[],
  fillOnly: boolean,
  bili: { source: string; season: string; zone: string } | undefined,
  progress: (s: string) => void,
  lock: (state: string) => Promise<void>,
) {
  const video = files[0].type.startsWith("video/");
  if (bili && (!video || files.length !== 1))
    throw Error("B 站仅支持单视频投稿");
  const tab = await chrome.tabs.create({
    url: bili
      ? "https://member.bilibili.com/platform/upload/video/frame"
      : "https://creator.xiaohongshu.com/publish/publish?target=" +
        (video ? "video" : "image"),
  });
  async function send(type: string, fields: object = {}) {
    const r = await chrome.tabs.sendMessage(
      tab.id!,
      { type, ...fields },
      { frameId: 0 },
    );
    if (r?.error) throw Error(r.error);
    return r?.value;
  }
  progress("正在打开创作中心，如需登录请在页面完成");
  const until = Date.now() + 300000;
  while (!(await send("ready").catch(() => false))) {
    if (Date.now() > until) throw Error("等待登录超时，草稿已保留");
    await chrome.tabs.get(tab.id!);
    await wait(600);
  }
  await send("begin", { video });
  const all = cover ? [...files, cover] : files;
  for (const [index, file] of all.entries()) {
    for (let start = 0; start < file.size; start += 384 * 1024) {
      const bytes = new Uint8Array(
        await file.slice(start, start + 384 * 1024).arrayBuffer(),
      );
      let data = "";
      for (let i = 0; i < bytes.length; i += 8192)
        data += String.fromCharCode(...bytes.subarray(i, i + 8192));
      await send("chunk", { data: btoa(data) });
      progress(
        "正在传输素材 " +
          (index + 1) +
          "/" +
          all.length +
          " · " +
          Math.round(((start + bytes.length) / file.size) * 100) +
          "%",
      );
    }
    await send("file", {
      mime: file.type,
      size: file.size,
      cover: index === files.length,
    });
  }
  progress(
    bili
      ? "正在填写 B 站视频稿件，请勿关闭侧栏"
      : "正在上传、关联话题并核对笔记，请勿关闭侧栏",
  );
  await send("fill", { title, body, topics, fillOnly, bili });
  if (fillOnly) return;
  progress("正在提交发布…");
  await lock("提交结果未知，请到创作中心核查，勿重复发布");
  let result;
  try {
    result = await send("submit", { title, body, topics, bili });
  } catch {
    // 成功跳转会断开原页面消息通道，只查询结果，不再次点击。
    for (let i = 0; i < 8; i++) {
      await wait(700);
      if (await send("success").catch(() => false)) {
        result = "success";
        break;
      }
    }
  }
  if (result === "success") await lock(bili ? "B 站已接收投稿" : "已发布成功");
  else if (result === "failed") {
    await lock("");
    throw Error("页面拒绝发布，请检查创作中心提示");
  }
}
