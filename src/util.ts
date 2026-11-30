import { proxyLazy } from "./lazy";
import { webpackRequire, getModuleCache } from "./main";

type CodeFilter = string | RegExp;
type FilterFn = (mod: any) => boolean;

export function findByProps(...props: string[]) {
    const matches = (v: any) => props.every((p) => v[p] !== undefined);
    const cache = getModuleCache();

    for (const id in cache) {
        const exports = cache[id]?.exports;
        if (exports === null || exports === undefined) continue;
        if (matches(exports)) return exports;
        if (typeof exports !== "object") continue;

        for (const key in exports) {
            const nested = exports[key];
            if (nested && matches(nested)) return nested;
        }
    }
}

export function findByPropsLazy(...props: string[]) {
    return proxyLazy(() => findByProps(...props));
}

export function findByCode(...code: CodeFilter[]) {
    for (const id in webpackRequire.m) {
        const source = webpackRequire.m[id]!.toString();
        if (code.every((f) =>
            typeof f === "string"
                ? source.includes(f)
                : source.search(f) !== -1
        )) return webpackRequire(id);
    }
}

export function findByCodeLazy(...code: CodeFilter[]) {
    return proxyLazy(() => findByCode(...code));
}

export function mapMangledModule<S extends string>(
    code: CodeFilter | CodeFilter[],
    mappers: Record<S, FilterFn>
): Record<S, any> {
    const exports = {} as Record<S, any>;
    // undefined if nothing matched, which leaves the loop below with no keys
    const module = findByCode(...(Array.isArray(code) ? code : [code]));

    outer:
    for (const key in module) {
        if (key === "__esModule") continue;
        const member = module[key];
        for (const name in mappers) {
            if (mappers[name](member)) {
                exports[name] = member;
                continue outer;
            }
        }
    }

    return exports;
}

export function mapMangledModuleLazy<S extends string>(
    code: CodeFilter | CodeFilter[],
    mappers: Record<S, FilterFn>
) {
    return proxyLazy(() => mapMangledModule(code, mappers));
}
