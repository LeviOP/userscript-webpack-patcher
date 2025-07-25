import type { ModuleFactory, WebpackRequire } from "./webpack";
import type { XrayWrappedFunction } from "./unsafeWindow";
import { cloneInto, exportFunction, unsafeWindow, type XrayWrapped } from "./unsafeWindow";
import { customEval, INJECTED_ARGNAME, pushCustomEval } from "./customEval";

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

    return unsafeWindow.Reflect.defineProperty(target, p, cloneInto({
        configurable: true,
        enumerable: true,
        ...attributes
    }));
};

// function ourEval(string: string, injected: any[]): any {
//     const code = `((${INJECTED_ARGNAME}) => {\n` +
//         "return exportFunction(" + string + ", window.wrappedJSObject, { allowCrossOriginArguments: true });\n" +
//         "});";
//     const blob = new Blob([code], { type: "text/javascript" });
//     const url = URL.createObjectURL(blob);
//     const script = document.createElement("script") as any;
//     script.src = url;
//     unsafeWindow.document.documentElement.appendChild(script);
//     // if (typeof script[SCRIPT_RUNNAME] !== "function") throw Error("Expected script to have run function!");
//     // const result = script[SCRIPT_RUNNAME](injected);
//     // script.remove();
//     // const result = window.unsafeWindow.eval(code)(injected);
//     console.log(result.toString());
//     return result;
// }

// this only way that this can work is a recrusive self-proxing on every single foreign object so that if we are ever calling a function with an object or function as a parameter, we can use cloneObject or exportFunction to make it owned by the page. it's either that or eval every single chunk, but i don't know what kind of problems that might have

// const d: WebpackRequire["d"] = (exports, definition) => {
//     const patchedDefinition = new unsafeWindow.Proxy(cloneInto(definition), cloneInto({
//         get({ wrappedJSObject: target }, prop, receiver) {
//             const getter = Reflect.get(target, prop, receiver);
//             return exportFunction(() => {
//                 const value = getter();
//                 console.log("value from getter:", value);
//                 if (typeof value === "function") return exportFunction(value, wrappedJSObject);
//                 if (typeof value === "object") return cloneObject(object, wrappedJSObject, {cloneFunctions:true});
//                 return value;
//             }, wrappedJSObject);
//         }
//     }, wrappedJSObject, {cloneFunctions:true}));
//     return require.d(exports.wrappedJSObject, patchedDefinition);
// };

const disallowedObjects = [unsafeWindow.Node, unsafeWindow.Map, unsafeWindow.RegExp, unsafeWindow.Promise];

function isSafeToProxy(value: unknown): value is object {
    if (typeof value !== "object" && typeof value !== "function") return false;
    if (value === null) return false;
    if (disallowedObjects.some((o) => value instanceof o)) return false;
    return true;
}

const xrayBridge: ProxyHandler<XrayWrapped<any>> = {
    // @ts-ignore
    get(target, prop, { wrappedJSObject: receiver }: { wrappedJSObject: receiver }) {
        if (!target.wrappedJSObject) return Reflect.get(target, prop, receiver);
        else target = target.wrappedJSObject;
        const value = Reflect.get(target, prop, receiver);
        if (!isSafeToProxy(value) || prop === Symbol.iterator || prop === "prototype") {
            return value;
        }
        return new unsafeWindow.Proxy(value, cloneInto(xrayBridge));
    },
    apply({ wrappedJSObject: target }, thisArg, argumentsList) {
        const bridgedArguments = unsafeWindow.Array.prototype.map.call(argumentsList, exportFunction((argument) => {
            if (argument?.wrappedJSObject) return argument;
            switch (typeof argument) {
                case "object": return cloneInto(argument);
                case "function": return exportFunction(argument);
                default: return argument;
            }
        }));
        const value = Reflect.apply(target, thisArg, bridgedArguments);
        if (!isSafeToProxy(value)) {
            return value;
        }
        return new unsafeWindow.Proxy(value, cloneInto(xrayBridge));
    },
    // @ts-ignore
    construct(target, argArray, { wrappedJSObject: newTarget }: { wrappedJSObject: Function }) {
        if (target.wrappedJSObject) target = target.wrappedJSObject;
        const bridgedArguments = unsafeWindow.Array.prototype.map.call(argArray, exportFunction((argument) => {
            if (argument.wrappedJSObject) return argument;
            switch (typeof argument) {
                case "object": return cloneInto(argument);
                case "function": return exportFunction(argument);
                default: return argument;
            }
        }));
        const value = Reflect.construct(target, bridgedArguments, newTarget);
        if (value === null || (typeof value !== "object" && typeof value !== "function")) {
            return value;
        }
        return new unsafeWindow.Proxy(value, cloneInto(xrayBridge));
    }
};

