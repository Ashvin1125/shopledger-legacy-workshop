'use strict';

var assert = require('node:assert/strict');
var test = require('node:test');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function makeStoredOrder(items, coupon) {
  var totals = pricing.computeTotals(items, coupon);

  return {
    id: 42,
    date: '2026-11-29',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice matches the order HSN slab and GST total', function () {
  // This is the line shape stored by routes/orders.js: it carries hsn, not gstRate.
  var items = [{
    id: 1,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 1000,
    qty: 1
  }];
  var order = makeStoredOrder(items, '');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.tax, 50);
  assert.equal(order.total, 1050);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, 50);
  assert.equal(figures.cgst, 25);
  assert.equal(figures.sgst, 25);
  assert.equal(figures.total, 1050);

  var reconciliation = reports.getGstReconciliation({ orders: [order] });
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.rows[0].delta, 0);
  assert.equal(reconciliation.rows[0].invoiceTax, 50);

  var html = invoice.render(order);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
  assert.match(html, /CGST \+ SGST \(Total GST\)/);
  assert.doesNotMatch(html, /<td>CGST<\/td>/);
  assert.doesNotMatch(html, /<td>SGST<\/td>/);
});

test('invoice matches order coupon allocation and cap', function () {
  var items = [{
    id: 2,
    sku: 'BULK-1',
    name: 'Bulk item',
    hsn: '9999',
    price: 3000,
    qty: 1
  }];
  var order = makeStoredOrder(items, 'SAVE10');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.subtotal, 3000);
  assert.equal(order.discount, 150);
  assert.equal(order.tax, 513);
  assert.equal(order.total, 3363);

  assert.equal(figures.tax, 513);
  assert.equal(figures.discount, 150);
  assert.equal(figures.total, 3363);

  var reconciliation = reports.getGstReconciliation({ orders: [order] });
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.rows[0].delta, 0);
  assert.equal(reconciliation.rows[0].invoiceDiscount, 150);
});
