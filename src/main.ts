import type { ModuleFactory, WebpackRequire } from "./webpack";

const INJECTED_ARGNAME = "__injected__";
const SCRIPT_RUNNAME = "__run__";

export interface Replacement {
    match: string | RegExp;
    replace: string;
}

export interface Patch {
    find: string | RegExp;
    replacement: Replacement[];
    inject?: Record<string, any>;
}

interface WebpackPatcherOptions {
    patches: Patch[];
}

const define: typeof Reflect.defineProperty = (target, p, attributes) => {
    if (Object.hasOwn(attributes, "value")) {
        attributes.writable = true;
    }

    return Reflect.defineProperty(target, p, {
        configurable: true,
        enumerable: true,
        ...attributes
    });
};

function ourEval(string: string, injected: any[]): any {
    const script = document.createElement("script") as any;
    script.textContent = `document.currentScript["${SCRIPT_RUNNAME}"] = ((${INJECTED_ARGNAME}) => {\n` +
        "return " + string + ";\n" +
        "});";
    document.documentElement.appendChild(script);
    if (typeof script[SCRIPT_RUNNAME] !== "function") throw Error("Expected script to have run function!");
    const result = script[SCRIPT_RUNNAME](injected);
    script.remove();
    return result;
}

export let webpackRequire: WebpackRequire;
let gPatches: Patch[];

function tryPatchFactory(factory: ModuleFactory): ModuleFactory {
    const toInject: Array<any> = [];
    const originalCode = factory.toString();
    let code = originalCode;

    for (const patch of gPatches) {
        if (!(typeof patch.find === "string" ? code.includes(patch.find) : code.search(patch.find) !== -1)) continue;

        const alreadyInjected = new Map<string, number>();
        for (const replacement of patch.replacement) {
            replacement.replace = replacement.replace.replaceAll(/\$\[([^\]].+?)\]/g, (_, name: string) => {
                const varToInject = patch.inject?.[name];
                if (varToInject === undefined) throw Error(`[userscript-webpack-patcher] Injected varibale "${name}" does not exist!`);
                let injectedIndex = alreadyInjected.get(name);
                if (injectedIndex === undefined) {
                    injectedIndex = toInject.push(varToInject) - 1;
                    alreadyInjected.set(name, injectedIndex);
                }
                return INJECTED_ARGNAME + "[" + injectedIndex + "]";
            });
            code = code.replace(replacement.match, replacement.replace);
        }
    }

    return code === originalCode ? factory : ourEval(code, toInject);
}

const SYM_MODULE_CACHE = Symbol.for("userscriptWebpackPatcher.moduleCache");
const cache: Record<PropertyKey, any> = {};

export function getModuleCache(): Record<PropertyKey, any> {
    return (webpackRequire as any)?.[SYM_MODULE_CACHE] ?? {};
}

function trackFactory(id: PropertyKey, factory: ModuleFactory, original: ModuleFactory): ModuleFactory {
    const tracked = function (this: unknown, ...args: any[]) {
        cache[id as string] = args[0]; // recorded first, so circular imports see it
        try {
            return (factory as Function).apply(this, args);
        } catch (err) {
            delete cache[id as string];
            throw err;
        }
    };
    // source searches see unpatched, unwrapped code
    tracked.toString = () => original.toString();
    return tracked;
}

const moduleFactoriesHandler: ProxyHandler<WebpackRequire["m"]> = {
    set(moduleFactories, moduleId: PropertyKey, factory: ModuleFactory, receiver: any): boolean {
        let patched = factory;
        try {
            patched = tryPatchFactory(factory);
        } catch (err) {
            console.error("[userscript-webpack-patcher] Failed to patch module", moduleId, err);
        }

        return Reflect.set(moduleFactories, moduleId, trackFactory(moduleId, patched, factory), receiver);
    }
};

type PatchShareCallback = (wreq: WebpackRequire) => Patch[];

const patchShareCallbacks: PatchShareCallback[] = [];

export function init({ patches }: WebpackPatcherOptions) {
    if (!Object.prototype.hasOwnProperty.call(Function.prototype, "m")) {
        define(Function.prototype, "m", {
            enumerable: false,

            set(this: WebpackRequire, value: WebpackRequire["m"] | PatchShareCallback) {
                // all instances of the library "submit" their patch lists
                if (typeof value === "function") {
                    patchShareCallbacks.push(value);
                    return;
                }

                // now the webpack runtime is trying to set up its modules, we intercept

                // define module cache for us and other instances of the library to use
                define(this, SYM_MODULE_CACHE, { value: cache, enumerable: false });

                gPatches = patchShareCallbacks.map((callback) => callback(this)).flat();
                const proxiedModuleFactories = new Proxy(value, moduleFactoriesHandler);

                // When there is a preloaded webpack runtime, each module is set on the global
                // modules list individually, making the below proxy trap work. In the case where
                // the modules are passed into one big IIFE, we must manually loop over them and
                // call the `set` trap on each one.
                define(this, "m", { value: proxiedModuleFactories });
                for (const id of Reflect.ownKeys(value)) {
                    moduleFactoriesHandler.set!(value, id, value[id], value);
                }
                Reflect.deleteProperty(Function.prototype, "m");
            }
        });
    }
    (Function.prototype as Function & { m: PatchShareCallback })["m"] = ((wreq: WebpackRequire) => {
        webpackRequire = wreq;
        return patches;
    });
}
