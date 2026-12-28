import { IMAGE_UPLOAD_CONTENT_TYPES, type UploadFileMeta } from '@pinvi/domain';

// Native TS config excludes DOM. Keep the browser-only shape local to this adapter.
declare const document: {
  createElement(tag: 'input'): {
    type: string;
    accept: string;
    files?: ArrayLike<UploadFileMeta & Blob>;
    oncancel: () => void;
    onchange: () => void;
    click(): void;
  };
};

export function pickAccountPhoto() {
  return new Promise<(UploadFileMeta & { body: () => Promise<Blob> }) | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = [...IMAGE_UPLOAD_CONTENT_TYPES].join(',');
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(
        file ? { name: file.name, type: file.type, size: file.size, body: async () => file } : null,
      );
    };
    input.click();
  });
}
