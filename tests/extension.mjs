import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";

test("本机助手拒绝非推文 URL", () => {
  const data = Buffer.from(JSON.stringify({ url: "https://example.org/" }));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(data.length);
  const result = execFileSync("python3", ["native/host.py"], {
    input: Buffer.concat([header, data]),
  });
  assert.ok(JSON.parse(result.subarray(4)).error);
});
test("加载 MV3，选取正文、配置模型、生成、上传和防重复提交", async (t) => {
  const dir = resolve("dist");
  const fallback =
    homedir() +
    "/Library/Caches/ms-playwright/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
  const browser = await chromium.launchPersistentContext("", {
    channel: "chromium",
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync(fallback) ? fallback : undefined),
    headless: process.env.HEADED !== "1",
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
    viewport: { width: 360, height: 800 },
  });
  t.after(() => browser.close());
  browser.setDefaultTimeout(6000);
  const worker =
    browser.serviceWorkers()[0] ||
    (await browser.waitForEvent("serviceworker"));
  const id = new URL(worker.url()).hostname;
  assert.equal(id, "ppdfpedpfnaabkdbelbbiklkleolaobi");
  let input,
    fail = false;
  await browser.route("https://**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "pbs.twimg.com")
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(url.pathname.endsWith("one") ? "first" : "second"),
      });
    if (url.hostname === "x.com")
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<article data-testid="tweet"><button disabled><span>回复</span></button><a href="/alice/status/42"><time>now</time></a><div data-testid="tweetText">hello<img alt="🌍"></div><div role="link"><div data-testid="tweetText">ignored</div></div><div role="group"><span data-testid="reply"></span></div></article>`,
      });
    if (url.hostname === "api.deepseek.com") {
      if (url.pathname === "/models")
        return route.fulfill({ json: { data: [{ id: "mock-model" }] } });
      input = route.request().postDataJSON();
      const science = input.messages[0].content.includes("采用科普文风");
      if (fail) return route.fulfill({ status: 401 });
      return route.fulfill({
        json: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: science ? "为什么会这样" : "你好世界",
                  zone: "旅游出行",
                  content: science ? "先看原理" : "第一段\n\n第二段",
                  coverTitle: "世界",
                  tags: ["人工智能", "分享", "风景"],
                }),
              },
            },
          ],
        },
      });
    }
    if (url.hostname === "member.bilibili.com")
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><div class="bcc-upload-wrapper"><input type=file multiple onchange="document.querySelector('main').hidden=false"></div>
    <main hidden>上传完成<input placeholder="视频标题"><textarea placeholder="视频简介"></textarea>
    <input id="decl" placeholder="请选择符合您视频内容的创作声明" value="内容无需标注" onclick="document.querySelector('.bcc-option').hidden=false">
    <li class="bcc-option" hidden onclick="decl.value='内容为转载';document.querySelector('#source').hidden=false"><span>内容为转载</span> </li><input id="source" hidden placeholder="转载来源">
    <div class="season-enter" onclick="document.querySelector('.season-item-title').hidden=false"><span class="season-enter-text-name">其他</span></div>
    <p hidden class="season-item-title" onclick="document.querySelector('.season-enter-text-name').textContent=this.textContent">因吹斯听</p>
    <input type=file accept="image/*" hidden>
    <div class="cover-main"><div class="cover-slot" onmouseenter="this.querySelector('span').hidden=false"><span hidden onclick="editor.hidden=false">更换封面</span><img id="preview" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="></div></div>
    <div hidden class="cover-editor" id="editor">封面制作
      <div class="cover-upload">上传封面<input type=file onchange="if(this.files[0].name.endsWith('.jpg')){window.coverFile=this.files[0];setTimeout(()=>done.classList.remove('disabled'),1500)}"></div>
      <div class="cover-editor-button"><div id="done" class="submit disabled" onclick="if(!this.classList.contains('disabled')){editor.hidden=true;setTimeout(()=>document.querySelector('#preview').src=window.URL.createObjectURL(window.coverFile),500)}">完成</div></div>
    </div>
    <div class="select-controller">汽车</div><div class="drop-list-v2-item" onclick="document.querySelector('.select-controller').textContent=this.querySelector('p').textContent"><p class="item-cont-main">旅游出行</p> </div>
    <input hidden placeholder="添加标签"><input placeholder="按回车键Enter创建标签" onkeyup="if(event.key==='Enter' && this.value){if(!this.dataset.ready){this.dataset.ready='1';this.value='';return;}const tag=document.createElement('span');tag.className='label-item-v2-content';tag.textContent=this.value;this.after(tag);this.value=''}">
    <button onclick="this.innerText='投稿成功';document.body.insertAdjacentHTML('beforeend','<h2>投稿成功</h2>')">立即投稿</button></main>`,
      });
    if (url.hostname === "creator.xiaohongshu.com")
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<!DOCTYPE html><meta charset="utf-8"><button>上传图文</button><input type="file" accept="image/png,video/mp4" multiple onchange="for(const f of this.files){const div=document.createElement('div');div.className=f.type.startsWith('video')?'video-preview':'img-preview-item';div.innerText=f.size;document.body.append(div)}"><input placeholder="请输入标题"><div class="tiptap" contenteditable="true"></div><div class="cover-plugin-preview"><div class="cover-edit-entry" style="display:none" onclick="document.querySelector('.mojito-container').hidden=false">编辑封面</div></div>
 <div hidden class="mojito-container"><div class="cover-choose-container"><label class="upload-btn"><input type="file" onchange="window.coverFile=this.files[0];window.uploaded=this.files[0].type"/></label></div><div class="bottom-content"><button onclick="if(window.uploaded==='image/jpeg')this.closest('.mojito-container').remove()">完成</button></div></div>
 <button id="topicBtn">话题</button><div class="items"></div>
 <script>
 const body=document.querySelector('.tiptap'),items=document.querySelector('.items')
 topicBtn.onclick=()=>{
 const s=document.createElement('span');s.className='suggestion';s.textContent='#'
 body.lastElementChild.append(s);body.focus();getSelection().collapse(s.firstChild,1)
 }
 body.oninput=()=>{
 const s=body.querySelector('.suggestion')
 if(!s)return
 items.innerHTML='<div class="item"><span class="name">#相似词</span></div><div class="item"><span class="name"></span></div>'
 const option=items.lastElementChild
 option.firstChild.textContent=s.textContent
 option.onclick=()=>{
 const a=document.createElement('a');a.className='tiptap-topic';a.contentEditable='false';a.textContent=s.textContent
 a.dataset.topic=JSON.stringify({name:s.textContent.slice(1),id:'test',link:''})
 a.append("[话题]#");s.replaceWith(a,document.createTextNode(String.fromCharCode(160)));items.replaceChildren()
 }
 }
 </script>
 <xhs-publish-btn submit-disabled="false"></xhs-publish-btn><script>
 const root=document.querySelector('xhs-publish-btn').attachShadow({mode:'closed'})
 root.innerHTML='<button>暂存离开</button><button>发布</button>'
 root.children[0].onclick=()=>document.body.textContent='误点暂存'
 root.children[1].onclick=()=>document.body.insertAdjacentHTML('beforeend','<p>发布成功</p>')
 </script>`,
      });
    return route.abort();
  });
  const panel = await browser.newPage();
  panel.on("pageerror", (e) => console.error(e.message));
  await panel.goto("chrome-extension://" + id + "/index.html");
  await panel.getByText("配置文字模型").click();
  await panel.locator("[type=password]").first().fill("mock");
  await panel.getByLabel("DeepSeek模型列表").selectOption("mock-model");
  await panel.getByText("保存设置").click();
  await panel.getByText("从一条推文开始").waitFor();
  const x = await browser.newPage();
  await x.goto("https://x.com/alice/status/42");
  await x.evaluate(() => {
    const comment = document.querySelector("article").cloneNode(true);
    comment.querySelector(".share-xhs")?.remove();
    comment.querySelector("a").href = "/bob/status/99";
    const wrapper = document.createElement("div");
    wrapper.setAttribute("role", "article");
    comment.setAttribute("role", "none");
    wrapper.append(comment);
    document.body.append(wrapper);
  });
  await x.waitForFunction(() => document.querySelector("article .share-xhs"));
  assert.equal(await x.locator(".share-xhs").count(), 1);
  await x.evaluate(() => {
    document
      .querySelector("[role=article] article a")
      .insertAdjacentHTML(
        "afterend",
        "<div dir='auto'><span>Replying to</span> @alice</div>",
      );
    history.pushState({}, "", "/bob/status/99");
  });
  await x.locator(".share-xhs").waitFor({ state: "detached" });
  await x.evaluate(() => history.pushState({}, "", "/home"));
  assert.equal(await x.locator(".share-xhs").innerText(), "");
  await x.waitForFunction(
    () => document.querySelector(".share-xhs img")?.naturalWidth === 48,
  );
  await x.locator(".share-xhs").click();
  await panel.waitForFunction(() =>
    [...document.querySelectorAll("input")].some((x) => x.value === "你好世界"),
  );
  assert.equal(input.messages[1].content, "hello🌍");
  assert.equal(input.model, "mock-model");
  assert.equal(await panel.getByText("B 站视频").count(), 0);
  assert.equal(
    await panel.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
    0,
  );
  fail = true;
  await panel.getByText("重新生成").click();
  await panel.getByText(/HTTP 401/).waitFor();
  await mockCreate();
  const next = browser.waitForEvent("page");
  await panel.getByText("发布到小红书").click();
  const creator = await next;
  try {
    await panel.getByText("已发布成功").waitFor({ timeout: 9000 });
  } catch (e) {
    console.log(
      browser.pages().map((p) => p.url()),
      await panel.locator("body").innerText(),
      (await creator.content()).slice(0, 500),
    );
    throw e;
  }
  const posted = await creator.locator(".tiptap").innerText();
  assert.match(posted, /来源：@alice/);
  assert.doesNotMatch(posted, /x\.com|twitter\.com/);
  assert.equal(
    await creator.locator("input[placeholder]").inputValue(),
    "你好世界",
  );
  await panel.reload();
  await panel.getByText("已发布成功").waitFor();
  assert.equal(await panel.getByText("发布到小红书").count(), 0);
  async function mockCreate() {
    // Attach the mock route before the initial navigation of the new tab.
    await panel.evaluate(() => {
      const create = chrome.tabs.create.bind(chrome.tabs);
      chrome.tabs.create = async ({ url }) => {
        const tab = await create({ url: "about:blank" });
        setTimeout(() => chrome.tabs.update(tab.id, { url }), 500);
        return tab;
      };
    });
  }
  await mockCreate();
  fail = false;
  async function choose(id, media) {
    await x.evaluate(
      ({ id, media }) => {
        document.querySelector("article a").href = "/alice/status/" + id;
        document.querySelector(".media")?.remove();
        document
          .querySelector("article")
          .insertAdjacentHTML(
            "beforeend",
            '<div class="media">' + media + "</div>",
          );
      },
      { id, media },
    );
    await x.locator(".share-xhs").click();
    await panel.waitForFunction(() =>
      [...document.querySelectorAll("input")].some(
        (x) => x.value === "你好世界",
      ),
    );
  }
  await choose(
    43,
    '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/one"><img src="https://pbs.twimg.com/media/two"></div>',
  );
  await panel.getByAltText("图片 2").click();
  const imagesTab = browser.waitForEvent("page");
  await panel.getByText("发布到小红书").click();
  const images = await imagesTab;
  await panel.getByText("已发布成功").waitFor({ timeout: 10000 });
  assert.deepEqual(
    await images
      .locator("input[type=file][multiple]")
      .evaluate((i) => Promise.all([...i.files].map((f) => f.text()))),
    ["second", "first"],
  );
  const { mkdtempSync, readFileSync, unlinkSync, rmdirSync } =
    await import("node:fs");
  const folder = mkdtempSync(
    resolve((await import("node:os")).tmpdir(), "xshare-test-"),
  );
  const path = resolve(folder, "sample.mp4");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=160x100:rate=10:duration=2",
    "-vf",
    "fade=in:0:6",
    "-c:v",
    "libx264",
    path,
  ]);
  const sample = readFileSync(path).toString("base64");
  unlinkSync(path);
  rmdirSync(folder);
  await panel.evaluate((sample) => {
    window.downloads = 0;
    chrome.runtime.connectNative = () => {
      window.downloads++;
      let send;
      return {
        onMessage: {
          addListener(f) {
            send = f;
          },
        },
        onDisconnect: { addListener() {} },
        disconnect() {},
        postMessage(m) {
          if (m.url) {
            send({ size: atob(sample).length });
            send({ chunk: sample });
          } else send({ done: true });
        },
      };
    };
  }, sample);
  await choose(44, '<div data-testid="videoPlayer"></div>');
  await panel.locator("video").waitFor();
  const slider = panel.getByRole("slider", { name: "封面时间轴" });
  assert.equal(
    await panel.getByRole("button", { name: "设为封面" }).count(),
    0,
  );
  await slider.waitFor();
  await panel.waitForFunction(
    () =>
      document
        .querySelector("canvas")
        .getContext("2d")
        .getImageData(740, 20, 1, 1).data[3] === 255,
  );
  assert.equal(await panel.getByText(/已选封面/).count(), 0);
  await slider.fill("0.50");
  await panel.getByText("使用平台默认封面").click();
  await slider.fill("1.20");
  await slider.press("ArrowRight");
  await panel.getByText(/已选封面 · 00:01.21/).waitFor({ timeout: 3000 });
  const selectedBytes = await panel
    .getByAltText("封面预览")
    .evaluate(async (e) =>
      Array.from(new Uint8Array(await (await fetch(e.src)).arrayBuffer())),
    );
  const titleField = panel.getByPlaceholder("输入笔记标题");
  const style = panel.getByRole("group", { name: "文风" });
  await style.getByRole("button", { name: "科普" }).click();
  await panel.waitForFunction(
    () =>
      document.querySelector('input[placeholder="输入笔记标题"]').value ===
      "为什么会这样",
  );
  assert.equal(
    await panel.locator("textarea").first().inputValue(),
    "先看原理",
  );
  assert.equal(input.messages[1].content, "hello🌍");
  await panel.getByText(/已选封面 · 00:01.21/).waitFor();
  assert.equal(await style.locator("[aria-pressed=true]").innerText(), "科普");
  if (process.env.HEADED)
    await panel.screenshot({
      path: "/private/tmp/xshare-style.png",
      fullPage: true,
    });
  await titleField.fill("手改视频标题");
  const red = panel.getByRole("checkbox", { name: "小红书" });
  const bili = panel.getByRole("checkbox", { name: "B 站视频" });
  await red.uncheck();
  await panel.getByText("请选择分享渠道").waitFor();
  await bili.check();
  assert.equal(await titleField.inputValue(), "手改视频标题");
  assert.equal(await panel.getByText("投稿到 B 站").count(), 1);
  const zoneInput = panel.getByLabel("视频分区", { exact: true });
  await panel.getByText(/AI 推荐/).waitFor();
  assert.equal(await zoneInput.inputValue(), "旅游出行");
  await zoneInput.selectOption("游戏");
  await panel.getByText("恢复自动分区").click();
  assert.equal(await zoneInput.inputValue(), "旅游出行");
  assert.match(input.messages[0].content, /B 站转载/);
  const biliPreview = browser.waitForEvent("page");
  await panel.getByText("仅填入创作页").click();
  const bp = await biliPreview;
  await panel
    .getByText("已填入创作页，尚未发布")
    .waitFor({ timeout: 20000 })
    .catch(async (e) => {
      console.log(
        await panel.locator("footer").innerText(),
        bp.url(),
        await bp.locator("body").innerText(),
      );
      throw e;
    });
  assert.equal(
    await bp.locator("#source").inputValue(),
    "https://x.com/alice/status/44",
  );
  assert.deepEqual(
    await bp.locator(".label-item-v2-content").allTextContents(),
    ["风景", "分享", "人工智能"],
  );
  assert.equal(await bp.locator(".select-controller").innerText(), "旅游出行");
  assert.equal(await bp.locator(".season-enter").innerText(), "因吹斯听");
  assert.equal(await bp.locator("button").innerText(), "立即投稿");
  assert.equal(
    await bp.locator("#preview").evaluate((e) => e.naturalWidth),
    160,
  );
  assert.deepEqual(
    await bp
      .locator("#preview")
      .evaluate(async (e) =>
        Array.from(
          new Uint8Array(await (await fetch(e.currentSrc)).arrayBuffer()),
        ),
      ),
    selectedBytes,
  );
  assert.equal(await bp.locator(".cover-editor").isVisible(), false);
  await red.check();
  const existing = browser.pages();
  await panel.getByText("同时发布到两个平台").click();
  await panel.getByText("B 站已接收投稿").waitFor({ timeout: 20000 });
  await panel.getByText("已发布成功").waitFor({ timeout: 20000 });
  const pages = browser.pages().filter((p) => !existing.includes(p));
  assert.equal(pages.length, 2);
  for (const page of pages) {
    const uploaded = await page.evaluate(async () =>
      Array.from(new Uint8Array(await window.coverFile.arrayBuffer())),
    );
    assert.deepEqual(uploaded, selectedBytes);
    assert.equal(
      await page.locator("input[placeholder*=标题]").inputValue(),
      "手改视频标题",
    );
    assert.equal(
      await page
        .locator("input[type=file][multiple]")
        .evaluate((i) => i.files[0].size),
      Buffer.from(sample, "base64").length,
    );
  }
  assert.equal(await panel.getByText("同时发布到两个平台").count(), 0);
  panel.once("dialog", (d) => d.accept());
  await panel.getByText("已核查，解锁").last().click();
  await panel.getByText("投稿到 B 站").waitFor();
  assert.equal(await panel.getByText("发布到小红书").count(), 0);
  assert.equal(await panel.evaluate(() => window.downloads), 1);
});

test("视频助手分块、逐块确认和临时文件回收", () => {
  execFileSync("python3", [
    "-c",
    `
import io, json, struct, base64, sys
from pathlib import Path
from unittest.mock import patch
from native import host
payload=b'clip'*220000
folder=None
def fake(*args, **kwargs):
    global folder
    folder=Path(kwargs["cwd"])
    (folder/"clip.mp4").write_bytes(payload)
out=io.BytesIO()
with patch.object(host.subprocess,"run",fake),patch.object(sys,"stdin",io.TextIOWrapper(io.BytesIO((struct.pack("=I",2)+b"{}")*3))),patch.object(sys,"stdout",io.TextIOWrapper(out)):
    host.download("https://x.com/author/status/123")
    out.seek(0)
    def read():
        size,=struct.unpack("=I",out.read(4))
        assert 0<size<1024*1024
        return json.loads(out.read(size))
    assert read()["size"]==len(payload)
    assert b"".join(base64.b64decode(read()["chunk"]) for _ in range(3))==payload
    assert read()["done"] and not folder.exists()
`,
  ]);
});
