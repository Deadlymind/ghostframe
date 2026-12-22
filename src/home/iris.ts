import type { Pen } from "@/engine/draw";

const blades = 7;
/** The blades of a shutter: 0 is shut, 1 is open. */
export function iris(c: Pen, width: number, height: number, open: number): void {
  if (open >= 1) return;
  const reach = Math.hypot(width, height) / 2 / Math.cos(Math.PI / blades);
  const radius = Math.max(0, reach * open);
  const twist = 0.3 + (1 - open) * 1.1;
  const part = (Math.PI * 2) / blades;
  const corner = (index: number): [number, number] => [Math.cos(twist + index * part) * radius, Math.sin(twist + index * part) * radius];
  c.save();
  c.translate(width / 2, height / 2);
  c.beginPath();
  c.rect(-width, -height, width * 2, height * 2);
  for (let index = 0; index < blades; index += 1) {
    if (index) c.lineTo(...corner(index));
    else c.moveTo(...corner(index));
  }
  c.closePath();
  c.fillStyle = "#0b0304";
  c.fill("evenodd");
  // Every blade lies on the next one, so its edge runs on past the opening.
  c.strokeStyle = "#5a2a30";
  c.lineWidth = Math.max(1, width / 900);
  for (let index = 0; index < blades; index += 1) {
    const [x, y] = corner(index);
    const way = twist + (index + 0.5) * part + Math.PI / 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(way) * reach * 2, y + Math.sin(way) * reach * 2);
    c.stroke();
  }
  c.restore();
}
