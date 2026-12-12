// ทดสอบระบบจำลอง 7 สถานการณ์แบบอัตโนมัติ (ต้องเปิด node tools/serve.js ก่อน)
// ใช้: node tools/test-sim.js            → รันทดสอบ
//      node tools/test-sim.js "" shot "view=motor" out   → ถ่ายภาพ (ตั้ง BROWSER=พาธเบราว์เซอร์ Chromium ได้)
const {spawn}=require('child_process');const fs=require('fs');
const E=process.env.BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',SP=process.argv[2]||require('os').tmpdir(),MODE=process.argv[3]||'test',Q=process.argv[4]||'',OUT=process.argv[5]||'x';
const p=spawn(E,['--headless=new','--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--remote-debugging-port=9333','--user-data-dir='+SP+'/edgeprof','--window-size='+(process.env.WS||'1440,860'),'--hide-scrollbars','about:blank']);
const W=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await W(2500);const list=await (await fetch('http://127.0.0.1:9333/json')).json();const pg=list.find(t=>t.type==='page');
 const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const pend={};const errs=[];
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id];}
  if(d.method==='Runtime.exceptionThrown')errs.push('EXC '+JSON.stringify(d.params.exceptionDetails).slice(0,600));
  if(d.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(d.params.type))errs.push(d.params.type+' '+d.params.args.map(a=>a.value||a.description).join(' ').slice(0,300));};
 const C=(method,params={},to=60000)=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pend[i]){console.log("TIMEOUT "+method);delete pend[i];r({})}},to);});
 const ev=async x=>{const r=await C('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)console.log('EVAL ERR',JSON.stringify(r.result.exceptionDetails).slice(0,400));return r.result?.result?.value;};
 const shot=async n=>{const r=await C('Page.captureScreenshot');fs.writeFileSync(SP+'/'+n+'.png',Buffer.from(r.result.data,'base64'));};
 await C('Runtime.enable');await C('Page.enable');
 await C('Page.navigate',{url:(process.env.PG||'http://127.0.0.1:3790/?')+Q+'&nc='+Date.now()});await W(6000);
 if(MODE==='test'){
  console.log('errors on load:',errs.length?errs:'none');
  console.log(await ev(`(()=>{const g=window.__gate;const out=[];
   const ids=g.CFG.ITEMS.filter(i=>i.g==='el').map(i=>i.id==='limit_mag'?'limit':i.id);
   const btns=[...document.querySelectorAll('#parts .pr')].map(b=>b.dataset.k);
   out.push('items el '+ids.length+' missing in list: '+ids.filter(k=>!btns.includes(k)).join(',')+' · no mesh: '+ids.filter(k=>!g.CAT[k]||!g.CAT[k].meshes.length).join(','));
   const vids=g.CFG.ITEMS.filter(i=>i.g==='veh').map(i=>i.id);out.push('veh no mesh: '+vids.filter(k=>!g.CAT[k]||!g.CAT[k].meshes.length).join(','));
   out.push('routes '+g.ROUTES().length);
   const rows=[...document.querySelectorAll('#tBuy tbody tr')];let must=0,all=0;rows.forEach(r=>{const st=r.querySelector('.st').className.split(' ')[1];const v=+(r.cells[4].innerText.replace(/[^0-9]/g,'')||0);if(st==='buy')must+=v;if(st!=='set')all+=v;});
   out.push('BOM rows '+rows.length+' sum must '+must+' shown '+document.getElementById('sumMust').innerText+' · all '+all+' shown '+document.getElementById('sumAll').innerText);
   return out.join('\\n');})()`));
  for(const [n,veh] of [[1,'vios'],[1,'dmax'],[2,'vios'],[3,'vios'],[3,'dmax'],[4,'vios'],[5,'vios'],[6,'vios'],[7,'vios'],[7,'dmax']]){
   const r=await ev(`JSON.stringify(window.__gate.run(${n},'${veh}'))`);const o=JSON.parse(r);console.log(`\n=== S${n} ${veh}: pass ${o.pass} fail ${o.fail} t=${o.t}`);if(n<=7&&(o.fail||process.argv[6]))console.log(o.log.join('\n'));else console.log(o.log.filter(l=>/ตรวจ|สั่ง/.test(l)).join('\n'));}
  await ev(`document.getElementById('simX').click()`);
  console.log('errors total:',errs.length?errs:'none');
 } else { // shot
  if(process.argv[6])await ev(process.argv[6]);await W(+(process.argv[7]||2500));await shot(OUT);console.log('errs',errs.length?errs:'none');}
 ws.close();p.kill();process.exit(0);})();
