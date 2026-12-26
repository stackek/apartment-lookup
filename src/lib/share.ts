export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

export interface ShareLinkData {
  title: string;
  text?: string;
  url: string;
}

interface ShareNavigator {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  share?: (data: ShareLinkData) => Promise<void>;
  canShare?: (data: ShareLinkData) => boolean;
}

function shareNavigator(): ShareNavigator | null {
  if (typeof navigator === 'undefined') return null;
  return navigator as unknown as ShareNavigator;
}

/** Match the mobile clients (incl. iPadOS reporting a Mac desktop UA) that get the native share sheet. */
export function isMobileShareClient(): boolean {
  const nav = shareNavigator();
  if (!nav) return false;
  const ua = nav.userAgent || '';
  if (/iPhone|iPad|iPod|Android|Mobi/i.test(ua)) return true;
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

function isAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { name?: string }).name === 'AbortError');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy copy */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Share with the native OS share sheet on mobile (Web Share API), else copy the link.
 * Cancelling the share sheet never copies or reports failure.
 */
export async function shareOrCopyLink(
  data: ShareLinkData,
  copy: (text: string) => Promise<boolean> = copyText
): Promise<ShareResult> {
  const nav = shareNavigator();
  if (isMobileShareClient() && nav && typeof nav.share === 'function') {
    const shareData: ShareLinkData = {
      title: data.title,
      ...(data.text ? { text: data.text } : {}),
      url: data.url
    };
    try {
      if (typeof nav.canShare === 'function' && !nav.canShare(shareData)) {
        /* fall back to copy below */
      } else {
        await nav.share(shareData);
        return 'shared';
      }
    } catch (error) {
      if (isAbortError(error)) return 'cancelled';
      /* Native share can fail due to permissions/support; copying is still useful. */
    }
  }
  return (await copy(data.url)) ? 'copied' : 'failed';
}
