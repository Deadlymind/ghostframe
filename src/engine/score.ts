// The number that rises while somebody moves a photo into place.
//
// It says how far the photo still has to go, and nothing else. An earlier version
// compared the outlines instead. But far from the right place these say next to nothing:
// the number fell while somebody was turning the photo the right way.

import { apart, type Place } from "./geometry";

/** This far away, in parts of the diagonal, the number is down to 37. */
const reach = 0.065;

/** A pixel and a half of a full HD photo. Nobody sees it, and no search is better than that on every photo. */
const unseen = 0.0007;

/** 100 at the best place, and more with every step towards it. */
export const scoreOf = (place: Place, best: Place): number => 100 * Math.exp(-Math.max(0, apart(place, best) - unseen) / reach);
