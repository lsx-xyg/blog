/**
 * 操作审计查询 API（只读）
 * GET /api/admin/audit-logs?limit=100 - 最近的审计记录（时间倒序）
 */
import { z } from 'zod';
import { defineRoute } from '@/lib/api/server';
import { listAdminAuditLogs } from '@/lib/audit/server';

export const GET = defineRoute({
  auth: 'admin',
  query: z.object({
    limit: z.coerce.number().int().min(1).max(500).optional(),
  }),
  handler: async ({ query }) => ({
    items: await listAdminAuditLogs({ limit: query.limit }),
  }),
});
