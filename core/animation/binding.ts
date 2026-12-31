import { goalsOf, type Goal } from "./group.ts";
import { findNode, parseTrackName, sanitizeNodeName, type TrackPath } from "./property.ts";

/** One property of something, or of all things in an `AnimationObjectGroup`, found by the name that a track has for it. */
export class PropertyBinding {
  /** How the names of tracks are read. */
  static parseTrackName = parseTrackName;
  static sanitizeNodeName = sanitizeNodeName;
  static findNode = findNode;

  readonly path: string;
  readonly parsedPath: TrackPath;
  /** Where it was looked for, and whose property it is. */
  readonly rootNode: object;
  readonly node: object | null;
  private goal: Goal | null = null;

  constructor(rootNode: object, path: string, parsedPath: TrackPath = parseTrackName(path)) {
    this.rootNode = rootNode;
    this.path = path;
    this.parsedPath = parsedPath;
    this.node = "isAnimationObjectGroup" in rootNode ? rootNode : findNode(rootNode, parsedPath.nodeName);
  }
  static create(root: object, path: string, parsedPath?: TrackPath): PropertyBinding {
    return new PropertyBinding(root, path, parsedPath);
  }

  /** Looks for the property, if that has not been done yet. The two below do so by themselves. */
  bind(): Goal {
    return (this.goal ??= goalsOf(this.rootNode)(this.parsedPath, this.path));
  }
  /** Looks for it again next time: something else may stand in its place by then. */
  unbind(): void {
    this.goal = null;
  }

  /** Writes what it is into a list, from `offset` on. */
  getValue(target: ArrayLike<unknown>, offset: number): void {
    this.bind().read(target, offset, Infinity);
  }
  setValue(source: ArrayLike<unknown>, offset: number): void {
    // Whoever has a list of its own takes as many numbers as fit in there.
    this.bind().write(source, offset, source.length - offset);
  }
}
