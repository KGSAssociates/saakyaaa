import "server-only";
// Converts Firestore Timestamps to epoch millis so documents can be returned as JSON.
export function plain<T = Record<string, unknown>>(data: FirebaseFirestore.DocumentData | undefined, id?: string): T {
  const walk = (v: unknown): unknown => {
    if (v && typeof v === "object") {
      if (typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
      if (Array.isArray(v)) return v.map(walk);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return { ...(walk(data || {}) as object), ...(id ? { id } : {}) } as T;
}

export function paginate<T>(rows: T[], page: number, pageSize: number) {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((p - 1) * pageSize, p * pageSize), total, page: p, pages, pageSize };
}

export function pageParams(sp: URLSearchParams, defaultSize = 20) {
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(5, parseInt(sp.get("pageSize") || String(defaultSize), 10) || defaultSize));
  return { page, pageSize };
}
