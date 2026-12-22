// A fast Fourier transform for square pictures whose side is a power of two.
// It is what makes trying a few hundred turns and sizes, each with every
// possible shift, a matter of a second.

export type Fourier = {
  /** In place. The result lies on its side: columns and rows are swapped. */
  forward: (re: Float32Array, im: Float32Array) => void;
  /** Back again, from a spectrum that lies on its side. */
  backward: (re: Float32Array, im: Float32Array) => void;
};

export function fourier(side: number): Fourier {
  const bits = Math.log2(side);
  if (!Number.isInteger(bits) || bits < 1) throw new RangeError("The side must be a power of two");
  const partner = new Uint16Array(side);
  const cos = new Float32Array(side / 2);
  const sin = new Float32Array(side / 2);
  for (let index = 0; index < side; index += 1) partner[index] = (partner[index >> 1] >> 1) | ((index & 1) << (bits - 1));
  for (let index = 0; index < side / 2; index += 1) {
    cos[index] = Math.cos((2 * Math.PI * index) / side);
    sin[index] = -Math.sin((2 * Math.PI * index) / side);
  }

  /** All columns at once: the innermost loop runs along whole rows, which is what processors like. */
  const columns = (re: Float32Array, im: Float32Array) => {
    for (let row = 0; row < side; row += 1) {
      if (partner[row] <= row) continue;
      for (let a = row * side, b = partner[row] * side; a < (row + 1) * side; a += 1, b += 1) {
        const r = re[a];
        re[a] = re[b];
        re[b] = r;
        const i = im[a];
        im[a] = im[b];
        im[b] = i;
      }
    }
    for (let size = 2; size <= side; size *= 2) {
      const reach = size / 2;
      const step = side / size;
      for (let block = 0; block < side; block += size) {
        for (let row = 0; row < reach; row += 1) {
          const c = cos[row * step];
          const s = sin[row * step];
          const end = (block + row + 1) * side;
          for (let a = (block + row) * side, b = a + reach * side; a < end; a += 1, b += 1) {
            const r = re[b] * c - im[b] * s;
            const i = re[b] * s + im[b] * c;
            const p = re[a];
            const q = im[a];
            re[b] = p - r;
            im[b] = q - i;
            re[a] = p + r;
            im[a] = q + i;
          }
        }
      }
    }
  };
  const flip = (data: Float32Array) => {
    for (let row = 0; row < side; row += 1) {
      for (let column = row + 1; column < side; column += 1) {
        const a = row * side + column;
        const b = column * side + row;
        const value = data[a];
        data[a] = data[b];
        data[b] = value;
      }
    }
  };
  const forward = (re: Float32Array, im: Float32Array) => {
    columns(re, im);
    flip(re);
    flip(im);
    columns(re, im);
  };
  return {
    forward,
    // Swapping the two parts before and after turns the transform around.
    backward: (re, im) => {
      forward(im, re);
      const share = 1 / (side * side);
      for (let index = 0; index < re.length; index += 1) {
        re[index] *= share;
        im[index] *= share;
      }
    },
  };
}
