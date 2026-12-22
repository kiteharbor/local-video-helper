// Workbench UI 0.1.0, Kite Harbor's own look for its tools, under this repository's MIT license. Do not edit this copy.
/** The localStorage key that holds the reader's theme. */
export declare const THEME_KEY: "wb.theme";
/** Inline this in <head>, before the stylesheet, so the first paint has the right theme. */
export declare const THEME_BOOT_SCRIPT: string;
export type Theme = "light" | "dark";
export declare function currentTheme(): Theme;
/** Sets data-theme on <html>, stores it, and fires a "wb:theme" event on document. */
export declare function setTheme(theme: Theme): void;
export declare function wireThemeToggles(root?: ParentNode): void;
