# Taking part

Faults, questions and numbers from other computers are welcome as [issues](https://github.com/kleenpulse/azula-shader/issues). The quickest help of all: open [the checks](https://kleenpulse.github.io/azula-shader/checks/) on a Mac or a phone, which nobody has done yet, and report what they say. For anything larger than a repair, please open an issue before you write code, so that nobody works for nothing.

As long as the project has [no licence](README.md#licence), please say in your pull request that it may be published under the one it will get.

## Working on it

You need [Bun](https://bun.sh) 1.5 or later and a browser with WebGL2. There is nothing to install.

```bash
bun run dev          # the examples on http://127.0.0.1:4300. The page reloads itself after a change
bun run test         # without a browser
bun run check        # the types
bun run format       # the layout
```

Then open `/_gpu/` on the dev server. These are the checks on the graphics card, and all of them should pass. CI cannot run them, because its computers have no card. So say in the pull request with which browser and card you did.

## House rules

`tests/alone.test.ts` holds most of them and says which one is broken.

- **Nothing comes from outside**: no packages, no addresses on the internet, no copies of other people's libraries. Ideas from papers are welcome, and [NOTICE.md](NOTICE.md) names them.
- **The engine and the examples run in a browser alone.** Only the tools and the tests may use Bun.
- **No file is longer than 400 lines**, and there is no `src` folder.
- **Names and behaviour are those of three.js.** Where this engine differs on purpose, [the manual says so](docs/core.md#different-from-threejs).

## What goes with a change

- **A repaired fault** comes with a test that fails without the repair.
- **A change that can be seen** comes with a check in `tests/gpu/`. It should ask something that has an answer: a white thing in a world of one brightness must be invisible, a lamp at twice the distance must give a quarter of the light.
- **A change for speed** comes with numbers from [the race](docs/speed.md#run-it-yourself), before and after, on a computer that does nothing else.
