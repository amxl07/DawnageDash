import { SaveFormat } from 'expo-image-manipulator';

/** The grid thumbnail's encoding (Phase 5b Ruling 6: 512 px WebP). Web: thumbnail-format.web.ts. */
export function thumbnailEncoding(): { format: SaveFormat; contentType: string } {
  return { format: SaveFormat.WEBP, contentType: 'image/webp' };
}
