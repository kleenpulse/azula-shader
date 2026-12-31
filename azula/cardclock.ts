/**
 * How long the graphics card itself needs for a picture. The time from one picture to the next does not say: a projector
 * that takes only thirty a second looks just like a slow card, and so does a computer that is busy with something else.
 */
export interface CardClock {
  /** False when the browser does not tell. Then `time` only draws. */
  readonly works: boolean;
  /**
   * Draws one picture with the clock running. `then` hears some pictures later how many ms it took, or never.
   *
   * `draw` has to call `stop` before it touches the canvas. There the card may wait until the screen has taken the picture
   * before, and the clock would count that too: a picture of 6 ms looks like one of 17, on a card with nothing else to do.
   */
  time(draw: (stop: () => void) => void, then: (ms: number) => void): void;
  /** Hands out what has become known since. Never waits for the card. */
  read(): void;
}

export function createCardClock(gl: WebGL2RenderingContext): CardClock {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  const free: WebGLQuery[] = [];
  const running: { query: WebGLQuery; then: (ms: number) => void }[] = [];
  return {
    works: !!ext,
    time(draw, then) {
      const query = ext && running.length < 8 ? (free.pop() ?? gl.createQuery()) : null;
      if (!ext || !query) return draw(() => {});
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      let on = true;
      const stop = () => {
        if (!on) return;
        on = false;
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        running.push({ query, then });
      };
      try {
        draw(stop);
      } finally {
        stop();
      }
    },
    read() {
      while (ext && running.length && gl.getQueryParameter(running[0]!.query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, then } = running.shift()!;
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
        // The card changed its speed or was taken away meanwhile, so the number means nothing.
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) then(ns / 1e6);
        free.push(query);
      }
    },
  };
}
