export interface Happening<T = unknown> {
  type: string;
  target: T;
}
/** What an event says besides that, if anything is known of its kind. */
type Told<TEvents, K> = K extends keyof TEvents ? TEvents[K] : unknown;
type Listener<T, More = unknown> = (event: Happening<T> & More) => void;

/** Something that can say that it is no longer needed, so that whoever keeps a copy of it on the graphics card can let go. */
export class EventDispatcher<TEvents extends object = object> {
  /** Without the exact type of the listeners, or a class could not stand in for the one it extends. */
  private _heard?: Map<string, Set<(event: never) => void>>;

  addEventListener<K extends string>(type: K, listener: Listener<this, Told<TEvents, K>>): void {
    const all = (this._heard ??= new Map());
    const of = all.get(type);
    if (of) of.add(listener);
    else all.set(type, new Set([listener]));
  }

  hasEventListener<K extends string>(type: K, listener: Listener<this, Told<TEvents, K>>): boolean {
    return this._heard?.get(type)?.has(listener) ?? false;
  }

  removeEventListener<K extends string>(type: K, listener: Listener<this, Told<TEvents, K>>): void {
    this._heard?.get(type)?.delete(listener);
  }

  /** Whether anybody listens. If not, there is no need to make an event. */
  protected _isHeard(type: string): boolean {
    return (this._heard?.get(type)?.size ?? 0) > 0;
  }

  dispatchEvent(event: { type: string; [more: string]: unknown }): void {
    const of = this._heard?.get(event.type);
    // A copy, because a listener may take itself off the list.
    if (of) for (const listener of [...of]) listener({ ...event, target: this } as never);
  }
}
