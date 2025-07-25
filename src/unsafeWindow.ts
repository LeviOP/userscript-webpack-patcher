export type XrayWrapped<T> = T & { readonly wrappedJSObject: T };
export type XrayWrappedFunction<F> = F extends (...args: infer P) => infer R
    ? (...args: { [K in keyof P]: { wrappedJSObject: P[K] } }) => R
    : never;

export const unsafeWindow = window.unsafeWindow.wrappedJSObject ?? window.unsafeWindow;
export const exportFunction = typeof window.exportFunction === "function" ?
    <T extends Function>(func: T) => window.exportFunction!<T>(func, unsafeWindow) :
    <T extends Function>(func: T) => func;
export const cloneInto = typeof window.cloneInto === "function" ?
    <T extends object>(obj: T) => window.cloneInto!<T>(obj, unsafeWindow, { cloneFunctions: true }) :
    <T extends object>(obj: T) => obj;
