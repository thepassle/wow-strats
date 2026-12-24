export function rotateSelectionItem(
  position: { x: number; y: number },
  itemCenter: { x: number; y: number },
  selectionCenter: { x: number; y: number },
  rotation: number,
  delta: number,
) {
  const radians = delta * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = position.x + itemCenter.x - selectionCenter.x;
  const dy = position.y + itemCenter.y - selectionCenter.y;
  return {
    x: selectionCenter.x + dx * cos - dy * sin - itemCenter.x,
    y: selectionCenter.y + dx * sin + dy * cos - itemCenter.y,
    rotation: (((rotation + delta + 180) % 360) + 360) % 360 - 180,
  };
}
