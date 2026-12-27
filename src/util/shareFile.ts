import { IS_IOS, IS_TOUCH_ENV } from './browser/windowEnvironment';

type ShareResult = 'done' | 'blocked' | 'unsupported';

const SHARED_TYPES = /^(image|video)\//;

/**
 * An iPhone puts photos and videos into the gallery only from its share sheet. It opens the sheet only shortly after a
 * touch, otherwise the result is `blocked`
 */
export async function shareFile(url: string, filename: string): Promise<ShareResult> {
  if (!IS_IOS || !IS_TOUCH_ENV || !navigator.canShare || !url.startsWith('blob:')) return 'unsupported';

  const blob = await (await fetch(url)).blob();
  if (!SHARED_TYPES.test(blob.type)) return 'unsupported';
  const files = [new File([blob], filename, { type: blob.type })];
  if (!navigator.canShare({ files })) return 'unsupported';

  try {
    await navigator.share({ files });
    return 'done';
  } catch (err) {
    // Closing the sheet is an answer too
    return (err as Error).name === 'AbortError' ? 'done' : 'blocked';
  }
}
