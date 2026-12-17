export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export function normalizePagination(page?: number, limit?: number) {
  const normalizedPage = Number.isFinite(page) && Number(page) > 0 ? Math.floor(Number(page)) : 1;
  const requestedLimit =
    Number.isFinite(limit) && Number(limit) > 0 ? Math.floor(Number(limit)) : DEFAULT_PAGE_SIZE;
  const normalizedLimit = Math.min(requestedLimit, MAX_PAGE_SIZE);

  return {
    page: normalizedPage,
    limit: normalizedLimit,
    skip: (normalizedPage - 1) * normalizedLimit,
  };
}

export function paginationMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}
