export const LEVELS=[1,.84,.68,.50];
export const parts=e=>LEVELS.map((v,i)=>({x:e.x-e.r*v,y:e.y-e.r*LEVELS[3-i],w:2*e.r*v,h:2*e.r*LEVELS[3-i]}));
export function vertices(e){return Array.from({length:28},(_,i)=>{let k=Math.floor((i%7)/2),x=LEVELS[3-k],y=-LEVELS[k+(i%7)%2];for(let q=0;q<Math.floor(i/7);q++)[x,y]=[-y,x];return {x:e.x+e.r*x,y:e.y+e.r*y};});}
export const direction=deg=>({x:Math.cos(deg*Math.PI/180),y:-Math.sin(deg*Math.PI/180)});
export const inside=(p,b)=>p.x>b.x+1e-7&&p.x<b.x+b.w-1e-7&&p.y>b.y+1e-7&&p.y<b.y+b.h-1e-7;
const expand=(b,r)=>({x:b.x-r,y:b.y-r,w:b.w+2*r,h:b.h+2*r});
const dist=(p,b)=>Math.hypot(p.x-Math.max(b.x,Math.min(p.x,b.x+b.w)),p.y-Math.max(b.y,Math.min(p.y,b.y+b.h)));
function candidate(h,t,n,d){if(!Number.isFinite(t)||t< -1e-7||d.x*n.x+d.y*n.y>=-1e-10)return; t=Math.max(0,t);if(!h.valid||t<h.t-1e-6)Object.assign(h,{valid:true,t,n,tied:false});else if(Math.abs(t-h.t)<=1e-6&&h.n.x*n.x+h.n.y*n.y<1-1e-8)h.tied=true;}
function boxHit(p,d,b,r,square){
 const h={},a=expand(b,r);if(b.w<=0||b.h<=0)return h;
 if(square&&((Math.abs(d.x)<=1e-12&&(p.x<=a.x+1e-7||p.x>=a.x+a.w-1e-7))||(Math.abs(d.y)<=1e-12&&(p.y<=a.y+1e-7||p.y>=a.y+a.h-1e-7))))return h;
 if(Math.abs(d.x)>1e-12){let t=((d.x>0?a.x:a.x+a.w)-p.x)/d.x,y=p.y+t*d.y;if(y>=(square?a.y:b.y)-1e-7&&y<=(square?a.y+a.h:b.y+b.h)+1e-7)candidate(h,t,{x:d.x>0?-1:1,y:0},d);}
 if(Math.abs(d.y)>1e-12){let t=((d.y>0?a.y:a.y+a.h)-p.y)/d.y,x=p.x+t*d.x;if(x>=(square?a.x:b.x)-1e-7&&x<=(square?a.x+a.w:b.x+b.w)+1e-7){if(square&&h.valid&&Math.abs(t-h.t)<=1e-6)Object.assign(h,{valid:true,t:Math.max(0,t),n:{x:0,y:d.y>0?-1:1},tied:false});else candidate(h,t,{x:0,y:d.y>0?-1:1},d);}}
 if(!square&&r>0)for(let i=0;i<4;i++){
  let cx=i&1?b.x+b.w:b.x,cy=i&2?b.y+b.h:b.y,ox=p.x-cx,oy=p.y-cy,v=ox*d.x+oy*d.y,disc=v*v-(ox*ox+oy*oy-r*r);if(disc<0)continue;
  let t=-v-Math.sqrt(disc),q={x:p.x+d.x*t,y:p.y+d.y*t};if((i&1?q.x<cx-1e-7:q.x>cx+1e-7)||(i&2?q.y<cy-1e-7:q.y>cy+1e-7))continue;candidate(h,t,{x:(q.x-cx)/r,y:(q.y-cy)/r},d);
 }return h;
}
export function trace(origin,dir,arena,blocks=[],enemies=[],radius=0,reflections=6){
 let len=Math.hypot(dir.x,dir.y);if(!origin||!Number.isFinite(len)||len<1e-8||!Number.isFinite(radius)||radius<0||!inside(origin,arena))return [];
 const enemyParts=enemies.flatMap(parts);if(blocks.some(b=>inside(origin,expand(b,Math.max(0,radius-1e-7))))||enemyParts.some(b=>inside(origin,b)||dist(origin,b)<radius-1e-7))return [];
 let p={...origin},d={x:dir.x/len,y:dir.y/len},points=[{...p}];reflections=Math.max(0,Math.min(20,Math.floor(reflections)));
 for(let i=0;i<=reflections;i++){
  const h={};if(d.x>1e-12)candidate(h,(arena.x+arena.w-p.x)/d.x,{x:-1,y:0},d);else if(d.x< -1e-12)candidate(h,(arena.x-p.x)/d.x,{x:1,y:0},d);
  if(d.y>1e-12)candidate(h,(arena.y+arena.h-p.y)/d.y,{x:0,y:-1},d);else if(d.y< -1e-12)candidate(h,(arena.y-p.y)/d.y,{x:0,y:1},d);
  for(const [boxes,square] of [[blocks,true],[enemyParts,false]])for(const b of boxes){const c=boxHit(p,d,b,radius,square);if(c.valid){candidate(h,c.t,c.n,d);if(c.tied&&Math.abs(h.t-c.t)<=1e-6)h.tied=true;}}
  if(!h.valid)break;p={x:p.x+d.x*h.t,y:p.y+d.y*h.t};points.push({...p});if(i===reflections)break;
  if(h.tied)d={x:-d.x,y:-d.y};else{let dot=d.x*h.n.x+d.y*h.n.y;d={x:d.x-2*dot*h.n.x,y:d.y-2*dot*h.n.y};len=Math.hypot(d.x,d.y);d.x/=len;d.y/=len;}p={x:p.x+d.x*1e-5,y:p.y+d.y*1e-5};
 }return points;
}
export function twinDirection(primary,angle,segment){if(segment===0)return direction(angle);if(!primary[segment+1])return null;let a=primary[segment],b=primary[segment+1],n=Math.hypot(b.x-a.x,b.y-a.y);return n>1e-8?{x:(b.x-a.x)/n,y:(b.y-a.y)/n}:null;}
