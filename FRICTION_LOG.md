# Friction log

Open problems that were found along the way. See "Friction log" in [AGENTS.md](AGENTS.md) for the rules.

## Tests can't be run from the repository

`vitest.config.ts` names `tests/init.ts` as a setup file, but `tests/` is listed in `.gitignore` and isn't committed, so `npm test` has no setup file in a fresh clone. The `*.test.ts` files under `src/` are therefore not run by the workflows.

## The profile tab opens a whole chat

The profile tab of the tab bar calls `openChatWithInfo` (`src/components/left/ios/IosTabBar.tsx`), which opens the chat with oneself and the right column over it. Both columns are built on every visit, unlike the other tabs, which stay built between visits. How much time it takes on a phone hasn't been measured.

## The linters have old errors

`npm run check:ts` stops on ESLint errors in files that were added in this repository, for example `src/plugins/nativeApp/messages.ts` and the scripts under `android/tools` and `deploy`, which no `tsconfig` includes. `npm run check:css` reports 27 errors. The deploy workflow therefore checks only the types.
