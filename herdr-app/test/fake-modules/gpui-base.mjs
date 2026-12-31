// Fake "gpui-base": the layout helpers and widgets the tc mods use.
import { element, rowsOf } from "./gpui-kit.mjs";

export const h_flex = () => element("h_flex");
export const v_flex = () => element("v_flex");

// A list that fits in its viewport unless a test says otherwise; `x`, `width` and
// `contentWidth` are the same for one that scrolls sideways.
export class ScrollHandle {
  static new() {
    return new ScrollHandle();
  }
  constructor() {
    this.y = 0;
    this.viewport = 400;
    this.content = 0;
    this.x = 0;
    this.width = 268;
    this.contentWidth = 268;
    this.scrolledTo = [];
  }
  offset() {
    return { x: this.x, y: this.y };
  }
  viewport_size() {
    return { width: this.width, height: this.viewport };
  }
  content_size() {
    return { width: this.contentWidth, height: this.content };
  }
  scroll_to_item(i) {
    this.scrolledTo.push(i);
  }
  release() {
    this.released = true;
  }
}
export class VirtualListScrollHandle extends ScrollHandle {}

export const v_virtual_list = (id, count, rowHeight, keyOf, renderRange) => {
  // As Herdr does.
  if (rowHeight.length > 10000) throw new RangeError("item_sizes may contain at most 10000 entries");
  if (Array.isArray(rowHeight) && rowHeight.length !== count) throw new RangeError("item_sizes must match item_count");
  const list = element("v_virtual_list", { id, count, rowHeight, renderRange }); // To ask for its rows again, as a frame does.
  // Renders every row, as a list tall enough to show them all would.
  rowsOf.list = true;
  try {
    for (const row of renderRange({ start: 0, end: count })) list.child(row);
  } finally {
    rowsOf.list = false;
  }
  return list;
};
export const Scrollbar = { vertical: (id) => element("scrollbar", id), horizontal: (id) => element("scrollbar", id) };

export class InputState {
  static new(options = {}) {
    return new InputState(options);
  }
  constructor(options) {
    this.text = options.value ?? "";
    this.options = options;
    this.listeners = {};
    InputState.made?.(this); // Whoever plays the window (any-order.mjs) knows them all.
  }
  set_value(v) {
    this.text = v;
  }
  value() {
    return this.text;
  }
  set_selected_range(range) {
    this.range = range;
  }
  selected_range() {
    return this.range ?? { start: 0, end: 0 };
  }
  focus() {
    InputState.focused = this;
  }
  blur() {}
  on(event, fn) {
    this.listeners[event] = fn;
    return this;
  }
}
export const Input = { new: (state) => element("input", state) };

export class TextareaState extends InputState {
  static new(options = {}) {
    return new TextareaState(options);
  }
  set_auto_grow(min, max) {
    this.grow = [min, max];
  }
}
export const Textarea = { new: (state) => element("textarea", state) };

export class EditorState {
  static new(options = {}) {
    return new EditorState(options);
  }
  constructor(options) {
    this.options = options;
    this.listeners = {};
  }
  set_soft_wrap(wrap) {
    this.options.soft_wrap = wrap;
  }
  set_tab_size(size, hard = false) {
    this.tabs = { size, hard };
  }
  value() {
    if (this.released) throw new Error("released");
    return this.options.value ?? "";
  }
  set_value(value) {
    this.options.value = value;
    this.range = undefined;
  }
  // As typing over what's selected would.
  replace(words) {
    const { start, end } = this.selected_range(),
      value = this.value();
    this.options.value = value.slice(0, start) + words + value.slice(end);
    this.range = { start: start + words.length, end: start + words.length };
  }
  set_selected_range(range) {
    this.range = range;
  }
  selected_range() {
    return this.range ?? { start: 0, end: 0 };
  }
  on(event, fn) {
    this.listeners[event] = fn;
    return true;
  }
  focus() {
    InputState.focused = this;
  }
  blur() {}
  release() {
    this.released = true;
  }
}
export const Editor = { new: (state) => element("editor", state) };
export const TextView = { markdown: (id, text) => element("text_view", { id, text }) };
export const Button = { new: (id) => element("button").id(id) };
// A popover keeps its button and its open content as children, so a test finds both.
export const Popover = { new: (id) => element("popover").id(id) };

// The bare surface under a popover: its trigger and, while it has any, its content.
export const Popup = { new: (id, trigger) => element("popup").id(id).trigger(trigger) };

// What a mod set the window's theme to, in order. A test that wants it to take gives `hear`.
export const themeSet = [];
export const set_theme = (theme) => {
  themeSet.push(theme);
  themeSet.hear?.(theme);
};
