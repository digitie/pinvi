import { File } from 'expo-file-system';
import { IMAGE_UPLOAD_CONTENT_TYPES } from '@pinvi/domain';

export async function pickAccountPhoto() {
  const { result: file } = await File.pickFileAsync({ mimeTypes: [...IMAGE_UPLOAD_CONTENT_TYPES] });
  if (!file) return null;
  return {
    name: file.name,
    type: file.type,
    size: file.size,
    body: async () => {
      // React Native fetch expects a native Blob, not an Expo File object.
      if (!/^(file|content):\/\//.test(file.uri)) throw new Error('INVALID_IMAGE');
      const response = await fetch(file.uri);
      if (!response.ok) throw new Error('PHOTO_READ_FAILED');
      return response.blob();
    },
  };
}
