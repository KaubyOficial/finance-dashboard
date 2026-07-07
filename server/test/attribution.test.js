import { describe, it, expect } from 'vitest';
import { attributeSale, reattributeAll, manualAttribute, unattributedStats } from '../src/sync/attribution.js';
import { buildAttributionResolver, buildProductResolver } from '../src/config/channels.js';
import { makeDb } from './helpers.js';
import { upsertSales } from '../src/sync/hotmart.js';

const resolve = buildAttributionResolver([
  { id: 'channel_a', src_prefixes: ['yt_channel_a'] },
  { id: 'channel_b', src_prefixes: ['yt_channel_b'] },
]);

describe('attributeSale matrix', () => {
  it('exact prefix → auto', () => {
    expect(attributeSale({ src: 'yt_channel_a' }, resolve)).toEqual({ channel_id: 'channel_a', attribution_source: 'auto' });
  });
  it('falls back to sck when src misses', () => {
    expect(attributeSale({ src: null, sck: 'yt_channel_b_x' }, resolve).channel_id).toBe('channel_b');
  });
  it('no match → unmatched/null', () => {
    expect(attributeSale({ src: 'ig_ad' }, resolve)).toEqual({ channel_id: null, attribution_source: 'unmatched' });
  });
  it('manual previous is preserved', () => {
    const r = attributeSale({ src: 'yt_channel_a' }, resolve, { previous: { attribution_source: 'manual', channel_id: 'channel_b' } });
    expect(r).toEqual({ channel_id: 'channel_b', attribution_source: 'manual' });
  });
});

describe('product → channel fallback', () => {
  const resolveProduct = buildProductResolver([
    { id: 'channel_a', src_prefixes: ['yt_channel_a'], hotmart_product_ids: ['100001', 100002] },
    { id: 'channel_f', src_prefixes: ['yt_channel_f'], hotmart_product_ids: ['100003'] },
  ]);

  it('kicks in when src/sck match nothing (per-video codes like v2)', () => {
    const r = attributeSale({ src: null, sck: 'v2', product_id: '100001' }, resolve, { resolveProduct });
    expect(r).toEqual({ channel_id: 'channel_a', attribution_source: 'auto' });
  });

  it('src prefix wins over the product owner', () => {
    const r = attributeSale({ src: 'yt_channel_b_x', product_id: '100001' }, resolve, { resolveProduct });
    expect(r.channel_id).toBe('channel_b');
  });

  it('tolerates numeric ids and unknown products', () => {
    expect(resolveProduct(100002)).toBe('channel_a');
    expect(resolveProduct('100003')).toBe('channel_f');
    expect(resolveProduct('999')).toBe(null);
    expect(resolveProduct(null)).toBe(null);
    expect(attributeSale({ src: 'nope', product_id: '999' }, resolve, { resolveProduct }).attribution_source).toBe('unmatched');
  });

  it('upsertSales attributes by product via the REAL config (ebook → channel_a)', () => {
    const db = makeDb();
    upsertSales(db, [
      { transaction_id: 'PV1', product_id: '100001', commission_amount: 19.14, commission_currency: 'USD', src: null, sck: 'v2', order_date: '2026-05-02', refund_amount: 0 },
    ]);
    const row = db.prepare("SELECT channel_id, attribution_source FROM sales WHERE transaction_id='PV1'").get();
    expect(row).toEqual({ channel_id: 'channel_a', attribution_source: 'auto' });
  });
});

describe('reattribute + manual + stats', () => {
  it('reattributes non-manual sales after config resolve', () => {
    const db = makeDb();
    upsertSales(db, [
      { transaction_id: 'A', commission_amount: 1, commission_currency: 'BRL', src: 'yt_channel_a', order_date: '2026-04-01', refund_amount: 0 },
      { transaction_id: 'B', commission_amount: 1, commission_currency: 'BRL', src: 'nope', order_date: '2026-04-01', refund_amount: 0 },
    ]);
    const r = reattributeAll(db);
    expect(r.scanned).toBe(2);
    const stats = unattributedStats(db);
    expect(stats.unattributed).toBe(1);
    expect(stats.pct).toBeCloseTo(0.5);
  });

  it('manual attribution sticks and is counted', () => {
    const db = makeDb();
    upsertSales(db, [{ transaction_id: 'B', commission_amount: 1, commission_currency: 'BRL', src: 'nope', order_date: '2026-04-01', refund_amount: 0 }]);
    manualAttribute(db, ['B'], 'channel_b');
    const row = db.prepare("SELECT channel_id, attribution_source FROM sales WHERE transaction_id='B'").get();
    expect(row).toEqual({ channel_id: 'channel_b', attribution_source: 'manual' });
    // re-attribute must not undo it
    reattributeAll(db);
    expect(db.prepare("SELECT channel_id FROM sales WHERE transaction_id='B'").get().channel_id).toBe('channel_b');
  });
});
