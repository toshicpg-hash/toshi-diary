'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('1.2.42 immutable asset retains exact previously published bytes',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.42.js'))).digest('hex'),'177da3c6dfadbf2de7541577f48b5734ff62b3c127630bdfa98833b9c65670d4');});
test('release index, bundle and cache select one new version',()=>{const html=read('index.html'),worker=read('hub-offline-worker.js'),build=read('scripts/build-bundle.cjs'),bundle=read('hub-app-1.2.69.js');for(const ref of ['hub-app-1.2.69.js','hub.css?v=1.2.69','hub-money-sync.css?v=1.2.69']){assert(html.includes(ref));assert(worker.includes(ref));}assert(worker.includes("VERSION='1.2.69'"));assert(build.includes("target='hub-app-1.2.69.js'"));assert(bundle.includes('limitedRepairJournal'));assert(!bundle.includes('root.FoldLocalRepair=api'));assert(html.includes('安全復帰版 1.2.69'));assert(!html.includes('hub-app-1.2.42.js'));assert(!html.includes('hub-app-1.2.44.js'));assert(bundle.includes("'nami-import'"));});
test('separate repair page has versioned dependencies and no automatic app entry',()=>{const html=read('tools/diary-local-repair/index.html');for(const ref of ['diary-core.js?v=1.2.43','diary-repair.js?v=1.2.43','diary-local-repair.js?v=1.2.43','ui.js?v=1.2.43'])assert(html.includes(ref));assert(html.includes("connect-src 'none'"));assert(!html.includes('hub-app-'));assert(read('tools/diary-local-repair/ui.js').includes('census-worker.js?v=1.2.43'));});

test('1.2.43 immutable asset retains exact previously published bytes',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.43.js'))).digest('hex'),'71be28417a9abb739dd986fb52c883487336af35cbbc46cd8044e0f5e101b8c5');});

test('1.2.44 immutable asset retains exact previously published bytes',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.44.js'))).digest('hex'),'afd4d1f84540d8bb9e5c91841f4847c2c5fe03b228f411f6c06120991322b28d');});

test('1.2.45 immutable asset retains exact previously published bytes',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.45.js'))).digest('hex'),'12a0583e63e22277f018a5d76c305b6230c143726884080f8617a3d6566ec33c');});

test('1.2.58 published bundle remains immutable during recovery work',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.58.js'))).digest('hex'),'f4b7fd0375da4f4418c27fe29f45b2d5d4df16815b87ac79f0bfc30ee0deca7d');});

test('1.2.60 published bundle remains immutable',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.60.js'))).digest('hex'),'2208ec7a6390e67fedd7f9db636b059e01a41610b388ee3a545dfd33f492540e');});

test('1.2.61 published bundle remains immutable',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.61.js'))).digest('hex'),'d4a83554fac6b6872cd594fed66b03221d53aaee0b2ae1ed0c0657ca76a92882');});

test('1.2.62 published bundle remains immutable',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.62.js'))).digest('hex'),'77ea4d195ff102255a7e08f468df2f53dc560d393f094f3961bf0d4d707bcd05');});

test('1.2.63 published bundle remains immutable',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.63.js'))).digest('hex'),'fe090d4c57a492456e60ec3338b064e360455053e8f158380eb44b758dac896a');});

test('1.2.65 published bundle remains immutable',()=>{assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'hub-app-1.2.65.js'))).digest('hex'),'c889959fb4b1447ead11038924c7a946cc1cea722fbe926ce8d257795d29a293');});
