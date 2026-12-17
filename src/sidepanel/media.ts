export function video(url: string, signal: AbortSignal) {
  return new Promise<Blob>((resolve, reject) => {
    const port = chrome.runtime.connectNative("local.xshare.video"),
      parts: BlobPart[] = [];
    let size = 0;
    const stop = () => {
      port.disconnect();
      reject(Error("已取消"));
    };
    signal.addEventListener("abort", stop, { once: true });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      reject(Error("视频助手未连接，请安装助手或选择本地视频"));
    });
    port.onMessage.addListener((m) => {
      if (m.size) size = m.size;
      if (m.chunk) {
        parts.push(Uint8Array.from(atob(m.chunk), (c) => c.charCodeAt(0)));
        port.postMessage({});
        return;
      }
      if (m.done || m.error) {
        signal.removeEventListener("abort", stop);
        port.disconnect();
        const file = new Blob(parts, { type: "video/mp4" });
        if (m.done && size && file.size === size) resolve(file);
        else reject(Error(m.error || "视频传输不完整"));
      }
    });
    port.postMessage({ url });
  });
}
export function poster(title: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1440;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff5e7";
  ctx.fillRect(0, 0, 1080, 1440);
  ctx.fillStyle = "#ef2245";
  ctx.fillRect(86, 160, 128, 18);
  ctx.font = "bold 110px system-ui";
  ctx.fillStyle = "#191919";
  const lines = [""];
  for (const c of [...title.trim()].slice(0, 36)) {
    if (ctx.measureText(lines.at(-1) + c).width > 900) lines.push("");
    lines[lines.length - 1] += c;
  }
  lines.forEach((l, i) =>
    ctx.fillText(l, 86, 760 + (i - (lines.length - 1) / 2) * 150),
  );
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("封面生成失败"))),
      "image/png",
    ),
  );
}
export async function photo(url: string) {
  const u = new URL(url);
  if (u.origin !== "https://pbs.twimg.com" || !u.pathname.startsWith("/media/"))
    throw Error("图片地址无效");
  const r = await fetch(url, { credentials: "omit", redirect: "error" });
  if (!r.ok || !r.headers.get("content-type")?.startsWith("image/"))
    throw Error("原图下载失败，请重试");
  return r.blob();
}
