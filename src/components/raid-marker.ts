const NS = 'http://www.w3.org/2000/svg';

export const RAID_MARKERS = ['star', 'circle', 'diamond', 'triangle', 'moon', 'square', 'cross', 'skull'];

export function setRaidMarker(g: SVGGElement, name: unknown, radius: number, scale: number, opacity: number) {
  let marker = g.querySelector<SVGImageElement>(':scope > .raid-marker');
  if (typeof name !== 'string' || !RAID_MARKERS.includes(name)) {
    marker?.remove();
    return;
  }
  if (!marker) {
    marker = document.createElementNS(NS, 'image');
    marker.setAttribute('class', 'raid-marker');
    marker.setAttribute('width', '30');
    marker.setAttribute('height', '30');
    marker.setAttribute('x', '-15');
    marker.setAttribute('pointer-events', 'none');
    g.append(marker);
  }
  marker.setAttribute('href', `/raid-icons/${name}.png`);
  marker.setAttribute('y', String(-radius * scale - 34));
  marker.setAttribute('opacity', String(opacity));
}
