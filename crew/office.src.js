// The 3D office. Built with three.js; the people are from Microsoft Rocketbox (MIT), see people/LICENSES.txt
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

const WHO={marcus:'male_02',adrian:'male_04',elena:'female_01',sofia:'female_02',julian:'male_05',victor:'male_06',grace:'female_03'}
const DESK={elena:[-4.2,-2.4],marcus:[-1.4,-2.4],adrian:[1.4,-2.4],julian:[4.2,-2.4],sofia:[-4.2,.3],victor:[-1.4,.3],grace:[4.2,.3]}
const SEAT=.62, TOP=.74, V=(x,y,z)=>new T.Vector3(x,y,z)
// where people spend their breaks: x, z, the way they face, what they do; "with" is who they talk to
const SPOTS=[{x:.5,z:2.5,a:1.25,with:1},{x:1.45,z:2.75,a:-1.9,with:0},{x:-.75,z:3.35,a:.95,with:3},{x:.1,z:3.85,a:-2.2,with:2},
 {x:-3.55,z:2.72,a:.12,sit:1},{x:-2.65,z:2.72,a:-.2,sit:1},{x:4.75,z:2.35,a:.75,drink:1},{x:4.7,z:3.35,a:.35,drink:1},{x:2.75,z:3.3,a:.1},{x:1.5,z:.6,a:.3},{x:-5.35,z:1.9,a:.7}]
const CHAT=['Coffee break','No setup, no trade','Patience pays','Did you check the calendar?','Quiet market today','Lunch later?','Size down on Fridays','Ready when you are']
const XS=[-5.65,-2.8,0,2.8,5.65],ZS=[-3.72,-1.3,1.45]

