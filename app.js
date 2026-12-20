import {direction,trace,twinDirection,vertices,parts,inside} from './geometry.js?v=0.3.1';
const $=id=>document.getElementById(id),canvas=$('canvas'),surface=$('interaction');
let ctx=canvas.getContext('2d');
let state={w:600,h:1000,arena:{x:30,y:150,w:540,h:600},blocks:[],enemies:[],origins:[null,null],angle:45,reflections:6,twin:false,source:0,band:true,dark:true,reverse:true,walls:true,fingerOffset:true,lineColor:'#111111',image:null};
let image=null,tool='origin',kind='block',operation='edit',originIndex=0,selected=-1,gesture=null,history=[],fit={scale:1,x:0,y:0},editing=true,viewMode='board';
const copy=x=>JSON.parse(JSON.stringify(x));
const WALL_PRESET_KEY='monst-guide-wall-preset-v1';
function wallPresetFor(w,h){
 try{const p=JSON.parse(localStorage.getItem(WALL_PRESET_KEY)||'null'),r=p?.arena;
  if(p?.version!==1||typeof p.aspect!=='number'||!Number.isFinite(p.aspect)||Math.abs((w/h)/p.aspect-1)>.05||!r||!['x','y','w','h'].every(k=>typeof r[k]==='number'&&Number.isFinite(r[k]))||r.x<0||r.y<0||r.w<=0||r.h<=0||r.x+r.w>1.000001||r.y+r.h>1.000001)return null;
  return {x:r.x*w,y:r.y*h,w:r.w*w,h:r.h*h};
 }catch{return null;}
}
function saveWallPreset(){const r=state.arena;try{localStorage.setItem(WALL_PRESET_KEY,JSON.stringify({version:1,aspect:state.w/state.h,arena:{x:r.x/state.w,y:r.y/state.h,w:r.w/state.w,h:r.h/state.h}}));return true;}catch{return false;}}
function cameraRect(){
 if(!image||viewMode==='all')return {x:0,y:0,w:state.w,h:state.h};
 const a=state.arena,base=Math.max(.001,Math.min(canvas.clientWidth/a.w,canvas.clientHeight/a.h)),pad=(tool==='wall'?18:4)/base,x=Math.max(0,a.x-pad),y=Math.max(0,a.y-pad);
 return {x,y,w:Math.min(state.w,a.x+a.w+pad)-x,h:Math.min(state.h,a.y+a.h+pad)-y};
}
function say(s){$('status').textContent=s;}
function push(){history.push(copy(state));if(history.length>40)history.shift();$('undo').disabled=false;}
function switchTool(next){cancel();tool=next;selected=-1;refresh();draw();}
function refresh(){
 for(const b of $('tabs').children)b.classList.toggle('active',b.dataset.tool===tool);
 for(const t of ['origin','angle','obstacles','wall'])$(t+'Controls').hidden=tool!==t;
 for(const b of $('originPicker').children){b.classList.toggle('active',+b.dataset.origin===originIndex);b.hidden=+b.dataset.origin===1&&!state.twin;}
 for(const b of $('kinds').children)b.classList.toggle('active',b.dataset.kind===kind);
 for(const b of $('operations').children)b.classList.toggle('active',b.dataset.operation===operation);
 $('sourceRow').hidden=!state.twin;$('twin').textContent='分身 '+(state.twin?'ON':'OFF');$('twin').classList.toggle('on',state.twin);
 if(document.activeElement!==$('angleNumber'))$('angleNumber').value=state.angle.toFixed(2);
 const origin=state.origins[originIndex];
 for(const [id,axis] of [['originX','x'],['originY','y']])if(document.activeElement!==$(id))$(id).value=origin?Math.round(origin[axis]):'';
 $('fingerOffset').textContent='指補正 '+(state.fingerOffset?'ON':'OFF');$('fingerOffset').classList.toggle('on',!!state.fingerOffset);
 $('originHelp').textContent=state.fingerOffset?'タッチは指より球1個分上を発射点に':'タップ・ドラッグで発射点を配置';
 $('stageHint').textContent=!image?'● 画像を選んでスタート':!editing?'● 全体表示 · 編集で調整を再開':tool==='origin'?'● '+(state.fingerOffset?'タッチは指より球1個分上に配置':'発射点をタップ・ドラッグで配置'):tool==='angle'?'● タップした方向へ発射':tool==='wall'?'● 四隅で壁の範囲を調整':'● '+(kind==='block'?'ブロック':'敵')+(operation==='delete'?'をタップして削除':'を配置・移動・四隅で調整');
 $('fitView').textContent=!editing?'編集に戻る':viewMode==='board'?'画像全体':'盤面のみ';
 $('angle').value=Math.round(state.angle*100);$('angleValue').textContent=state.angle.toFixed(2)+'°';$('reflections').value=state.reflections;
 for(const [id,key,on,off] of [['band','band','幅 ON','幅 OFF'],['reverse','reverse','逆線 ON','逆線 OFF'],['walls','walls','壁線 ON','壁線 OFF']]){$(id).textContent=state[key]?on:off;$(id).classList.toggle('on',state[key]&&id!=='color');}
 $('color').value=state.lineColor||(state.dark?'#111111':'#ffffff');
 $('source').replaceChildren();for(let n=0;n<=state.reflections;n++){const o=document.createElement('option');o.value=n;o.textContent=n===0?'①の発射〜1反射':`①の${n}〜${n+1}反射`;$('source').append(o);}$('source').value=state.source;
 $('undo').disabled=!history.length;$('empty').hidden=!!image||!!state.image;surface.hidden=!image;
 document.body.classList.toggle('readonly',!editing);$('editToggle').hidden=editing;
}
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const point=(x,y)=>({x,y});
const boxOf=e=>kind==='block'?{...e}:{x:e.x-e.r,y:e.y-e.r,w:e.r*2,h:e.r*2};
const items=()=>kind==='block'?state.blocks:state.enemies;
const normalizedRect=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)});
function constrained(p){const a=state.arena;return point(clamp(p.x,a.x,a.x+a.w),clamp(p.y,a.y,a.y+a.h));}
function enemyRect(anchor,p){p=constrained(p);let sx=p.x>=anchor.x?1:-1,sy=p.y>=anchor.y?1:-1,a=state.arena;let s=Math.min(Math.max(Math.abs(p.x-anchor.x),Math.abs(p.y-anchor.y)),sx>0?a.x+a.w-anchor.x:anchor.x-a.x,sy>0?a.y+a.h-anchor.y:anchor.y-a.y);return normalizedRect(anchor,point(anchor.x+sx*s,anchor.y+sy*s));}
const corners=r=>[point(r.x,r.y),point(r.x+r.w,r.y),point(r.x,r.y+r.h),point(r.x+r.w,r.y+r.h)];
function hitHandle(p,r){let nearest=-1,limit=18/fit.scale;corners(r).forEach((c,i)=>{let d=Math.hypot(p.x-c.x,p.y-c.y);if(d<limit){limit=d;nearest=i;}});return nearest;}
function getPoint(e){const b=canvas.getBoundingClientRect();return point((e.clientX-b.left-fit.x)/fit.scale,(e.clientY-b.top-fit.y)/fit.scale);}
function cancel(){if(gesture){gesture=null;draw();}}
function previewState(){if(!gesture?.preview)return state;let s={...state};if(tool==='wall')s.arena=gesture.preview;else if(tool==='obstacles'){let list=[...items()],r=gesture.preview,obj=kind==='block'?r:{x:r.x+r.w/2,y:r.y+r.h/2,r:r.w/2};if(gesture.index<0)list.push(obj);else list[gesture.index]=obj;s[kind==='block'?'blocks':'enemies']=list;}return s;}
function start(e){
 if(!editing||(!image&&!state.image)||gesture)return;e.preventDefault();let p=getPoint(e);if(p.x<0||p.y<0||p.x>state.w||p.y>state.h)return;
 surface.setPointerCapture(e.pointerId);gesture={id:e.pointerId,start:p,last:p,initial:copy(state),pointerType:e.pointerType,changed:false};
 if(tool==='origin'||tool==='angle'){push();gesture.undoAdded=true;updateAim(p);return;}
 if(tool==='wall'){gesture.index=0;gesture.rect={...state.arena};gesture.corner=hitHandle(p,state.arena);if(gesture.corner<0){gesture.index=-1;gesture.start=point(clamp(p.x,0,state.w),clamp(p.y,0,state.h));}return;}
 let list=items();gesture.corner=selected>=0&&operation==='edit'?hitHandle(p,boxOf(list[selected])):-1;
 if(gesture.corner>=0){gesture.index=selected;gesture.rect=boxOf(list[selected]);return;}
 selected=-1;for(let i=list.length-1;i>=0;i--){let contains=kind==='block'?inside(p,list[i]):parts(list[i]).some(r=>inside(p,r));if(contains){selected=i;break;}}
 gesture.index=selected;if(selected>=0)gesture.rect=boxOf(list[selected]);else if(!inside(p,state.arena)||operation==='delete'){gesture=null;return;}else if(list.length>=(kind==='block'?256:64)){say('配置数の上限です');gesture=null;return;}draw();
}
function updateAim(p){if(tool==='origin'){state.origins[originIndex]=constrained({x:p.x,y:p.y-(state.fingerOffset&&gesture?.pointerType==='touch'?state.w*105/1206:0)});}else if(state.origins[0]){const o=state.origins[0];if(Math.hypot(p.x-o.x,p.y-o.y)>1)state.angle=(Math.atan2(o.y-p.y,p.x-o.x)*180/Math.PI+360)%360;}else say('先に①の発射点を配置してください');refresh();draw();}
function move(e){
 if(!gesture||gesture.id!==e.pointerId)return;e.preventDefault();let p=getPoint(e);gesture.last=p;
 if(tool==='origin'||tool==='angle'){updateAim(p);return;}if(tool==='obstacles'&&operation==='delete')return;
 let g=gesture;if(Math.hypot(p.x-g.start.x,p.y-g.start.y)<1/fit.scale)return;
 let rect;
 if(g.index<0){p=tool==='wall'?point(clamp(p.x,0,state.w),clamp(p.y,0,state.h)):constrained(p);rect=kind==='enemy'&&tool!=='wall'?enemyRect(g.start,p):normalizedRect(g.start,p);}
 else if(g.corner>=0){const cs=corners(g.rect),opposite=cs[3-g.corner],grab=cs[g.corner];let q=point(grab.x+p.x-g.start.x,grab.y+p.y-g.start.y);q=tool==='wall'?point(clamp(q.x,0,state.w),clamp(q.y,0,state.h)):constrained(q);rect=kind==='enemy'&&tool!=='wall'?enemyRect(opposite,q):normalizedRect(opposite,q);}
 else{const a=state.arena,r=g.rect;rect={...r,x:clamp(r.x+p.x-g.start.x,a.x,a.x+a.w-r.w),y:clamp(r.y+p.y-g.start.y,a.y,a.y+a.h-r.h)};}
 g.preview=rect;draw();
}
function end(e){
 if(!gesture||gesture.id!==e.pointerId)return;let g=gesture;
 // Commit the last pointermove. Finger release coordinates never change the guide.
 if(tool==='obstacles'&&operation==='delete'&&g.index>=0&&Math.hypot(g.last.x-g.start.x,g.last.y-g.start.y)<10/fit.scale){push();items().splice(g.index,1);selected=-1;say('選んだ判定を削除しました');}
 else if(g.preview&&g.preview.w>=8&&g.preview.h>=8){push();if(tool==='wall')state.arena=g.preview;else{const r=g.preview,obj=kind==='block'?r:{x:r.x+r.w/2,y:r.y+r.h/2,r:r.w/2};if(g.index<0){items().push(obj);selected=items().length-1;}else items()[g.index]=obj;}say('配置を更新しました');}
 gesture=null;refresh();draw();
}
// Safari may recognize text inside a canvas despite CSS user-select rules.
// A separate interaction surface owns touches; the image canvas never receives them.
const textEntry=node=>node instanceof Element&&!!node.closest('input,textarea,[contenteditable="true"]');
let boardSelectionBlocked=false;
document.addEventListener('focusin',e=>{if(textEntry(e.target))boardSelectionBlocked=false;},true);
surface.addEventListener('pointerdown',()=>{boardSelectionBlocked=true;window.getSelection()?.removeAllRanges();},{capture:true});
const inBoard=node=>node instanceof Element&&!!node.closest('.board');
for(const name of ['contextmenu','selectstart','dragstart'])document.addEventListener(name,e=>{
 if(!textEntry(e.target)&&(name==='selectstart'||inBoard(e.target)))e.preventDefault();
},true);
for(const name of ['touchstart','touchmove','touchend'])document.addEventListener(name,e=>{
 if(inBoard(e.target)&&!textEntry(e.target)&&!e.target.closest('#empty')){boardSelectionBlocked=true;if(e.cancelable)e.preventDefault();}
},{capture:true,passive:false});
document.addEventListener('selectionchange',()=>{
 if(boardSelectionBlocked||!textEntry(document.activeElement)){const selection=window.getSelection();if(selection?.rangeCount)selection.removeAllRanges();}
});
surface.addEventListener('contextmenu',e=>e.preventDefault());surface.addEventListener('selectstart',e=>e.preventDefault());surface.addEventListener('dragstart',e=>e.preventDefault());
 surface.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
 surface.addEventListener('pointerdown',start);surface.addEventListener('pointermove',move);surface.addEventListener('pointerup',end);surface.addEventListener('pointercancel',e=>{if(gesture?.id===e.pointerId){if(gesture.undoAdded){state=gesture.initial;history.pop();}gesture=null;refresh();draw();}});surface.addEventListener('lostpointercapture',()=>{if(gesture){if(gesture.undoAdded){state=gesture.initial;history.pop();}gesture=null;refresh();draw();}});
