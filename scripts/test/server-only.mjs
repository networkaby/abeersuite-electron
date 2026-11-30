// Unit tests run in plain Node (tsx), outside a Next build. There `import "server-only"`
// has nothing to resolve to, so any test that reaches server code would fail to load.
// Loaded by `pnpm test:unit` (--import): "server-only" becomes an empty module.
import { registerHooks } from "node:module";

const EMPTY = new URL("./server-only-empty.cjs", import.meta.url).href;

registerHooks({
    resolve(specifier, context, next) {
        if (specifier === "server-only") return { url: EMPTY, format: "commonjs", shortCircuit: true };
        return next(specifier, context);
    },
});
