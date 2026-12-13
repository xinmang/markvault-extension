import { normalizeApiUrl } from '@/lib/constants/urls';

/** 区分同一主机上的不同端口及路径前缀。 */
export function isMarkVaultPage(url: string, base: string): boolean {
  try {
    const page = new URL(url);
    const site = new URL(base);
    const prefix = site.pathname.replace(/\/+$/, '');
    return ['http:', 'https:'].includes(site.protocol) && site.origin === page.origin &&
      (page.pathname === prefix || page.pathname.startsWith(`${prefix}/`));
  } catch {
    return false;
  }
}

/** 通知已打开的主站刷新。标签页关闭或内容脚本未就绪都不应影响写入结果。 */
export async function notifyMarkVaultChanged(apiUrl: string): Promise<void> {
  try {
    const site = new URL(normalizeApiUrl(apiUrl));
    const base = site.origin + site.pathname.replace(/\/api$/, '');
    // Chrome 匹配模式不含端口，发送前再按完整来源筛选一次。
    const tabs = await chrome.tabs.query({ url: `${site.protocol}//${site.hostname}/*` });
    await Promise.allSettled(tabs.map(async (tab) => {
      if (tab.id === undefined || !tab.url || !isMarkVaultPage(tab.url, base)) return;
      await chrome.tabs.sendMessage(tab.id, { type: 'TMARKS_WEB_DATA_CHANGED', payload: { base } }, { frameId: 0 });
    }));
  } catch {
    // 此时主站已保存更改，无需重试写入。
  }
}
