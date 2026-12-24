import sharp from 'sharp';

export const maxMarketPhotoBytes = 2_500_000;
export function isMarketPhoto(photo: unknown): photo is File {
  return photo instanceof File && photo.size > 0 && photo.size <= maxMarketPhotoBytes &&
    ['image/jpeg', 'image/png', 'image/webp'].includes(photo.type);
}

export async function marketPhotoImage(photo: File) {
  const pipeline = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 16_000_000 });
  const { format } = await pipeline.metadata();
  if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new Error('Invalid image');
  return pipeline.rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
}
