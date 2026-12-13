import { SnapshotsAPI } from '@/lib/api/snapshots';
import { normalizeApiUrl } from '@/lib/constants/urls';
import { StorageService } from '@/lib/utils/storage';

/** 每次查看时重新获取临时链接。只有空列表表示书签确实没有快照。 */
export async function getLatestSnapshotViewUrl(bookmarkId: string, signal: AbortSignal): Promise<string | null> {
  const { bookmarkApiUrl, bookmarkApiKey } = await StorageService.getTMarksConfig();
  const api = new URL(normalizeApiUrl(bookmarkApiUrl));
  if (!bookmarkApiUrl.trim() || !bookmarkApiKey.trim() || !/^https?:$/.test(api.protocol) ||
      api.username || api.password || api.search || api.hash) {
    throw new Error('快照服务配置无效');
  }

  const client = new SnapshotsAPI({ baseUrl: api.href, apiKey: bookmarkApiKey });
  const { data } = await client.getSnapshots(bookmarkId, signal);
  if (data.snapshots.length === 0) return null;

  const viewUrl = data.snapshots.find(snapshot => snapshot.is_latest === true)?.view_url;
  if (!viewUrl?.trim()) throw new Error('缺少最新快照链接');

  const instance = new URL('./', api);
  const target = new URL(viewUrl, instance);
  if (target.protocol !== api.protocol || target.origin !== api.origin || target.username || target.password) {
    throw new Error('快照链接来源无效');
  }

  // 主站返回 /api/... 时补回反向代理的实例前缀。仅修改路径，不重新编码签名查询串。
  const apiPrefix = `${api.pathname}/`;
  if (!target.pathname.startsWith(apiPrefix) && target.pathname.startsWith('/api/')) {
    target.pathname = instance.pathname + target.pathname.slice(1);
  }
  if (!target.pathname.startsWith(apiPrefix)) throw new Error('快照链接路径无效');
  return target.href;
}
