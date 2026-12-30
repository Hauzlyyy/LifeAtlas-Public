export const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const maxPhotoBytes = 8 * 1024 * 1024;
export const maxPhotoPixels = 40_000_000;
export const maxPhotoEdge = 1600;
// Leave room for multipart headers and the hosting gateway.
export const cloudPhotoBytes = 4_000_000;
