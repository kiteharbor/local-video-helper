// The frame of a video: landscape (1920 x 1080, the default) or vertical (1080 x 1920, for
// TikTok, Instagram Reels, YouTube Shorts and X). The build writes the size into the page, and
// HyperFrames renders the frame its <html data-resolution> names.

export interface Format {
  id: string;
  width: number;
  height: number;
  /** HyperFrames' name for the frame. */
  resolution: "landscape" | "portrait";
  about: string;
}

export const FORMATS: Record<string, Format> = {
  landscape: { id: "landscape", width: 1920, height: 1080, resolution: "landscape", about: "1920 x 1080, for a screen, a pull request, a meeting (default)" },
  vertical: { id: "vertical", width: 1080, height: 1920, resolution: "portrait", about: "1080 x 1920, for TikTok, Instagram Reels, YouTube Shorts and X" },
};

/** The format of that name, or an error that lists the formats. */
export function checkFormat(id: string): Format {
  const format = FORMATS[id];
  if (!format) throw new Error(`Unknown format "${id}". Formats: ${Object.keys(FORMATS).join(", ")}`);
  return format;
}

/**
 * Puts the frame into a composition's page: the format on <html> (the theme lays out by it, and
 * HyperFrames renders the size its data-resolution names), the viewport, and the size of #root.
 */
export function applyFormat(html: string, format: Format): string {
  return html
    .replace(/<html\b([^>]*)>/, (_, attrs: string) => `<html${attrs.replace(/\sdata-(format|resolution)="[^"]*"/g, "")} data-format="${format.id}" data-resolution="${format.resolution}">`)
    .replace(/<meta name="viewport"[^>]*>/, `<meta name="viewport" content="width=${format.width}, height=${format.height}" />`)
    .replace(/(<div\b[^>]*\bid="root"[^>]*?)\sdata-width="\d+"/, `$1 data-width="${format.width}"`)
    .replace(/(<div\b[^>]*\bid="root"[^>]*?)\sdata-height="\d+"/, `$1 data-height="${format.height}"`);
}
