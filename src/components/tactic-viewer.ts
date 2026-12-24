// <tactic-viewer tactic="..."> renders a tactic from the tactics tool inline.
// The `tactic` attribute holds the same string as the share url (`#s=<tactic>`); a full share url is accepted too.
// The optional `size` attribute is `small`, `medium`, or `large` (the default).
// The optional `tactic-label` attribute displays a label above the tactic.
// The optional `speed` attribute sets the playback interval between steps in milliseconds.
// The optional `preview` attribute disables token dragging and the editor link.
// Tokens can be dragged around; the pencil button opens the full editor with the current positions.
// Multi-step tactics include a timeline and play each step for three seconds, with a shorter initial delay.
import { setRaidMarker } from './raid-marker';
import { setTokenStatus } from './token-status';

const NS = 'http://www.w3.org/2000/svg';
const COLOR = /^#[0-9a-f]{6}$/i;
const PATH = /^[MLAZ0-9eE.,\s-]*$/;
const ROLE_ICON = /^\/role-icons\/(tank|healer|melee|ranged)\.svg$/;
const GLOW: Record<string, [string, number]> = {
  star: ['#ffd23c', 1], circle: ['#ff8a1f', 1], diamond: ['#b05cff', 1], triangle: ['#3ecf6e', 1],
  moon: ['#9ec8ff', 1], square: ['#2f8cff', 1], cross: ['#ff3b30', 1], skull: ['#ffffff', 0.9],
};
const FONTS = ['sans-serif', 'serif', 'monospace', 'Arial', 'Georgia'];
const SHAPE_ATTRS: Record<string, string[]> = { circle: ['cx', 'cy', 'r'], rect: ['x', 'y', 'width', 'height'], path: ['d'] };
// [dataset key, short key in the share format, default, min, max]
const PROPS: [string, string, number | string, number, number][] = [
  ['scale', 's', 1, 0, 5], ['rotate', 'ro', 0, -180, 180], ['opacity', 'o', 1, 0, 5],
  ['pulse', 'pu', '0', 0, 0], ['pulseReverse', 'pr', '0', 0, 0], ['pulseSize', 'ps', 2.5, 1.05, 5], ['pulseSpeed', 'psp', 1, 0.25, 3], ['pulseColor', 'pc', '#c4a7ff', 0, 0],
  ['aura', 'au', '0', 0, 0], ['auraSize', 'as', 1.8, 1.1, 4], ['auraColor', 'ac', '#c4a7ff', 0, 0], ['auraOpacity', 'ao', 0.25, 0.05, 0.8],
];

const safeUrl = (u: unknown) => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') ? u : undefined);
const safeImageUrl = (u: unknown) =>
  typeof u === 'string'
    && u.length <= 5_000_000
    && ((u.startsWith('/') && !u.startsWith('//')) || /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=_-]+$/.test(u))
    ? u
    : undefined;
const fin = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, fin(v, d)));
const r1 = (n: number) => Math.round(n * 10) / 10;

