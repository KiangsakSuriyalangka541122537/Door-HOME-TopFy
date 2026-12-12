// เซิร์ฟเวอร์ทดสอบในเครื่อง: node tools/serve.js → http://127.0.0.1:3790/
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),PORT=+process.env.PORT||3790;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';
 const f=path.join(root,p);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}
 r.writeHead(200,{'Content-Type':TYPES[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(r);
}).listen(PORT,'127.0.0.1',()=>console.log('http://127.0.0.1:'+PORT+'/'));