function path(points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));}
function handles(r,color='#fff'){ctx.strokeStyle=color;ctx.lineWidth=1/fit.scale;ctx.setLineDash([3/fit.scale,3/fit.scale]);ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.setLineDash([]);for(const p of corners(r)){ctx.fillStyle=color;ctx.fillRect(p.x-5/fit.scale,p.y-5/fit.scale,10/fit.scale,10/fit.scale);}}
function draw(options={}){
 const exporting=options?.export===true,target=exporting?options.target:canvas;
 const b=exporting?{width:state.w,height:state.h}:canvas.getBoundingClientRect();if(!b.width||!b.height)return;
 const previousContext=ctx,previousFit={...fit};ctx=target.getContext('2d');
 try{
 const dpr=exporting?1:Math.min(3,window.devicePixelRatio||1);
 if(target.width!==Math.round(b.width*dpr)||target.height!==Math.round(b.height*dpr)){target.width=Math.round(b.width*dpr);target.height=Math.round(b.height*dpr);}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,b.width,b.height);
 if(exporting){fit={scale:previousFit.scale,x:0,y:0};}
 else{const view=cameraRect();fit.scale=Math.min(b.width/view.w,b.height/view.h);fit.x=(b.width-view.w*fit.scale)/2-view.x*fit.scale;fit.y=(b.height-view.h*fit.scale)/2-view.y*fit.scale;}
 ctx.translate(fit.x,fit.y);ctx.scale(exporting?1:fit.scale,exporting?1:fit.scale);ctx.save();ctx.beginPath();ctx.rect(0,0,state.w,state.h);ctx.clip();
 if(image){ctx.save();if(!exporting&&viewMode==='board'){const crop=cameraRect();ctx.beginPath();ctx.rect(crop.x,crop.y,crop.w,crop.h);ctx.clip();}ctx.drawImage(image,0,0,state.w,state.h);ctx.restore();}else{ctx.fillStyle='#111e2b';ctx.fillRect(0,0,state.w,state.h);}const s=exporting?state:previewState(),a=s.arena;
 const radius=s.w*105.1/1206/2,primary=s.origins[0]?trace(s.origins[0],direction(s.angle),a,s.blocks,s.enemies,radius,s.reflections):[];
 const td=twinDirection(primary,s.angle,s.source),secondary=s.twin&&s.origins[1]&&td?trace(s.origins[1],td,a,s.blocks,s.enemies,radius,s.reflections):[];
 if(!exporting){
 if(s.walls&&(editing||primary.length||secondary.length)){ctx.strokeStyle='#081015';ctx.lineWidth=3/fit.scale;ctx.strokeRect(a.x,a.y,a.w,a.h);ctx.strokeStyle='#80ead6';ctx.lineWidth=1/fit.scale;ctx.setLineDash([4/fit.scale,4/fit.scale]);ctx.strokeRect(a.x,a.y,a.w,a.h);ctx.setLineDash([]);}
 for(const r of s.blocks){ctx.fillStyle='#ffd84b30';ctx.fillRect(r.x,r.y,r.w,r.h);ctx.strokeStyle='#ffd84b';ctx.lineWidth=1/fit.scale;ctx.strokeRect(r.x,r.y,r.w,r.h);}
 // Fill all enemy silhouettes as one nonzero path. Stored shapes remain independent.
 ctx.beginPath();for(const e of s.enemies){vertices(e).forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();}ctx.fillStyle='#ff9f382b';ctx.fill();ctx.strokeStyle='#ffae50';ctx.lineWidth=1.5/fit.scale;ctx.stroke();
 }
 const occupied=[];
 function guide(points,clone=false){if(points.length<2)return;const color=clone?'#ffac52':s.lineColor||(s.dark?'#111111':'#ffffff');
  if(!clone&&s.reverse){const d=direction(s.angle),back=trace(s.origins[0],{x:-d.x,y:-d.y},a,[],[],0,0);if(back.length===2){path(back);ctx.strokeStyle=s.dark?'#ffffff70':'#00000070';ctx.lineWidth=3/fit.scale;ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=1/fit.scale;ctx.stroke();}}
  if(s.band){path(points);ctx.lineWidth=radius*2;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=clone?'#ffac522c':(!s.lineColor||['#111111','#ffffff'].includes(s.lineColor)?'#85e0ef30':s.lineColor+'30');ctx.stroke();}
  if(!exporting&&!clone&&s.twin&&points[s.source+1]){path([points[s.source],points[s.source+1]]);ctx.strokeStyle='#ffac52b0';ctx.lineWidth=4/fit.scale;ctx.stroke();}
  path(points);ctx.strokeStyle=s.dark?'#ffffff90':'#00000090';ctx.lineWidth=3/fit.scale;ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=1.2/fit.scale;ctx.stroke();
  if(!exporting)for(let i=1;i<points.length-1;i++){let p=points[i];ctx.fillStyle='#ffed97';ctx.beginPath();ctx.arc(p.x,p.y,3/fit.scale,0,2*Math.PI);ctx.fill();let label=(s.twin?(clone?'②-':'①-'):'')+i;ctx.font=`${11/fit.scale}px sans-serif`;let w=ctx.measureText(label).width+8/fit.scale,h=17/fit.scale,x=clamp(p.x+5/fit.scale,0,s.w-w),y=clamp(p.y-20/fit.scale,0,s.h-h);for(let k=0;k<8&&occupied.some(r=>x<r.x+r.w&&x+w>r.x&&y<r.y+r.h&&y+h>r.y);k++)y=clamp(y+h+2/fit.scale,0,s.h-h);occupied.push({x,y,w,h});ctx.fillStyle='#101923e6';ctx.fillRect(x,y,w,h);ctx.fillStyle='#fff';ctx.fillText(label,x+4/fit.scale,y+12/fit.scale);}
 }
 guide(primary);guide(secondary,true);
 if(!exporting)s.origins.forEach((o,i)=>{if(!o||i===1&&!s.twin)return;ctx.strokeStyle=i?'#ffac52':'#56e2cb';ctx.lineWidth=1/fit.scale;ctx.beginPath();ctx.arc(o.x,o.y,s.w*179.4/1206/2,0,2*Math.PI);ctx.stroke();ctx.beginPath();ctx.arc(o.x,o.y,5/fit.scale,0,2*Math.PI);ctx.fillStyle='#101923';ctx.fill();ctx.stroke();if(s.twin){ctx.font=`bold ${16/fit.scale}px sans-serif`;ctx.fillStyle=i?'#ffac52':'#56e2cb';ctx.fillText(i?'②':'①',clamp(o.x-8/fit.scale,0,s.w-18/fit.scale),clamp(a.y+a.h+22/fit.scale,18/fit.scale,s.h-4/fit.scale));}});
 if(!exporting&&editing&&tool==='wall')handles(a,'#56e2cb');if(!exporting&&editing&&tool==='obstacles'&&operation==='edit'&&selected>=0){const list=kind==='block'?s.blocks:s.enemies;if(list[selected])handles(boxOf(list[selected]));}
 ctx.restore();if(!exporting)$('readout').textContent=!s.origins[0]?'発射点を配置してください':!primary.length?'発射点が判定と重なっているか、壁の外です':`発射 (${Math.round(s.origins[0].x)}, ${Math.round(s.origins[0].y)}) · ${s.angle.toFixed(2)}° · ${s.reflections}反射`+(s.twin&&!secondary.length?' · ②の発射点・反射区間を確認':'');
 }finally{ctx=previousContext;if(exporting)fit=previousFit;}
}
for(let n=1;n<=20;n++){let o=document.createElement('option');o.value=n;o.textContent=n+'反射';$('reflections').append(o);}
$('tabs').onclick=e=>{if(e.target.dataset.tool)switchTool(e.target.dataset.tool);};$('originPicker').onclick=e=>{if(e.target.dataset.origin!==undefined){originIndex=+e.target.dataset.origin;cancel();refresh();}};
$('kinds').onclick=e=>{if(e.target.dataset.kind){cancel();kind=e.target.dataset.kind;selected=-1;refresh();draw();}};$('operations').onclick=e=>{if(e.target.dataset.operation){cancel();operation=e.target.dataset.operation;selected=-1;refresh();draw();}};
$('twin').onclick=()=>{cancel();push();state.twin=!state.twin;if(!state.twin)originIndex=0;refresh();draw();};$('source').onchange=e=>{push();state.source=+e.target.value;draw();};
$('fingerOffset').onclick=()=>{push();state.fingerOffset=!state.fingerOffset;refresh();draw();};
 for(const [id,axis] of [['originX','x'],['originY','y']])$(id).onchange=e=>{
  const v=Number(e.target.value),max=axis==='x'?state.w:state.h;
  if(e.target.value.trim()===''||!Number.isFinite(v)||v<0||v>max){say('座標は画像の範囲内で入力してください');e.target.value=state.origins[originIndex]?.[axis]??'';return;}
  cancel();push();const o=state.origins[originIndex]||{x:state.arena.x+state.arena.w/2,y:state.arena.y+state.arena.h/2};state.origins[originIndex]={...o,[axis]:v};refresh();draw();
 };
 $('angleNumber').onchange=e=>{const v=Number(e.target.value);if(e.target.value.trim()===''||!Number.isFinite(v)){say('角度を数値で入力してください');e.target.value=state.angle.toFixed(2);return;}cancel();push();state.angle=(v%360+360)%360;e.target.value=state.angle.toFixed(2);refresh();draw();};
 let sliderStart=null;$('angle').onpointerdown=()=>{sliderStart=state.angle;push();};$('angle').oninput=e=>{if(sliderStart===null){push();sliderStart=state.angle;}state.angle=+e.target.value/100;refresh();draw();};$('angle').onchange=()=>{sliderStart=null;};
