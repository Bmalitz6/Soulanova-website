import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { barcodeLookupIdentity, beginBarcodeLookup, cameraBarcodeKind, claimBarcodeScan, invalidateBarcodeLookup, runLatestBarcodeLookup } from '../barcodeScannerCore.ts';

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

test('barcode lookup identity follows the exact canonical GTIN across UPC/EAN input forms',()=>{
  assert.equal(barcodeLookupIdentity('016300169255'),'00016300169255');
  assert.equal(barcodeLookupIdentity('854401004309'),'00854401004309');
  assert.equal(barcodeLookupIdentity('016300169255'),barcodeLookupIdentity('0016300169255'));
  assert.equal(barcodeLookupIdentity('016300169256'),null);
});

test('sequential lookups ignore an older found response after the newer barcode returns no match',async()=>{
  const gate={current:0};let current='00016300169255';const applied=[];
  let resolveOld;let resolveNew;
  const oldRequest=new Promise(resolve=>{resolveOld=resolve});
  const newRequest=new Promise(resolve=>{resolveNew=resolve});
  const noop=()=>{};
  const oldTicket=beginBarcodeLookup(gate,current);
  const oldRun=runLatestBarcodeLookup(gate,oldTicket,()=>current,()=>oldRequest,result=>applied.push(result),noop,noop);
  current='00854401004309';
  const newTicket=beginBarcodeLookup(gate,current);
  const newRun=runLatestBarcodeLookup(gate,newTicket,()=>current,()=>newRequest,result=>applied.push(result),noop,noop);
  resolveNew({status:'not_found',barcode:'854401004309'});await newRun;
  resolveOld({status:'found',product:{name:'Bananas, raw',barcode:'016300169255'}});await oldRun;
  assert.deepEqual(applied,[{status:'not_found',barcode:'854401004309'}]);
});

test('editing or invalidating a barcode prevents its pending response from being applied',async()=>{
  const gate={current:0};let current='00016300169255';let applied=0;let resolveRequest;
  const request=new Promise(resolve=>{resolveRequest=resolve});
  const ticket=beginBarcodeLookup(gate,current);
  const run=runLatestBarcodeLookup(gate,ticket,()=>current,()=>request,()=>applied++,()=>applied++,()=>{});
  current=null;invalidateBarcodeLookup(gate);resolveRequest({status:'found'});await run;
  assert.equal(applied,0);
});

test('scanner requests UPC-A, UPC-E, EAN-13 and EAN-8 and permission denial keeps manual fallback', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../SoulFuelScreen.tsx'), 'utf8');
  assert.match(source, /barcodeTypes:\['ean13','ean8','upc_a','upc_e'\]/);
  assert.match(source, /Camera permission was denied\. You can choose a photo or enter foods manually\./);
  assert.match(source, /setBarcodeInput\(value,null\)/);
  assert.match(source, /invalidateBarcodeResult\(\)/, 'editing a barcode invalidates an in-flight lookup');
  assert.match(source, /beginBarcodeLookup\(barcodeLookupGate,identity\)/, 'each lookup captures the current barcode identity');
  assert.match(source, /barcodeLookupIdentity\(barcodeInputRef\.current\.value,barcodeInputRef\.current\.kind\)/, 'results are applied only while the scanned input still matches');
  assert.match(source, /runLatestBarcodeLookup/);
  assert.match(source, /Enter barcode manually/);
});
