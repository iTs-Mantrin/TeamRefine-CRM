import type { Request } from 'express';

export interface PaginationResult {
  page: number;
  limit: number;
  skip: number;
}

export function getPagination(query: Request['query']): PaginationResult {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(query.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export function getSort(query: Request['query'], defaultSort = 'createdAt') {
  const sort = typeof query.sort === 'string' ? query.sort : defaultSort;
  const order = query.order === 'asc' ? 1 : -1;
  return { [sort.replace(/[^a-zA-Z0-9_.]/g, '')]: order } as Record<string, 1 | -1>;
}

export function paginate<T>(data: T[], total: number, page: number, limit: number) {
  return {
    data,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}
