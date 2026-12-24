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
    const background = document.createElementNS(NS, 'rect');
    const image = document.createElementNS(NS, 'image');
    badge.append(background, image);
    g.append(badge);
  }
  const size = radius * scale * 0.8;
  const x = radius * scale * 0.7 - size / 2;
  const y = -radius * scale * 0.7 - size / 2;
  const background = badge.querySelector('rect')!;
  const image = badge.querySelector('image')!;
  for (const element of [background, image]) {
    element.setAttribute('x', String(x));
    element.setAttribute('y', String(y));
    element.setAttribute('width', String(size));
    element.setAttribute('height', String(size));
  }
  background.setAttribute('fill', '#12141a');
  background.setAttribute('stroke', color);
  background.setAttribute('stroke-width', String(Math.max(1, size * 0.12)));
  image.setAttribute('href', `/icons/spells/ability_creature_${status === 'cursed' ? 'cursed_03' : 'poison_01'}.jpg`);
  badge.setAttribute('opacity', String(opacity));
  badge.setAttribute('data-status', status);
}
