import { biliZones, biliSeason } from "../types";
import { useEffect, useRef, useState } from "react";
import type { Tweet, Settings, Note } from "../types";
import { draw, rewrite } from "../ai/provider";
import { bestFrame, poster, photo, video } from "./media";
import { publish } from "./publish";

const labels = { xhs: "小红书", bili: "B 站视频" };
type Channel = keyof typeof labels;
function Preview({ file }: { file: Blob }) {
  const [src, set] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return file.type.startsWith("video/") ? (
    <video controls src={src} className="w-full max-h-72 rounded-xl bg-black" />
  ) : (
    <img
      src={src}
      alt="封面预览"
      className="w-full max-h-72 rounded-xl object-contain bg-zinc-50"
    />
  );
}
export function Editor({
  tweet,
  settings,
  configure,
  busy,
  setBusy,
}: {
  tweet: Tweet;
  settings: Settings;
  configure: () => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
}) {
  const api = settings.accounts[settings.provider],
    image = settings.accounts.封面;
  const [note, set] = useState<Note>({
    title: "",
    content: tweet.text,
    tags: [],
    coverPrompt: "",
    coverTitle: "",
  });
  const [images, order] = useState(tweet.images),
    [clip, setClip] = useState<Blob>(),
    [cover, replace] = useState<Blob | null>(null),
    [local, cache] = useState<Blob>();
  const [frame, setFrame] = useState<Awaited<ReturnType<typeof bestFrame>>>();
  const [useFrame, selectFrame] = useState(true);
  useEffect(() => {
    if (!clip || frame) return;
    const c = new AbortController();
    info("正在本地分析视频帧…");
    bestFrame(clip, c.signal)
      .then((f) => {
        if (!c.signal.aborted) {
          setFrame(f);
          info("");
        }
      })
      .catch(() => {
        if (!c.signal.aborted) info("无法抽帧，使用平台默认封面");
      });
    return () => c.abort();
  }, [clip]);
  const [signed, sign] = useState(true),
    [message, tell] = useState(""),
    [mediaInfo, info] = useState(""),
    [working, work] = useState(false),
    [loaded, ready] = useState(false),
    [tags, tag] = useState("");
  const channels: Channel[] = tweet.video ? ["xhs", "bili"] : ["xhs"];
  const [selected, select] = useState({ xhs: true, bili: false });
  const [locks, mark] = useState({ xhs: "", bili: "" });
  const [status, report] = useState({ xhs: "", bili: "" });
  const targets = channels.filter((ch) => selected[ch] && !locks[ch]);
  const draft = "draft:" + tweet.url;
  const keys = { xhs: "posted:" + tweet.url, bili: "posted:bili:" + tweet.url };
  const [zone, setZone] = useState("");
  const recommended =
    note.zone && biliZones.includes(note.zone) ? note.zone : "";
  const targetZone = biliZones.includes(zone) ? zone : recommended;

  const configured = !!(api.key && api.model),
    pure = !tweet.video && !images.length;
  const previousConfigured = useRef(configured);
  useEffect(() => {
    if (
      !previousConfigured.current &&
      configured &&
      loaded &&
      tweet.text &&
      !note.title &&
      note.content === tweet.text &&
      !tags
    )
      void generate();
    previousConfigured.current = configured;
  }, [configured]);
  function edit(change: Partial<Note>) {
    set((n) => ({ ...n, ...change }));
  }
  async function generate(signal = AbortSignal.timeout(90000)) {
    work(true);
    tell("正在生成文案…");
    try {
      const n = await rewrite(
        api,
        tweet.text,
        settings.prompt,
        signal,
        tweet.video,
      );
      set(n);
      tag(n.tags.map((t) => "#" + t).join(" "));
      tell("");
    } catch (e) {
      tell(String(e));
    } finally {
      work(false);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    void (async () => {
      const stored = await chrome.storage.session.get([
        draft,
        ...Object.values(keys),
      ]);
      if (c.signal.aborted) return;
      const saved = stored[draft] as
        | {
            note: Note;
            tags: string;
            signed: boolean;
            images: string[];
            source: string;
            zone?: string;
          }
        | undefined;
      mark({
        xhs: String(stored[keys.xhs] || ""),
        bili: String(stored[keys.bili] || ""),
      });
      if (
        saved?.source === tweet.text &&
        saved.images.every((url) => tweet.images.includes(url))
      ) {
        setZone(saved.zone ?? "");
        set(saved.note);
        tag(saved.tags);
        sign(saved.signed);
        if (saved.images.length === tweet.images.length) order(saved.images);
      } else if (configured && tweet.text) void generate(c.signal);
      ready(true);
    })();
    return () => c.abort();
  }, [draft]);
  useEffect(() => {
    const c = new AbortController();
    void (async () => {
      if (tweet.video) {
        info("正在下载视频…");
        try {
          const result = await video(tweet.url, c.signal, info);
          setFrame(result.frame);
          setClip(result.file);
          info("");
        } catch (e) {
          info(String(e));
        }
      }
    })();
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (loaded && !working)
      void chrome.storage.session
        .set({
          [draft]: { source: tweet.text, note, tags, signed, images, zone },
        })
        .catch(() => tell("当前会话存储已满，请勿关闭侧栏"));
  }, [loaded, working, note, tags, signed, images, zone]);
  useEffect(() => {
    if (!pure) return;
    cache(undefined);
    let cancel = false;
    void poster(note.coverTitle || note.title || tweet.text).then((b) => {
      if (!cancel) cache(b);
    });
    return () => {
      cancel = true;
    };
  }, [pure, note.title, note.coverTitle]);
  const topics = [...new Set(tags.split(/[\s#]+/).filter(Boolean))];
  const content = [note.content.trim(), signed ? "来源：" + tweet.author : ""]
    .filter(Boolean)
    .join("\n\n");
  const body = !selected.xhs
    ? content
    : [content, topics.map((t) => "#" + t).join(" ")]
        .filter(Boolean)
        .join("\n\n");
  async function aiCover() {
    work(true);
    tell("正在绘制封面…");
    try {
      replace(await draw(image, note.coverPrompt || note.title));
      tell("");
    } catch (e) {
      tell(String(e));
    } finally {
      work(false);
    }
  }
  async function post(fillOnly: boolean) {
    if (busy || !targets.length) return;
    setBusy(true);
    tell("正在准备素材…");
    report({ xhs: "", bili: "" });
    try {
      const files = await Promise.all(images.map(photo));
      if (clip) files.push(clip);
      if (!tweet.video && (cover || pure)) files.unshift((cover || local)!);
      tell("");
      await Promise.all(
        targets.map(async (ch) => {
          const lockKey = keys[ch];
          const progress = (text: string) =>
            report((prev) => ({ ...prev, [ch]: text }));
          try {
            await navigator.locks.request(lockKey, async () => {
              const previous = (await chrome.storage.session.get(lockKey))[
                lockKey
              ];
              if (previous) {
                mark((prev) => ({ ...prev, [ch]: String(previous) }));
                return;
              }
              await publish(
                files,
                tweet.video
                  ? (cover ?? (useFrame ? (frame?.image ?? null) : null))
                  : null,
                note.title.trim(),
                content,
                topics,
                fillOnly,
                ch === "bili"
                  ? { source: tweet.url, season: biliSeason, zone: targetZone }
                  : undefined,
                progress,
                async (state) => {
                  await chrome.storage.session.set({ [lockKey]: state });
                  mark((prev) => ({ ...prev, [ch]: state }));
                },
              );
            });
            progress(fillOnly ? "已填入创作页，尚未发布" : "");
          } catch (e) {
            progress(String(e));
          }
        }),
      );
    } catch (e) {
      tell(String(e));
    } finally {
      setBusy(false);
    }
  }
  const invalid =
    !targets.length ||
    !loaded ||
    working ||
    busy ||
    !note.title.trim() ||
    !note.content.trim() ||
    (tweet.video && (!clip || mediaInfo.startsWith("正在"))) ||
    (pure && !local) ||
    !!(tweet.video && images.length);
  return (
    <>
      <main>
        <fieldset
          disabled={busy || working || !loaded}
          className="grid min-w-0 gap-4"
        >
          <details>
            <summary className="text-sm">原始推文　{tweet.author}</summary>
            <div className="whitespace-pre-wrap break-words py-2">
              {tweet.text}
            </div>
            <a
              className="text-rose-600"
              href={tweet.url}
              target="_blank"
              rel="noreferrer"
            >
              查看原文 ↗
            </a>
          </details>
          {!configured && (
            <button className="rounded-xl bg-rose-50 py-3" onClick={configure}>
              设置文字模型，开启自动改写
            </button>
          )}
          <label>
            <span className="float-right text-xs text-zinc-500">
              {[...note.title].length} {selected.xhs ? "/ 20" : "字"}
            </span>
            标题
            <input
              placeholder="输入笔记标题"
              value={note.title}
              onChange={(e) => edit({ title: e.target.value })}
            />
          </label>
          <div>
            <button
              className="float-right text-xs"
              disabled={!configured || !tweet.text}
              onClick={() => generate()}
            >
              重新生成
            </button>
            <label>
              正文
              <textarea
                rows={5}
                value={note.content}
                onChange={(e) => edit({ content: e.target.value })}
              />
            </label>
          </div>
          <label>
            标签
            <input
              value={tags}
              placeholder="#效率工具 #分享"
              onChange={(e) => tag(e.target.value)}
            />
          </label>
          <label className="break-all">
            <input
              type="checkbox"
              checked={signed}
              className="accent-rose-600"
              onChange={(e) => sign(e.target.checked)}
            />{" "}
            保留原作者署名（仅账号）
          </label>
          <details>
            <summary className="text-sm">
              查看发布正文 · {[...body].length} 字
            </summary>
            <div className="mt-3 break-words whitespace-pre-wrap">{body}</div>
          </details>
          {clip && <Preview file={clip} />}
          {tweet.video && (
            <>
              <p>{mediaInfo}</p>
              {!clip && !mediaInfo.includes("正在") && (
                <label>
                  选择本地视频
                  <input
                    type="file"
                    accept="video/mp4"
                    onChange={(e) => {
                      setClip(e.target.files?.[0]);
                      info("");
                    }}
                  />
                </label>
              )}
            </>
          )}
          {tweet.video && images.length > 0 && <p>暂不支持图片与视频混发</p>}
          {frame && !cover && (
            <>
              <label>
                <input
                  type="checkbox"
                  className="accent-rose-600"
                  checked={useFrame}
                  onChange={(e) => selectFrame(e.target.checked)}
                />{" "}
                使用推荐帧作封面 · {frame.time.toFixed(1)} 秒
              </label>
              {useFrame && <Preview file={frame.image} />}
            </>
          )}
          {cover ? (
            <Preview file={cover} />
          ) : pure && local ? (
            <Preview file={local} />
          ) : images.length > 0 ? (
            <img
              className="w-full rounded-xl max-h-72 object-contain bg-zinc-50"
              alt="原图封面"
              src={images[0]}
            />
          ) : null}
          {images.length > 1 && (
            <div className="flex gap-2">
              {images.map((url, i) => (
                <button
                  className="w-1/5"
                  key={url}
                  title="移至首图"
                  onClick={() =>
                    order([url, ...images.filter((u) => u !== url)])
                  }
                >
                  <img
                    className={
                      "rounded-lg aspect-square object-cover " +
                      (!i ? "ring-2 ring-rose-500" : "")
                    }
                    alt={"图片 " + (i + 1)}
                    src={url}
                  />
                </button>
              ))}
            </div>
          )}
          {pure && !cover && (
            <label>
              封面短标题
              <input
                maxLength={36}
                placeholder="默认使用笔记标题"
                value={note.coverTitle}
                onChange={(e) => edit({ coverTitle: e.target.value })}
              />
            </label>
          )}
          {image.key && image.model && (
            <details>
              <summary className="text-sm">AI 封面</summary>
              <textarea
                aria-label="封面描述"
                value={note.coverPrompt}
                onChange={(e) => edit({ coverPrompt: e.target.value })}
              />
              <div className="flex justify-between mt-2">
                <button
                  disabled={!note.coverPrompt && !note.title}
                  onClick={aiCover}
                >
                  生成封面
                </button>
                {cover && (
                  <button onClick={() => replace(null)}>恢复默认</button>
                )}
              </div>
            </details>
          )}
          <fieldset className="grid gap-3 border-t border-zinc-100 pt-3">
            <legend className="font-semibold pr-2">分享渠道</legend>
            <div className="flex gap-2">
              {channels.map((ch) => (
                <label
                  key={ch}
                  className="flex flex-1 cursor-pointer gap-2 items-center rounded-xl border border-zinc-200 p-3 has-checked:bg-rose-50 has-checked:border-rose-300"
                >
                  <input
                    type="checkbox"
                    className="accent-rose-600"
                    checked={selected[ch]}
                    onChange={(e) =>
                      select({ ...selected, [ch]: e.target.checked })
                    }
                  />
                  {labels[ch]}
                </label>
              ))}
            </div>
            {!selected.xhs && !selected.bili && <p>请选择分享渠道</p>}
            {selected.bili && selected.xhs && (
              <p>
                共用标题、正文和封面。标签分别填入小红书话题和 B 站视频标签。
              </p>
            )}
          </fieldset>
          {selected.bili && (
            <>
              <p>
                仅供有权转载的视频。投稿类型为转载，来源栏将填写原帖链接。上传前请确认同意
                B 站使用协议及社区公约。
              </p>
              <label>
                视频分区 ·{" "}
                {biliZones.includes(zone)
                  ? "手动指定"
                  : recommended
                    ? "AI 推荐"
                    : "自动选择"}
                <select
                  aria-label="视频分区"
                  value={targetZone}
                  onChange={(e) => setZone(e.target.value)}
                >
                  <option value="">采用 B 站已选分区</option>
                  {biliZones.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <p>加入合集 · {biliSeason}</p>
              {zone && (
                <button onClick={() => setZone("")}>恢复自动分区</button>
              )}
            </>
          )}
        </fieldset>
      </main>
      <footer>
        <div className="w-full grid gap-1" role="status">
          {message && <p>{message}</p>}
          {channels.map((ch) => {
            const text =
              busy && status[ch] ? status[ch] : locks[ch] || status[ch];
            if (!text) return null;
            return (
              <div key={ch} className="flex items-center justify-between gap-2">
                <p>
                  <strong>{labels[ch]}</strong> · {text}
                </p>
                {locks[ch] && !busy && (
                  <button
                    className="text-xs"
                    onClick={async () => {
                      if (
                        !confirm(
                          "确认已核查" +
                            labels[ch] +
                            "创作中心，解除防重复发布锁？",
                        )
                      )
                        return;
                      await chrome.storage.session.remove(keys[ch]);
                      mark((prev) => ({ ...prev, [ch]: "" }));
                      report((prev) => ({ ...prev, [ch]: "" }));
                    }}
                  >
                    已核查，解锁
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {targets.length > 0 && (
          <>
            <button disabled={invalid} onClick={() => post(true)}>
              仅填入创作页
            </button>
            <button
              className="primary"
              disabled={invalid || (targets.includes("bili") && !topics.length)}
              onClick={() => post(false)}
            >
              {busy
                ? "处理中…"
                : targets.length === 2
                  ? "同时发布到两个平台"
                  : targets[0] === "bili"
                    ? "投稿到 B 站"
                    : "发布到小红书"}
            </button>
          </>
        )}
      </footer>
    </>
  );
}
