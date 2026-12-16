import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { defaults, type Tweet, type Settings } from "../types";
import { Config } from "./Settings";
import { Editor } from "./Editor";
import "./style.css";

type Picked =
  | { tweet: Tweet; id: string; error?: never }
  | { error: string; tweet?: never };
function App() {
  const [config, setConfig] = useState<Settings>(),
    [editing, settings] = useState(false),
    [picked, setPicked] = useState<Picked>(),
    [busy, setBusy] = useState(false),
    [pending, queue] = useState<Picked>();
  useEffect(() => {
    let key = "";
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[key]) queue(changes[key].newValue as Picked);
    };
    chrome.storage.session.onChanged.addListener(changed);
    void (async () => {
      key = "pick" + (await chrome.windows.getCurrent()).id;
      setPicked((await chrome.storage.session.get(key))[key] as Picked);
      setConfig(
        ((await chrome.storage.local.get("settings")).settings as Settings) ||
          defaults,
      );
    })();
    return () => chrome.storage.session.onChanged.removeListener(changed);
  }, []);
  useEffect(() => {
    if (pending && !busy) {
      setPicked(pending);
      queue(undefined);
    }
  }, [pending, busy]);
  if (!config) return <main>正在获取推文…</main>;
  return (
    <>
      <header>
        <h1 className="text-base font-bold">
          {editing ? (
            "模型设置"
          ) : (
            <>
              <img
                className="inline-block mr-2"
                width="24"
                height="24"
                src="/icons/48.png"
                alt=""
              />
              分享推文
            </>
          )}
        </h1>
        <button disabled={busy} onClick={() => settings(!editing)}>
          {editing ? "返回" : "设置"}
        </button>
      </header>
      {editing && (
        <Config
          initial={config}
          save={(s) => {
            setConfig(s);
            settings(false);
          }}
        />
      )}
      <div hidden={editing}>
        {picked?.tweet ? (
          <Editor
            key={picked.id}
            tweet={picked.tweet}
            settings={config}
            configure={() => settings(true)}
            busy={busy}
            setBusy={setBusy}
          />
        ) : (
          <main className="pt-16">
            <div className="mb-6">
              <img src="/icons/128.png" width="48" height="48" alt="" />
            </div>
            <h2 className="text-xl">{picked?.error || "从一条推文开始"}</h2>
            <p className="mt-3 mb-6 text-sm leading-6">
              在推文下方点分享图标，或打开推文详情后点扩展图标。这里会显示可以编辑的笔记。
            </p>
            <button
              className="primary"
              onClick={() => chrome.tabs.create({ url: "https://x.com/home" })}
            >
              打开 X
            </button>
            <button className="w-full mt-5" onClick={() => settings(true)}>
              配置文字模型
            </button>
          </main>
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
