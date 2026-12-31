import type { AnyDrawable } from "./crowd.ts";

/** Goes through everything about the materials of a thing that nobody would be told of. */
function facts({ material, geometry }: AnyDrawable, each: (fact: unknown) => void): void {
  if (!Array.isArray(material)) return each(material.visible);
  each(material.length);
  for (const one of material) {
    each(one);
    each(one?.visible);
  }
  each(geometry.groups.length);
  for (const { start, count, materialIndex } of geometry.groups) {
    each(start);
    each(count);
    each(materialIndex);
  }
}

/** Whoever may be given another material without a word, or a visible one: they have several, or one that is hidden. */
export class Doubts {
  /** And how it was. */
  private readonly all = new Map<AnyDrawable, unknown[]>();

  add(object: AnyDrawable): void {
    const list: unknown[] = [];
    facts(object, (fact) => list.push(fact));
    this.all.set(object, list);
  }
  delete(object: object): void {
    if (this.all.size) this.all.delete(object as AnyDrawable);
  }
  clear(): void {
    this.all.clear();
  }

  /** Whoever is not as they were ends up in `out`. */
  look(out: AnyDrawable[]): void {
    for (const [object, known] of this.all) {
      let i = 0;
      let same = true;
      facts(object, (fact) => {
        if (known[i++] !== fact) same = false;
      });
      if (!same || i !== known.length) out.push(object);
    }
  }
}
