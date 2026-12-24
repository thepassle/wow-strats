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
  const x = radius * scale * 0.7 - size / 2;
  const y = -radius * scale * 0.7 - size / 2;
  badge.replaceChildren();
  const statuses = [poisoned && 'poisoned', cursed && 'cursed'].filter((value): value is string => !!value);
  statuses.forEach((name, index) => {
    const icon = document.createElementNS(NS, 'g');
    icon.setAttribute('data-status', name);
    icon.setAttribute('transform', `translate(${x + index * size * 1.1} ${y}) scale(${size / 24})`);
    const background = document.createElementNS(NS, 'circle');
    background.setAttribute('cx', '12');
    background.setAttribute('cy', '12');
    background.setAttribute('r', '11');
    background.setAttribute('fill', '#12141a');
    background.setAttribute('stroke', name === 'cursed' ? '#c35cff' : '#53e052');
    background.setAttribute('stroke-width', '2');
    const symbol = document.createElementNS(NS, 'path');
    symbol.setAttribute('d', name === 'cursed'
      ? 'M12 7c-2-2-5-2-7-1v11c2-1 5-1 7 1m0-11c2-2 5-2 7-1v11c-2-1-5-1-7 1m0-11v11'
      : 'M12 4C10 7 7 10 7 13a5 5 0 0 0 10 0c0-3-3-6-5-9z');
    symbol.setAttribute('fill', name === 'poisoned' ? '#53e052' : 'none');
    symbol.setAttribute('stroke', name === 'cursed' ? '#c35cff' : '#53e052');
    symbol.setAttribute('stroke-width', '1.8');
    symbol.setAttribute('stroke-linecap', 'round');
    symbol.setAttribute('stroke-linejoin', 'round');
    icon.append(background, symbol);
    badge.append(icon);
  });
  badge.setAttribute('opacity', String(opacity));
}