export function startOffice({host,bots,state,open,base='people/'}){
 const R=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
 R.shadowMap.enabled=true;R.shadowMap.type=T.PCFShadowMap;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.02
 host.append(R.domElement);R.domElement.setAttribute('role','img');R.domElement.setAttribute('aria-label','Seven crew members in a 3D office')
 const tags=document.createElement('div');tags.className='tags';host.append(tags)
 const S=new T.Scene();S.background=null
 const pm=new T.PMREMGenerator(R);S.environment=pm.fromScene(new RoomEnvironment(),.04).texture;S.environmentIntensity=.3
 S.add(new T.HemisphereLight('#fffaf0','#b59a78',.65))
 const sun=new T.DirectionalLight('#fff1d8',3.1);sun.position.set(5,9,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.02
 Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-7,near:1,far:26});S.add(sun);const fill=new T.DirectionalLight('#ffffff',.75);fill.position.set(-3,3,10);S.add(fill)
 const cam=new T.PerspectiveCamera(30,1,.1,80),home={p:V(0,7.5,11.6),t:V(0,.7,.05)}
 const ctl=new OrbitControls(cam,R.domElement);Object.assign(ctl,{enableDamping:true,minDistance:1.6,maxDistance:26,maxPolarAngle:1.5,minPolarAngle:.35,minAzimuthAngle:-1.1,maxAzimuthAngle:1.1,enablePan:false,enableZoom:false});R.domElement.style.touchAction='pan-y'
 cam.position.copy(home.p);ctl.target.copy(home.t)
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches

 // ---------- room ----------
 const mat=(c,r=.8,o={})=>new T.MeshStandardMaterial({color:c,roughness:r,...o})
 const M={wood:mat('#b98755',.55),dark:mat('#5a4030',.6),wall:mat('#eef0ea',.95),accent:mat('#2f6b60',.9),metal:mat('#30383a',.4,{metalness:.6}),white:mat('#f7f6f1',.6),fabric:mat('#2b4a57',.95),sofa:mat('#c0623f',.95),leaf:mat('#3f7d46',.8,{side:T.DoubleSide}),pot:mat('#d9d3c4',.9),steel:mat('#c9cfce',.25,{metalness:.8}),rug:mat('#d8c39a',1),rug2:mat('#7fa79c',1)}
 const put=(geo,m,x,y,z,p=S)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o}
 const box=(w,h,d,m,x,y,z,p,r=.02)=>put(new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/2.1,h/2.1,d/2.1)),m,x,y,z,p)
 const cyl=(a,b,h,m,x,y,z,p)=>put(new T.CylinderGeometry(a,b,h,24),m,x,y,z,p)
 { // plank floor, painted once on a canvas
  const c=document.createElement('canvas');c.width=c.height=1024;const g=c.getContext('2d');let s=7;const rnd=()=>(s=s*16807%2147483647)/2147483647
  for(let y=0;y<16;y++)for(let x=-1;x<4;x++){const o=(y%2)*128+(y%3)*50,l=66+rnd()*8;g.fillStyle=`hsl(31 ${32+rnd()*6}% ${l}%)`;g.fillRect(x*256+o,y*64,255,63);g.strokeStyle=`hsl(29 30% ${l-6}% / .5)`;for(let k=0;k<4;k++){const yy=y*64+8+rnd()*48;g.beginPath();g.moveTo(x*256+o,yy);g.bezierCurveTo(x*256+o+80,yy+6*rnd(),x*256+o+160,yy-6*rnd(),x*256+o+255,yy);g.stroke()}}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3.2,2.4);t.anisotropy=8
  const f=put(new T.BoxGeometry(12.6,.2,9.2),[M.dark,M.dark,mat('#fff',.6,{map:t}),M.dark,M.dark,M.dark],0,-.1,.1);f.castShadow=false}
 box(12.6,3,.14,M.wall,0,1.5,-4.5);box(.14,3,9.2,M.wall,-6.3,1.5,.1);box(12.5,.12,.03,M.dark,0,.06,-4.41);box(.03,.12,9.1,M.dark,-6.21,.06,.1)
 for(let i=0;i<26;i++)box(.07,2.98,.05,M.wood,-1.06+i*.085,1.5,-4.4)
 { // windows with a painted sky and skyline
  const c=document.createElement('canvas');c.width=512;c.height=320;const g=c.getContext('2d'),a=g.createLinearGradient(0,0,0,320);a.addColorStop(0,'#8fc4e6');a.addColorStop(1,'#f4ead2');g.fillStyle=a;g.fillRect(0,0,512,320);let s=11;const rnd=()=>(s=s*16807%2147483647)/2147483647
  for(const[col,h]of[['#a9c3cc',150],['#7f9fa9',95]])for(let x=0;x<512;){const w=24+rnd()*44,k=h*(.5+rnd()*.8);g.fillStyle=col;g.fillRect(x,320-k,w-3,k);x+=w}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;const sky=new T.MeshBasicMaterial({map:t})
  for(const x of[-4.2,3.2,5.2]){const w=x>0?1.75:2.6;put(new T.PlaneGeometry(w,1.55),sky,x,1.75,-4.41).castShadow=false;for(const y of[.94,2.56])box(w+.14,.07,.1,M.white,x,y,-4.39);for(const k of[-.5,0,.5])box(.06,1.6,.1,M.white,x+k*w,1.75,-4.39)}
  for(const z of[-2.2,1.6]){const p=put(new T.PlaneGeometry(2.4,1.55),sky,-6.21,1.75,z);p.rotation.y=Math.PI/2;p.castShadow=false;for(const y of[.94,2.56])box(.1,.07,2.54,M.white,-6.2,y,z);for(const k of[-.5,0,.5])box(.1,1.6,.06,M.white,-6.2,1.75,z+k*2.4)}}
 { // sign
  const c=document.createElement('canvas');c.width=768;c.height=160;const g=c.getContext('2d');g.fillStyle='#2b2018';g.font='700 104px "Segoe UI",system-ui,sans-serif';g.textAlign='center';g.fillText('Trading Crew',384,118);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;const b=box(1.8,.46,.05,M.white,0,2.2,-4.34);b.castShadow=true;put(new T.PlaneGeometry(1.7,.355),new T.MeshBasicMaterial({map:t,transparent:true}),0,2.2,-4.31).castShadow=false}
 const plant=(x,z,k=1)=>{const g=new T.Group();g.position.set(x,0,z);g.scale.setScalar(k);S.add(g);cyl(.2,.15,.38,M.pot,0,.19,0,g);cyl(.18,.18,.02,M.dark,0,.375,0,g);const sh=new T.Shape();sh.moveTo(0,0);sh.bezierCurveTo(.13,.18,.12,.5,0,.72);sh.bezierCurveTo(-.12,.5,-.13,.18,0,0);const lg=new T.ShapeGeometry(sh,8),p=lg.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,p.getY(i)**2*.55);lg.computeVertexNormals();for(let i=0;i<15;i++){const l=put(lg,M.leaf,0,.36,0,g);l.rotation.set(.12+(i%4)*.2,i*2.4,0,'YXZ');l.scale.setScalar(.75+(i%5)*.16)}}
 plant(-5.8,-3.95,1.15);plant(5.85,-3.95,1.2);plant(-5.75,4.1,1.1);plant(5.8,1.1,.95);plant(2.1,-4.05,.9)
 const rug=(w,d,m,x,z)=>{const r=box(w,.02,d,m,x,.01,z,S,.01);r.castShadow=false}
 rug(3.4,2.2,M.rug2,-3.1,3.05);rug(3,2.1,M.rug,.55,3.2)
 // sofa, low table, coffee bar
 box(2.3,.26,.85,M.sofa,-3.1,.3,2.6,S,.08);box(2.3,.62,.22,M.sofa,-3.1,.5,2.2,S,.09);for(const x of[-4.3,-1.9])box(.2,.5,.9,M.sofa,x,.36,2.6,S,.08);for(const x of[-4.2,-2])for(const z of[2.3,2.95])cyl(.025,.02,.18,M.dark,x,.09,z)
 cyl(.33,.33,.04,M.wood,-3.1,.4,4.12);cyl(.04,.16,.38,M.metal,-3.1,.2,4.12);box(.24,.02,.17,M.accent,-3.05,.43,4.12)
 box(.6,.96,2.2,M.accent,5.75,.48,2.95,S,.03);box(.7,.05,2.3,M.wood,5.73,.985,2.95);box(.38,.4,.42,M.metal,5.8,1.21,2.35,S,.04);box(.1,.05,.3,M.steel,5.6,1.13,2.35);cyl(.03,.03,.1,M.steel,5.58,1.24,2.35)
 for(let i=0;i<5;i++)cyl(.036,.028,.085,M.white,5.6+(i%2)*.1,1.055,2.95+i*.1);cyl(.13,.08,.08,M.pot,5.72,1.05,3.75);for(let i=0;i<4;i++)put(new T.SphereGeometry(.045,14,10),mat(['#c94f3a','#e0a63c'][i%2],.5),5.72+Math.cos(i*1.6)*.055,1.11,3.75+Math.sin(i*1.6)*.055)
 for(const x of[-4.2,-1.4,1.4,4.2]){cyl(.006,.006,.55,M.metal,x,2.95,-2.3).castShadow=false;const l=put(new T.ConeGeometry(.2,.2,28,1,true),mat('#2f6b60',.5,{side:T.DoubleSide}),x,2.6,-2.3);l.castShadow=false;put(new T.SphereGeometry(.06,12,10),new T.MeshBasicMaterial({color:'#fff0c8'}),x,2.53,-2.3).castShadow=false}
 // desks: laptops, not tall screens, so that faces stay in view
 const screens={}
 for(const b of bots){const[x,z]=DESK[b.id],g=new T.Group();g.position.set(x,0,z);S.add(g)
  box(1.5,.045,.72,M.wood,0,TOP-.022,0,g);for(const s of[-1,1]){box(.05,TOP-.04,.62,M.metal,s*.7,(TOP-.04)/2,0,g)}box(1.36,.36,.025,new T.MeshStandardMaterial({color:b.c,roughness:.85}),0,.5,.3,g)
  box(.35,.016,.24,M.steel,0,TOP+.009,-.12,g,.006);const lid=new T.Group();lid.position.set(0,TOP+.015,0);lid.rotation.x=.42;g.add(lid);box(.35,.225,.01,M.steel,0,.113,0,lid,.004)
  const sc=new T.MeshBasicMaterial({color:'#46575c'}),p=put(new T.PlaneGeometry(.325,.2),sc,0,.115,-.0065,lid);p.rotation.y=Math.PI;p.castShadow=false;screens[b.id]=sc
  cyl(.036,.03,.09,new T.MeshStandardMaterial({color:b.c,roughness:.4}),.42,TOP+.045,-.05,g);box(.22,.025,.3,M.white,-.46,TOP+.013,-.05,g,.004);box(.2,.02,.28,M.accent,-.45,TOP+.034,-.04,g,.004).rotation.y=.12
  const c=new T.Group();c.position.set(0,0,-SEAT-.02);g.add(c);box(.5,.08,.48,M.fabric,0,.45,0,c,.035);const bk=box(.46,.52,.06,M.fabric,0,.86,-.27,c,.03);bk.rotation.x=-.1;box(.05,.4,.03,M.metal,0,.62,-.29,c);cyl(.025,.025,.34,M.metal,0,.26,0,c);for(let i=0;i<5;i++){const a=i*Math.PI*.4,q=box(.27,.03,.045,M.metal,Math.sin(a)*.13,.085,Math.cos(a)*.13,c,.01);q.rotation.y=a+Math.PI/2;put(new T.SphereGeometry(.032,10,8),M.metal,Math.sin(a)*.26,.034,Math.cos(a)*.26,c)}}

 // ---------- people ----------
 const TL=new T.TextureLoader(),GL=new GLTFLoader()
 const tx=(u,c)=>{const t=TL.load(base+u);if(c)t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t}
 const clip=(name,c)=>{const time=Float32Array.from({length:c.n},(_,i)=>i*c.dt),out=[];for(const[k,s]of Object.entries(c.t)){const[b,p]=k.split('.'),raw=Uint8Array.from(atob(s),x=>x.charCodeAt(0)),v=Float32Array.from(new Int16Array(raw.buffer),x=>x/(p=='p'?100:32000));if(p=='q')out.push(new T.QuaternionKeyframeTrack(b+'.quaternion',v.length==4?[0]:time,v));else out.push(new T.VectorKeyframeTrack(b+'.position',time,v))}return new T.AnimationClip(name,-1,out)}
 const crew=[],moves={};let cheerAt=-1e9,ready=false
 async function load(){
  await Promise.all(['f','m'].map(async g=>{const m=await(await fetch(`${base}${g}.json`)).json();moves[g]=Object.entries(m).map(([n,c])=>clip(n,c))}))
  await Promise.all(bots.map(async(b,i)=>{const n=WHO[b.id],g=(await GL.loadAsync(`${base}${n}.glb`)).scene,bone={}
   g.traverse(o=>{if(o.isBone)bone[o.name.replace('Bip01_','')]=o;if(o.isMesh){o.frustumCulled=false;o.castShadow=o.receiveShadow=true;const k=o.material.name,see=k=='opacity'||k=='glasses'
     o.material=see?new T.MeshStandardMaterial({map:tx(`${n}_${k=='glasses'?'glasses_':''}opacity.webp`,1),transparent:true,alphaTest:k=='glasses'?.05:.25,side:T.DoubleSide,roughness:.7}):new T.MeshStandardMaterial({map:tx(`${n}_${k}.jpg`,1),normalMap:tx(`${n}_${k}_normal.jpg`),roughness:k=='head'?.6:.88})}})
   const body=new T.Group();body.add(g);g.scale.setScalar(.01);S.add(body)
   const mix=new T.AnimationMixer(g),act={};for(const c of moves[n[0]]){const a=act[c.name]=mix.clipAction(c);a.setLoop(c.name=='walk'?T.LoopRepeat:T.LoopPingPong,Infinity);a.time=Math.random()*c.duration*.6}
   const cup=new T.Mesh(new T.CylinderGeometry(3.7,2.9,9,20),M.white);cup.castShadow=true;cup.visible=false;bone.R_Hand.add(cup);cup.position.set(9,3.2,0)
   const el=document.createElement('button');el.className='tag';el.innerHTML='<b></b><span></span>';el.onclick=()=>open(b.id);el.lastChild.textContent=b.name;tags.append(el)
   const sp=SPOTS[i],p={b,i,body,g,bone,mix,act,cup,el,man:n[0]=='m',cur:null,spot:i,at:'spot',path:[],wait:performance.now()+4000+i*1700,say:'',until:0,talkFlip:0,rot:sp.a,type:0,saved:new Map()}
   body.position.set(sp.x,0,sp.z);body.rotation.y=sp.a;body.traverse(o=>o.userData.p=p);crew.push(p);play(p,rest(p),0)}))
  ready=true;host.classList.add('ready')}
 function play(p,n,f=.35){if(p.cur==n)return;const a=p.act[n];a.reset();if(n!='walk')a.time=Math.random()*a.getClip().duration*.5;a.play();if(p.cur){if(f)p.act[p.cur].crossFadeTo(a,f);else p.act[p.cur].stop()}p.cur=n}
 const rest=p=>{const s=SPOTS[p.spot];if(s.sit)return'sit';if(s.drink)return'drink';if(s.with!=null){const o=crew.find(q=>q!=p&&q.spot==s.with&&q.at=='spot'&&!q.path.length);if(o)return(Math.floor(performance.now()/6500)+s.with)%2?'talk':'listen'}return p.i%2?'look':'idle'}
 // ---------- finding the way: aisles between the desks ----------
 const nodes=[],id=(i,j)=>j*XS.length+i;ZS.forEach(z=>XS.forEach(x=>nodes.push([x,z])))
 const link=nodes.map(()=>[]);ZS.forEach((z,j)=>XS.forEach((x,i)=>{if(i)link[id(i,j)].push(id(i-1,j)),link[id(i-1,j)].push(id(i,j));if(j)link[id(i,j)].push(id(i,j-1)),link[id(i,j-1)].push(id(i,j))}))
 const near=(x,z,j)=>{let b=0,m=1e9;nodes.forEach((n,k)=>{if(j!=null&&(k/XS.length|0)!=j)return;const d=Math.hypot(n[0]-x,n[1]-z);if(d<m)m=d,b=k});return b}
 function route(a,b){const d=nodes.map(()=>1e9),pr=[],Q=new Set(nodes.keys());d[a]=0;while(Q.size){let u=-1;for(const q of Q)if(u<0||d[q]<d[u])u=q;Q.delete(u);if(u==b)break;for(const v of link[u]){const w=d[u]+Math.hypot(nodes[u][0]-nodes[v][0],nodes[u][1]-nodes[v][1]);if(w<d[v])d[v]=w,pr[v]=u}}const o=[];for(let k=b;k!=null;k=pr[k])o.unshift(nodes[k]);return o}
 const seat=p=>{const[x,z]=DESK[p.b.id];return[x,z-SEAT]}
 function leave(p){const x=p.body.position.x,z=p.body.position.z // the first steps away from a chair or sofa
  if(p.at=='desk'){const j=DESK[p.b.id][1]<-1?0:1;return[[[x+.45,z],[x+.45,ZS[j]]],near(x,ZS[j],j)]}
  const s=SPOTS[p.spot];if(s?.sit)return[[[x,3.35],[-1.45,3.35]],id(2,2)];return[[],near(x,z,2)]}
 function go(p,desk,spot){const[first,a]=leave(p);let last,b;if(desk){const[x,z]=seat(p),j=DESK[p.b.id][1]<-1?0:1;b=near(x,ZS[j],j);last=[[x+.45,ZS[j]],[x+.45,z],[x,z]]}else{const s=SPOTS[spot];b=s.sit?id(2,2):near(s.x,s.z,2);last=s.sit?[[-1.45,3.35],[s.x,3.35],[s.x,s.z]]:[[s.x,s.z]]}
  const k=(p.i-3)*.05;p.path=[...first,...route(a,b).map(q=>[q[0]+k,q[1]+k]),...last];p.at=desk?'desk':'spot';if(!desk)p.spot=spot;else p.spot=-1
  if(still){const e=p.path.at(-1);p.body.position.set(e[0],0,e[1]);p.path=[]}}
 const turn=(p,a,k)=>{let d=(a-p.rot)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;p.rot+=d*Math.min(1,k);p.body.rotation.y=p.rot}
 // quick jobs are over before anyone could sit down, so each person still walks over and finishes what the log says they did
 const seen=new Map();let first=true
 function news(){const st=state();if(!st)return;for(const j of st.jobs){const last=j.log.at(-1),key=j.log.length+(last?last.t+last.text:'');if(seen.get(j.id)?.key==key)continue;const from=seen.get(j.id)?.n??0;if(!first)for(const l of j.log.slice(j.log.length<from?-1:from)){const m=/^(\w+): (.*)/s.exec(l.text),p=m&&crew.find(p=>p.b.name==m[1]);if(p)p.task={text:m[2].split('. ')[0].slice(0,60)}}seen.set(j.id,{key,n:j.log.length})}first=false}
 const job=p=>state()?.busy[p.b.id]||p.task
 function think(p,dt,now){const w=job(p)
  if(p.task&&p.at=='desk'&&!p.path.length){p.task.end??=now+4200;if(now>p.task.end)p.task=null}
  if(w){p.say=w.text;p.until=now+400;p.hold=now+1200;if(p.at!='desk')go(p,true)}
  else if(p.at=='desk'&&!p.path.length&&now>(p.hold||0)){const f=free();if(f>=0){p.say='Done';p.until=now+2600;go(p,false,f);p.wait=now+14000}}
  else if(now-cheerAt<4200){if(p.b.id=='grace'){p.say='Good trade. Well done!';p.until=now+200}}
  else if(!still&&p.at=='spot'&&!p.path.length&&now>p.wait){p.wait=now+9000+Math.random()*14000;if(Math.random()<.5&&crew.filter(q=>now<q.until).length<2){p.say=CHAT[Math.random()*CHAT.length|0];p.until=now+3200}else{const f=free();if(f>=0)go(p,false,f)}}
  if(p.path.length){const o=p.body.position,[x,z]=p.path[0],dx=x-o.x,dz=z-o.z,l=Math.hypot(dx,dz),v=p.at=='desk'?1.75:1.15,s=v*dt;play(p,'walk',.25);p.act.walk.timeScale=v/1.3
   if(l<=s){o.x=x;o.z=z;p.path.shift()}else{o.x+=dx/l*s;o.z+=dz/l*s;if(l>.05)turn(p,Math.atan2(dx,dz),dt*9)}}
  else if(p.at=='desk'){turn(p,0,dt*7);play(p,'sit',.5)}
  else{turn(p,SPOTS[p.spot].a,dt*5);if(now-cheerAt<3500&&!SPOTS[p.spot].sit&&!SPOTS[p.spot].drink)play(p,'clap');else play(p,rest(p),.5)}
  p.cup.visible=p.cur=='drink'}
 const free=()=>{const f=SPOTS.map((_,i)=>i).filter(i=>!crew.some(p=>p.spot==i));return f.length?f[Math.random()*f.length|0]:-1}
 // ---------- typing: bend the arms so that the hands reach the keyboard ----------
 const a=V(),b=V(),c=V(),q=new T.Quaternion(),q2=new T.Quaternion()
 const F=V(),U=V(),X=V(),m1=new T.Matrix4(),m3=new T.Matrix4()
 const basis=(m,f,t)=>{F.copy(f).normalize();X.crossVectors(F,t).normalize();U.crossVectors(X,F);return m.makeBasis(F,U,X)}
 function flat(p,s,k){ // fingers forward, palm down
  const h=p.bone[s+'_Hand'],w=n=>p.bone[s+'_'+n].getWorldPosition(V(0,0,0)),o=w('Hand'),f=w('Finger2').sub(o),t=w('Finger1').sub(w('Finger4')),g=s=='L'?-1:1
  basis(m1,f,t);basis(m3,V(g*.22,-.12,1),V(g,0,-g*g*.22));m3.multiply(m1.transpose());q.setFromRotationMatrix(m3);if(k<1)q.slerp(q2.identity(),1-k);h.getWorldQuaternion(q2);q.multiply(q2);h.parent.getWorldQuaternion(q2).invert();h.quaternion.copy(q2.multiply(q));h.updateMatrixWorld(true)}
 function reach(p,s,target,k){const J=[p.bone[s+'_Forearm'],p.bone[s+'_UpperArm']],h=p.bone[s+'_Hand'],keep=h.getWorldQuaternion(new T.Quaternion())
  for(let n=0;n<7;n++)for(const j of J){j.getWorldPosition(a);h.getWorldPosition(b).sub(a).normalize();c.copy(target).sub(a).normalize();q.setFromUnitVectors(b,c);if(k<1)q.slerp(q2.identity(),1-k);j.getWorldQuaternion(q2);q.multiply(q2);j.parent.getWorldQuaternion(q2).invert();j.quaternion.copy(q2.multiply(q));j.updateMatrixWorld(true)}
  h.parent.getWorldQuaternion(q2).invert();h.quaternion.copy(q2.multiply(keep));h.updateMatrixWorld(true)}
 function hands(p,now,dt){const on=p.at=='desk'&&!p.path.length&&p.cur=='sit';p.type=on?Math.min(1,p.type+dt*1.8):0;if(!p.type)return
  p.body.updateMatrixWorld(true);const o=p.body.position,t=now/1000,busy=job(p)
  for(const[s,x]of[['L',.085],['R',-.085]]){const m=busy?Math.sin(t*9+x*30+p.i)*.006+Math.sin(t*15+x*70)*.004:0;reach(p,s,V(o.x+x+(busy?Math.sin(t*1.7+x*9)*.022:0),TOP+.075+m,o.z+SEAT-.27),p.type);flat(p,s,p.type)
   if(busy)for(let f=1;f<5;f++){const n=p.bone[s+'_Finger'+f];n&&n.rotateZ(Math.sin(t*(11+f*1.7)+f*2+x*20)*.16)}}}
 // ---------- faces: blinking, and lips that move while talking ----------
 // the mixer skips bones that did not change, so undo our own bends before it runs
 const mark=p=>{for(const k of TOUCH(p))p.saved.set(k,k.quaternion.clone())},undo=p=>{for(const[k,v]of p.saved)k.quaternion.copy(v)}
 const TOUCH=p=>p.touch??=Object.entries(p.bone).filter(([n])=>/Forearm|UpperArm|Hand|Finger[1-4]$|MJaw/.test(n)).map(e=>e[1])
 function face(p,now){const t=now/1000+p.i*1.37,z=t%(3.4+p.i*.31),k=z<.16?Math.sin(z/.16*Math.PI):0
  for(const s of['L','R']){const e=p.bone[s+'EyeBlinkTop'];if(e){e.userData.x??=e.position.x;e.position.x=e.userData.x-BLINK*k}}
  const talk=p.cur=='talk'||(now<p.until&&!p.path.length&&!job(p));if(talk&&p.bone.MJaw)p.bone.MJaw.rotateZ(JAW*Math.max(0,Math.sin(t*11)*.6+Math.sin(t*7.3)*.5))}
 let BLINK=1.05,JAW=.07
 // ---------- looking around ----------
 const ray=new T.Raycaster(),m2=new T.Vector2();let down=null,focus=null,fly=null
 const flyTo=(p,t)=>{fly={p,t,a:cam.position.clone(),b:ctl.target.clone(),k:0}}
 const closeUp=p=>{const o=p.body.position,y=p.cur.startsWith('sit')?1.12:1.5,r=p.rot;const d=V(Math.sin(r)*.6+cam.position.x/14*.3,0,Math.cos(r)*.6+.7).normalize().multiplyScalar(2.6);flyTo(V(o.x+d.x,y+.35,o.z+d.z),V(o.x,y-.12,o.z))}
 const back=document.createElement('button');back.className='whole';back.textContent='Whole office';back.hidden=true;host.append(back);back.onclick=()=>{focus=null;back.hidden=true;fit(true)}
 R.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY])
 R.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const r=R.domElement.getBoundingClientRect();m2.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);let best=null,bd=1e9;for(const p of crew){const h=p.bone.Spine2.getWorldPosition(V(0,0,0)).project(cam),d=Math.hypot((h.x-m2.x)*r.width/r.height,h.y-m2.y);if(d<bd)bd=d,best=p}if(best&&bd<.16){focus=best;back.hidden=false;closeUp(best)}})
 ctl.addEventListener('start',()=>{fly=null})
 let W=0,H=0,dist=1;function fit(move){const s=Math.max(1,1.74/(W/H));const t=home.t,p=home.p.clone().sub(t).multiplyScalar(s).add(t);if(move)flyTo(p,t.clone());else if(!focus){cam.position.copy(p);ctl.target.copy(t)}}
 // ---------- drawing ----------
 const head=V();let drawn=0,prev=performance.now(),slow=0,ratio=Math.min(devicePixelRatio||1,1.5),nTalk=0
 function frame(now){requestAnimationFrame(frame);
  // 30 pictures a second at rest, 20 while a video is being worked on, so that the video work gets the computer
  const work=Object.keys(state()?.busy||{}).length>0;if(now-prev<1000/(work?20:30)-6)return
  drawn++;const real=now-prev,dt=Math.min(.06,real/1000);prev=now;const w=host.clientWidth,h=host.clientHeight;if(!w||!h||document.hidden)return
  if(w!=W||h!=H){W=w;H=h;R.setPixelRatio(ratio);R.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();fit()}
  // a weak graphics chip gets a simpler picture instead of a slow one
  if(ready&&!work&&real<1000&&location.hash!='#full'){slow=slow*.97+real*.03;if(slow>45&&(ratio>1||R.shadowMap.enabled)){if(ratio>1){ratio=1;W=0}else{R.shadowMap.enabled=false;S.traverse(o=>{if(o.material)[].concat(o.material).forEach(m=>m.needsUpdate=true)})}slow=0}}
  if(ready)news();for(const p of crew){if(ready)think(p,dt,now);undo(p);p.mix.update(still?0:dt);mark(p);hands(p,now,dt);if(!still)face(p,now)}
  for(const s of bots)screens[s.id].color.set(crew.find(p=>p.b.id==s.id&&job(p)&&p.at=='desk'&&!p.path.length)?'#d8f3ff':'#46575c')
  if(fly){fly.k=Math.min(1,fly.k+(still?1:dt/1.1));const e=fly.k*fly.k*(3-2*fly.k);cam.position.lerpVectors(fly.a,fly.p,e);ctl.target.lerpVectors(fly.b,fly.t,e);if(fly.k==1)fly=null}
  else if(focus){const o=focus.body.position;head.set(o.x,ctl.target.y,o.z).sub(ctl.target).multiplyScalar(Math.min(1,dt*3));ctl.target.add(head);cam.position.add(head)}
  ctl.update();R.render(S,cam)
  for(const p of crew){p.bone.Head.getWorldPosition(head);head.y+=.3;head.project(cam);const on=head.z<1&&Math.abs(head.x)<1.02&&Math.abs(head.y)<1.1,s=now<p.until&&p.say,b0=p.el.firstChild;p.el.hidden=!on;if(!on)continue
   if(b0.textContent!=(s||''))b0.textContent=s||'';p.el.classList.toggle('busy',!!job(p));const hw=p.el.offsetWidth/2,x=Math.max(hw+4,Math.min(W-hw-4,(head.x+1)/2*W));p.el.style.transform=`translate(${x.toFixed(1)}px,${((1-head.y)/2*H).toFixed(1)}px) translate(-50%,-100%)`;p.el.style.zIndex=s?2:1}}
 load().catch(e=>{console.error(e);host.classList.add('failed')});requestAnimationFrame(frame)
 return{look:id=>{const p=crew.find(p=>p.b.id==id);if(p){focus=p;back.hidden=false;closeUp(p)}},cheer:()=>{cheerAt=performance.now()},frames:()=>drawn,debug:{crew,cam,ctl,go,play,S,SPOTS,set:(b,j)=>{BLINK=b;JAW=j}}}}
window.startOffice=startOffice
