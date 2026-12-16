import type { Tweet } from "./types";
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
async function pick(windowId: number, tweet: Tweet) {
  await chrome.storage.session.set({
    ["pick" + windowId]: { tweet, id: crypto.randomUUID() },
  });
}
chrome.runtime.onMessage.addListener((m, s) => {
  if (
    m.type === "pick" &&
    s.tab &&
    s.frameId === 0 &&
    /^https:\/\/(x|twitter)\.com\//.test(s.url || "")
  ) {
    void chrome.sidePanel.open({ windowId: s.tab.windowId });
    void pick(s.tab.windowId, m.tweet);
  }
});
chrome.action.onClicked.addListener(async (tab) => {
  void chrome.sidePanel.open({ windowId: tab.windowId });
  const tweet = await chrome.tabs
    .sendMessage(tab.id!, { type: "current" })
    .catch(() => undefined);
  if (tweet) await pick(tab.windowId, tweet);
  else
    await chrome.storage.session.set({
      ["pick" + tab.windowId]: {
        error:
          tweet === undefined
            ? "无法连接当前页，请刷新 X 帖子后重试"
            : "未找到对应的主帖，请打开帖子详情，等正文加载后重试",
      },
    });
});
