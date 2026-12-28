import http.server,os,sys,time,json
T=time.time(); os.makedirs('shots',exist_ok=True); n=[0]; last=['']; step=['']
state=json.load(open('state.json')); state['tt-features']=open('features.json').read()
INJECT="""(()=>{if(window.__injected)return;window.__injected=1;if(!/Safari/.test(navigator.userAgent))try{Object.defineProperty(navigator,'standalone',{get:()=>true})}catch{}
if(!localStorage.account1){const s=%s;for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem('mirokogram-icon-notice','1')}
const click=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type!=='file')return click.call(this);const c=document.createElement('canvas');c.width=600;c.height=800;const g=c.getContext('2d');g.fillStyle='#c36';g.fillRect(0,0,600,800);g.fillStyle='#fc6';g.fillRect(150,200,300,300);c.toBlob((b)=>{const d=new DataTransfer();d.items.add(new File([b],'a.png',{type:'image/png'}));this.files=d.files;this.dispatchEvent(new Event('change',{bubbles:true}))})};
const post=(t)=>{try{const x=new XMLHttpRequest();x.open('POST','/log');x.send(t)}catch{}};
window.addEventListener('error',(e)=>post('ERROR '+e.message));window.addEventListener('unhandledrejection',(e)=>post('REJECT '+(e.reason?.message||e.reason)));
setTimeout(async()=>{try{const f=await(await fetch('/alpha.webm')).blob();for(const side of [72,512]){const c=document.createElement('canvas');const o=c.transferControlToOffscreen();const w=new Worker('%WORKER%',{type:'module'});const t=performance.now();w.onmessage=(e)=>{post('ALPHA '+side+' '+e.data.type+' '+Math.round(performance.now()-t));if(e.data.type==='ready')setTimeout(()=>{const q=document.createElement('canvas');q.width=c.width;q.height=c.height;const g=q.getContext('2d');g.drawImage(c,0,0);const n=c.width;post('ALPHA '+side+' size '+n+' corner '+[...g.getImageData(2,2,1,1).data]+' centre '+[...g.getImageData(n/2,n/2,1,1).data])},700)};w.onerror=(e)=>post('ALPHA error '+e.message);w.postMessage({type:'start',id:1,canvas:o,key:'k',file:f,side,loopLimit:2},[o]);w.postMessage({type:'toggle',id:1,isPlaying:true})}
const v=document.createElement('video');v.muted=true;v.playsInline=true;v.src='/alpha.webm';v.play().catch(()=>{});setTimeout(()=>{const q=document.createElement('canvas');q.width=q.height=512;const g=q.getContext('2d');g.drawImage(v,0,0);post('ALPHA plain video '+v.videoWidth+' corner '+[...g.getImageData(2,2,1,1).data])},4000)}catch(e){post('ALPHA failed '+e)}},3000);
post('PAGE standalone '+navigator.standalone+' '+matchMedia('(display-mode: standalone)').matches+' '+innerWidth+'x'+innerHeight+' screen '+screen.height+' '+navigator.userAgent);let last='';const r=(q)=>{const e=document.querySelector(q);if(!e)return '-';const b=e.getBoundingClientRect();return Math.round(b.top)+'..'+Math.round(b.bottom)};
const read=()=>{const v=window.visualViewport;const a=document.activeElement;const s=getSelection();let c='';if(s&&s.rangeCount){const b=s.getRangeAt(0).getClientRects()[0];if(b)c=Math.round(b.left)+','+Math.round(b.top)}
return ['vv '+Math.round(v.height)+'+'+Math.round(v.offsetTop)+' p'+Math.round(v.pageTop),'in '+innerHeight,'doc '+document.documentElement.clientHeight,'sy '+Math.round(scrollY),'kb '+getComputedStyle(document.documentElement).getPropertyValue('--ios-keyboard-height'),'shift '+getComputedStyle(document.documentElement).getPropertyValue('--ios-page-shift'),'cls '+document.body?.classList.contains('keyboard-visible'),'act '+(a?.id||a?.className||a?.tagName||'').slice(0,30),'comp '+r('.middle-column-footer .composer-wrapper'),'head '+r('.MiddleHeader'),'bar '+r('[data-keyboard-bar]'),'caret '+c].join(' | ')};
setInterval(()=>{if(!document.body)return;const s=read();if(s!==last){last=s;post(s)}},100);
for(const t of ['focusin','focusout'])document.addEventListener(t,(e)=>post(t+' '+(e.target.id||e.target.className||e.target.tagName)),true);
visualViewport.addEventListener('resize',()=>post('resize '+Math.round(visualViewport.height)));
})()""".replace("%s",json.dumps(state),1).replace("%WORKER%","/"+[f for f in os.listdir("dist") if f.startswith("alphaVideo.worker") and f.endswith(".js")][0])
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory='dist',**k)
    def do_GET(s):
        if s.path=='/field':
            import re
            m=re.search(r'comp (\d+)\.\.(\d+)',last[0]); b=str((int(m[1])+int(m[2]))/2 if m else 0).encode(); s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        if s.path=='/last':
            b=step[0].encode(); s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        if s.path=='/buttons':
            import re
            m=re.search(r'comp (\d+)\.\.(\d+)',last[0]); b=str(int(m[2])-20 if m else 0).encode(); s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        if s.path=='/alpha.webm':
            b=open('alpha.webm','rb').read(); s.send_response(200); s.send_header('Content-Type','video/webm'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        if s.path=='/inject.js':
            b=(INJECT+';'+open('music.js').read()).encode(); s.send_response(200); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        if s.path.split('?')[0] in ('/','/index.html'):
            b=open('dist/index.html').read().replace('<head>','<head><script src="/inject.js"></script>',1).encode()
            s.send_response(200); s.send_header('Content-Type','text/html; charset=utf-8'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        super().do_GET()
    def do_POST(s):
        b=s.rfile.read(int(s.headers.get('Content-Length') or 0))
        if s.path.startswith('/shot/'):
            import subprocess
            k=n[0]; n[0]+=1; subprocess.Popen(['xcrun','simctl','io','booted','screenshot','shots/%02d-%s.png'%(k,s.path[6:])],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).poll(); time.sleep(1)
        else:
            if b.startswith(b'vv '): last[0]=b.decode()
            if b.startswith(b'STEP '): step[0]=b.decode()
            print('## %7.2f %s'%(time.time()-T,b.decode()),flush=True)
        s.send_response(200); s.send_header('Content-Length','0'); s.end_headers()
    def log_message(s,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',8000),H).serve_forever()
