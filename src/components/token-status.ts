const NS = 'http://www.w3.org/2000/svg';

export function setTokenStatus(
  g: SVGGElement,
  poisoned: boolean,
  cursed: boolean,
  radius: number,
  scale: number,
  opacity: number,
) {
  const body = g.querySelector<SVGGElement>(':scope > .body')!;
  let outline = body.querySelector<SVGCircleElement>(':scope > .status-outline');
  let badge = g.querySelector<SVGGElement>(':scope > .status-badge');
  const status = cursed ? 'cursed' : poisoned ? 'poisoned' : undefined;
  if (!status) {
    outline?.remove();
    badge?.remove();
    return;
  }

  const color = status === 'cursed' ? '#c35cff' : '#53e052';
  if (!outline) {
    outline = document.createElementNS(NS, 'circle');
    outline.setAttribute('class', 'status-outline');
    outline.setAttribute('fill', 'none');
    outline.setAttribute('pointer-events', 'none');
    body.append(outline);
  }
  outline.setAttribute('r', String(radius));
  outline.setAttribute('stroke', color);
  outline.setAttribute('stroke-width', '4');
  outline.style.filter = `drop-shadow(0 0 5px ${color})`;

  if (!badge) {
    badge = document.createElementNS(NS, 'g');
    badge.setAttribute('class', 'status-badge');
    badge.setAttribute('pointer-events', 'none');
    g.append(badge);
  }
  const size = radius * scale * 0.8;
  // Place the book's stroked bounding-box corner just outside the token outline.
  const corner = (radius + 3) * scale / Math.SQRT2;
  const x = corner - size * 3.6 / 24;
  const y = -corner - size * 19.4 / 24;
  badge.replaceChildren();
  const statuses = [poisoned && 'poisoned', cursed && 'cursed'].filter((value): value is string => !!value);
  statuses.forEach((name, index) => {
    const icon = document.createElementNS(NS, 'g');
    icon.setAttribute('data-status', name);
    icon.setAttribute('transform', `translate(${x + index * size * 1.05} ${y}) scale(${size / 24})`);
    const symbol = document.createElementNS(NS, 'path');
    symbol.setAttribute('d', name === 'cursed'
      ? 'M4 6C6.7 5 9.5 5.3 12 7c2.5-1.7 5.3-2 8-1v11c-2.7-1-5.5-.7-8 1.5-2.5-2.2-5.3-2.5-8-1.5z'
      : 'M12 4C10 7 7 10 7 13a5 5 0 0 0 10 0c0-3-3-6-5-9z');
    symbol.setAttribute('fill', name === 'cursed' ? '#c35cff' : '#53e052');
    if (name === 'cursed') {
      symbol.setAttribute('stroke', '#c35cff');
      symbol.setAttribute('stroke-width', '0.8');
      symbol.setAttribute('stroke-linejoin', 'round');
    }
    icon.append(symbol);
    badge.append(icon);
  });
  badge.setAttribute('opacity', String(opacity));
}
