// Workbench UI 0.1.0, Kite Harbor's own look for its tools, under this repository's MIT license. Do not edit this copy.
export type IconName =
	| "arrowLeft" | "arrowRight" | "chevronDown" | "chevronRight" | "close" | "check" | "checkCircle"
	| "crossCircle" | "alert" | "info" | "search" | "sun" | "moon" | "copy" | "external" | "link" | "share"
	| "plus" | "pencil" | "refresh" | "calendar" | "book" | "settings" | "lock" | "eye" | "panelLeft"
	| "panelRight" | "columns" | "database" | "monitor" | "grip";
/** Every icon as SVG markup: 24x24, a stroke in currentColor, aria-hidden. */
export declare const ICONS: Readonly<Record<IconName, string>>;
/** An icon as markup; an empty string for an unknown name. */
export declare const icon: (name: IconName | string) => string;
