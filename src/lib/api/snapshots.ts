/**
 * TMarks Snapshots API
 * 网页快照相关接口
 */

import { TMarksClient } from './client';

export interface Snapshot {
  id: string;
  version: number;
  file_size: number;
  content_hash: string;
  snapshot_title: string;
  is_latest: boolean;
  /** 主站生成的临时签名地址，仅在用户查看时使用。 */
  view_url: string;
  created_at: string;
}

export interface CreateSnapshotRequest {
  html_content: string;
  title: string;
  url: string;
  force?: boolean;
  [key: string]: unknown; // 允许额外的字段
}

export interface SnapshotsListResponse {
  data: {
    snapshots: Snapshot[];
    total: number;
  };
}

export interface CreateSnapshotResponse {
  data: {
    snapshot: Snapshot;
  };
}

export interface CreateSnapshotV2Request {
  html_content: string;
  title: string;
  url: string;
  images: Array<{
    hash: string;
    data: string;
    type: string;
  }>;
}

export class SnapshotsAPI extends TMarksClient {
  /**
   * 创建书签快照
   * POST /api/tab/bookmarks/:id/snapshots
   */
  async createSnapshot(bookmarkId: string, data: CreateSnapshotRequest): Promise<CreateSnapshotResponse> {
    return this.post<CreateSnapshotResponse>(`/tab/bookmarks/${bookmarkId}/snapshots`, data);
  }

  /**
   * 创建带独立图片资源的 V2 快照。
   * 图片会由服务端按 hash 去重，避免重复上传。
   */
  async createSnapshotV2(
    bookmarkId: string,
    data: CreateSnapshotV2Request
  ): Promise<CreateSnapshotResponse> {
    return this.post<CreateSnapshotResponse>(`/tab/bookmarks/${bookmarkId}/snapshots-v2`, data);
  }

  /**
   * 获取书签的快照列表
   * GET /api/tab/bookmarks/:id/snapshots
   */
  async getSnapshots(bookmarkId: string, signal?: AbortSignal): Promise<SnapshotsListResponse> {
    return this.request<SnapshotsListResponse>(`/tab/bookmarks/${encodeURIComponent(bookmarkId)}/snapshots`, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal,
    });
  }

  /**
   * 删除快照
   * DELETE /api/tab/bookmarks/:id/snapshots/:snapshotId
   */
  async deleteSnapshot(bookmarkId: string, snapshotId: string): Promise<void> {
    return this.delete<void>(`/tab/bookmarks/${bookmarkId}/snapshots/${snapshotId}`);
  }
}
