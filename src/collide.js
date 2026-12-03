// Uniform grid around the player for fast neighbor queries (counting sort,
// rebuilt every frame, no allocations after warm-up).
export class Grid {
  constructor(cell = 2.5, n = 72) {
    this.cell = cell;
    this.n = n;
    this.counts = new Int32Array(n * n + 1);
    this.starts = new Int32Array(n * n + 1);
    this.items = [];
    this.cellOf = new Int32Array(4096);
    this.ox = 0;
    this.oz = 0;
    this.out = [];
  }
  build(list, cx, cz) {
    const { n, cell } = this;
    this.ox = cx - (n * cell) / 2;
    this.oz = cz - (n * cell) / 2;
    this.counts.fill(0);
    if (this.cellOf.length < list.length) this.cellOf = new Int32Array(list.length * 2);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const ix = Math.floor((e.x - this.ox) / cell);
      const iz = Math.floor((e.z - this.oz) / cell);
      if (ix < 0 || iz < 0 || ix >= n || iz >= n || e.dead) {
        this.cellOf[i] = -1;
        continue;
      }
      const k = iz * n + ix;
      this.cellOf[i] = k;
      this.counts[k]++;
    }
    let sum = 0;
    for (let k = 0; k < n * n; k++) {
      this.starts[k] = sum;
      sum += this.counts[k];
    }
    this.starts[n * n] = sum;
    this.items.length = sum;
    const fill = this.counts;
    fill.fill(0);
    for (let i = 0; i < list.length; i++) {
      const k = this.cellOf[i];
      if (k < 0) continue;
      this.items[this.starts[k] + fill[k]++] = list[i];
    }
  }
  // Returns a reused array of items whose cells touch the circle (x, z, r).
  query(x, z, r) {
    const { n, cell, out } = this;
    out.length = 0;
    const x0 = Math.max(0, Math.floor((x - r - this.ox) / cell));
    const x1 = Math.min(n - 1, Math.floor((x + r - this.ox) / cell));
    const z0 = Math.max(0, Math.floor((z - r - this.oz) / cell));
    const z1 = Math.min(n - 1, Math.floor((z + r - this.oz) / cell));
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const k = iz * n + ix;
        const s = this.starts[k];
        const e = this.starts[k + 1];
        for (let j = s; j < e; j++) out.push(this.items[j]);
      }
    }
    return out;
  }
}

export const grid = new Grid();
