'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function riceOrder(quantity, price, coupon) {
  const items = [{
    id: 1,
    name: 'Rice',
    sku: 'RICE-1',
    hsn: '1006',
    price,
    qty: quantity
  }];
  const totals = pricing.computeTotals(items, coupon || '');

  return {
    id: 123,
    date: '01/01/2026',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('FIXED BEHAVIOUR: invoice figures match order pricing for HSN tax and coupons', () => {
  const orders = [
    riceOrder(1, 100),
    riceOrder(6, 100, 'SAVE10'),
    riceOrder(30, 100, 'SAVE10')
  ];

  for (const order of orders) {
    const billed = pricing.computeTotals(order.items, order.coupon);
    const invoiced = invoice.computeInvoiceFigures(order);

    assert.deepEqual(
      { subtotal: invoiced.subtotal, discount: invoiced.discount, tax: invoiced.tax, total: invoiced.total },
      { subtotal: billed.subtotal, discount: billed.discount, tax: billed.tax, total: billed.total }
    );
    assert.deepEqual(
      invoiced.rows.map((row) => ({ gstPercent: row.gstPercent, line: row.line, lineTax: row.lineTax })),
      billed.lines.map((line) => ({ gstPercent: line.gstPercent, line: line.gross, lineTax: line.tax }))
    );
  }
});

test('invoice tax follows the rice HSN slab and matches billed totals', () => {
  const order = riceOrder(1, 100);
  const billed = pricing.computeTotals(order.items, order.coupon);
  const invoiced = invoice.computeInvoiceFigures(order);

  assert.equal(billed.tax, 5);
  assert.equal(billed.total, 105);
  assert.equal(invoiced.rows[0].gstPercent, 5);
  assert.equal(invoiced.tax, 5);
  assert.equal(invoiced.cgst, 2.5);
  assert.equal(invoiced.sgst, 2.5);
  assert.equal(invoiced.total, 105);
});

test('invoice applies SAVE10 before HSN GST and matches billed totals', () => {
  const order = riceOrder(6, 100, 'SAVE10');
  const billed = pricing.computeTotals(order.items, order.coupon);
  const invoiced = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { discount: billed.discount, tax: billed.tax, total: billed.total },
    { discount: 60, tax: 27, total: 567 }
  );
  assert.deepEqual(
    { discount: invoiced.discount, tax: invoiced.tax, total: invoiced.total },
    { discount: 60, tax: 27, total: 567 }
  );
  assert.equal(invoiced.rows[0].gstPercent, 5);
});

test('invoice respects the SAVE10 maximum discount', () => {
  const order = riceOrder(30, 100, 'SAVE10');
  const billed = pricing.computeTotals(order.items, order.coupon);
  const invoiced = invoice.computeInvoiceFigures(order);

  assert.equal(billed.discount, 150);
  assert.equal(invoiced.discount, 150);
  assert.equal(invoiced.tax, 142.5);
  assert.equal(invoiced.total, 2992.5);
});

test('GST reconciliation reports no mismatch when invoice matches billed order', () => {
  const order = riceOrder(1, 100);
  const result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(
    {
      ledgerTax: result.rows[0].ledgerTax,
      invoiceTax: result.rows[0].invoiceTax,
      ledgerTotal: result.rows[0].ledgerTotal,
      invoiceTotal: result.rows[0].invoiceTotal,
      delta: result.rows[0].delta,
      matched: result.rows[0].matched
    },
    {
      ledgerTax: 5,
      invoiceTax: 5,
      ledgerTotal: 105,
      invoiceTotal: 105,
      delta: 0,
      matched: true
    }
  );
});
