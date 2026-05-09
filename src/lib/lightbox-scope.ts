import type { RootMediaEntry } from "./root-browser";

export type LightboxScope = {
  items: RootMediaEntry[];
  current: RootMediaEntry | null;
  previous: RootMediaEntry | null;
  next: RootMediaEntry | null;
};

export function buildLightboxScope(mediaItems: RootMediaEntry[], currentPath: string): LightboxScope {
  const previewableItems = mediaItems.filter((item) => item.isPreviewable);
  const index = previewableItems.findIndex((item) => item.path === currentPath);

  if (index === -1) {
    return {
      items: previewableItems,
      current: null,
      previous: null,
      next: null
    };
  }

  return {
    items: previewableItems,
    current: previewableItems[index],
    previous: index > 0 ? previewableItems[index - 1] : null,
    next: index < previewableItems.length - 1 ? previewableItems[index + 1] : null
  };
}
