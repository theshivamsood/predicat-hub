import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPackage,dimensions} from '../src/features/qa-static.js';
import {HUB_PROFILE} from '../src/features/qa-policy.js';
const item=(filename,mime,text)=>{const bytes=Buffer.isBuffer(text)?text:Buffer.from(text);return {filename,mime,bytes,size:bytes.length}};
const meta='<meta name="ad.size" content="width=300,height=250">';
const html=(extra='')=>item('index.html','text/html',meta+'<script>var clickTag="";</script>'+extra);
function png(w,h){const b=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(b);b.write('IHDR',12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b}
test('static QA enforces profiles, dimensions and fallback; warnings are nonblocking',()=>{
 const profile={...HUB_PROFILE,code:'LOCAL_TEST',version:2,maxPackageKiB:10,formatLimits:[{format:'300x250',maxKiB:1}],requireFallback:true};
 const bad=checkPackage([html()],'300x250','HTML5',[profile]);assert.equal(bad.passed,false);assert(bad.checks.some(c=>c.name==='Static fallback'&&!c.passed));
 const good=checkPackage([html('<script>var date=new Date("2026-01-01");</script>'),item('fallback.png','image/png',png(300,250))],'300x250','HTML5',[profile]);
 assert(good.passed);assert(good.checks.some(c=>c.name==='Hardcoded dates'&&!c.passed&&c.severity==='warning'));
 assert(!checkPackage([html(),item('fallback.png','image/png',png(250,300))],'300x250','HTML5',[profile]).passed);
 assert(!checkPackage([html(),item('fallback.png','image/png',png(300,250)),item('huge.js','application/javascript',' '.repeat(2048))],'300x250','HTML5',[profile]).passed);
 assert.deepEqual(dimensions(item('x.png','image/png',png(300,250))),[300,250]);
 assert(!checkPackage([item('index.png','image/png',png(250,300))],'300x250','Static').passed);
});
test('static QA detects missing and external assets, invalid metadata and JS syntax',()=>{
 const result=checkPackage([html('<img src="assets/no.png"><style>p{background:url(https://example.test/a.png)}</style><script>var broken = ;</script>')],'300x250','HTML5');
 assert(!result.passed);
 for(const name of ['External resources','Local assets','JavaScript syntax'])assert(result.checks.some(c=>c.name===name&&!c.passed));
 assert(!checkPackage([item('index.html','text/html','<meta name="viewport" content="width=300,height=250"><script>var clickTag;</script>')],'300x250','HTML5').passed);
 assert(checkPackage([html('<img src="assets/photo.png"><link rel="stylesheet" href="style/site.css">'),item('assets/photo.png','image/png',png(300,250)),item('style/site.css','text/css','body{background:url(../assets/photo.png)}')],'300x250','HTML5').passed);
});
