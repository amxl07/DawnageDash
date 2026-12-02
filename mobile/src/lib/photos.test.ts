import { storagePath, thumbnailPath, uploadPhoto } from './photos';

const mockUpload = jest.fn(async (..._args: unknown[]) => ({ data: { path: 'uploaded' }, error: null }));
jest.mock('./supabase', () => ({ supabase: { storage: { from: () => ({
  upload: (...args: unknown[]) => mockUpload(...args),
  getPublicUrl: () => ({ data: { publicUrl: 'https://fixture.invalid/public/photo.jpg' } }),
}) } } }));
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: async () => ({ uri: 'file:///fixture.jpg' }),
  SaveFormat: { JPEG: 'jpeg', WEBP: 'webp' },
}));

const owner = '11111111-1111-4111-8111-111111111111';
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(1234567890);
  global.fetch = jest.fn(async () => ({
    blob: async () => ({ size: 100 }), arrayBuffer: async () => new ArrayBuffer(100),
  })) as unknown as typeof fetch;
});
afterEach(() => jest.restoreAllMocks());

it('returns the canonical object reference after upload, never a public URL', async () => {
  expect(await uploadPhoto('file:///photo.jpg', owner, '2026-09-19', 'Front')).toEqual({
    objectPath: `${owner}/2026-09-19/front_1234567890.jpg`, bytes: 100, thumbnail: true,
  });
  expect(mockUpload).toHaveBeenLastCalledWith(`${owner}/2026-09-19/front_1234567890.thumb.webp`, expect.any(ArrayBuffer), expect.objectContaining({ contentType: 'image/webp' }));
});

it('a failed thumbnail never fails the upload', async () => {
  mockUpload.mockResolvedValueOnce({ data: { path: 'uploaded' }, error: null }).mockResolvedValueOnce({ data: null, error: new Error('quota') } as never);
  expect(await uploadPhoto('file:///photo.jpg', owner, '2026-09-19', 'Front')).toMatchObject({ thumbnail: false });
});

it('thumbnails sit next to their original as WebP', () => {
  expect(thumbnailPath(`${owner}/2026-09-19/side_left_1.jpeg`)).toBe(`${owner}/2026-09-19/side_left_1.thumb.webp`);
});

it('rejects path traversal before constructing an upload destination', () => {
  expect(() => storagePath(owner, '../other-owner', 'Front')).toThrow();
});
