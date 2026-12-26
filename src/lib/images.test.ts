import { describe, expect, it } from 'vitest';
import { cardCover, galleryFull, galleryThumb, imageVariant } from './images';

const OLX = 'https://ireland.apollo.olxcdn.com/v1/files/abc-PL/image';

describe('image variants', () => {
  it('requests correctly sized OLX CDN images', () => {
    expect(cardCover(OLX)).toBe(`${OLX};s=480x360`);
    expect(galleryThumb(OLX)).toBe(`${OLX};s=640x480`);
    expect(galleryFull(OLX)).toBe(`${OLX};s=1600x1200`);
  });

  it('replaces an existing size suffix instead of stacking them', () => {
    expect(imageVariant(`${OLX};s=3000x4000`, 640, 480)).toBe(`${OLX};s=640x480`);
  });

  it('leaves images from other hosts unchanged', () => {
    const other = 'https://example.com/photo.jpg?x=1';
    expect(imageVariant(other, 480, 360)).toBe(other);
  });

  it('handles empty input safely', () => {
    expect(imageVariant('', 480, 360)).toBe('');
    expect(cardCover('')).toBe('');
  });
});
