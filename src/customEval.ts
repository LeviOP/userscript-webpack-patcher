import { proxyLazy } from "./lazy";
import type { XrayWrapped } from "./unsafeWindow";

export const INJECTED_ARGNAME = "__injected__";
export const SCRIPT_RUNNAME = "__run__";

interface CustomEvalScriptElement extends HTMLScriptElement {
    customEval: (code: string, injected: any[]) => any;
}

let evalScript: XrayWrapped<CustomEvalScriptElement>;
export const customEval = proxyLazy(() => evalScript.wrappedJSObject.customEval);

const customEvalFunc = `function (code, injected) {
    const script = document.createElement("script");
    script.innerHTML = 'document.currentScript["${SCRIPT_RUNNAME}"] = ((${INJECTED_ARGNAME}) => {\\n' +
        "return " + code + ";\\n" +
        "});";
    document.documentElement.appendChild(script);
    if (typeof script["${SCRIPT_RUNNAME}"] !== "function") throw Error("Expected script to have run function!");
    const result = script["${SCRIPT_RUNNAME}"](injected);
    script.remove();
    return result;
}`;

export function pushCustomEval() {
    evalScript = document.createElement("script") as XrayWrapped<CustomEvalScriptElement>;
    evalScript.textContent = `document.currentScript.customEval = (${customEvalFunc});`;
    document.documentElement.prepend(evalScript);
}
