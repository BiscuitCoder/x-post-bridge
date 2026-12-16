export type Tweet = {
  author: string;
  url: string;
  text: string;
  images: string[];
  video: boolean;
};
export type Note = {
  zone?: string;
  title: string;
  content: string;
  tags: string[];
  coverTitle: string;
  coverPrompt: string;
};
export type Endpoint = { base: string; key: string; model: string };
export const presets = {
  DeepSeek: "https://api.deepseek.com",
  MiniMax: "https://api.minimax.cn/v1",
  自定义: "",
  封面: "",
};
export type Provider = keyof typeof presets;
export type Settings = {
  provider: Exclude<Provider, "封面">;
  accounts: Record<Provider, Endpoint>;
  prompt: string;
};
export const defaults: Settings = {
  provider: "DeepSeek",
  prompt: "",
  accounts: Object.fromEntries(
    Object.entries(presets).map(([name, base]) => [
      name,
      { base, key: "", model: "" },
    ]),
  ) as Settings["accounts"],
};

export const biliZones =
  "影视、娱乐、音乐、舞蹈、动画、绘画、鬼畜、游戏、资讯、知识、人工智能、科技数码、汽车、时尚美妆、家装房产、户外潮流、健身、体育运动、手工、美食、小剧场、旅游出行、三农、动物、亲子、健康、情感、vlog、生活兴趣、生活经验".split(
    "、",
  );
export const biliSeason = "因吹斯听";
