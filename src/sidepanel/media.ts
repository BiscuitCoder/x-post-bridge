export function video(
  url: string,
  signal: AbortSignal,
  progress: (text: string) => void,
) {
  let frame: { image: Blob; time: number } | undefined;
  return new Promise<{ file: Blob; frame?: typeof frame }>(
    (resolve, reject) => {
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
        if (m.analyzing) progress("正在用 FFmpeg 选取封面…");
        if (m.jpeg)
          frame = {
            image: new Blob(
              [Uint8Array.from(atob(m.jpeg), (c) => c.charCodeAt(0))],
              { type: "image/jpeg" },
            ),
            time: m.time,
          };
        if (m.chunk) {
          parts.push(Uint8Array.from(atob(m.chunk), (c) => c.charCodeAt(0)));
          port.postMessage({});
          return;
        }
        if (m.done || m.error) {
          signal.removeEventListener("abort", stop);
          port.disconnect();
          const file = new Blob(parts, { type: "video/mp4" });
          if (m.done && size && file.size === size) resolve({ file, frame });
          else reject(Error(m.error || "视频传输不完整"));
        }
      });
      port.postMessage({ url, analyze: true });
    },
  );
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

// 用缩略图评分，仅把入选帧按原比例导出，避免保留整段解码数据。
export async function bestFrame(file: Blob, signal: AbortSignal) {
  const player = document.createElement("video"),
    url = URL.createObjectURL(file);
  player.muted = true;
  function wait(event: string) {
    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        player.removeEventListener(event, ok);
        player.onerror = null;
        signal.removeEventListener("abort", fail);
      };
      const ok = () => {
          cleanup();
          resolve();
        },
        fail = () => {
          cleanup();
          reject(Error("视频解码失败"));
        };
      const timer = setTimeout(fail, 5000);
      player.addEventListener(event, ok);
      player.onerror = fail;
      signal.addEventListener("abort", fail, { once: true });
    });
  }
  try {
    const loaded = wait("loadedmetadata");
    player.src = url;
    await loaded;
    if (!Number.isFinite(player.duration) || !player.videoWidth) throw Error();
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 100;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    async function seek(time: number) {
      if (signal.aborted) throw Error();
      const ready = wait("seeked");
      player.currentTime = time;
      await ready;
    }
    let best = -Infinity,
      time = 0;
    const count = Math.min(18, Math.max(4, Math.ceil(player.duration * 2)));
    for (let i = 0; i < count; i++) {
      await seek(player.duration * (0.05 + (0.9 * (i + 0.5)) / count));
      ctx.drawImage(player, 0, 0, 160, 100);
      const pixels = ctx.getImageData(0, 0, 160, 100).data;
      const light = new Float32Array(16000);
      let sum = 0,
        sq = 0,
        edges = 0,
        clipped = 0;
      for (let j = 0; j < light.length; j++) {
        const k = j * 4,
          v = 0.299 * pixels[k] + 0.587 * pixels[k + 1] + 0.114 * pixels[k + 2];
        light[j] = v;
        sum += v;
        sq += v * v;
        if (v < 14 || v > 242) clipped++;
        if (j > 160 && j % 160)
          edges += Math.abs(v - light[j - 1]) + Math.abs(v - light[j - 160]);
      }
      const mean = sum / light.length;
      const score =
        edges / 16000 +
        Math.sqrt(Math.max(0, sq / 16000 - mean * mean)) * 0.4 -
        Math.abs(mean - 127) * 0.11 -
        (clipped / 16000) * 45;
      if (score > best) {
        best = score;
        time = player.currentTime;
      }
    }
    await seek(time);
    const scale = Math.min(
      1,
      1920 / Math.max(player.videoWidth, player.videoHeight),
    );
    canvas.width = Math.round(player.videoWidth * scale);
    canvas.height = Math.round(player.videoHeight * scale);
    ctx.drawImage(player, 0, 0, canvas.width, canvas.height);
    const image = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error())),
        "image/jpeg",
        0.92,
      ),
    );
    return { image, time };
  } finally {
    player.removeAttribute("src");
    player.load();
    URL.revokeObjectURL(url);
  }
}
