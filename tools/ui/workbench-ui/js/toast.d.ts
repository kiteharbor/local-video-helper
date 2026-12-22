// Workbench UI 0.1.0, Kite Harbor's own look for its tools, under this repository's MIT license. Do not edit this copy.
export type ToastKind = "ok" | "info" | "warn" | "error";
/** A notice in the corner that goes by itself: 3.5 s for ok and info, 6 s for warn and error. */
export declare function showToast(message: string, options?: { kind?: ToastKind; timeout?: number }): HTMLElement;