document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{push();state.angle=(state.angle+(+b.dataset.step/100)+360)%360;refresh();draw();});
$('reflections').onchange=e=>{push();state.reflections=+e.target.value;state.source=Math.min(state.source,state.reflections);refresh();draw();};
for(const [id,key] of [['band','band'],['reverse','reverse'],['walls','walls']])$(id).onclick=()=>{push();state[key]=!state[key];refresh();draw();};
$('color').onchange=e=>{push();state.lineColor=e.target.value;state.dark=e.target.value==='#111111';refresh();draw();};
$('undo').onclick=async()=>{cancel();if(!history.length)return;state=history.pop();selected=-1;await restoreImage();refresh();draw();};
$('clear').onclick=()=>{cancel();push();state.origins=[null,null];refresh();draw();};$('wall').onclick=()=>switchTool('wall');$('wallDone').onclick=()=>{const saved=saveWallPreset();switchTool('origin');say(saved?'壁の基準を保存しました。次の同じ縦横比の画像にも適用します':'壁は設定しましたが、基準を端末に保存できませんでした');};
 $('wallReset').onclick=()=>{try{localStorage.removeItem(WALL_PRESET_KEY);say('保存した壁の基準を解除しました。今の画像の壁はそのままです');}catch{say('基準を解除できませんでした');}};