const toB64 = (buf: ArrayBuffer) => {
  let bin = '';
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const pipe = async (data: BlobPart, stream: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer();
const encode = async (data: unknown) => toB64(await pipe(JSON.stringify(data), new CompressionStream('deflate-raw')));
const decode = async (s: string) => JSON.parse(new TextDecoder().decode(await pipe(fromB64(s), new DecompressionStream('deflate-raw'))));

const el = (tag: string, attrs: Record<string, string | number> = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
const playIcon = (playing: boolean) => {
  const icon = el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  if (playing) icon.append(el('rect', { x: 6, y: 5, width: 4, height: 14 }), el('rect', { x: 14, y: 5, width: 4, height: 14 }));
  else icon.append(el('path', { d: 'M8 5v14l11-7z' }));
  return icon;
};

const wrapLabel = (text: SVGTextElement, label: string, r: number) => {
  const maxWidth = r * 1.55;
  const measure = (value: string) => {
    text.textContent = value;
    return text.getComputedTextLength();
  };
  const lines: string[] = [];
  let line = '';
  for (const word of label.trim().split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    let part = '';
    for (const character of Array.from(word)) {
      if (part && measure(part + character) > maxWidth) {
        lines.push(part);
        part = '';
      }
      part += character;
    }
    line = part;
  }
  if (line || !lines.length) lines.push(line);
  const lineHeight = Number(text.getAttribute('font-size')) * 1.05;
  text.replaceChildren(...lines.map((value, index) => {
    const tspan = el('tspan', { x: 0, dy: index ? lineHeight : -((lines.length - 1) * lineHeight) / 2 });
    tspan.textContent = value;
    return tspan;
  }));
};

const STYLE = `
  :host { display: block; position: relative; margin: 1.25rem 0; border: 1px solid var(--border, #2c3342); border-radius: 8px; overflow: hidden; background: #12141a; }
  :host([size="small"]), :host([size="medium"]) { box-sizing: border-box; margin-inline: auto; }
  :host([size="small"]) { width: 50%; }
  :host([size="medium"]) { width: 75%; }
  .label { padding: 0.5rem 1rem; text-align: center; overflow-wrap: anywhere; font-weight: 600; color: var(--text, #e6e8ee); background: var(--panel, #1b1f29); border-bottom: 1px solid var(--border, #2c3342); }
  .canvas { position: relative; }
  svg { display: block; width: 100%; height: auto; user-select: none; }
  .item.movable { cursor: grab; touch-action: none; }
  .item.dragging { cursor: grabbing; }
  .pulse { opacity: 0; }
  .pulse.pulsing { transform-box: fill-box; transform-origin: center; animation: pulse var(--pulse-duration, 1.2s) ease-out infinite; }
  .pulse.pulsing.reverse { animation-direction: reverse; }
  @keyframes pulse { 0% { transform: scale(1); opacity: 0.5; } 100% { transform: scale(var(--pulse-scale, 2.5)); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .pulse.pulsing { animation: none; } }
  .edit { position: absolute; top: 8px; right: 8px; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 6px; border: 1px solid var(--border, #2c3342); background: rgba(27, 31, 41, 0.9); color: var(--text, #e6e8ee); }
  .edit:hover, .edit:focus-visible { color: var(--accent, #f0b43c); border-color: var(--accent, #f0b43c); }
  .edit svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  :host([preview]) .edit { display: none; }
  .controls { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 1rem; background: var(--panel, #1b1f29); }
  .controls button { cursor: pointer; color: var(--text, #e6e8ee); background: transparent; border: 1px solid var(--border, #2c3342); border-radius: 4px; }
  .controls button:focus-visible { outline: 2px solid var(--accent, #f0b43c); outline-offset: 2px; }
  .controls > button { display: grid; place-items: center; flex: none; width: 2.25rem; height: 2.25rem; padding: 0; border-color: var(--accent, #f0b43c); border-radius: 6px; color: #12141a; background: var(--accent, #f0b43c); }
  .controls > button:hover { filter: brightness(1.15); }
  .controls > button svg { display: block; width: 1.15rem; height: 1.15rem; fill: currentColor; }
  .timeline { position: relative; flex: 1; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 0.35rem; padding: 4px; overflow-x: auto; }
  .timeline::before { content: ''; position: absolute; z-index: 0; left: calc(4px + 0.825rem); right: calc(4px + 0.825rem); height: 2px; background: var(--border, #2c3342); }
  .timeline button { position: relative; z-index: 1; flex: none; width: 1.65rem; height: 1.65rem; padding: 0; border-radius: 50%; background: var(--panel, #1b1f29); font-size: 0.7rem; font-weight: 600; line-height: 1; }
  .timeline button:hover { border-color: var(--accent, #f0b43c); color: var(--accent, #f0b43c); }
  .timeline button[aria-current="step"] { background: var(--accent, #f0b43c); color: #12141a; }
  .timeline button[aria-current="step"]:hover { filter: brightness(1.15); }
  .error { padding: 1rem; color: var(--muted, #9aa3b5); font-size: 0.9rem; }
`;

let instances = 0;

class TacticViewer extends HTMLElement {
  static observedAttributes = ['tactic', 'editor', 'tactic-label', 'speed'];
  #data: any;
  #root = this.attachShadow({ mode: 'open' });
  #id = ++instances;
  #version = 0;
  #linkVersion = 0;
  #itemId = 0;
  #rendered = new Map<SVGGElement, any>();
  #exiting = new Map<SVGGElement, { item: any; animation: Animation }>();
  #step = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #playing = false;

  connectedCallback() {
    this.#load();
  }

  disconnectedCallback() {
    this.#pause();
    ++this.#version;
  }

  attributeChangedCallback(name: string) {
    if (!this.isConnected) return;
    if (name === 'tactic-label') this.#updateLabel();
    else if (name === 'speed') {
      if (this.#playing) {
        clearTimeout(this.#timer);
        this.#schedule();
      }
    }
    else this.#load();
  }

  #updateLabel() {
    const value = (this.getAttribute('tactic-label') ?? '').trim();
    let label = this.#root.querySelector<HTMLDivElement>('.label');
    if (value) {
      if (!label) {
        label = document.createElement('div');
        label.className = 'label';
        this.#root.querySelector('style')?.after(label);
      }
      label.textContent = value;
    } else {
      label?.remove();
    }
    this.#root.querySelector('svg[role="img"]')?.setAttribute('aria-label', value || 'Tactic');
  }

  get #code() {
    const value = (this.getAttribute('tactic') ?? '').trim();
    return value.match(/#s=([\w-]+)/)?.[1] ?? (/^[\w-]+$/.test(value) ? value : '');
  }

  async #load() {
    const version = ++this.#version;
    this.#pause();
    const style = document.createElement('style');
    style.textContent = STYLE;
    try {
      if (!this.#code) throw new Error('empty');
      const data = await decode(this.#code);
      if (version !== this.#version) return;
      if (!data || typeof data !== 'object') throw new Error('invalid tactic');
      data.steps = Array.isArray(data.steps) && data.steps.length
        ? data.steps.slice(0, 100).map((items: unknown) => Array.isArray(items) ? items.slice(0, 600) : [])
        : [Array.isArray(data.items) ? data.items.slice(0, 600) : []];
      delete data.items;
      this.#step = 0;
      this.#data = data;
      this.#root.replaceChildren(style);
      this.#rendered.clear();
      this.#exiting.forEach(({ animation }) => animation.cancel());
      this.#exiting.clear();
      this.#updateLabel();
      this.#render(data);
    } catch {
      if (version !== this.#version) return;
      const error = document.createElement('div');
      error.className = 'error';
      error.textContent = 'Kon de tactic niet laden.';
      this.#root.replaceChildren(style, error);
      this.#rendered.clear();
      this.#exiting.forEach(({ animation }) => animation.cancel());
      this.#exiting.clear();
      this.#updateLabel();
    }
  }

  #render(data: any, previous: any[] = []) {
    const focused = this.#root.activeElement;
    const focusControl = focused?.closest('.controls')
      ? focused.closest('.timeline') ? 'step' : 'play'
      : null;
    this.#root.querySelector('.controls')?.remove();
    const v = {
      x: fin(data?.view?.x),
      y: fin(data?.view?.y),
      w: clamp(data?.view?.w, 100, 8000, 1000),
      h: clamp(data?.view?.h, 70, 8000, 700),
    };
    let svg = this.#root.querySelector<SVGSVGElement>('.canvas svg');
    let edit = this.#root.querySelector<HTMLAnchorElement>('.canvas .edit');
    const hadCanvas = !!svg && !!edit;
    if (!svg || !edit) {
      svg = el('svg', { role: 'img' }) as SVGSVGElement;
      const defs = el('defs');
      for (const [name, [color, opacity]] of Object.entries(GLOW)) {
        const filter = el('filter', { id: `glow-${name}`, x: '-150%', y: '-150%', width: '400%', height: '400%' });
        filter.append(el('feDropShadow', { dx: 0, dy: 0, stdDeviation: 14, 'flood-color': color, 'flood-opacity': opacity }));
        defs.append(filter);
      }
      const pattern = el('pattern', { id: 'grid', width: 50, height: 50, patternUnits: 'userSpaceOnUse' });
      pattern.append(el('path', { d: 'M50 0H0V50', fill: 'none', stroke: '#2c3342', 'stroke-width': 1 }));
      defs.append(pattern);
      svg.append(defs, el('rect', { x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#grid)' }));

      const bg = data?.background;
      const bgSrc = safeImageUrl(bg?.src);
      if (bgSrc) {
        svg.append(el('image', {
          href: bgSrc, x: 0, y: 0, opacity: 0.85,
          width: clamp(bg.w, 100, 8000, 1000),
          height: clamp(bg.h, 100, 8000, 700),
          preserveAspectRatio: ['xMidYMid meet', 'xMidYMid slice', 'none'].includes(bg.fit) ? bg.fit : 'xMidYMid meet',
        }));
      }

      edit = document.createElement('a');
      edit.className = 'edit';
      edit.title = 'Open in editor';
      edit.setAttribute('aria-label', 'Open in editor');
      edit.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>';
      // The svg must be rendered before items can be measured (getBBox, getComputedTextLength).
      const canvas = document.createElement('div');
      canvas.className = 'canvas';
      canvas.append(svg, edit);
      this.#root.append(canvas);
    }
    svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    svg.setAttribute('aria-label', (this.getAttribute('tactic-label') ?? '').trim() || 'Tactic');
    svg.style.aspectRatio = `${v.w} / ${v.h}`;

    const items: any[] = data.steps[this.#step];
    const animationDuration = this.#playing ? Math.min(700, this.#stepDelay()) : 700;
    const previousById = new Map(previous.filter((it) => it && typeof it.id === 'string').map((it) => [it.id, it]));
    const remaining = new Map([...this.#rendered, ...[...this.#exiting].map(([g, { item }]) => [g, item] as const)]);
    const candidates = new Map<any, SVGGElement[]>();
    for (const [g, it] of remaining) {
      const key = typeof it.id === 'string' ? it.id : it;
      const group = candidates.get(key) ?? [];
      group.push(g);
      candidates.set(key, group);
    }
    const rendered = new Map<SVGGElement, any>();
    const appearance = ({ x, y, s, ...rest }: any) => JSON.stringify(rest);
    items.forEach((it: any) => {
      if (!it || typeof it !== 'object') return;
      const key = typeof it.id === 'string' ? it.id : it;
      const group = candidates.get(key);
      const index = group?.findIndex((g) => appearance(remaining.get(g)) === appearance(it)) ?? -1;
      const match = index < 0 ? undefined : group!.splice(index, 1)[0];
      const wasExiting = match ? this.#exiting.get(match) : undefined;
      const reentryOpacity = wasExiting ? getComputedStyle(match!).opacity : '0';
      if (wasExiting) {
        wasExiting.animation.cancel();
        this.#exiting.delete(match!);
      }
      const g = match ?? this.#item(svg, it, ++this.#itemId);
      if (g) {
        remaining.delete(g);
        rendered.set(g, it);
        const from = previousById.get(it.id);
        if (from && clamp(from.s, 0, 5, 1) !== clamp(it.s, 0, 5, 1)) {
          if (!match) this.#animateScale(g, { ...it, s: from.s }, animationDuration, false);
          this.#animateScale(g, it, animationDuration);
        }
        if (from && (fin(from.x) !== fin(it.x) || fin(from.y) !== fin(it.y)) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const current = match && g.getAnimations().length ? new DOMMatrix(getComputedStyle(g).transform) : null;
          g.getAnimations().filter((animation) =>
            (animation.effect as KeyframeEffect)?.getKeyframes().some((frame) => 'transform' in frame),
          ).forEach((animation) => animation.cancel());
          g.setAttribute('transform', `translate(${fin(it.x)} ${fin(it.y)})`);
          g.animate([
            { transform: `translate(${current?.e ?? fin(from.x)}px, ${current?.f ?? fin(from.y)}px)` },
            { transform: `translate(${fin(it.x)}px, ${fin(it.y)}px)` },
          ], { duration: animationDuration, easing: 'ease-in-out' });
        } else if (match && from) {
          g.getAnimations().filter((animation) =>
            (animation.effect as KeyframeEffect)?.getKeyframes().some((frame) => 'transform' in frame),
          ).forEach((animation) => animation.cancel());
          g.setAttribute('transform', `translate(${fin(it.x)} ${fin(it.y)})`);
        }
        if ((!match || wasExiting) && hadCanvas && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          g.animate([{ opacity: reentryOpacity }, { opacity: 1 }], {
            duration: Math.min(250, this.#playing ? this.#stepDelay() : 250),
            easing: 'ease-out',
          });
        }
      }
    });
    remaining.forEach((item, g) => {
      if (this.#exiting.has(g)) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        g.remove();
        return;
      }
      const animation = g.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: Math.min(250, this.#playing ? this.#stepDelay() : 250),
        easing: 'ease-in',
      });
      this.#exiting.set(g, { item, animation });
      animation.finished.then(() => {
        if (this.#exiting.get(g)?.animation === animation) {
          this.#exiting.delete(g);
          g.remove();
        }
      }).catch(() => {});
    });
    let next: Element | null = null;
    for (const g of [...rendered.keys()].reverse()) {
      if (g.nextElementSibling !== next) {
        if ('moveBefore' in svg && typeof svg.moveBefore === 'function') svg.moveBefore(g, next);
        else {
          const pulse = g.querySelector('.pulse.pulsing');
          const time = pulse?.getAnimations()[0]?.currentTime;
          svg.insertBefore(g, next);
          const animation = pulse?.getAnimations()[0];
          if (animation && time != null) animation.currentTime = time;
        }
      }
      next = g;
    }
    this.#rendered = rendered;

    if (data.steps.length > 1) this.#renderControls();
    if (focusControl === 'step') this.#root.querySelector<HTMLButtonElement>('.timeline [aria-current]')?.focus();
    else if (focusControl === 'play') this.#root.querySelector<HTMLButtonElement>('.controls > button')?.focus();
    this.#syncLink(edit);
  }

  #renderControls() {
    const controls = document.createElement('div');
    controls.className = 'controls';
    const play = document.createElement('button');
    play.type = 'button';
    play.append(playIcon(this.#playing));
    play.setAttribute('aria-label', this.#playing ? 'Pauzeren' : 'Afspelen');
    play.addEventListener('click', () => {
      if (this.#playing) {
        this.#pause();
        this.#render(this.#data);
      } else {
        this.#playing = true;
        if (this.#step === this.#data.steps.length - 1) this.#goTo(0);
        else this.#render(this.#data);
        this.#schedule();
      }
    });
    const timeline = document.createElement('div');
    timeline.className = 'timeline';
    timeline.setAttribute('aria-label', 'Stappen');
    this.#data.steps.forEach((_: unknown, index: number) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.textContent = String(index + 1);
      dot.setAttribute('aria-label', `Stap ${index + 1}`);
      if (index === this.#step) dot.setAttribute('aria-current', 'step');
      dot.addEventListener('click', () => {
        this.#pause();
        this.#goTo(index);
      });
      timeline.append(dot);
    });
    controls.append(play, timeline);
    this.#root.append(controls);
  }

  #pause() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#playing = false;
  }

  #stepDelay() {
    const speed = this.getAttribute('speed');
    const milliseconds = Number(speed);
    if (speed !== null && Number.isFinite(milliseconds) && milliseconds > 0) return milliseconds;
    return this.#step === 0 ? 1000 : 3000;
  }

  #schedule() {
    this.#timer = setTimeout(() => {
      if (!this.isConnected || !this.#playing) return;
      this.#goTo(this.#step + 1);
      if (this.#step === this.#data.steps.length - 1) {
        this.#pause();
        const play = this.#root.querySelector<HTMLButtonElement>('.controls > button');
        if (play) {
          play.replaceChildren(playIcon(false));
          play.setAttribute('aria-label', 'Afspelen');
        }
      } else this.#schedule();
    }, this.#stepDelay());
  }

  #goTo(index: number) {
    const previous = this.#data.steps[this.#step];
    this.#step = index;
    this.#render(this.#data, previous);
  }

  #animateScale(g: SVGGElement, it: any, duration: number, animate = true) {
    const body = g.querySelector<SVGGElement>(':scope > .body')!;
    const content = body.querySelector<SVGGElement>(':scope > .content')!;
    const marker = g.querySelector<SVGImageElement>(':scope > .raid-marker');
    const icons = Array.from(g.querySelectorAll<SVGGElement>(':scope > .status-badge > g'));
    const reducedMotion = !animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bodyTransform = getComputedStyle(body).transform;
    const markerY = marker ? fin(marker.getAttribute('y')) + new DOMMatrix(getComputedStyle(marker).transform).f : 0;
    const iconTransforms = icons.map((icon) => getComputedStyle(icon).transform);
    body.getAnimations().forEach((animation) => animation.cancel());
    marker?.getAnimations().forEach((animation) => animation.cancel());
    const scale = clamp(it.s, 0, 5, 1);
    const b = content.getBBox();
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    body.setAttribute('transform', `translate(${cx} ${cy}) rotate(${clamp(it.ro, -180, 180, 0)}) scale(${scale}) translate(${-cx} ${-cy})`);
    if (it.k === 'tok') {
      const radius = clamp(it.r, 4, 200, 20);
      const opacity = clamp(it.o, 0, 5, 1);
      setRaidMarker(g, it.marker, radius, scale, opacity);
      setTokenStatus(g, it.poisoned === 1, it.cursed === 1, radius, scale, opacity);
    }
    if (reducedMotion) return;
    const options = { duration, easing: 'ease-in-out' };
    body.animate([{ transform: bodyTransform }, { transform: getComputedStyle(body).transform }], options);
    if (marker) {
      marker.animate([
        { transform: `translateY(${markerY - fin(marker.getAttribute('y'))}px)` },
        { transform: 'translateY(0px)' },
      ], options);
    }
    g.querySelectorAll<SVGGElement>(':scope > .status-badge > g').forEach((icon, index) => {
      icon.animate([{ transform: iconTransforms[index] }, { transform: getComputedStyle(icon).transform }], options);
    });
  }

  #item(svg: SVGSVGElement, it: any, index: number) {
    const g = el('g', { class: 'item' }) as SVGGElement;
    g.setAttribute('transform', `translate(${fin(it.x)} ${fin(it.y)})`);
    const content = el('g', { class: 'content' });
    const body = el('g', { class: 'body' });
    body.append(content);
    g.append(body);
    svg.append(g);
    let movable = true;
    const cid = `clip-${this.#id}-${index}`;

    if (it.k === 'tok') {
      const r = clamp(it.r, 4, 200, 20);
      const color = COLOR.test(it.color) ? it.color : '#8b93a7';
      const image = safeImageUrl(it.image);
      const icon = typeof it.icon === 'string' && ROLE_ICON.test(it.icon) ? it.icon : undefined;
      const label = String(it.mob && typeof it.labelText === 'string' ? it.labelText : it.label ?? '').slice(0, 200);
      const opacity = it.mob && it.fillOpacity !== undefined ? clamp(it.fillOpacity, 0, 1, 1) : image ? 0.2 : 1;
      content.append(el('circle', { r, fill: color, stroke: '#fff', 'stroke-width': 2, 'fill-opacity': opacity }));
      if (image) {
        const clip = el('clipPath', { id: cid });
        clip.append(el('circle', { r: r - 1 }));
        content.append(clip, el('image', { href: image, x: -r, y: -r, width: r * 2, height: r * 2, 'clip-path': `url(#${cid})`, preserveAspectRatio: 'xMidYMid slice' }));
      }
      if (icon) {
        const size = r * 1.1;
        content.append(el('image', { href: icon, x: -size / 2, y: -size / 2, width: size, height: size, 'pointer-events': 'none' }));
      } else {
        const text = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': Math.max(10, r * 0.38), fill: COLOR.test(it.labelColor) ? it.labelColor : '#12141a', 'font-weight': 700, 'pointer-events': 'none' }) as SVGTextElement;
        content.append(text);
        wrapLabel(text, label, r);
        if (image) text.setAttribute('display', 'none');
      }
      const title = el('title');
      title.textContent = label;
      content.append(title);
    } else if (it.k === 'ico' && it.name in GLOW) {
      content.append(el('image', { href: `/raid-icons/${it.name}.png`, x: -20, y: -20, width: 40, height: 40, filter: `url(#glow-${it.name})` }));
    } else if (it.k === 'img') {
      const src = safeImageUrl(it.src);
      if (!src) return g.remove();
      const w = clamp(it.w, 20, 2000, 180);
      const h = clamp(it.h, 20, 2000, 130);
      content.append(el('image', { href: src, x: -w / 2, y: -h / 2, width: w, height: h, preserveAspectRatio: 'xMidYMid meet' }));
    } else if (it.k === 'txt') {
      const text = el('text', {
        'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': clamp(it.size, 8, 144, 32),
        'font-family': FONTS.includes(it.font) ? it.font : 'sans-serif', 'font-weight': it.bold ? 'bold' : 'normal',
        fill: COLOR.test(it.fill) ? it.fill : '#ffffff',
      });
      text.textContent = String(it.text ?? '').slice(0, 200);
      content.append(text);
    } else if (it.k === 'shp' && SHAPE_ATTRS[it.tag]) {
      movable = false;
      const stroke = COLOR.test(it.c) ? it.c : '#ffffff';
      const attrs: Record<string, string | number> = { stroke, 'stroke-width': 4, 'stroke-opacity': clamp(it.so, 0, 1, 1) };
      if (it.tag === 'path') {
        Object.assign(attrs, {
          fill: it.st === 'cone' ? (COLOR.test(it.f) ? it.f : stroke) : 'none',
          'fill-opacity': it.st === 'cone' ? clamp(it.fo, 0, 1, 1) : 1,
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          d: PATH.test(it.a?.d) ? it.a.d : '',
        });
      } else {
        Object.assign(attrs, { fill: COLOR.test(it.f) ? it.f : stroke, 'fill-opacity': clamp(it.fo, 0, 1, 1) });
        for (const k of SHAPE_ATTRS[it.tag]!) attrs[k] = fin(it.a?.[k]);
      }
      content.append(el(it.tag, attrs));
    } else {
      return g.remove();
    }

    const p: Record<string, any> = {};
    for (const [key, short, def, lo, hi] of PROPS) {
      const raw = it[short];
      if (raw === undefined) p[key] = def;
      else if (typeof def === 'string') p[key] = key.endsWith('Color') ? (COLOR.test(raw) ? raw : def) : raw === '1' ? '1' : '0';
      else p[key] = clamp(raw, lo, hi, def);
    }
    const b = content.getBBox();
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    body.setAttribute('transform', `translate(${cx} ${cy}) rotate(${p.rotate}) scale(${p.scale}) translate(${-cx} ${-cy})`);
    body.setAttribute('opacity', String(p.opacity));
    const ellipse = (cls: string) => el('ellipse', { class: cls, cx, cy, rx: Math.max(b.width / 2, 4), ry: Math.max(b.height / 2, 4), 'pointer-events': 'none' }) as SVGElement;
    const aura = ellipse('aura');
    aura.setAttribute('transform', `translate(${cx} ${cy}) scale(${p.auraSize}) translate(${-cx} ${-cy})`);
    aura.setAttribute('fill', p.auraColor);
    aura.setAttribute('fill-opacity', String(p.auraOpacity));
    if (p.aura !== '1') aura.setAttribute('display', 'none');
    const pulse = ellipse('pulse');
    pulse.classList.toggle('pulsing', p.pulse === '1');
    pulse.classList.toggle('reverse', p.pulseReverse === '1');
    pulse.style.setProperty('--pulse-scale', String(p.pulseSize));
    pulse.style.setProperty('--pulse-duration', `${1.2 / p.pulseSpeed}s`);
    pulse.setAttribute('fill', p.pulseColor);
    body.prepend(aura, pulse);
    if (it.k === 'tok') {
      const radius = clamp(it.r, 4, 200, 20);
      setRaidMarker(g, it.marker, radius, p.scale, p.opacity);
      setTokenStatus(g, it.poisoned === 1, it.cursed === 1, radius, p.scale, p.opacity);
    }

    if (movable && !this.hasAttribute('preview')) this.#makeDraggable(g);
    return g;
  }

  #makeDraggable(g: SVGGElement) {
    g.classList.add('movable');
    g.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const it = this.#rendered.get(g);
      if (!it) return;
      g.getAnimations().forEach((animation) => animation.cancel());
      if (this.#playing) {
        this.#pause();
        const play = this.#root.querySelector<HTMLButtonElement>('.controls > button');
        if (play) {
          play.replaceChildren(playIcon(false));
          play.setAttribute('aria-label', 'Afspelen');
        }
      }
      const svg = g.ownerSVGElement!;
      const toWorld = (ev: PointerEvent) => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
      const start = toWorld(e);
      const origin = { x: fin(it.x), y: fin(it.y) };
      // keep the dragged token on top (before capturing, since re-parenting can release capture)
      svg.append(g);
      g.setPointerCapture(e.pointerId);
      g.classList.add('dragging');
      const move = (ev: PointerEvent) => {
        const p = toWorld(ev);
        it.x = r1(origin.x + p.x - start.x);
        it.y = r1(origin.y + p.y - start.y);
        g.setAttribute('transform', `translate(${it.x} ${it.y})`);
      };
      const end = () => {
        g.classList.remove('dragging');
        g.removeEventListener('pointermove', move);
        g.removeEventListener('pointerup', end);
        g.removeEventListener('pointercancel', end);
        // mirror the new stacking order in the data so the editor shows the same thing
        const items: any[] = this.#data.steps[this.#step];
        const i = items.indexOf(it);
        if (i >= 0) items.push(...items.splice(i, 1));
        const edit = this.#root.querySelector<HTMLAnchorElement>('.edit');
        if (edit) this.#syncLink(edit);
      };
      g.addEventListener('pointermove', move);
      g.addEventListener('pointerup', end);
      g.addEventListener('pointercancel', end);
    });
  }

  async #syncLink(edit: HTMLAnchorElement) {
    const base = this.getAttribute('editor') || '/tactics';
    const data = this.#data;
    data.step = this.#step;
    const version = ++this.#linkVersion;
    try {
      const code = await encode(data);
      if (data === this.#data && version === this.#linkVersion) edit.href = `${base}#s=${code}`;
    } catch {
      if (version === this.#linkVersion) edit.href = base;
    }
  }
}

if (!customElements.get('tactic-viewer')) customElements.define('tactic-viewer', TacticViewer);
