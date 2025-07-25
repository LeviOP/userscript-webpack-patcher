interface CloneIntoOptions {
    cloneFunctions?: boolean;
    wrapReflectors?: boolean;
}

interface ExportFunctionOptions {
    defineAs?: string;
    allowCallbacks?: boolean;
    allowCrossOriginArguments?: boolean;
}

declare global {
    interface Window {
        wrappedJSObject?: typeof globalThis;
        cloneInto?: <T extends object>(obj: T, targetScope: object, options?: CloneIntoOptions) => T;
        exportFunction?: <T extends Function>(func: T, targetScope: object, options?: ExportFunctionOptions) => T;
        unsafeWindow: typeof globalThis;
    }
}

export {};
