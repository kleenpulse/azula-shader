/**
 * How a show looks as long as its page says nothing about it: the frame, and the words that `createTypeLayer` builds in
 * the element `.type` inside it. No rule here has any weight, so whatever the page says wins, and where two of them meet the
 * later one counts.
 *
 * One `--u` is a hundredth of the height of the picture. On a narrow page the words shrink with its width.
 */
export const TYPE_STYLE = /* css */ `
:where(.azula) {
  all: initial;
  --ground: #0b0908;
  --ink-light: #f5eee1;
  --ink-dark: #1c1512;
  --accent: #e5252f;
  /* The same colour over a dark picture. It is a little brighter, because wood and dusk swallow the other one. */
  --accent-lit: #ff3533;
  --font: Georgia, serif;
  --size: 4;
  --dusk: 0.35;
  --u: min(1cqh, 1cqw / 1.5);
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  /* Where nobody says how high it is. */
  aspect-ratio: 16 / 9;
  container-type: size;
  overflow: hidden;
  background: var(--ground);
  font-family: var(--font);
  -webkit-font-smoothing: antialiased;
  user-select: none;
}
:where(body > .azula) {
  position: fixed;
  inset: 0;
}
:where(.azula *) {
  box-sizing: border-box;
  margin: 0;
}
:where(.azula canvas, .azula .type) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
:where(.azula canvas) {
  touch-action: pan-y pinch-zoom;
}
:where(body > .azula canvas) {
  touch-action: none;
}
:where(.azula .type) {
  overflow: hidden;
  pointer-events: none;
}

:where(.azula .type > .light) {
  color: var(--ink-light);
  --accent: var(--accent-lit);
}
:where(.azula .type > .dark) {
  color: var(--ink-dark);
}

:where(.azula .clause) {
  position: absolute;
  visibility: hidden;
  font-size: calc(var(--size) * var(--u));
  line-height: 1.08;
  letter-spacing: -0.012em;
  white-space: nowrap;
}
:where(.azula .clause .line) {
  display: block;
}
:where(.azula .clause :is(.w, .tail, .stop)) {
  display: inline-block;
  will-change: transform, opacity;
}
:where(.azula .clause .i) {
  font-style: italic;
}
/* The punctuation is heavier than the type it belongs to. The last row has to see it. */
:where(.azula .clause .stop) {
  margin-left: 0.02em;
  color: var(--accent);
  scale: 1.34;
  transform-origin: 40% 78%;
  -webkit-text-stroke: 0.03em currentColor;
}
:where(.azula .clause small) {
  display: block;
  margin-top: 0.75em;
  font-size: calc(3.8 * var(--u));
  font-style: italic;
  letter-spacing: 0;
  line-height: 1.3;
  opacity: 0;
  white-space: pre-line;
}
:where(.azula .late) {
  position: absolute;
  visibility: hidden;
  font-size: calc(4 * var(--u));
  font-style: italic;
  line-height: 1.25;
  white-space: pre;
}
:where(.azula .late i) {
  display: inline-block;
  color: var(--accent);
}
/* The first bracket hangs out to the left, so that the words begin where every clause does. */
:where(.azula .late i:first-child) {
  position: absolute;
  right: 100%;
}
:where(.azula :is(.clause, .late).light) {
  text-shadow:
    0 0 0.5em rgb(0 0 0 / 0.32),
    0 0 0.12em rgb(0 0 0 / 0.18);
}
/* On wood it differs from its ground only in colour, and some eyes do not see that one. The dark rim is for them. */
:where(.azula .clause.light .stop) {
  text-shadow:
    0 0 0.03em rgb(0 0 0 / 0.75),
    0 0 0.06em rgb(0 0 0 / 0.6),
    0 0 0.12em rgb(0 0 0 / 0.45),
    0 0 0.3em rgb(0 0 0 / 0.75);
}

:where(.azula .type > .left) {
  left: 7%;
  top: 50%;
  translate: 0 -50%;
}
:where(.azula .type > .lower-left) {
  left: 7%;
  bottom: 12%;
}
:where(.azula .type > .upper-left) {
  left: 7%;
  top: 11%;
}
:where(.azula .type > .centre) {
  left: 50%;
  top: 50%;
  translate: -50% -50%;
  text-align: center;
}
:where(.azula .type > .lower-centre) {
  left: 50%;
  bottom: 11%;
  translate: -50% 0;
  text-align: center;
}
:where(.azula .type > .upper-centre) {
  left: 50%;
  top: 11%;
  translate: -50% 0;
  text-align: center;
}
:where(.azula .type > .right) {
  right: 7%;
  top: 50%;
  translate: 0 -50%;
}
:where(.azula .type > .lower-right) {
  right: 7%;
  bottom: 12%;
}
:where(.azula .type > .upper-right) {
  right: 7%;
  top: 11%;
}

/* A mark and a pin hang on a point of the picture: a ring on the point itself, a line that leads away from it, and the words. */
:where(.azula :is(.mark, .pin)) {
  --in: 1;
  --flip: 0;
  --held: 1;
  position: absolute;
  inset: 0 auto auto 0;
  translate: none;
  visibility: hidden;
  font-size: calc(var(--size) * var(--u));
  font-style: italic;
  text-align: left;
}
:where(.azula :is(.mark, .pin) > .ring) {
  position: absolute;
  left: calc(-0.9 * var(--u));
  top: calc(-0.9 * var(--u));
  width: calc(1.8 * var(--u));
  height: calc(1.8 * var(--u));
  border: calc(0.22 * var(--u)) solid color-mix(in srgb, var(--accent) calc(var(--flip) * 100%), currentColor);
  border-radius: 50%;
  background: color-mix(in srgb, var(--accent) calc(var(--flip) * 100%), transparent);
  opacity: var(--held);
  scale: calc(0.4 + 0.6 * var(--in) + 0.35 * sin(var(--flip) * 3.1416));
}
:where(.azula :is(.mark, .pin) > .wire) {
  position: absolute;
  background: currentColor;
  opacity: calc(0.85 * var(--held));
}
:where(.azula :is(.mark, .pin) > .word) {
  position: absolute;
  line-height: 1;
  white-space: nowrap;
  perspective: 6em;
}
:where(.azula :is(.right, .left) > .wire) {
  top: calc(-0.08 * var(--u));
  width: calc((var(--reach) - 1.6) * var(--u) * var(--in));
  height: calc(0.16 * var(--u));
}
:where(.azula :is(.above, .below) > .wire) {
  left: calc(-0.08 * var(--u));
  width: calc(0.16 * var(--u));
  height: calc((var(--reach) - 1.6) * var(--u) * var(--in));
}
:where(.azula .right > .wire) {
  left: calc(1.1 * var(--u));
}
:where(.azula .left > .wire) {
  right: calc(1.1 * var(--u));
}
:where(.azula .above > .wire) {
  bottom: calc(1.1 * var(--u));
}
:where(.azula .below > .wire) {
  top: calc(1.1 * var(--u));
}
:where(.azula .right > .word) {
  left: calc(var(--reach) * var(--u));
  top: -0.52em;
}
:where(.azula .left > .word) {
  right: calc(var(--reach) * var(--u));
  top: -0.52em;
  text-align: right;
}
:where(.azula .above > .word) {
  left: 0;
  bottom: calc(var(--reach) * var(--u) + 0.3em);
  translate: -50% 0;
  text-align: center;
}
:where(.azula .below > .word) {
  left: 0;
  top: calc(var(--reach) * var(--u));
  translate: -50% 0;
  text-align: center;
}

:where(.azula .mark b) {
  display: inline-block;
  font-weight: 400;
  transform-origin: 50% 60%;
}
/* The word that the first one turns into is larger by a quarter. */
:where(.azula .mark b + b) {
  position: absolute;
  left: 0;
  top: 0;
  color: var(--accent);
  scale: 1.25;
  transform-origin: 0 60%;
  -webkit-text-stroke: 0.022em currentColor;
}
:where(.azula .mark.left b + b) {
  left: auto;
  right: 0;
  transform-origin: 100% 60%;
}
:where(.azula .mark:is(.above, .below) b + b) {
  left: 50%;
  translate: -50% 0;
  transform-origin: 50% 60%;
}
:where(.azula .pin > .ring) {
  left: calc(-0.5 * var(--u));
  top: calc(-0.5 * var(--u));
  width: var(--u);
  height: var(--u);
  border: 0;
  background: currentColor;
}
:where(.azula .pin b) {
  display: block;
  font-weight: 400;
  line-height: 1.08;
  white-space: pre;
}
:where(.azula .pin em) {
  display: block;
  margin-top: 0.2em;
  font-size: 0.8em;
}

/* Over snow, paper or cloud the ring and the line need a shadow of their own, and the words a little dusk behind them. */
:where(.azula :is(.mark, .pin).light) {
  text-shadow:
    0 0 0.6em rgb(0 0 0 / 0.6),
    0 0 0.14em rgb(0 0 0 / 0.45);
}
:where(.azula .mark.light > .ring) {
  background: color-mix(in srgb, var(--accent) calc(var(--flip) * 100%), rgb(0 0 0 / 0.38));
  box-shadow: 0 0 calc(0.55 * var(--u)) rgb(0 0 0 / 0.55);
}
:where(.azula .pin.light > .ring) {
  box-shadow: 0 0 calc(0.6 * var(--u)) rgb(0 0 0 / 0.6);
}
:where(.azula .light > .wire) {
  box-shadow: 0 0 calc(0.5 * var(--u)) rgb(0 0 0 / 0.55);
}
:where(.azula .light > .word)::before {
  content: "";
  position: absolute;
  inset: -0.9em -1.6em;
  z-index: -1;
  background: radial-gradient(closest-side, rgb(0 0 0 / 0.62), rgb(0 0 0 / 0.45) 45%, transparent);
}
:where(.azula .mark.light > .word)::before {
  opacity: var(--dusk);
}
/* For eyes that see no red the second word is only as bright as the ground, so it brings a shade along that follows its letters. */
:where(.azula .mark.light b + b) {
  text-shadow:
    0 0 0.03em rgb(34 4 0 / 0.9),
    0 0 0.06em rgb(34 4 0 / 0.75),
    0 0 0.12em rgb(24 3 0 / 0.6),
    0 0 0.2em rgb(12 2 0 / 0.8),
    0 0 0.36em rgb(0 0 0 / 0.8);
}
`;
