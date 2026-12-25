import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export type SelectedImage = { uri: string; width: number; height: number };

export async function prepareImage(image: SelectedImage): Promise<SelectedImage> {
  const context = ImageManipulator.manipulate(image.uri);
  try {
    if (Math.max(image.width, image.height) > 1600) context.resize(image.width >= image.height ? { width: 1600 } : { height: 1600 });
    const rendered = await context.renderAsync();
    try { return await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 }); }
    finally { rendered.release(); }
  } finally { context.release(); }
}

export async function appendImages(formData: FormData, images: SelectedImage[]) {
  for (const [index, image] of images.entries()) {
    const result = await prepareImage(image);
    const part = { uri: result.uri, name: `photo-${index + 1}.jpg`, type: 'image/jpeg' };
    formData.append('images', part as unknown as Blob);
  }
}

