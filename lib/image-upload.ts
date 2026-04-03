export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type OptimizeImageParams = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  label: string;
  maxDimension: number;
  width?: number | null;
  height?: number | null;
};

export function sanitizeUploadFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function validateImageUploadAsset(params: {
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  label: string;
}) {
  const mimeType = String(params.mimeType || '').trim().toLowerCase();
  const fileSize = typeof params.fileSize === 'number' ? params.fileSize : 0;

  if (mimeType && !ALLOWED_IMAGE_MIME_TYPES.includes(mimeType)) {
    throw new Error(`${params.label} must be JPG, PNG, or WebP.`);
  }

  if (fileSize > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error(`${params.label} must be 5 MB or smaller.`);
  }

  return {
    mimeType: mimeType || 'image/jpeg',
    fileSize,
  };
}

function inferOutputExtension(mimeType: string) {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  return 'jpg';
}

export async function optimizeImageUpload(params: OptimizeImageParams) {
  const validated = validateImageUploadAsset(params);
  const width = typeof params.width === 'number' ? params.width : 0;
  const height = typeof params.height === 'number' ? params.height : 0;
  const baseName = sanitizeUploadFileName((params.fileName || 'upload').replace(/\.[^.]+$/, ''));

  let imageManipulator: typeof import('expo-image-manipulator') | null = null;

  try {
    imageManipulator = await import('expo-image-manipulator');
  } catch {
    imageManipulator = null;
  }

  if (!imageManipulator?.manipulateAsync || imageManipulator.SaveFormat == null) {
    return {
      uri: params.uri,
      contentType: validated.mimeType,
      fileName: `${baseName}.${inferOutputExtension(validated.mimeType)}`,
      width: width || undefined,
      height: height || undefined,
    };
  }

  const longerSide = Math.max(width, height, params.maxDimension);
  const resizeRatio = longerSide > params.maxDimension ? params.maxDimension / longerSide : 1;
  const targetWidth = width > 0 ? Math.max(1, Math.round(width * resizeRatio)) : params.maxDimension;
  const targetHeight = height > 0 ? Math.max(1, Math.round(height * resizeRatio)) : undefined;

  const result = await imageManipulator.manipulateAsync(
    params.uri,
    [{ resize: { width: targetWidth, height: targetHeight } }],
    {
      compress: 0.82,
      format: imageManipulator.SaveFormat.JPEG,
    }
  );

  return {
    uri: result.uri,
    contentType: 'image/jpeg',
    fileName: `${baseName}.jpg`,
    width: result.width,
    height: result.height,
  };
}
