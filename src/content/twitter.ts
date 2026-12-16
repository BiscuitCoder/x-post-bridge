import type { Tweet } from "../types";
const posts = 'article:not([role=none]),[role="article"]';
function own(a: Element, selector: string) {
  return [...a.querySelectorAll<HTMLElement>(selector)].filter(
    (e) =>
      e.closest(posts) === a &&
      !a.contains(e.closest("div[role=link], [data-testid=quoteTweet]")),
  );
}
const detailId = () => location.pathname.match(/\/status\/(\d+)/)?.[1];
function mainPost(a: Element) {
  if (a.parentElement?.closest(posts + ",[data-testid=quoteTweet]"))
    return null;
  const id = detailId();
  const link = own(a, 'a[href*="/status/"]')
    .map((e) =>
      (e as HTMLAnchorElement).pathname.match(/^\/(\w+)\/status\/(\d+)\/?$/),
    )
    .find(Boolean);
  if (!link || (id && link[2] !== id)) return null;
  if (own(a, '[data-testid="replyingTo"],[data-testid="replyContext"]').length)
    return null;
  const body = own(a, "[data-testid=tweetText],div[lang][dir]")[0];
  const replyContext = own(a, "div[dir],span").some(
    (e) =>
      !e.closest(
        'button,[role=button],[role=group],[data-testid=tweetText],[data-testid="User-Name"]',
      ) &&
      (!body ||
        (!e.contains(body) &&
          !!(
            e.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING
          ))) &&
      /^(?:Replying to|回复对象|回覆給|正在回复|回复|回覆)[:：\s]*@/i.test(
        e.textContent?.trim() ?? "",
      ),
  );
  return replyContext ? null : link;
}
function read(a: Element): Tweet | null {
  const link = mainPost(a);
  if (!link) return null;
  const body = (
    own(a, "[data-testid=tweetText]")[0] ?? own(a, "div[lang][dir]")[0]
  )?.cloneNode(true) as HTMLElement | undefined;
  body?.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  body?.querySelectorAll("img").forEach((i) => i.replaceWith(i.alt));
  const images = own(
    a,
    '[data-testid=tweetPhoto] img,img[src*="pbs.twimg.com/media/"]',
  ).flatMap((i) => {
    const src = (i as HTMLImageElement).src;
    if (!src) return [];
    const u = new URL(src);
    if (u.hostname !== "pbs.twimg.com" || !u.pathname.startsWith("/media/"))
      return [];
    u.searchParams.set("name", "orig");
    return [u.href];
  });
  return {
    author: "@" + link[1],
    url: "https://x.com" + link[0],
    text: body?.textContent?.trim() || "",
    images: [...new Set(images)],
    video:
      own(a, "video,[data-testid=videoPlayer],[data-testid=videoComponent]")
        .length > 0,
  };
}
function capture(a: Element) {
  if (own(a, "[data-testid=tweet-text-show-more-link]").length) {
    alert("请先展开完整推文");
    return;
  }
  const tweet = read(a);
  if (
    tweet &&
    !tweet.video &&
    own(a, "[data-testid=tweetPhoto]").length > tweet.images.length
  ) {
    alert("图片尚未加载完整，请稍后重试");
    return;
  }
  if (tweet && (tweet.text || tweet.images.length || tweet.video)) return tweet;
}
function scan() {
  for (const a of document.querySelectorAll(posts)) {
    if (!mainPost(a)) {
      own(a, ".share-xhs").forEach((button) => button.remove());
      continue;
    }
    const group = own(a, "[role=group]").find((g) =>
      g.querySelector(
        '[data-testid=reply],button[aria-label*="回复"],button[aria-label*="Reply"]',
      ),
    );
    if (!group || group.querySelector(".share-xhs")) continue;
    const b = document.createElement("button");
    b.className = "share-xhs";
    b.type = "button";
    b.title = "分享这条推文";
    b.setAttribute("aria-label", b.title);
    b.style.cssText =
      "cursor:pointer;border:0;padding:4px;display:inline-flex;align-items:center;justify-content:center;background:transparent;border-radius:8px";
    const icon = document.createElement("img");
    icon.src = chrome.runtime.getURL("icons/48.png");
    icon.alt = "";
    icon.width = icon.height = 22;
    b.append(icon);
    b.onclick = (e) => {
      if (!e.isTrusted) return;
      e.stopPropagation();
      e.preventDefault();
      const tweet = capture(a);
      if (tweet) void chrome.runtime.sendMessage({ type: "pick", tweet });
      else b.title = "请打开完整推文后重试";
    };
    group.append(b);
  }
}
let scheduled = false;
new MutationObserver(() => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  }
}).observe(document.body, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["href"],
});
window.addEventListener("popstate", scan);
(window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
  "currententrychange",
  scan,
);
scan();
chrome.runtime.onMessage.addListener((msg, _, reply) => {
  if (msg.type !== "current") return;
  const id = detailId();
  const article =
    id &&
    [...document.querySelectorAll(posts)].find((a) => mainPost(a)?.[2] === id);
  reply(article ? capture(article) : null);
});
