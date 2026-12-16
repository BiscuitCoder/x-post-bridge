import { useEffect, useState } from "react";
import {
  defaults,
  presets,
  type Provider,
  type Settings,
  type Endpoint,
} from "../types";
import { origin, request } from "../ai/provider";
function Account({
  name,
  api,
  update,
}: {
  name: Provider;
  api: Endpoint;
  update: (value: Endpoint) => void;
}) {
  const [list, setList] = useState<string[]>([]),
    [status, setStatus] = useState(""),
    [show, setShow] = useState(false);
  async function load(test = false, auto = false, signal?: AbortSignal) {
    try {
      const origins = [origin(api.base)];
      if (
        auto
          ? !(await chrome.permissions.contains({ origins }))
          : !(await chrome.permissions.request({ origins }))
      ) {
        setStatus("请点击刷新授权此域名");
        return;
      }
      setStatus("连接中…");
      const result = await request(api, "models", undefined, signal);
      const models: string[] = result.data
        .map((x: { id: string }) => x.id)
        .filter(Boolean);
      if (!models.length) throw Error("模型列表为空");
      setList(models);
      setStatus(
        test ? "模型列表接口连接成功" : "已获取 " + models.length + " 个模型",
      );
    } catch (e) {
      if (!signal?.aborted) setStatus(String(e) + "，也可手填模型 ID");
    }
  }
  useEffect(() => {
    setList([]);
    setStatus("");
    if (!api.key || !api.base) return;
    const c = new AbortController(),
      timer = setTimeout(() => void load(false, true, c.signal), 800);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [api.key, api.base]);
  return (
    <>
      <label>
        Base URL
        <input
          type="url"
          placeholder="https://…/v1"
          disabled={!!presets[name]}
          value={api.base}
          onChange={(e) =>
            update({ base: e.target.value.trim(), key: "", model: "" })
          }
        />
      </label>
      <label>
        API Key
        <div className="flex gap-2">
          <input
            type={show ? "text" : "password"}
            autoComplete="off"
            value={api.key}
            onChange={(e) => update({ ...api, key: e.target.value.trim() })}
          />
          <button onClick={() => setShow(!show)}>
            {show ? "隐藏" : "显示"}
          </button>
        </div>
      </label>
      <label>
        模型 ID
        <input
          placeholder="输入或从列表选择"
          value={api.model}
          onChange={(e) => update({ ...api, model: e.target.value.trim() })}
        />
      </label>
      {list.length > 0 && (
        <select
          aria-label={name + "模型列表"}
          value={list.includes(api.model) ? api.model : ""}
          onChange={(e) => update({ ...api, model: e.target.value })}
        >
          <option value="">选择模型</option>
          {list.map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
      )}
      <div className="flex justify-between text-xs">
        <button onClick={() => load()}>刷新模型列表</button>
        <button onClick={() => load(true)}>测试连接</button>
      </div>
      {status && <p role="status">{status}</p>}
    </>
  );
}
export function Config({
  initial,
  save,
}: {
  initial: Settings;
  save: (s: Settings) => void;
}) {
  const [s, set] = useState(initial),
    [error, fail] = useState("");
  function account(name: Provider) {
    return (
      <Account
        key={name}
        name={name}
        api={s.accounts[name]}
        update={(value) =>
          set({ ...s, accounts: { ...s.accounts, [name]: value } })
        }
      />
    );
  }
  async function submit() {
    try {
      const origins = Object.values(s.accounts)
        .filter((x) => x.key)
        .map((x) => origin(x.base));
      if (
        origins.length &&
        !(await chrome.permissions.request({ origins: [...new Set(origins)] }))
      )
        throw Error("尚未授权模型域名");
      await chrome.storage.local.set({ settings: s });
      save(s);
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <main className="grid gap-4">
      <h2>文字模型</h2>
      <select
        aria-label="服务商"
        value={s.provider}
        onChange={(e) =>
          set({ ...s, provider: e.target.value as Settings["provider"] })
        }
      >
        {["DeepSeek", "MiniMax", "自定义"].map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      {account(s.provider)}
      <details>
        <summary>封面模型 · 可选</summary>
        <div className="grid gap-3 pt-3">{account("封面")}</div>
      </details>
      <label>
        文案偏好
        <textarea
          placeholder="例如，少用 emoji，保留英文术语"
          value={s.prompt}
          onChange={(e) => set({ ...s, prompt: e.target.value })}
        />
      </label>
      <p>
        仅向文字服务发送正文和写作偏好。密钥保存在本机扩展存储中，未加密。自定义地址变更后需重新填写密钥。
      </p>
      <button className="primary" onClick={submit}>
        保存设置
      </button>
      {error && <p>{error}</p>}
      <button
        onClick={async () => {
          if (confirm("清除所有服务商密钥和偏好？")) {
            await chrome.storage.local.remove("settings");
            save(defaults);
          }
        }}
      >
        清除配置
      </button>
    </main>
  );
}