function ourEval(string: string, injected: any[]): any {
    const code = `(${INJECTED_ARGNAME}) => (${string})`;
    const factory = (0, window.unsafeWindow.eval(code))(injected) as ModuleFactory;
    const patchedFactory: XrayWrappedFunction<ModuleFactory> =
    ({ wrappedJSObject: module }, { wrappedJSObject: exports }, { wrappedJSObject: require }) => {
        const patchedRequire = new unsafeWindow.Proxy(require, cloneInto(xrayBridge));
        factory(module, exports, patchedRequire);
    };
    // const asdf = `((${INJECTED_ARGNAME}) => {
    //     return (({wrappedJSObject: module}, {wrappedJSObject: exports}, {wrappedJSObject: require}) => {
    //         debugger;
    //         const d = (exports, definition) => {
    //             const patchedDefinition = new wrappedJSObject.Proxy(cloneInto(definition, wrappedJSObject, {cloneFunctions:true}), cloneInto({
    //                 get({wrappedJSObject:target}, prop, receiver) {
    //                     const getter = Reflect.get(target, prop, receiver);
    //                     return exportFunction(() => {
    //                         const value = getter();
    //                         console.log("value from getter:", value);
    //                         if (typeof value === "function") return exportFunction(value, wrappedJSObject);
    //                         if (typeof value === "object") return cloneObject(object, wrappedJSObject, {cloneFunctions:true});
    //                         return value;
    //                     }, wrappedJSObject);
    //                 }
    //             }, wrappedJSObject, {cloneFunctions:true}));
    //             return require.d(exports.wrappedJSObject, patchedDefinition);
    //         };
    //         const n = (module) => {console.log("n", module);return require.n(exportFunction(module, wrappedJSObject))};
    //         const handler = e
    //             get({wrappedJSObject: target}, prop, receiver) {
    //                 // const thing = Reflect.get(target, prop, receiver);
    //                 // console.log("thing", thing);
    //                 // if (typeof thing === "function") {
    //                 //     // debugger;
    //                 //     // return exportFunction((...args) => thing.apply(null, args.map((arg) => typeof arg === "object" ? cloneInto(arg, wrappedJSObject, {cloneFunctions:true}) : arg)), wrappedJSObject);
    //                 //     return ((...args) => thing(...args.map(arg => cloneInto(arg, wrappedJSObject, {cloneFunctions:true}))));
    //                 // }
    //                 console.log(prop);
    //                 if (prop === "d") return exportFunction(d, wrappedJSObject);
    //                 if (prop === "n") return exportFunction(n, wrappedJSObject);
    //                 // return require.wrappedJSObject[prop];
    //                 return Reflect.get(target, prop, receiver);
    //             },
    //             apply({wrappedJSObject:target}, thisArg, argumentsList) {
    //                 const exports = Reflect.apply(target, thisArg, argumentsList);
    //                 const patchedExports = new wrappedJSObject.Proxy(exports, cloneInto({
    //                     get({wrappedJSObject: target}, prop, receiver) {
    //                         const e = Reflect.get(target, prop, receiver);
    //                         if (typeof e === "function") {
    //                             return new wrappedJSObject.Proxy(e, cloneInto({
    //                                 apply({wrappedJSObject:target}, thisArg, argumentsList) {
    //                                     return Reflect.apply(target, thisArg, argumentsList.map(arg => typeof arg === "object" ? cloneInto(arg, wrappedJSObject, {cloneFunctions:true}) : arg));
    //                                 },
    //                                 construct({wrappedJSObject:target}, argumentsList, newTarget) {
    //                                     return Reflect.construct(target, argumentsList.map(arg => typeof arg === "object" ? cloneInto(arg, wrappedJSObject, {cloneFunctions:true}) : arg), newTarget);
    //                                 },
    //                             }, wrappedJSObject, {cloneFunctions:true}))
    //                         }
    //                         return e;
    //                     }
    //                 }, wrappedJSObject, {cloneFunctions:true}));
    //                 return patchedExports;
    //             }
    //         };
    //         const patchedRequire = new wrappedJSObject.Proxy(require, cloneInto(handler, wrappedJSObject, {cloneFunctions:true}));
    //         console.log("patchedRequire:", patchedRequire);
    //         (${/* string.replaceAll(/(?<=^\([^)]*)[a-z]+(?=[^(]*\))/g, "{wrappedJSObject:$&}") */string})(module, exports, patchedRequire);
    //     });
    // })`;
    return patchedFactory;
}

export let webpackRequire: WebpackRequire;
let gPatches: Patch[];

const moduleFactoriesHandler: ProxyHandler<WebpackRequire["m"]> = {
    set(moduleFactories, moduleId: PropertyKey, factory: ModuleFactory): boolean {
        const toInject: Array<any> = [];
        const originalCode = factory.toString();
        let funcString = originalCode;
        for (const patch of gPatches) {
            if (!(typeof patch.find === "string" ? funcString.includes(patch.find) : funcString.match(patch.find))) continue;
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
                funcString = funcString.replace(replacement.match, replacement.replace);
            }
        }

        const func = originalCode === funcString ? factory : ourEval(funcString, cloneInto(toInject));
        return unsafeWindow.Reflect.set(moduleFactories, moduleId, exportFunction(func));
    }
};

type PatchShareCallback = (wreq: XrayWrapped<WebpackRequire>) => Patch[];

const patchShareCallbacks: PatchShareCallback[] = [];

export function init({ patches }: WebpackPatcherOptions) {
    // pushCustomEval();
    if (!Object.prototype.hasOwnProperty.call(unsafeWindow.Function.prototype, "m")) {
        define(unsafeWindow.Function.prototype, "m", {
            enumerable: false,

            set(this: XrayWrapped<WebpackRequire>, value: XrayWrapped<WebpackRequire["m"]> | PatchShareCallback) {
                if (typeof value === "function") {
                    patchShareCallbacks.push(value);
                    return;
                }

                gPatches = patchShareCallbacks.map((callback) => callback(this)).flat();
                const proxiedModuleFactories = new unsafeWindow.Proxy(value, cloneInto(moduleFactoriesHandler));
                unsafeWindow.Reflect.deleteProperty(unsafeWindow.Function.prototype, "m");
                if (this.wrappedJSObject) {
                    this.wrappedJSObject.m = proxiedModuleFactories;
                } else {
                    define(this, "m", { value: proxiedModuleFactories });
                }
            }
        });
    }
    (unsafeWindow.Function.prototype as Function & { m: PatchShareCallback })["m"] = exportFunction(((wreq: XrayWrapped<WebpackRequire>) => {
        webpackRequire = wreq.wrappedJSObject;
        return patches;
    }));
}

