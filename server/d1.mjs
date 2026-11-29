const SHARE_BASE = "https://www.weee.com/zh/weeebates/share/grocery/landing/";

async function insertShare(db, entry, state) {
  try {
    await db.batch([
      db.prepare("INSERT INTO shares (id, state, submitted_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?)")
        .bind(entry.id, state, entry.submittedAt, entry.submittedAt, entry.expiresAt),
      ...entry.products.map(product => db.prepare("INSERT INTO share_products (share_id, name_key, display_name) VALUES (?, ?, ?)")
        .bind(entry.id, product.nameKey, product.displayName))
    ]);
    return "created";
  } catch (error) {
    if (/UNIQUE constraint failed: shares\.id/i.test(String(error))) return "duplicate";
    throw error;
  }
}

export function createD1Repository(db) {
  return {
    async getImportCursor(source) {
      const row = await db.prepare("SELECT last_post_number FROM ingestion_state WHERE source = ?").bind(source).first();
      return row?.last_post_number || 0;
    },
    async saveImportCursor(source, postNumber, checkedAt) {
      await db.prepare(`INSERT INTO ingestion_state (source, last_post_number, checked_at) VALUES (?, ?, ?)
        ON CONFLICT(source) DO UPDATE SET last_post_number = MAX(last_post_number, excluded.last_post_number), checked_at = excluded.checked_at`)
        .bind(source, postNumber, checkedAt).run();
    },
    async catalog(after, now, limit) {
      const rows = (await db.prepare("SELECT id, submitted_at, expires_at FROM shares WHERE state = 'active' AND expires_at > ? AND id > ? ORDER BY id LIMIT ?")
        .bind(now, after, limit + 1).all()).results || [];
      const page = rows.slice(0, limit);
      if (!page.length) return { items: [], nextCursor: null };
      const ids = page.map(row => row.id);
      const products = (await db.prepare(`SELECT share_id, display_name FROM share_products WHERE share_id IN (${ids.map(() => "?").join(",")}) ORDER BY share_id, name_key`)
        .bind(...ids).all()).results || [];
      const names = new Map(ids.map(id => [id, []]));
      for (const product of products) names.get(product.share_id)?.push(product.display_name);
      return {
        items: page.map(row => ({ id: row.id, url: SHARE_BASE + row.id, productNames: names.get(row.id), postedAt: row.submitted_at, expiresAt: row.expires_at, status: "unverified", source: "community" })),
        nextCursor: rows.length > limit ? page.at(-1).id : null
      };
    },
    async submit(entry) {
      return insertShare(db, entry, "pending");
    },
    async publish(entry) {
      const result = await insertShare(db, entry, "active");
      if (result !== "duplicate") return result;
      const existing = await db.prepare("SELECT state FROM shares WHERE id = ?").bind(entry.id).first();
      if (existing?.state === "pending") {
        await db.prepare("UPDATE shares SET state = 'active', updated_at = ?, expires_at = ? WHERE id = ? AND state = 'pending'")
          .bind(entry.submittedAt, entry.expiresAt, entry.id).run();
        return "activated";
      }
      if (existing?.state === "active") {
        await db.prepare("UPDATE shares SET expires_at = MIN(expires_at, ?), updated_at = ? WHERE id = ? AND state = 'active'")
          .bind(entry.expiresAt, entry.submittedAt, entry.id).run();
        return "duplicate";
      }
      return "rejected";
    },
    async pending(now) {
      const shares = (await db.prepare("SELECT id, submitted_at, expires_at FROM shares WHERE state = 'pending' AND expires_at > ? ORDER BY submitted_at LIMIT 100")
        .bind(now).all()).results || [];
      if (!shares.length) return [];
      const ids = shares.map(row => row.id);
      const products = (await db.prepare(`SELECT share_id, display_name FROM share_products WHERE share_id IN (${ids.map(() => "?").join(",")})`)
        .bind(...ids).all()).results || [];
      return shares.map(row => ({ id: row.id, url: SHARE_BASE + row.id, submittedAt: row.submitted_at, expiresAt: row.expires_at,
        productNames: products.filter(product => product.share_id === row.id).map(product => product.display_name) }));
    },
    async review(id, state, now) {
      const allowed = state === "rejected" ? "state IN ('pending', 'active')" : "state = 'pending'";
      const result = await db.prepare(`UPDATE shares SET state = ?, updated_at = ? WHERE id = ? AND ${allowed} AND expires_at > ?`)
        .bind(state, now, id, now).run();
      return Boolean(result.meta?.changes);
    },
    async prune(now) {
      await db.prepare("DELETE FROM shares WHERE expires_at <= ?").bind(now).run();
    }
  };
}
