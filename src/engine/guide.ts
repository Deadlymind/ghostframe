// Which way to go with the camera, so that the next photo is taken from the same spot.
import { type Place, radians } from "./geometry";

export type Way = "left" | "right" | "up" | "down" | "closer" | "back" | "anticlockwise" | "clockwise" | "hold";

/** The same from the other side of the camera, for the one that looks at its owner. */
export function mirrored(way: Way): Way {
  const other: Partial<Record<Way, Way>> = { left: "right", right: "left", clockwise: "anticlockwise", anticlockwise: "clockwise" };
  return other[way] ?? way;
}

/** Less than this is as good as anybody can hold a camera. In parts of the picture's diagonal. */
const steady = 0.012;

/**
 * `place` says where the live picture lies on the photo to be repeated. A live
 * picture that lies too far right was taken with the camera pointing too far
 * right, and one that has to be enlarged was taken from too far away. Only the
 * largest of all corrections is returned: people can follow one at a time.
 */
export function wayTo({ x, y, scale, angle }: Place): Way {
  // How far each of them moves the edge of the picture.
  const options: [amount: number, way: Way][] = [
    [Math.abs(x), x > 0 ? "left" : "right"],
    [Math.abs(y), y > 0 ? "up" : "down"],
    [Math.abs(Math.log(scale)) / 2, scale > 1 ? "closer" : "back"],
    [Math.abs(radians(angle)) / 2, angle > 0 ? "anticlockwise" : "clockwise"],
  ];
  const [amount, way] = options.reduce((most, next) => (next[0] > most[0] ? next : most));
  return amount < steady ? "hold" : way;
}
