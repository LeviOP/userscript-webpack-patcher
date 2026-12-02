# userscript-webpack-patcher

Library meant for use in userscripts that allows for the simple patching of webpack modules.

`userscript-webpack-patcher` hooks the webpack runtime before the page loads. Every module factory
is patched (if a patch matches) and cached as it runs. You can then search the modules that have
loaded and import them yourself, allowing reuse of existing page functionality / code.

## runtime requirements

- **`@run-at document-start`**: The hook must be created before webpack creates its require
  function.
- **Must be run in the page's own JavaScript context**: Usually, this means **not** specifying any
  kind of key related to sandboxing (be it `@inject-into` for Violentmonkey or `@sandbox` for
  Tampermonkey).

## installation

If you are using a bundler, you can install it as a package with your manager of choice:

```shell
npm install userscript-webpack-patcher
pnpm add userscript-webpack-patcher
```

Then import:

```javascript
import { init } from "userscript-webpack-patcher";
```

If you are not using a bundler, or want to reduce the size of the script, require the library from
your CDN of choice:

```js
// @require https://cdn.jsdelivr.net/npm/userscript-webpack-patcher@VERSION/dist/userscript-webpack-patcher.global.js
// @require https://unpkg.com/userscript-webpack-patcher@VERSION/dist/userscript-webpack-patcher.global.js
```

Be sure to change VERSION to the current version of the library.

The exports are now defined on a `userscriptWebpackPatcher` global:


```javascript
const { init } = userscriptWebpackPatcher;
```

## usage

Call `init` once before webpack loads:

```ts
import { init } from "userscript-webpack-patcher";

init({
    patches: [
        {
            // Applies to every module whose source contains this (string or RegExp)
            find: 'dispatch({type:"toggleModal"',
            replacement: [
                {
                    match: 'dispatch({type:"toggleModal"',
                    // $[name] refers to a value from `inject`
                    replace: '$[onToggle]();dispatch({type:"toggleModal"'
                }
            ],
            inject: {
                onToggle: () => console.log("modal toggled")
            }
        }
    ]
});
```

- `find` is checked against the module's **original** source, so one patch can't stop another from
  matching.
- `replacement` entries run in order, using `String.prototype.replace`. A `RegExp` `match` can use
  capture groups like `$1`.
- `$[name]` inserts a value from `inject`. A name that isn't in `inject` throws.
- If a patch throws, the error is logged and the module loads unpatched.

To find / import existing modules:

```ts
import {
    findByProps,
    findByCode,
    mapMangledModule,
    findByPropsLazy,
    findByCodeLazy,
    mapMangledModuleLazy
} from "userscript-webpack-patcher";

// A module that has the given properties
const Dispatcher = findByPropsLazy("dispatch", "subscribe");

// A module whose source contains every string or matches every RegExp
const store = findByCodeLazy("getCurrentUser", /\.isMobile\(/);

// Pull out minified exports by what they look like
const { toggleModal } = mapMangledModuleLazy('dispatch({type:"toggleModal"', {
    toggleModal: (m) =>
        typeof m === "function" &&
        m.toString().includes('dispatch({type:"toggleModal"')
});
```

The `Lazy` versions delay the search until you first use the result. Use them for lookups at the top
of your script, since the module you want may not have run yet.

`findByProps` and `findByCode` return the first match, or `undefined` if nothing matched.

The non-lazy variants should only be used in places where you're sure the webpack code has already
been run, such as event handlers or callbacks. These functions will probably throw otherwise.

## real-world examples

- **[ascap-mb-links](https://github.com/LeviOP/musicbrainz-userscripts/tree/main/userscripts/ascap-mb-links)**
  – Quite a complex case which shows how bundling can be leveraged to inject new Vue components into
  a page, allowing reactivity without any weird listener hacks.

## prior art

I spent a month figuring out how all of the webpack internals worked only to discover at the very
end that the Discord client mod [Vencord](https://github.com/Vendicated/Vencord) does almost the
exact same thing. Most of the webpack patching code is my own, but the lazy function implementation
is taken straight from their source. Thanks V!
