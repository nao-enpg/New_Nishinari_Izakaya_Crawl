// 技術検証 h（画面試作）用の架空のデータ。実在の店・評価ではない。
// 写真は現行サイトの画像（docs/legacy/source/images）を仮に置いている。

export type SamplePlace = {
  id: number;
  /** 自前の店名（Nao が確定した表記）。部品が表示できないときに使う */
  name: string;
  /** Places UI Kit の部品が表示する内容（Google のデータ。保存しない） */
  google: {
    name: string;
    rating: number;
    ratingCount: number;
    type: string;
    price: string;
    open: "open" | "closing" | "closed";
    hours: string;
    photo: string;
    photoPosition?: string;
  };
  tags: string[];
  /** 試作用: 部品の読み込み中・失敗の見た目を見せる */
  state?: "loading" | "error";
};

export const SAMPLE_TAGS = [
  "立ち飲み",
  "角打ち",
  "朝から",
  "昼飲み",
  "安い",
  "ホルモン",
  "串カツ",
  "焼き鳥",
  "おでん",
  "カラオケ",
  "一人でも",
  "深夜まで",
  "現金のみ",
  "喫煙可",
] as const;

export const SAMPLE_PLANS = ["新世界から西成はしご酒", "朝飲みコース", "給料日"] as const;

export const SAMPLE_PLACES: SamplePlace[] = [
  {
    id: 1,
    name: "立ち呑み みどり",
    google: {
      name: "立ち呑み みどり",
      rating: 4.1,
      ratingCount: 231,
      type: "立ち飲み屋",
      price: "¥1～1,000",
      open: "open",
      hours: "23:00 に閉店",
      photo: "/poc/beer.jpg",
    },
    tags: ["立ち飲み", "朝から", "安い", "一人でも"],
  },
  {
    id: 2,
    name: "大衆酒場 かどや",
    google: {
      name: "大衆酒場 かどや 本店",
      rating: 3.8,
      ratingCount: 96,
      type: "居酒屋",
      price: "¥1,000～2,000",
      open: "closing",
      hours: "22:00 に閉店",
      photo: "/poc/cheers.jpg",
    },
    tags: ["安い", "おでん", "現金のみ"],
  },
  {
    id: 3,
    name: "串かつ 二代目",
    google: {
      name: "串かつ 二代目",
      rating: 4.4,
      ratingCount: 512,
      type: "串カツ店",
      price: "¥1,000～2,000",
      open: "closed",
      hours: "17:00 に営業開始",
      photo: "/poc/street.jpg",
      photoPosition: "30% 60%",
    },
    tags: ["串カツ", "深夜まで", "喫煙可"],
  },
  {
    id: 4,
    name: "ホルモン まるよし",
    google: {
      name: "ホルモン まるよし",
      rating: 4.2,
      ratingCount: 187,
      type: "ホルモン焼き店",
      price: "¥1,000～2,000",
      open: "open",
      hours: "21:30 に閉店",
      photo: "/poc/cheers.jpg",
      photoPosition: "80% 30%",
    },
    tags: ["ホルモン", "昼飲み", "安い", "現金のみ", "一人でも"],
  },
  {
    id: 5,
    name: "酒の店 はやし",
    google: {
      name: "林酒店",
      rating: 4.0,
      ratingCount: 58,
      type: "酒店",
      price: "¥1～1,000",
      open: "open",
      hours: "20:00 に閉店",
      photo: "/poc/beer.jpg",
      photoPosition: "20% 80%",
    },
    tags: ["角打ち", "朝から", "安い"],
  },
  {
    id: 6,
    name: "スナック 夜光",
    google: {
      name: "スナック 夜光",
      rating: 3.6,
      ratingCount: 24,
      type: "バー",
      price: "¥2,000～3,000",
      open: "closed",
      hours: "19:00 に営業開始",
      photo: "/poc/street.jpg",
      photoPosition: "70% 40%",
    },
    tags: ["カラオケ", "深夜まで", "喫煙可"],
  },
  {
    id: 7,
    name: "やきとり 鳥八",
    google: {
      name: "やきとり 鳥八",
      rating: 4.3,
      ratingCount: 143,
      type: "焼き鳥店",
      price: "¥1,000～2,000",
      open: "open",
      hours: "24:00 に閉店",
      photo: "/poc/beer.jpg",
      photoPosition: "60% 20%",
    },
    tags: ["焼き鳥", "深夜まで", "一人でも"],
  },
  {
    id: 8,
    name: "おでん 福の湯",
    google: {
      name: "おでん 福の湯",
      rating: 4.0,
      ratingCount: 77,
      type: "おでん料理店",
      price: "¥1,000～2,000",
      open: "open",
      hours: "22:00 に閉店",
      photo: "/poc/cheers.jpg",
    },
    tags: ["おでん", "昼飲み"],
    state: "loading",
  },
  {
    id: 9,
    name: "立ち飲み 三角",
    google: {
      name: "立ち飲み 三角",
      rating: 3.9,
      ratingCount: 41,
      type: "立ち飲み屋",
      price: "¥1～1,000",
      open: "open",
      hours: "23:00 に閉店",
      photo: "/poc/street.jpg",
    },
    tags: ["立ち飲み", "安い", "現金のみ"],
    state: "error",
  },
];
