// 単体テストで部品をブラウザ側で動かす（効果〈useEffect〉を流す）ための、最小の偽の DOM。
// workerd には DOM が無く、依存も足さないので、React（react-dom/client）が描くのに使う所だけを持つ。
// 使い方: installFakeDom() で window・document を差し替え、mount() で描き、act() の中で状態を替える。終わったら vi.unstubAllGlobals()。
// 本物の DOM の振る舞い（並び・スタイルの計算・イベントの伝わり方）は持たない。確かめるのは、部品が DOM に書いた値だけ。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const DOCUMENT_NODE = 9;

/** 偽の style（キャメルケースの代入と、setProperty・removeProperty・getPropertyValue の両方で読み書きできる） */
export type FakeStyle = Record<string, unknown> & {
  setProperty(name: string, value: string): void;
  removeProperty(name: string): string;
  getPropertyValue(name: string): string;
};

function camel(name: string): string {
  return name.startsWith("--") ? name : name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

function createStyle(): FakeStyle {
  const style = {
    setProperty(name: string, value: string) {
      style[camel(name)] = value;
    },
    removeProperty(name: string) {
      const key = camel(name);
      const old = typeof style[key] === "string" ? (style[key] as string) : "";
      delete style[key];
      return old;
    },
    getPropertyValue(name: string) {
      const value = style[camel(name)];
      return typeof value === "string" ? value : "";
    },
  } as FakeStyle;
  return style;
}

export class FakeNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: FakeDocument | null;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  nodeValue: string | null = null;
  listeners: Record<string, unknown[]> = {};

  constructor(nodeType: number, nodeName: string, ownerDocument: FakeDocument | null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): FakeNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): FakeNode | null {
    if (this.parentNode === null) return null;
    const siblings = this.parentNode.childNodes;
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  get isConnected(): boolean {
    let node: FakeNode | null = this;
    while (node !== null) {
      if (node.nodeType === DOCUMENT_NODE) return true;
      node = node.parentNode;
    }
    return false;
  }

  appendChild<T extends FakeNode>(child: T): T {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore<T extends FakeNode>(child: T, before: FakeNode | null): T {
    if (before === null) return this.appendChild(child);
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    this.childNodes.splice(this.childNodes.indexOf(before), 0, child);
    return child;
  }
  removeChild<T extends FakeNode>(child: T): T {
    const at = this.childNodes.indexOf(child);
    if (at >= 0) this.childNodes.splice(at, 1);
    child.parentNode = null;
    return child;
  }
  replaceChildren(...children: FakeNode[]): void {
    for (const child of [...this.childNodes]) this.removeChild(child);
    for (const child of children) this.appendChild(child);
  }
  contains(other: FakeNode | null): boolean {
    let node = other;
    while (node !== null) {
      if (node === this) return true;
      node = node.parentNode;
    }
    return false;
  }
  /** タグの名前を空白で並べたセレクタ（`main h1` など）だけを読む。ほかの書き方は、偽の DOM の外なので誤りにする */
  querySelectorAll(selector: string): FakeElement[] {
    const parts = selector.trim().toUpperCase().split(/\s+/);
    if (parts.some((part) => !/^[A-Z][A-Z0-9-]*$/.test(part))) throw new Error(`偽の DOM では読めないセレクタ: ${selector}`);
    const matches = (element: FakeElement): boolean => {
      if (element.tagName.toUpperCase() !== parts.at(-1)) return false;
      let index = parts.length - 2;
      for (let node = element.parentNode; node !== null && node !== this && index >= 0; node = node.parentNode) {
        if (node instanceof FakeElement && node.tagName.toUpperCase() === parts[index]) index--;
      }
      return index < 0;
    };
    const result: FakeElement[] = [];
    const walk = (node: FakeNode) => {
      for (const child of node.childNodes) {
        if (child instanceof FakeElement) {
          if (matches(child)) result.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return result;
  }
  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  addEventListener(type: string, listener: unknown): void {
    (this.listeners[type] ??= []).push(listener);
  }
  removeEventListener(type: string, listener: unknown): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== listener);
  }

  get textContent(): string {
    if (this.nodeType === TEXT_NODE) return this.nodeValue ?? "";
    return this.childNodes.map((child) => child.textContent).join("");
  }
  set textContent(value: string) {
    for (const child of [...this.childNodes]) this.removeChild(child);
    if (value !== "" && this.ownerDocument !== null) this.appendChild(this.ownerDocument.createTextNode(value));
  }
}

export class FakeElement extends FakeNode {
  tagName: string;
  namespaceURI: string;
  attributes = new Map<string, string>();
  style: FakeStyle = createStyle();
  /** getBoundingClientRect と offsetHeight が返す高さ（初めは document の defaultRectHeight。テストが決める） */
  rectHeight: number;
  onclick: unknown = null;

  constructor(tagName: string, ownerDocument: FakeDocument, namespaceURI = "http://www.w3.org/1999/xhtml") {
    super(ELEMENT_NODE, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = namespaceURI;
    this.rectHeight = ownerDocument.defaultRectHeight;
  }

  get offsetHeight(): number {
    return this.rectHeight;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: this.rectHeight, width: 0, height: this.rectHeight };
  }
  focus(): void {
    if (this.ownerDocument !== null) this.ownerDocument.activeElement = this;
  }
  blur(): void {}

  /** 子孫の要素（自分を含まない。描いた順） */
  descendants(): FakeElement[] {
    const result: FakeElement[] = [];
    const walk = (node: FakeNode) => {
      for (const child of node.childNodes) {
        if (child instanceof FakeElement) {
          result.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return result;
  }
  /** タグの名前（小文字）で子孫の要素を探す */
  findAll(tag: string): FakeElement[] {
    return this.descendants().filter((element) => element.tagName === tag.toUpperCase());
  }
  /** 属性の値で子孫の要素を探す */
  findByAttribute(name: string, value: string): FakeElement | null {
    return this.descendants().find((element) => element.getAttribute(name) === value) ?? null;
  }
}

export class FakeDocument extends FakeNode {
  /** 作る要素の高さ（getBoundingClientRect・offsetHeight）の初めの値 */
  defaultRectHeight = 0;
  documentElement: FakeElement;
  body: FakeElement;
  head: FakeElement;
  activeElement: FakeElement | null = null;
  defaultView: Record<string, unknown> | null = null;

  constructor() {
    super(DOCUMENT_NODE, "#document", null);
    this.documentElement = new FakeElement("html", this);
    this.head = new FakeElement("head", this);
    this.body = new FakeElement("body", this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
  createElementNS(namespace: string, tag: string): FakeElement {
    const element = new FakeElement(tag, this, namespace);
    // SVG の要素の名前は大文字にしない（本物と同じ）
    element.tagName = tag;
    element.nodeName = tag;
    return element;
  }
  createTextNode(text: string): FakeNode {
    const node = new FakeNode(TEXT_NODE, "#text", this);
    node.nodeValue = text;
    return node;
  }
}

class FakeIframe {}

/** window と document を偽物に替える（React が描くのに要る所だけ）。戻すのは呼ぶ側の vi.unstubAllGlobals() */
export function installFakeDom(): { document: FakeDocument; window: Record<string, unknown> } {
  const document = new FakeDocument();
  const window: Record<string, unknown> = { document, HTMLIFrameElement: FakeIframe, event: undefined };
  document.defaultView = window;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  return { document, window };
}

/** body の下に枠を作って描く。rerender で描き直し、unmount で外す（どれも act の中で流す） */
export async function mount(
  document: FakeDocument,
  element: ReactNode,
): Promise<{ container: FakeElement; rerender(next: ReactNode): Promise<void>; unmount(): Promise<void> }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;
  await act(async () => {
    root = createRoot(container as unknown as HTMLElement);
    root.render(element);
  });
  return {
    container,
    async rerender(next: ReactNode) {
      await act(async () => root!.render(next));
    },
    async unmount() {
      await act(async () => root!.unmount());
    },
  };
}