$('fitView').onclick=()=>{cancel();if(!editing)editing=true;else viewMode=viewMode==='board'?'all':'board';refresh();requestAnimationFrame(draw);};
$('done').onclick=()=>{cancel();if(tool==='wall')saveWallPreset();editing=false;refresh();requestAnimationFrame(draw);};$('editToggle').onclick=()=>{editing=true;refresh();requestAnimationFrame(draw);};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
$('save').onclick=()=>{cancel();download(new Blob([JSON.stringify({format:'monst-guide-web',version:1,state})],{type:'application/json'}),'monst-guide-board.json');say('画像と配置を保存しました。読込から復元できます');};$('load').onclick=()=>$('boardFile').click();
function validState(s){
 const num=v=>typeof v==='number'&&Number.isFinite(v),rect=b=>b&&['x','y','w','h'].every(k=>num(b[k]))&&b.w>0&&b.h>0&&b.x>=0&&b.y>=0&&b.x+b.w<=s.w+1e-5&&b.y+b.h<=s.h+1e-5;
 return s&&num(s.w)&&num(s.h)&&s.w>0&&s.h>0&&s.w<=6000&&s.h<=6000&&rect(s.arena)&&Array.isArray(s.blocks)&&s.blocks.length<=256&&s.blocks.every(rect)&&Array.isArray(s.enemies)&&s.enemies.length<=64&&s.enemies.every(e=>e&&num(e.x)&&num(e.y)&&num(e.r)&&e.r>0&&rect({x:e.x-e.r,y:e.y-e.r,w:e.r*2,h:e.r*2}))&&Array.isArray(s.origins)&&s.origins.length===2&&s.origins.every(o=>o===null||o&&num(o.x)&&num(o.y)&&o.x>=0&&o.x<=s.w&&o.y>=0&&o.y<=s.h)&&num(s.angle)&&s.angle>=0&&s.angle<360&&Number.isInteger(s.reflections)&&s.reflections>=1&&s.reflections<=20&&Number.isInteger(s.source)&&s.source>=0&&s.source<=s.reflections&&(s.lineColor===undefined||['#111111','#ffffff','#ff453a','#00e5ff','#ffe454','#bd7bff','#64ef90'].includes(s.lineColor))&&(s.fingerOffset===undefined||typeof s.fingerOffset==='boolean')&&['twin','band','dark','reverse','walls'].every(k=>typeof s[k]==='boolean')&&(s.image===null||typeof s.image==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.image));
}
function loadImage(src){return new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('画像を読み込めませんでした'));im.src=src;});}
async function restoreImage(){image=state.image?await loadImage(state.image):null;}
$('boardFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>25*1024*1024)throw Error('保存ファイルは25MB以下にしてください');const data=JSON.parse(await file.text());if(data.format!=='monst-guide-web'||data.version!==1||!validState(data.state))throw Error('この盤面ファイルは読み込めません');let im=data.state.image?await loadImage(data.state.image):null;cancel();push();state={fingerOffset:true,lineColor:data.state.dark?'#111111':'#ffffff',...data.state};image=im;viewMode='board';selected=-1;originIndex=0;refresh();draw();say('盤面を復元しました');}catch(err){say(err.message);}e.target.value='';};
async function importImage(file){if(!file)return;let url;try{if(file.size>30*1024*1024)throw Error('画像は30MB以下を選んでください');url=URL.createObjectURL(file);const im=await loadImage(url);if(!im.naturalWidth||!im.naturalHeight)throw Error('画像のサイズを確認できません');const scale=Math.min(1,2400/Math.max(im.naturalWidth,im.naturalHeight)),off=document.createElement('canvas');off.width=Math.max(1,Math.round(im.naturalWidth*scale));off.height=Math.max(1,Math.round(im.naturalHeight*scale));off.getContext('2d').drawImage(im,0,0,off.width,off.height);const data=off.toDataURL('image/jpeg',.92),next=await loadImage(data),preset=wallPresetFor(off.width,off.height);cancel();push();state={...state,w:off.width,h:off.height,image:data,arena:preset||{x:off.width*.05,y:off.height*.125,w:off.width*.9,h:off.height*.6},blocks:[],enemies:[],origins:[null,null]};image=next;viewMode='board';selected=-1;originIndex=0;switchTool(preset?'origin':'wall');say(preset?'保存した壁の基準を適用しました。画像の読み込みは端末内で完了しました':'壁の範囲を合わせて確定すると基準を記憶します。画像の読み込みは端末内で完了しました');}catch(err){say(err.message);}finally{if(url)URL.revokeObjectURL(url);}}
for(const id of ['imageFile','emptyFile'])$(id).onchange=e=>{importImage(e.target.files[0]);e.target.value='';};
$('demo').onclick=async()=>{const off=document.createElement('canvas');off.width=600;off.height=1000;const c=off.getContext('2d'),g=c.createLinearGradient(0,0,600,1000);g.addColorStop(0,'#193b47');g.addColorStop(1,'#101c33');c.fillStyle=g;c.fillRect(0,0,600,1000);c.strokeStyle='#ffffff09';for(let x=0;x<600;x+=30){c.beginPath();c.moveTo(x,0);c.lineTo(x,1000);c.stroke();}for(let y=0;y<1000;y+=30){c.beginPath();c.moveTo(0,y);c.lineTo(600,y);c.stroke();}c.fillStyle='#a9d5d1';c.font='16px sans-serif';c.fillText('SAMPLE BOARD',30,65);push();state={...state,w:600,h:1000,image:off.toDataURL(),arena:{x:30,y:130,w:540,h:650},blocks:[{x:210,y:330,w:180,h:80}],enemies:[{x:340,y:320,r:80}],origins:[{x:160,y:680},null]};await restoreImage();viewMode='all';selected=-1;switchTool('angle');say('サンプルです。ブロックと敵を重ねて配置しています');};
$('export').onclick=()=>{
 if(!image){say('先に画像を読み込んでください');return;}
 cancel();const a=state.arena,radius=state.w*105.1/1206/2;
 const primary=state.origins[0]?trace(state.origins[0],direction(state.angle),a,state.blocks,state.enemies,radius,state.reflections):[];
 const td=twinDirection(primary,state.angle,state.source);
 const secondary=state.twin&&state.origins[1]&&td?trace(state.origins[1],td,a,state.blocks,state.enemies,radius,state.reflections):[];
 if(primary.length<2&&secondary.length<2){say('保存するガイド線がありません。発射点と判定の重なりを確認してください');return;}
 const off=document.createElement('canvas');
 try{
  draw({export:true,target:off});
  off.toBlob(blob=>{if(!blob){say('画像を保存できませんでした。もう一度お試しください');return;}download(blob,'monst-guide-route.png');say('元画像＋ガイド線のPNGを保存しました');},'image/png');
 }catch{say('画像を保存できませんでした。もう一度お試しください');}
};

try{const saved=JSON.parse(localStorage.getItem('monst-guide-preferences')||'null');if(saved&&['band','dark','reverse','walls'].every(k=>typeof saved[k]==='boolean')){Object.assign(state,saved);if(!['#111111','#ffffff','#ff453a','#00e5ff','#ffe454','#bd7bff','#64ef90'].includes(saved.lineColor))state.lineColor=state.dark?'#111111':'#ffffff';}}catch{}
window.addEventListener('pagehide',()=>{try{localStorage.setItem('monst-guide-preferences',JSON.stringify({band:state.band,dark:state.dark,reverse:state.reverse,walls:state.walls,fingerOffset:!!state.fingerOffset,lineColor:state.lineColor}));}catch{}});
function syncLayout(){document.documentElement.style.setProperty('--header-h',document.querySelector('header').getBoundingClientRect().height+'px');document.documentElement.style.setProperty('--panel-h',editing?$('controls').getBoundingClientRect().height+'px':'0px');}
 const layoutObserver=new ResizeObserver(()=>{syncLayout();draw();});layoutObserver.observe($('controls'));layoutObserver.observe(document.querySelector('header'));new ResizeObserver(()=>draw()).observe($('stage'));refresh();syncLayout();draw();
