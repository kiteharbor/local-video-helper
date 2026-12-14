// Workbench UI 0.1.0 (commit f5ca767). Copied by scripts/update-workbench-ui.ts: do not edit, run the script again.
export type ToastKind = "ok" | "info" | "warn" | "error";
/** A notice in the corner that goes by itself: 3.5 s for ok and info, 6 s for warn and error. */
export declare function showToast(message: string, options?: { kind?: ToastKind; timeout?: number }): HTMLElement;
