import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cameraBarcodeKind, claimBarcodeScan } from '../barcodeScannerCore.ts';

test('camera barcode types normalize to the explicit lookup formats', () => {
  assert.equal(cameraBarcodeKind('upc_a'), 'upc_a');
  assert.equal(cameraBarcodeKind('upc_e'), 'upc_e');
  assert.equal(cameraBarcodeKind('ean13'), 'ean_13');
  assert.equal(cameraBarcodeKind('ean8'), 'ean_8');
  assert.equal(cameraBarcodeKind('qr'), undefined);
});

test('only the first duplicate camera callback is claimed until the next scan opens', () => {
  const gate = { current: false };
  assert.equal(claimBarcodeScan(gate), true);
  assert.equal(claimBarcodeScan(gate), false);
  gate.current = false;
  assert.equal(claimBarcodeScan(gate), true);
});

test('scanner requests UPC-A, UPC-E, EAN-13 and EAN-8 and permission denial keeps manual fallback', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../SoulFuelScreen.tsx'), 'utf8');
  assert.match(source, /barcodeTypes:\['ean13','ean8','upc_a','upc_e'\]/);
  assert.match(source, /Camera permission was denied\. You can choose a photo or enter foods manually\./);
  assert.match(source, /barcodeLookupRef\.current/);
  assert.match(source, /Enter barcode manually/);
});
