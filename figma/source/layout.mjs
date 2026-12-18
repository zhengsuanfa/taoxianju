// 陶仙居 · 青花江城 — Figma 图层构建源码归档
// 供 Figma 插件环境使用，非独立应用。资源路径相对于仓库根目录。
export const assets = [
  "figma/青花江城-插画与图标.png",
  "previews/20-门店海报和图文/01-海报A·鱼籽炸酱面.png",
  "previews/20-门店海报和图文/02-海报B·拌开这一碗.png",
  "previews/20-门店海报和图文/03-门店菜单.png",
  "previews/20-门店海报和图文/04-图文01·封面.png",
  "previews/20-门店海报和图文/05-图文02·鱼籽.png",
  "previews/20-门店海报和图文/06-图文03·肉酱.png",
  "previews/20-门店海报和图文/07-图文04·拌面.png",
  "previews/20-门店海报和图文/08-图文05·搭配.png",
  "previews/20-门店海报和图文/09-图文06·打包.png"
];
export const fonts = [
  {
    "family": "Noto Sans SC",
    "style": "Regular"
  },
  {
    "family": "Noto Sans SC",
    "style": "Medium"
  },
  {
    "family": "Noto Sans SC",
    "style": "Bold"
  },
  {
    "family": "Ma Shan Zheng",
    "style": "Regular"
  }
];
export const entries = [
  {
    "key": "start",
    "name": "00 · 演示目录"
  },
  {
    "key": "home",
    "name": "17 · 扫码点单"
  },
  {
    "key": "kitchen",
    "name": "17 · 后厨与店主"
  },
  {
    "key": "voice",
    "name": "18 · 语音记账"
  },
  {
    "key": "day",
    "name": "18 · 经营与备料"
  },
  {
    "key": "inbox",
    "name": "19 · 评价回复"
  },
  {
    "key": "gallery",
    "name": "20 · 海报图文"
  },
  {
    "key": "join",
    "name": "21 · 街坊会员"
  }
];
// [列, 行, 画板名, 桌面端标记]
export const screens = {
  home: [0,0,"17.01  扫码点菜"],
  chat: [1,0,"17.02  问小陶"],
  egg: [2,0,"17.03  加卤蛋"],
  checkout: [3,0,"17.04  堂食核单"],
  done: [4,0,"17.05  后厨确认"],
  big: [0,1,"17.06  大字点餐"],
  pack: [1,1,"17.07  打包核单"],
  take: [2,1,"17.08  取餐号"],
  single: [3,1,"17.09  单碗核单"],
  only: [4,1,"17.10  单碗收单"],
  join: [0,2,"21.01  自愿入会"],
  club: [1,2,"21.02  街坊卡"],
  use: [2,2,"21.03  使用生日券"],
  redeem: [3,2,"21.04  核销详情"],
  used: [4,2,"21.05  核销后余额"],
  opt: [0,3,"21.06  单独授权"],
  on: [1,3,"21.07  已订阅"],
  off: [2,3,"21.08  一键退订"],
  newbie: [3,3,"21.09  新会员"],
  now: [4,3,"21.10  街坊卡 · 提醒中"],
  voice: [0,4,"18.01  语音录入"],
  check: [1,4,"18.02  拆分核对"],
  saved: [2,4,"18.03  入账完成"],
  alert: [3,4,"19.01  差评提醒"],
  reply: [4,4,"19.02  手机审稿"],
  kitchen: [0,0,"17.11  后厨看板",1],
  cook: [1,0,"17.12  制作中",1],
  manage: [2,0,"17.13  改价与售罄",1],
  synced: [3,0,"17.14  同步结果",1],
  day: [0,1,"18.04  经营日报",1],
  week: [1,1,"18.05  近七日",1],
  prep: [2,1,"18.06  明日备料",1],
  plan: [3,1,"18.07  已存清单",1],
  inbox: [0,2,"19.03  评价分类",1],
  draft: [1,2,"19.04  回复草稿",1],
  confirm: [2,2,"19.05  店主确认",1],
  receipt: [3,2,"19.06  模拟回执",1],
  gallery: [0,3,"20.01  门店物料",1],
  posts: [1,3,"20.02  六页图文",1],
  buyers: [2,3,"21.11  会员复购",1],
  orders: [5,0,"17.00  订单列表"],
  updated: [5,1,"17.15  已同步的菜单"],
  coupon: [5,2,"21.12  优惠明细"],
  account: [5,3,"21.13  会员规则"],
  approve: [5,4,"19.07  发送前确认"],
  complete: [0,4,"17.16  后厨出餐",1],
  closeup: [1,4,"19.08  回复已模拟发送",1],
  imported: [2,4,"19.09  导入结果",1],
  sold: [3,4,"17.17  恢复供应",1],
  takeK: [4,0,"17.18  打包单 A029",1],
  oneK: [4,1,"17.19  单碗 A030",1],
  takeMade: [4,2,"17.20  打包已出餐",1],
  oneMade: [4,3,"17.21  单碗已出餐",1],
  stockmenu: [0,5,"17.22  恢复供应 · 顾客端"],
  poster1: [5,0,"20.03   海报A",1],
  poster2: [6,0,"20.04   海报B",1],
  poster3: [7,0,"20.05   门店菜单",1],
  poster4: [5,1,"20.06   图文封面",1],
  poster5: [6,1,"20.07   一勺鱼籽",1],
  poster6: [7,1,"20.08   热乎的肉酱",1],
  poster7: [5,2,"20.09   拌面",1],
  poster8: [6,2,"20.10   搭配",1],
  poster9: [7,2,"20.11   打包",1],
  start: [0,0,"00   陶仙居 · 青花江城 ｜ 交互演示目录",1],
  empty: [1,5,"17.23  餐篮为空"],
  cart0: [2,5,"17.24  再来一碗"],
  slip0: [2,6,"17.28  再来一碗 · 收单回执"],
  cart1: [3,5,"17.25  加经典炸酱面"],
  slip1: [3,6,"17.29  加经典炸酱面 · 收单回执"],
  cart2: [4,5,"17.26  加葱油拌面"],
  slip2: [4,6,"17.30  加葱油拌面 · 收单回执"],
  cart3: [5,5,"17.27  加拍黄瓜"],
  slip3: [5,6,"17.31  加拍黄瓜 · 收单回执"]
};

// 在指定的空白页创建图层并返回待绑定的跳转关系，不直接改动原设计。
export async function layout(figma, page, hashes) {
  const target = await figma.getNodeByIdAsync(page);
  if (!target || target.type !== 'PAGE' || target.children.length) {
    throw Error('请指定空白的 Figma 页面');
  }
  if (!Array.isArray(hashes) || hashes.length !== assets.length || !hashes.every(Boolean)) {
    throw Error('请按 assets 顺序传入 10 个图片哈希');
  }
  const CONFIG = {screens, fonts, page, hashes};

  // 通用组件与视觉规范
const navy='10264B',muted='60718B',primary='1354D6',deep='093A97',soft='EAF2FF',line='E1E9F4',paper='FFFFFF',bg='F2F6FC',orange='EB5E18',peach='FFF1E6',green='138660',mint='E4F7EE',red='CA3D36',gold='FFDE9F';
const createdNodeIds=[],mutatedNodeIds=[],edges=[],refs={},built={},defs=CONFIG.screens,zone=CONFIG.page,H=CONFIG.hashes;
const regular=CONFIG.fonts[0],medium=CONFIG.fonts[1],bold=CONFIG.fonts[2],title=CONFIG.fonts[3];
for(const f of [regular,medium,bold,title])await figma.loadFontAsync(f);
const p=await figma.getNodeByIdAsync(zone);
if(!p||p.type!=='PAGE')throw Error('missing page');
await figma.setCurrentPageAsync(p);
const rgb=c=>({r:parseInt(c.slice(0,2),16)/255,g:parseInt(c.slice(2,4),16)/255,b:parseInt(c.slice(4,6),16)/255});
const ink=(c,o=1)=>({type:'SOLID',color:rgb(c),opacity:o});
function put(parent,node,name,x=0,y=0){createdNodeIds.push(node.id);node.name=name;parent.appendChild(node);node.x=x;node.y=y;return node}
function paint(n,c,r=0,stroke=''){n.fills=c?[ink(c)]:[];if(r)n.cornerRadius=r;if(stroke){n.strokes=[ink(stroke)];n.strokeWeight=1;n.strokeAlign='INSIDE'}return n}
function box(f,name,x,y,w,h,c='',r=0,s=''){const n=put(f,figma.createFrame(),name,x,y);n.resize(w,h);n.clipsContent=false;return paint(n,c,r,s)}
function rect(f,x,y,w,h,c,r=0,name='底色'){const n=put(f,figma.createRectangle(),name,x,y);n.resize(w,h);return paint(n,c,r)}
function shade(n,amt=.05){n.effects=[{type:'DROP_SHADOW',color:{...rgb('133679'),a:amt},offset:{x:0,y:4},radius:16,spread:0,visible:true,blendMode:'NORMAL'}];return n}
function pane(f,name,x,y,w,h,c=paper,r=14){return shade(box(f,name,x,y,w,h,c,r))}
function auto(f,name,x,y,w,h,c='',r=0,axis='HORIZONTAL',gap=0){let n=box(f,name,x,y,w,h,c,r);n.layoutMode=axis;n.primaryAxisSizingMode='FIXED';n.counterAxisSizingMode='FIXED';n.primaryAxisAlignItems='CENTER';n.counterAxisAlignItems='CENTER';n.itemSpacing=gap;return n}
function label(f,str,x,y,w,h,size=14,color=navy,wt=0,align='LEFT',nm=''){const n=put(f,figma.createText(),nm||str.slice(0,21),x,y);n.fontName=[regular,medium,bold,title][wt];n.fontSize=size;n.lineHeight={unit:'PIXELS',value:Math.min(h,Math.ceil(size*1.47))};n.characters=str;n.fills=[ink(color)];n.textAutoResize='NONE';n.resize(w,h);n.textAlignHorizontal=align;n.textAlignVertical='CENTER';return n}
function rule(f,x,y,w){return rect(f,x,y,w,1,line,0,'分隔线')}
function jump(n,key){if(key){if(!defs[key])throw Error('unknown '+key);edges.push([n.id,key])}return n}
function chip(f,s,x,y,w,h,c=soft,fg=deep,size=12,key='',stroke='',r=8){let n=auto(f,'操作 · '+s,x,y,w,h,c,r);if(stroke){n.strokes=[ink(stroke)];n.strokeAlign='INSIDE'}label(n,s,0,0,w,h,size,fg,1,'CENTER');return jump(n,key)}
function btn(f,s,x,y,w,h,key,style=0){return chip(f,s,x,y,w,h,style===0?primary:style===2?'FFF1F0':paper,style===0?paper:style===2?red:primary,14,key,style===1?'C9DBF6':'',Math.min(h/2,12))}
function imageFill(k,crop){const a={type:'IMAGE',imageHash:H[k],scaleMode:crop?'CROP':'FILL'};if(!a.imageHash)throw Error('missing image '+k);if(crop){let [x,y,w,h]=crop,iw=k===0?1254:1024,ih=k===0?1254:1536;a.imageTransform=[[w/iw,0,x/iw],[0,h/ih,y/ih]]}return a}
function pic(f,name,k,x,y,w,h,crop,r=0){const n=rect(f,x,y,w,h,paper,r,name);n.fills=[imageFill(k,crop)];return n}
const sprites=[[1,1,1252,413],[1,420,1252,370],[73,803,221,203],[377,812,201,191],[653,806,258,210],[983,801,236,209],[36,1024,277,208],[364,1024,225,207],[628,1020,271,218],[944,1022,274,218]];
function art(f,i,x,y,w,h,r=0){return pic(f,['江城 · 晨光','江城 · 渡轮','小陶','生日礼','采购','账本','卤蛋','酸梅汤','葱油面','门店'][i],0,x,y,w,h,sprites[i],r)}
const foods=['鱼籽炸酱面','经典炸酱面','葱油拌面','卤蛋','拍黄瓜','酸梅汤'],price=[18,14,12,2,6,5];
const portions=[[56,273,406,276],[552,272,405,276],[59,662,400,272],[556,665,405,254],[65,1080,392,249],[573,1060,381,254]];
function dish(f,i,x,y,w,h){return pic(f,foods[i]+' · 配图',3,x,y,w,h,portions[i],9)}
function circle(f,x,y,d,c,name='圆点'){let n=put(f,figma.createEllipse(),name,x,y);n.resize(d,d);return paint(n,c)}
function screen(key){
 const [col,row,nm,desk]=defs[key],w=desk?1440:390,h=desk?900:844;
 let f=box(p,nm,desk?3170+col*1540:160+col*478,desk?360+row*995:360+row*920,w,h,bg);
 f.clipsContent=true;f.cornerRadius=desk?0:18;built[key]=f.id;refs[key]=f;return f
}
function stats(f,time='11:28'){
 let n=box(f,'系统栏',0,0,390,28);label(n,time,18,3,70,22,13,navy,2);
 for(let i=0;i<4;i++)rect(n,309+i*4,16-i*2,3,4+i*2,navy,1,'信号');
 let bat=box(n,'电池',343,9,24,12,'',3,navy);rect(bat,2,2,18,8,navy,1);rect(n,368,12,2,5,navy,1)
}
function finish(f){rect(f,139,832,112,4,navy,2,'系统手势条')}
function head(f,s,back='',time='11:28',shop=false){
 let band=rect(f,0,0,390,88,'F9F5EF',0,'江城页眉');if(shop)band.fills=[imageFill(0,[8,0,780,402])];
 stats(f,time);if(back)chip(f,'‹',10,30,34,37,'',navy,28,back);
 label(f,s,52,31,272,36,17,navy,2,'CENTER');chip(f,'•••   |   ◎',309,34,70,28,paper,navy,11,'','DFE5EE',16)
}
function tabs(f,active,y,club='club'){const g=auto(f,'点单导航',0,y,390,42,paper,0);['点菜','订单','会员'].forEach((s,i)=>{const z=box(g,s,0,0,130,42);label(z,s,0,0,130,39,16,i===active?primary:navy,i===active?2:1,'CENTER');if(active===i)rect(z,47,38,36,3,primary,2,'选中');else jump(z,['home','orders',club][i])})}
function row(f,x,y,w,title1,value,key='',h=48,boldVal=false){let z=box(f,title1,x,y,w,h);label(z,title1,0,0,w*.43,h,14,navy,1);label(z,value,w*.43,0,w*.57-(key?16:0),h,14,boldVal?primary:muted,boldVal?2:0,'RIGHT');if(key)label(z,'›',w-14,0,14,h,19,muted,0,'RIGHT');return jump(z,key)}
function bottom(f,a,ka,b,kb){rect(f,0,757,390,87,paper,0,'底栏');rule(f,0,757,390);if(b){btn(f,a,15,770,135,42,ka,1);btn(f,b,160,770,215,42,kb)}else btn(f,a,16,770,358,42,ka);finish(f)}
function note(f,s,y){return label(f,s,16,y,358,32,12,muted,0,'CENTER')}
function deck(f,y,a,b){label(f,a,18,y,222,29,17,navy,2);label(f,b,242,y,130,29,12,muted,0,'RIGHT')}
function money(f,x,y,w,str,sz=16,c=orange){return label(f,str,x,y,w,27,sz,c,2,'RIGHT')}
function tick(f,x,y,d=38){circle(f,x,y,d,green);label(f,'✓',x,y,d,d,Math.round(d*.6),paper,2,'CENTER')}

const masters={};
function inst(f,id,x,y){return put(f,masters[id].createInstance(),id,x,y)}
function mast(f){art(f,0,0,0,390,140);stats(f);inst(f,'more',309,31);label(f,'陶仙居',16,28,121,45,36,deep,3);inst(f,'seal',130,45);label(f,'鱼 籽 炸 酱 面',18,72,163,24,14,navy,2)}
function orderList(f,hasEgg=true,xx=15,yy=0){
const n=pane(f,'明细 · 菜品',xx,yy,360,hasEgg?215:149);
label(n,'已选菜品（'+(hasEgg?'2':'1')+'）',16,10,185,30,15,navy,2);chip(n,'继续点单  ›',236,10,108,29,'',primary,13,hasEgg?'egg':'home');
[0,...(hasEgg?[3]:[])].forEach((i,j)=>{let a=box(n,foods[i],15,49+66*j,330,63);dish(a,i,0,0,68,53);label(a,foods[i],81,0,160,25,14,navy,2);label(a,j?'1 个':'标准份  ·  不要葱',81,26,157,23,12,muted);label(a,'×1',238,14,36,24,14,muted);money(a,272,11,58,'¥'+price[i]);});rule(n,16,n.height-36,328);label(n,'图片为 AI 生成',16,n.height-33,200,28,11,muted);label(n,'商品合计   ¥'+(hasEgg?20:18),200,n.height-34,144,28,14,navy,2,'RIGHT');return n}
function sealNote(f,x,y){let k=inst(f,'ai',x,y);return k}

const replyText="抱歉，漏送了您的卤蛋。请在订单页申请这份卤蛋的退款，我们会尽快核对。打包时我们也会再对一遍小票。";
function userStrip(f,s,tag,time){head(f,s,'',time,true);const t=box(f,'身份提示',0,82,390,49,paper);art(t,9,17,6,47,37,6);label(t,'陶仙居   ·   店主',72,3,172,41,15,navy,2);chip(t,tag,255,11,119,28,mint,green,12)}
function mainNav(f,active,s,sub=''){
const h=box(f,'全局导航',0,0,1440,69,paper);label(h,'陶仙居',52,9,134,51,33,deep,3);inst(h,'seal',158,27);rect(h,201,22,1,26,line);label(h,'店主工作台',222,5,173,59,16,navy,1);
const tabs=auto(h,'模块',408,1,650,68,paper);['点单','账本','评价','图文','会员'].forEach((str,i)=>{let r=box(tabs,'切换 · '+str,0,0,130,67);label(r,str,0,1,130,62,17,i===active?primary:navy,i===active?2:1,'CENTER');if(i===active)rect(r,45,63,40,4,primary,2);if(i!==active)jump(r,['kitchen','day','inbox','gallery','buyers'][i])});
chip(h,'消息',1175,17,70,34,soft,deep,14,'alert');circle(h,1234,15,8,orange);art(h,2,1273,13,46,42,18);label(h,'店主',1329,11,75,46,15,navy,1);rule(h,0,68,1440);label(f,s,52,88,270,56,30,navy,2);if(sub)chip(f,sub,326,101,155,29,soft,deep,13);
const z=art(f,0,0,836,1440,64);z.fills=[imageFill(0,[114,260,717,80])];z.opacity=.29;label(f,'陶仙居鱼籽炸酱面   /   青花江城',53,853,620,26,13,deep,1);label(f,'仅供场景演示    ·    图片为 AI 生成',974,853,410,26,12,muted,0,'RIGHT')
}
function sideTabs(f,items,sel,keys){let n=auto(f,'子页签',52,151,items.length*139,46,'',0);items.forEach((s,i)=>{let a=box(n,s,0,0,139,45);label(a,s,0,0,139,41,16,i===sel?primary:muted,i===sel?2:1,'CENTER');if(i===sel)rect(a,23,42,93,3,primary,2);else if(keys[i])jump(a,keys[i])});rule(f,53,197,1334)}
function kpis(f,items,y=218){const n=auto(f,'经营摘要',52,y,1336,122,'',0,'HORIZONTAL',16);
items.forEach(([title1,v,ico,c],i)=>{const r=shade(box(n,title1,0,0,322,122,i?paper:deep,15));r.clipsContent=true;if(!i)art(r,1,0,0,322,122);else art(r,ico,222,23,89,75,10);
label(r,title1,21,17,202,28,15,i?muted:paper,1);label(r,v,19,50,204,54,30,i?(c||navy):paper,2)})}
function smallhead(f,title1,action='',key=''){label(f,title1,24,14,f.width-229,45,21,navy,2);if(action)chip(f,action,f.width-176,19,151,33,soft,primary,14,key);rule(f,24,71,f.width-48)}
function tell(f,str,x,y,w,tag=2){let g=box(f,'小陶提示',x,y,w,48,soft,10);art(g,tag,9,5,42,37,10);label(g,str,62,0,w-75,48,14,deep,1);return g}
function lineRow(f,fields,x,y,w,h,cols=[],head=false){
 const n=box(f,fields[0],x,y,w,h,head?bg:'',head?8:0);let left=12;
 fields.forEach((s,i)=>{let a=cols[i]||140;label(n,s,left,0,a-7,h,head?14:16,head?muted:navy,head?1:0,i===fields.length-1?'RIGHT':'LEFT');left+=a});
 if(!head)rule(n,0,h-1,w);return n
}


  // 画布导航与控件
const comp={};
const cap=box(p,'00 · 陶仙居 / 移动端导航',160,60,2780,220,paper,20);
art(cap,0,2160,0,620,220);label(cap,'陶仙居',46,22,290,80,64,deep,3);label(cap,'青花江城    /    顾客与店主小程序',48,114,680,42,26,navy,2);label(cap,'先选择下方入口，再点右上角演示。所有数据均为模拟 · 图片为 AI 生成',48,166,995,29,16,muted);
for(let [i,s,k] of [[0,'01   扫码点餐','home'],[1,'02   街坊会员','join'],[2,'03   语音记账','voice'],[3,'04   差评提醒','alert']])chip(cap,s,962+280*i,82,255,58,i?soft:deep,i?deep:paper,20,k,'',16);
const owner=box(p,'00 · 店主工作台 / 导航',3170,60,6060,220,paper,18);
art(owner,1,0,0,728,220,16);label(owner,'店主工作台',35,60,350,64,41,paper,2);label(owner,'陶仙居  /  青花江城',38,134,342,36,24,gold,1);
['后厨接单','菜单与调价','经营日报','评价处理','门店物料','复购统计'].forEach((s,i)=>{chip(owner,s,860+i*410,78,348,64,soft,deep,23,['kitchen','manage','day','inbox','gallery','buyers'][i],'',14)});
label(owner,'原型交互为场景演示，未连接真实平台。餐品和江景为 AI 生成。',3730,69,1900,82,29,muted);
const samples=box(p,'20 · 原始图像 / 视觉素材',160,5058,2410,193,deep,18);label(samples,'门店视觉   /   AI 生成',40,23,1400,65,38,paper,2);label(samples,'插画图集      两幅竖版海报      菜单      六张小红书图文     ·     预览素材，非印前分层文件',42,103,2260,55,27,'C7DDFB');
const rack=box(p,'基础组件 · 控件与身份标识',160,6150,1950,228,paper,16);label(rack,'青花江城   /   控件',40,19,480,52,26,navy,2);
for(const [i,id,s,c,fg] of [[0,'plus','＋',primary,paper],[1,'minus','−',paper,primary],[2,'more','•••   |   ◎',paper,navy],[3,'seal','陶','BC331C',paper],[4,'status','营业中',mint,green],[5,'ai','AI 生成',soft,muted]]){
let n=put(rack,figma.createComponent(),'陶仙居 / '+id,46+200*i,106);const w=[23,23,71,20,58,60][i],h=[23,23,28,20,24,21][i];n.resize(w,h);paint(n,c,i<3?14:4,i===1||i===2?'ADC8EF':'');n.layoutMode='HORIZONTAL';n.primaryAxisSizingMode='FIXED';n.counterAxisSizingMode='FIXED';n.primaryAxisAlignItems='CENTER';n.counterAxisAlignItems='CENTER';label(n,s,0,0,w,h,i<2?17:i===3?15:11,fg,i===3?3:1,'CENTER');comp[id]=n.id;label(rack,['加购','减量','小程序胶囊','店印','营业中','素材披露'][i],46+i*200,150,170,34,15,muted)}
;[navy,primary,soft,orange,mint,green].forEach((c,i)=>{rect(rack,1250+110*i,92,91,54,c,10,'色板 · '+c);label(rack,'#'+c,1250+i*110,150,102,34,14,muted)});

for (const [k,id] of Object.entries(comp)) {
  masters[k] = await figma.getNodeByIdAsync(id);
}

  // 扫码点单
function storefront(k){let f=screen(k),egg=k==='egg',large=k==='big',updated=k==='updated';
mast(f);inst(f,'status',16,100);chip(f,large?'恢复标准版':'Aa  大字版',81,97,97,29,'',deep,13,large?'home':'big');
const b=box(f,'点单面板',0,130,390,717,paper,17);label(b,'06 桌',17,6,94,36,17,navy,2);
let d=auto(b,'就餐方式',132,9,126,30,bg,18);chip(d,'堂食',0,0,63,30,primary,paper,14,'','',17);chip(d,'打包',0,0,63,30,'',muted,14,'pack');
chip(b,updated?'返回管理':'查订单',291,6,85,36,'',primary,13,updated?'synced':'orders');
const ask=box(b,'小陶 · 语音点餐',13,49,364,39,soft,20);art(ask,2,4,2,38,35,17);label(ask,updated?'菜单已更新 · 经典炸酱面 15 元':'问小陶，今天吃什么？',50,0,266,39,14,deep,1);
[10,17,23,14,9].forEach((h,j)=>rect(ask,306+j*6,(39-h)/2,3,h,primary,2,'声纹'));jump(ask,'chat');tabs(b,0,91,'join');
let area=box(f,'分类与商品',0,263,390,499,paper);
let rail=box(area,'品类',0,0,79,499,'EDF3FC');const cats=['热销','拌面','小吃','饮品','加料'];cats.forEach((s,i)=>{let z=box(rail,s,3,20+56*i,76,51,i?'':paper,9);if(!i)rect(z,0,10,3,31,primary,2);art(z,[2,8,6,7,4][i],6,13,26,24,8);label(z,s,36,0,39,51,13,i?navy:deep,i?1:2);if(i===2||i===4)jump(z,egg?'checkout':'chat')});
label(area,large?'大字菜单':'店里热销',93,4,140,29,15,navy,2);label(area,'图片为 AI 生成',242,5,134,28,10,muted,0,'RIGHT');
let menu=auto(area,'菜单 · 连续商品行',92,36,286,large?456:456,'',0,'VERTICAL');
const items=large?[0,1,2,3]:[0,1,2,3,4,5];
items.forEach((i,j)=>{let h=large?114:76,selected=i===0||(egg&&i===3),sold=i===5,sz=large?18:14;
let z=box(menu,foods[i],0,0,286,h);let ph=dish(z,i,0,large?14:6,large?87:82,large?81:62);if(sold)ph.opacity=.45;
const left=large?99:92;
label(z,foods[i],left,large?13:4,184,large?30:22,sz,navy,2);
if(!i&&!large)chip(z,'招牌',189,5,35,18,peach,orange,10);
label(z,['鱼籽 · 肉酱 · 黄瓜丝','肉酱 · 黄瓜丝','细面 · 葱油','1 个','1 份','1 杯'][i],left,large?43:26,178,large?25:19,large?14:11,muted);
label(z,'¥'+(updated&&i===1?15:price[i]),left,large?68:44,80,large?35:26,large?22:17,orange,2);
if(sold)chip(z,'已售罄',218,42,65,24,bg,muted,11);else{
if(selected){let m=box(z,'减量',195,h-40,34,38);inst(m,'minus',6,7);label(z,'1',230,h-36,19,30,14,navy,2,'CENTER');if(i===3)jump(m,'home')}
let q=box(z,'加购 · '+foods[i],249,h-40,37,38);inst(q,'plus',7,7);if(i===3&&!egg)jump(q,'egg');if(i===0&&!egg)jump(q,'cart0')
}if(j+1<items.length)rule(z,0,h-1,286)
});
let bar=shade(box(f,'结算栏',12,766,366,48,navy,24),.16);label(bar,'¥'+(egg?20:18),51,0,86,48,20,paper,2);label(bar,'已选 '+(egg?2:1)+' 件',126,0,111,48,13,'C9D9F5');
let bag=box(bar,'购物袋',20,16,20,18,'',4,paper);circle(bar,31,5,17,orange);label(bar,egg?'2':'1',31,5,17,17,11,paper,2,'CENTER');
chip(bar,'去结算  ›',248,0,118,48,primary,paper,16,'','',24);jump(bar,egg?'checkout':'single');finish(f)
}
['home','egg','big','updated'].forEach(storefront);
{
let f=screen('chat');head(f,'问小陶','home','11:28',true);const st=box(f,'服务上下文',0,80,390,51,paper);art(st,2,16,6,42,38,12);label(st,'陶仙居  ·  06 桌',67,2,185,45,15,navy,2);chip(st,'堂食',312,11,57,26,mint,green,12);
function bubble(x,y,w,s,me){let n=box(f,me?'顾客':'小陶',x,y,w,44,me?primary:paper,14);label(n,s,12,0,w-24,44,14,me?paper:navy);if(!me)art(f,2,10,y,39,36,15)}
bubble(212,150,162,'有哪几种拌面？',true);bubble(55,210,262,'今天有三种，想试试鱼籽吗？',false);
let list=pane(f,'面食推荐',55,262,318,174);
for(let i=0;i<3;i++){let y=9+i*53;dish(list,i,10,y,53,43);label(list,foods[i],74,y,114,42,13,navy,1);money(list,183,y+7,47,'¥'+price[i],15);if(!i)chip(list,'已选 1 份',240,y+9,66,25,bg,muted,11);else inst(list,'plus',269,y+10)}
bubble(126,453,247,'配点什么？一共不超 20 元。',true);bubble(55,513,253,'加一个卤蛋，刚好 20 元。',false);
let add=pane(f,'建议加购',55,565,318,77);dish(add,3,11,10,67,55);label(add,'卤蛋',89,9,109,23,15,navy,2);label(add,'¥2',89,35,78,28,16,orange,2);chip(add,'加一个',215,21,88,33,primary,paper,13,'egg','',18);
label(f,'菜品图片为 AI 生成',56,645,233,26,11,muted);chip(f,'不要葱',16,680,80,29,paper,deep,13,'egg');chip(f,'换个搭配',106,680,104,29,paper,deep,13,'home');chip(f,'按住说话     〽',16,718,358,39,paper,deep,14);
bottom(f,'返回菜单','home','去结算   ¥18','single')}
function checkOut(k){
let f=screen(k),pack=k==='pack',single=k==='single';head(f,'确认订单',single?'home':'egg','11:28',true);
let t=pane(f,'用餐选择',15,100,360,142);chip(t,'堂食',9,9,167,36,!pack?soft:paper,!pack?primary:muted,15,pack?'checkout':'');chip(t,'打包',184,9,167,36,pack?soft:paper,pack?primary:muted,15,pack?'':'pack');
label(t,'陶仙居鱼籽炸酱面',17,57,229,30,16,navy,2);label(t,pack?'到店自取':'06 桌',240,57,102,30,14,deep,2,'RIGHT');rule(t,16,94,330);row(t,16,96,328,'餐具数量','1 人份','',42);
orderList(f,!single,15,256);const g=single?419:485;
const d=pane(f,'结算信息',15,g,360,184);
[['口味备注','不要葱'],['打包费','¥0'],['优惠券','暂不使用'],['结算方式','到店付款']].forEach(([s,v],i)=>{row(d,16,1+45*i,328,s,v,'',45);if(i!==3)rule(d,16,46+45*i,328)});
note(f,'确认下单后，订单将直接发送到后厨',g+196);let bar=box(f,'应付',0,756,390,88,paper);label(bar,'应付',18,18,51,40,14);label(bar,single?'¥18':'¥20',65,17,107,41,23,orange,2);btn(bar,'确认下单',227,16,147,43,pack?'take':single?'only':'done');finish(f)}
;['checkout','pack','single'].forEach(checkOut);
for(const key of ['done','take','only']){
let f=screen(key),isTake=key==='take',isOnly=key==='only';head(f,'订单详情','orders','11:29',true);
let n=pane(f,'收单凭证',15,100,360,256);tick(n,24,27,38);label(n,'后厨已收单',76,22,262,45,22,navy,2);
label(n,isTake?'打包  ·  取餐号 A029':isOnly?'堂食  ·  06 桌   A030':'堂食  ·  06 桌   A028',24,82,309,40,18,deep,2);
rule(n,20,140,320);rect(n,50,177,260,2,'BAD3FF');['扫码','已提交','后厨收到'].forEach((s,i)=>{circle(n,45+i*126,171,14,primary);label(n,s,i*126,194,105,25,12,deep,1,'CENTER');label(n,['11:28:00','11:28:39','11:28:42'][i],i*126,218,105,20,12,muted,0,'CENTER')});
orderList(f,!isOnly,15,372);note(f,'不要葱   ·   到店付款   ·   收单时间为模拟示例',606);bottom(f,'返回点单','home','查看后厨视角',isTake?'takeK':isOnly?'oneK':'kitchen')}
{
let f=screen('orders');head(f,'我的订单','home');tabs(f,1,82,'join');deck(f,143,'今日订单','演示记录');
for(let [i,k,v,a] of [[0,'done','A028   堂食 · 06桌','¥20'],[1,'take','A029   打包','¥20'],[2,'only','A030   堂食 · 06桌','¥18']]){const n=pane(f,v,14,187+149*i,362,132);label(n,v,16,10,226,34,16,navy,2);chip(n,'已收单',268,14,79,26,mint,green);dish(n,0,16,55,76,61);label(n,i===2?'鱼籽炸酱面':'鱼籽炸酱面 + 卤蛋',102,56,213,28,14,navy,1);label(n,a,102,86,126,27,16,orange,2);label(n,'查看  ›',270,78,71,32,13,primary,1,'RIGHT');jump(n,k)}
note(f,'图片为 AI 生成',658);bottom(f,'继续点餐','home')}

  // 街坊会员
function profile(f){rect(f,0,0,390,128,'FFF8F2');art(f,0,0,0,390,124);stats(f);inst(f,'more',309,30);label(f,'陶仙居',17,31,124,46,32,deep,3);label(f,'街坊会员',19,78,159,27,14,navy,2);tabs(f,2,122)}
function vip(f,points,amt){let n=shade(box(f,'街坊卡 · 已入会',14,176,362,126,deep,15));n.clipsContent=true;art(n,1,0,0,362,126);label(n,'陶仙居',16,9,84,36,24,paper,3);label(n,'街坊卡',106,14,65,29,15,gold,2);label(n,'可用积分',18,59,86,21,12,paper);label(n,'优惠券',108,59,65,21,12,paper);label(n,String(points),17,79,87,37,25,paper,2);label(n,amt+' 张',108,79,76,37,22,paper,2)}
function ticket(f,y,used=false){const n=pane(f,'生日券 · 满 18 减 5',14,y,362,80,used?'EAEEF4':'FFF5E8',12);art(n,3,9,15,47,47,14);label(n,'¥5',62,13,55,49,25,used?muted:orange,2);label(n,'生日券',124,10,124,31,15,navy,2);label(n,used?'本次已抵扣 5 元':'满18可用 · 12月31日到期',124,41,155,24,11,muted);chip(n,used?'已使用':'去使用',278,22,73,33,paper,used?muted:primary,13,used?'redeem':'use',line,17)}
{
let f=screen('join');profile(f);let card=box(f,'街坊卡',14,176,362,111,deep,14);card.clipsContent=true;art(card,1,0,0,362,111);label(card,'陶仙居',19,17,135,41,29,paper,3);label(card,'街坊卡   ·   自愿加入',20,65,185,25,14,gold,1);
let n=pane(f,'会员权益',14,302,362,225);label(n,'街坊权益',17,11,230,31,17,navy,2);
['消费积分','生日券','积分抵扣'].forEach((s,i)=>{let y=51+i*55;art(n,[2,3,5][i],16,y+5,45,40,7);label(n,s,74,y,117,47,15,navy,1);label(n,['实付 1 元积 1 分','满 18 元减 5 元','每 100 分抵 1 元'][i],181,y,164,47,14,muted,0,'RIGHT');if(i!==2)rule(n,72,y+49,270)});
let s=pane(f,'自愿选项',14,541,362,108);row(s,17,5,328,'生日月（选填）','暂不填写');rule(s,16,53,330);row(s,17,54,328,'到店提醒','默认关闭');note(f,'加入会员不代表同意接收消息',662);
chip(f,'会员规则  ·  隐私说明',72,700,248,33,'',primary,14,'account');bottom(f,'暂不加入','home','一键入会','newbie')}
for(const k of ['club','now','used','newbie']){
let f=screen(k),joined=k==='newbie',used=k==='used',on=k==='now';profile(f);vip(f,joined?0:used?34:120,joined||used?0:1);
if(joined){let q=pane(f,'加入成功',14,317,362,113);tick(q,15,28,44);label(q,'入会成功',74,15,253,33,18,navy,2);label(q,'尚未订阅消息，点单不受影响。',74,57,267,27,13,muted);let intro=pane(f,'我的权益',14,444,362,160);row(intro,15,5,330,'消费积分','每实付 1 元积 1 分');row(intro,15,56,330,'生日月','未填写');row(intro,15,106,330,'到店提醒','未订阅');note(f,'演示可切换至有消费记录的模拟老顾客',662);bottom(f,'去点菜','home','查看老顾客示例','club');continue}
ticket(f,315,used);
let n=pane(f,'积分明细',14,407,362,219);label(n,'积分明细',15,7,160,35,16,navy,2);label(n,'最近 3 笔',225,7,119,35,12,muted,0,'RIGHT');
let v=used?[['消费获得','12月18日','+14'],['积分抵扣','12月18日','−100'],['到店消费','12月15日','+20']]:[['到店消费','12月15日','+20'],['到店消费','12月12日','+18'],['到店消费','12月09日','+20']];
v.forEach(([a,b,c],i)=>{let g=box(n,'积分 · '+b,14,44+i*46,332,44);art(g,[2,6,8][i],0,4,40,34,6);label(g,a,52,0,115,44,14,navy,1);label(g,b,170,0,95,44,13,muted);money(g,256,8,74,c,16,c==='−100'?muted:orange);rule(g,2,43,330)});
chip(n,'每 100 积分可抵 1 元',13,186,336,26,soft,deep,12,used?'redeem':'coupon');
let m=pane(f,'会员设置',14,638,362,152);row(m,16,2,330,'生日月','12 月');rule(m,16,50,330);row(m,16,51,330,'到店提醒',on?'微信已订阅':'未订阅',used?'':on?'on':'opt');rule(m,16,100,330);row(m,16,101,330,'会员规则','查看','account');sealNote(f,314,800);finish(f)}
for(const k of ['use','redeem','coupon']){
const f=screen(k),r=k==='redeem',c=k==='coupon';head(f,r?'核销详情':c?'生日券详情':'会员结算',r?'used':'club');
if(c){ticket(f,105);let panel=pane(f,'生日券规则',14,204,362,210);[['适用范围','陶仙居 · 堂食或打包'],['使用条件','满 18 元减 5 元'],['有效期至','12 月 31 日'],['可叠加','每 100 积分抵 1 元']].forEach(([s,v],i)=>{row(panel,15,9+47*i,332,s,v)});note(f,'优惠券核销后不可重复使用',440);bottom(f,'返回','club','去使用','use');continue}
let t=pane(f,'订单状态',15,99,360,66);if(r)tick(t,16,16,32);else art(t,2,11,9,51,46);label(t,r?'已核销   ·   堂食 A036':'堂食   ·   06 桌',69,8,188,46,16,navy,2);chip(t,'模拟订单',262,20,83,26,soft,deep,12);
orderList(f,true,15,178);let n=pane(f,'优惠与实付',15,406,360,153);row(n,15,4,330,'生日券','− ¥5');row(n,15,50,330,'100 积分抵扣','− ¥1');rule(n,13,99,334);label(n,r?'实付金额':'应付金额',15,103,180,43,16,navy,2);money(n,190,112,155,'¥14',21);
let v=pane(f,'积分变动',15,572,360,119);label(v,'积分变动',15,6,187,33,15,navy,2);['原有','抵扣','获得','剩余'].forEach((s,i)=>{label(v,s,10+85*i,42,85,22,12,muted,0,'CENTER');label(v,['120','−100','+14','34'][i],10+85*i,65,85,34,18,i===3?primary:navy,2,'CENTER')});
note(f,r?'生日券已使用，不能重复核销':'确认后使用 1 张券及 100 积分',704);bottom(f,r?'返回会员页':'暂不使用',r?'used':'club',r?'继续点单':'确认核销  ¥14',r?'home':'redeem')}
for(const k of ['opt','on','off']){
let f=screen(k),on=k==='on',off=k==='off';head(f,'到店提醒',on?'now':'club');
const t=pane(f,'订阅意愿',14,99,362,89);art(t,7,16,11,58,62,12);label(t,on?'已主动订阅':off?'已退订全部提醒':'选择提醒方式',86,10,264,34,18,on?green:navy,2);label(t,off?'退订立即生效，积分和券不变。':on?'仅按你选择的方式发送。':'需要你单独同意，默认不发送。',86,45,267,28,13,muted);
let v=pane(f,'接收方式',14,202,362,223);label(v,'接收方式',16,11,212,35,16,navy,2);
['微信服务通知','短信','电话'].forEach((s,i)=>{const row1=box(v,s,15,50+54*i,332,50);label(row1,s,0,0,199,50,15,navy,1);if(i)label(row1,'关闭',230,0,100,50,14,muted,0,'RIGHT');else chip(row1,on?'已订阅':off?'已关闭':'待授权',248,10,82,28,on?mint:bg,on?green:muted,13);if(i<2)rule(row1,0,49,332)});
v=pane(f,'订阅内容',14,441,362,157);row(v,16,6,330,'订阅内容','到店用餐提醒');row(v,16,54,330,'提醒频率','每月 1 次');row(v,16,102,330,'接收时段','11:00 – 12:00');
label(f,'未经同意不发送消息，可随时一键退订。',20,615,350,48,13,muted,0,'CENTER');
if(on){btn(f,'一键退订全部提醒',16,748,358,43,'off',2);finish(f)}else if(off)bottom(f,'返回会员页','club','重新选择方式','opt');else bottom(f,'暂不开启','club','同意接收微信提醒','on')}
{
let f=screen('account');head(f,'会员规则与隐私','join');let t=pane(f,'规则',14,101,362,512);
[['自愿参加','无需入会也可以点单，生日月可不填。'],['消费积分','每实付 1 元积 1 分，100 分抵 1 元。'],['生日券','生日月满 18 元减 5 元，可与积分叠加。'],['消息提醒','默认不订阅，只按同意的方式和时段发送。'],['随时退订','在「到店提醒」一键退订，不影响会员权益。']].forEach(([s,b],i)=>{label(t,s,17,18+96*i,315,30,16,deep,2);label(t,b,17,50+96*i,326,43,14,navy);if(i<4)rule(t,17,99+96*i,326)});
bottom(f,'返回入会','join','查看街坊卡示例','club')}

  // 移动端店主工具
for(const key of ['voice','check','saved']){
const f=screen(key),record=key==='voice',check=key==='check';userStrip(f,record?'语音记账':check?'核对账目':'记账完成','仅店主本人可见','20:16');
if(record){let c=pane(f,'今日摘要',14,145,362,99);label(c,'12 月 18 日   /   已记 3 笔',15,10,310,29,13,muted);label(c,'收入   ¥1,620',15,44,193,39,18,primary,2);label(c,'支出  ¥0',223,44,121,39,16,navy,1,'RIGHT');let list=pane(f,'今日流水',14,258,362,209);label(list,'今日流水',16,8,170,34,16,navy,2);chip(list,'模拟流水',258,11,90,25,bg,muted,12);
for(let i=0;i<3;i++){let y=47+i*51;dish(list,i,14,y,46,38);label(list,foods[i],72,y,122,37,14,navy,1);label(list,['60 碗','30 碗','10 碗'][i],191,y,69,37,13,muted);money(list,261,y+4,82,['+1080','+420','+120'][i],15,deep)}
let w=pane(f,'录音中',14,481,362,251);circle(w,104,26,9,orange);label(w,'正在听    00:06',124,12,191,34,15,deep,2);
for(let i=0;i<55;i++){let h=5+Math.abs(Math.sin(i*.53)*Math.cos(i*.13))*51;rect(w,18+i*6,88-h/2,3,h,primary,2,'波形')}
label(w,'今天进猪肉三百元，面粉一百八十元。',21,138,320,56,18,navy,1);label(w,'识别后可分别修改，再确认入账。',20,195,322,35,13,muted);bottom(f,'取消','day','完成录音','check')
}else if(check){
let t=pane(f,'语音原文',14,147,362,124);chip(t,'▶   6″',14,15,68,29,soft,primary,14);label(t,'语音原文    ·    12 月 18 日',99,13,239,30,14,muted);label(t,'今天进猪肉三百元，面粉一百八十元。',15,54,328,55,15,navy);
deck(f,289,'识别到 2 笔','待确认');
['猪肉','面粉'].forEach((s,i)=>{let a=pane(f,'采购 · '+s,14,331+i*125,362,112);art(a,i?5:4,11,12,88,81);chip(a,'采购支出',117,15,81,25,peach,orange,12);label(a,s,117,49,100,41,17,navy,2);money(a,218,54,124,i?'¥180':'¥300',19);chip(a,'重录',282,12,61,28,bg,primary,12,'voice')});
let q=pane(f,'合计',14,598,362,79);label(q,'本次支出',17,13,114,47,16,navy,2);money(q,179,23,161,'¥480',21);note(f,'点击确认后计入今日流水',690);bottom(f,'重新录音','voice','确认入账（2 笔）','saved')
}else{let q=pane(f,'已入账',14,151,362,222);tick(q,153,29,56);label(q,'两笔采购已入账',8,98,346,38,20,navy,2,'CENTER');label(q,'猪肉 ¥300   +   面粉 ¥180',10,149,342,34,15,muted,1,'CENTER');let p1=pane(f,'收支变化',14,388,362,207);[['今日收入','¥1,620'],['采购支出','¥480'],['收支差额','¥1,140']].forEach(([s,v],i)=>{row(p1,15,6+i*65,332,s,v,'',60,true);if(i<2)rule(p1,15,68+i*65,332)});note(f,'模拟流水   ·   收支差额不等于利润',624);bottom(f,'继续记账','voice','查看电脑端日报','day')}
}
for(const k of ['alert','reply','approve']){
let f=screen(k);userStrip(f,k==='alert'?'差评提醒':k==='reply'?'核对草稿':'确认发送回复','模拟数据',k==='alert'?'12:06':'12:08');
if(k==='alert'){
chip(f,'差评即时提醒已开启   ·   仅提醒店主',15,150,360,40,peach,orange,14);
['少送了一个卤蛋。','酱汁漏出来了。'].forEach((s,i)=>{const n=pane(f,s,15,208+i*208,360,193);
chip(n,i?'已处理':'新差评',16,15,77,28,i?mint:peach,i?green:red,13);label(n,i?'R046   ·   11:42':'R050   ·   12:06',163,15,181,28,13,muted,0,'RIGHT');label(n,s,18,59,322,37,17,navy,2);rule(n,15,115,328);label(n,i?'已回复':'待回复',18,133,165,35,14,muted);
chip(n,i?'返回列表':'去处理  ›',230,128,113,42,i?bg:primary,i?muted:paper,14,i?'inbox':'reply')});
note(f,'评价已匿名，仅向店主展示。',635);bottom(f,'打开电脑端评价列表','inbox')
}else{
let n=pane(f,'匿名评价 R050',14,153,362,117);chip(n,'差评   R050',15,15,110,27,peach,red,12);label(n,'少送了一个卤蛋。',15,52,327,43,17,navy,2);
let g=pane(f,'回复草稿',14,289,362,264);label(g,k==='reply'?'回复草稿':'将公开的回复',17,13,225,38,17,navy,2);chip(g,'未发送',268,17,76,26,peach,orange,12);label(g,replyText,17,64,325,105,16,navy);rule(g,17,192,328);label(g,'✓  未发现个人信息',17,202,323,40,13,green,1);
note(f,'仅模拟发送，不连接外卖平台。',576);bottom(f,k==='reply'?'暂不回复':'返回修改',k==='reply'?'alert':'reply',k==='reply'?'预览回复':'店主确认发送',k==='reply'?'approve':'closeup')
}}

  // 后厨与菜单管理
for(const k of ['kitchen','cook','complete','takeK','oneK','takeMade','oneMade']){
let f=screen(k),packed=k.startsWith('take'),single=k.startsWith('one'),done=k==='complete'||k.endsWith('Made'),working=k==='cook',id=packed?'A029':single?'A030':'A028',mode=packed?'打包  ·  自取':'堂食  ·  06 桌',amount=single?18:20,status=done?'已出餐':working?'制作中':'待制作';
mainNav(f,0,'后厨看板','消息已连接');btn(f,'菜单管理',1220,96,166,43,'manage');sideTabs(f,['厨房队列','菜单管理'],0,['kitchen','manage']);
kpis(f,[['今日收单','28',0],['待制作',working||done?'0':'1',5,orange],['制作中',working?'2':'1',8,primary],['已出餐',done?'27':'26',9,green]]);
const list=pane(f,'后厨队列',52,359,431,462);smallhead(list,'订单队列','提示音已开启');
for(let i=0;i<2;i++){let z=box(list,i?'A027':id,16,89+119*i,399,105,i?paper:soft,11);label(z,i?'A027    打包':id+'   '+mode,14,8,271,42,19,navy,2);chip(z,i?'制作中':status,292,15,88,31,i?soft:paper,i?primary:done?green:orange,14);label(z,i?'11:27:16    /    1 件    /    ¥14':'11:28:42    /    '+(single?'1':'2')+' 件    /    ¥'+amount,15,55,350,35,15,muted)}
tell(list,'本页为单笔订单演示',16,390,398);
let n=pane(f,'厨房小票',501,359,887,462);smallhead(n,id+'     '+mode,done?'已出餐':working?'制作中':'后厨已收单');
chip(n,'口味备注     ·     不要葱',24,86,836,39,peach,'A54A13',15);
for(let i=0;i<(single?1:2);i++){let y=141+65*i;dish(n,i?3:0,24,y,73,53);label(n,i?'卤蛋':'鱼籽炸酱面',114,y,340,54,17,navy,2);label(n,'×1',540,y,90,54,16,muted);money(n,724,y+12,132,i?'¥2':'¥18',18,navy)}
rule(n,24,270,839);label(n,'合计   ¥'+amount,586,276,270,36,19,navy,2,'RIGHT');rect(n,72,326,611,2,'B9D2FC');
['扫码   11:28:00','提交   11:28:39','收单   11:28:42'].forEach((s,i)=>{circle(n,66+304*i,320,14,primary);label(n,s,25+i*304,339,202,28,14,muted)});chip(n,'用时 42 秒',737,314,122,31,soft,primary,14);
btn(n,'顾客端详情',23,394,152,43,packed?'take':single?'only':'done',1);
btn(n,done?'查看菜单':working||packed||single?'标记出餐':'开始制作',670,394,190,43,done?'manage':packed?'takeMade':single?'oneMade':working?'complete':'cook')}
for(const k of ['manage','synced','sold']){
let f=screen(k),newPrice=k!=='manage',stock=k==='sold';
mainNav(f,0,'菜单管理',newPrice?'已同步至点单页':'共 6 个菜品');sideTabs(f,['厨房队列','菜单管理'],1,['kitchen','manage']);btn(f,'预览点单页',1206,96,179,43,stock?'stockmenu':newPrice?'updated':'home',1);
let g=pane(f,'菜品列表',52,215,811,606);smallhead(g,'今日菜单','全部分类');
const v=box(g,'表头',22,83,767,42,bg,7);['菜品','分类','售价','状态','操作'].forEach((s,i)=>label(v,s,[15,288,395,498,635][i],0,112,42,14,muted,1));
foods.forEach((food,i)=>{let y=128+i*76,o=!stock&&i===5;let n=box(g,food,22,y,767,74,i===1?soft:paper,8);let im=dish(n,i,9,10,77,54);if(o)im.opacity=.45;label(n,food,105,0,173,74,15,navy,1);label(n,i<3?'拌面':i===5?'饮品':'小吃',288,0,90,74,14,muted);label(n,'¥'+(i===1&&newPrice?15:price[i]),395,0,83,74,16,navy,2);chip(n,o?'已售罄':'在售',491,22,77,29,o?peach:mint,o?orange:green,13);chip(n,i===5?stock?'标记售罄':'恢复供应':i===1?'编辑价格':'查看',616,18,131,36,'',primary,14,i===5?stock?'synced':'sold':i===1&&!newPrice?'synced':'');if(i!==1)rule(n,8,73,746)});
let a=pane(f,stock?'库存更新':'调价预览',881,215,507,606);smallhead(a,stock?'供应状态':newPrice?'已保存':'编辑菜品');dish(a,stock?5:1,24,95,144,107);
label(a,stock?'酸梅汤':'经典炸酱面',192,107,249,47,21,navy,2);chip(a,'在售',192,159,64,28,mint,green,14);
label(a,'售价（元）',25,236,290,33,15,muted);let field=box(a,'售价',24,277,459,54,bg,9,line);label(field,stock?'5':'15',17,0,391,54,19,navy,2);label(a,stock?'供应状态已恢复':newPrice?'原价 ¥14   →   现价 ¥15':'当前售价 ¥14    ·    修改后 ¥15',24,343,452,37,15,deep,1);rule(a,24,396,459);tell(a,newPrice?'顾客端菜单已更新，已下单金额不变。':'尚未保存。保存时再通知顾客重新确认。',23,432,458);btn(a,'返回后厨',24,525,153,46,'kitchen',1);btn(a,stock?'重新售罄':newPrice?'查看更新后的菜单':'保存并同步',193,525,290,46,stock?'synced':newPrice?'updated':'synced')
}function stocked(k){let f=screen(k),egg=k==='egg',large=k==='big',updated=true;
f.y=6470;mast(f);inst(f,'status',16,100);chip(f,large?'恢复标准版':'Aa  大字版',81,97,97,29,'',deep,13,large?'home':'big');
const b=box(f,'点单面板',0,130,390,717,paper,17);label(b,'06 桌',17,6,94,36,17,navy,2);
let d=auto(b,'就餐方式',132,9,126,30,bg,18);chip(d,'堂食',0,0,63,30,primary,paper,14,'','',17);chip(d,'打包',0,0,63,30,'',muted,14,'pack');
chip(b,updated?'返回管理':'查订单',291,6,85,36,'',primary,13,updated?'sold':'orders');
const ask=box(b,'小陶 · 语音点餐',13,49,364,39,soft,20);art(ask,2,4,2,38,35,17);label(ask,updated?'菜单已更新 · 酸梅汤已恢复供应':'问小陶，今天吃什么？',50,0,266,39,14,deep,1);
[10,17,23,14,9].forEach((h,j)=>rect(ask,306+j*6,(39-h)/2,3,h,primary,2,'声纹'));jump(ask,'chat');tabs(b,0,91,'join');
let area=box(f,'分类与商品',0,263,390,499,paper);
let rail=box(area,'品类',0,0,79,499,'EDF3FC');const cats=['热销','拌面','小吃','饮品','加料'];cats.forEach((s,i)=>{let z=box(rail,s,3,20+56*i,76,51,i?'':paper,9);if(!i)rect(z,0,10,3,31,primary,2);art(z,[2,8,6,7,4][i],6,13,26,24,8);label(z,s,36,0,39,51,13,i?navy:deep,i?1:2);if(i===2||i===4)jump(z,egg?'checkout':'chat')});
label(area,large?'大字菜单':'店里热销',93,4,140,29,15,navy,2);label(area,'图片为 AI 生成',242,5,134,28,10,muted,0,'RIGHT');
let menu=auto(area,'菜单 · 连续商品行',92,36,286,large?456:456,'',0,'VERTICAL');
const items=large?[0,1,2,3]:[0,1,2,3,4,5];
items.forEach((i,j)=>{let h=large?114:76,selected=i===0||(egg&&i===3),sold=false,sz=large?18:14;
let z=box(menu,foods[i],0,0,286,h);let ph=dish(z,i,0,large?14:6,large?87:82,large?81:62);if(sold)ph.opacity=.45;
const left=large?99:92;
label(z,foods[i],left,large?13:4,184,large?30:22,sz,navy,2);
if(!i&&!large)chip(z,'招牌',189,5,35,18,peach,orange,10);
label(z,['鱼籽 · 肉酱 · 黄瓜丝','肉酱 · 黄瓜丝','细面 · 葱油','1 个','1 份','1 杯'][i],left,large?43:26,178,large?25:19,large?14:11,muted);
label(z,'¥'+(updated&&i===1?15:price[i]),left,large?68:44,80,large?35:26,large?22:17,orange,2);
if(sold)chip(z,'已售罄',218,42,65,24,bg,muted,11);else{
if(selected){let m=box(z,'减量',195,h-40,34,38);inst(m,'minus',6,7);label(z,'1',230,h-36,19,30,14,navy,2,'CENTER');if(i===3)jump(m,'home')}
let q=box(z,'加购 · '+foods[i],249,h-40,37,38);inst(q,'plus',7,7);if(i===3&&!egg)jump(q,'egg');if(i===0&&!egg)jump(q,'cart0')
}if(j+1<items.length)rule(z,0,h-1,286)
});
let bar=shade(box(f,'结算栏',12,766,366,48,navy,24),.16);label(bar,'¥'+(egg?20:18),51,0,86,48,20,paper,2);label(bar,'已选 '+(egg?2:1)+' 件',126,0,111,48,13,'C9D9F5');
let bag=box(bar,'购物袋',20,16,20,18,'',4,paper);circle(bar,31,5,17,orange);label(bar,egg?'2':'1',31,5,17,17,11,paper,2,'CENTER');
chip(bar,'去结算  ›',248,0,118,48,primary,paper,16,'','',24);jump(bar,egg?'checkout':'single');finish(f)
}
stocked('stockmenu');

  // 经营账本、备料及复购
for(const k of ['day','week','prep','plan']){
const f=screen(k),day=k==='day',week=k==='week',saved=k==='plan';mainNav(f,1,'经营账本','仅店主本人可见');
chip(f,'30 天模拟流水',822,99,142,37,soft,deep,14);chip(f,day?'2026-12-18':week?'12.12  —  12.18':'12 月 19 日',979,99,191,37,paper,navy,14,'',line);btn(f,'语音记账',1187,95,200,43,'voice');sideTabs(f,['日报','周报','备料建议'],day?0:week?1:2,['day','week','prep']);
if(day||week){kpis(f,[[day?'今日收入':'7 天收入',day?'¥1,620':'¥10,160',0],['采购支出',day?'¥480':'¥2,980',4,orange],['收支差额',day?'¥1,140':'¥7,180',5],[day?'售出面食':'7 天售面',day?'100 碗':'630 碗',8]]);
let a=pane(f,day?'当日流水':'七日趋势',52,358,838,452),b=pane(f,'面食销量',909,358,479,452);smallhead(a,day?'当日流水    ·    共 5 笔':'近 7 天面食销量',day?'全部类型':'日均 90 碗');smallhead(b,day?'面食销量占比':'本周销量');
if(day){
let v=box(a,'列标题',22,84,794,38,bg,7);['项目','类型','数量','金额'].forEach((s,i)=>label(v,s,[15,325,493,686][i],0,89,38,14,muted,1,i===3?'RIGHT':'LEFT'));
[...foods.slice(0,3),'猪肉','面粉'].forEach((s,i)=>{let n=box(a,s,22,128+i*62,794,61);if(i<3)dish(n,i,8,7,66,47);else art(n,i===3?4:5,11,6,59,48,8);label(n,s,89,1,221,59,16,navy,1);chip(n,i<3?'销售':'采购',313,15,71,30,i<3?mint:peach,i<3?green:orange,14);label(n,['60 碗','30 碗','10 碗','—','—'][i],493,0,133,61,16);money(n,618,16,157,['+1,080','+420','+120','−300','−180'][i],18,i<3?primary:orange);if(i!==4)rule(n,12,60,760)});
let colors=[primary,'25BAA6','FF9929'],start=-Math.PI/2;
[.6,.3,.1].forEach((frac,i)=>{let q=circle(b,133,88,211,colors[i],foods[i]);q.arcData={startingAngle:start+.008,endingAngle:start+Math.PI*2*frac-.008,innerRadius:.705};start+=Math.PI*2*frac;circle(b,63,329+i*33,11,colors[i]);label(b,foods[i],88,318+i*33,210,30,15);label(b,['60%','30%','10%'][i],327,318+i*33,78,30,16,navy,2,'RIGHT')});
label(b,'100 碗',174,162,130,38,23,navy,2,'CENTER');label(b,'总销量',174,201,130,24,13,muted,0,'CENTER')
}else{
const q=[80,90,100,80,90,90,100];
[0,25,50,75,100].forEach((val,i)=>{label(a,String(val),15,355-i*60,41,25,13,muted,0,'RIGHT');rule(a,74,368-60*i,731)});
q.forEach((v,i)=>{let x=100+i*103,y=368-2.4*v;rect(a,x,y,49,2.4*v,i===6?primary:'9BBDFB',6,'销量 '+v);label(a,String(v),x-10,y-33,69,30,15,deep,2,'CENTER');label(a,'12/'+(12+i),x-17,378,83,27,14,muted,0,'CENTER')});
[370,190,70].forEach((v,i)=>{let y=96+i*92;dish(b,i,24,y,76,54);label(b,foods[i],119,y,218,29,15,navy,1);money(b,337,y,111,v+' 碗',16,navy);rect(b,119,y+41,331,8,bg,6);rect(b,119,y+41,330*v/370,8,[primary,'25BAA6',orange][i],6,'销量条')});
btn(b,'查看明日备料  ›',23,378,430,45,'prep')}
label(f,'收支差额不等于利润。',52,811,443,26,12,muted)
}else{
const banner=pane(f,'天气与计划',52,218,1336,137);banner.clipsContent=true;art(banner,0,880,0,456,137);chip(banner,'模拟天气',25,19,91,29,soft,deep,13);label(banner,'武汉  ·  小雨',26,57,236,52,25,navy,2);rect(banner,292,29,1,79,line);label(banner,'建议备面',341,25,205,29,16,muted);label(banner,'81 碗',338,51,271,64,36,deep,2);chip(banner,saved?'✓  已保存':'待店主确认',625,52,139,33,saved?mint:peach,saved?green:orange,14);
let n=pane(f,'备料单',52,374,791,446);smallhead(n,'明日备料单',saved?'已保存':'12 月 19 日');
let cols=[230,296,169];lineRow(n,['原料','用量依据','备料量'],22,85,747,43,cols,true);
[['鲜面条','81 碗 × 150 克','12.15 千克'],['黄瓜','81 碗 × 20 克','1.62 千克'],['鱼籽','48 碗 × 8 克','384 克']].forEach((a,i)=>lineRow(n,a,22,129+i*67,747,67,cols));
btn(n,'回到周报',22,370,151,47,'week',1);btn(n,saved?'返回经营日报':'保存清单',557,370,211,47,saved?'day':'plan');
let b=pane(f,'推算依据',862,374,526,446);smallhead(b,'为什么是 81 碗？');
[['近 7 天销量','630 碗'],['日均销量','90 碗'],['小雨预估下调','10%']].forEach(([s,v],i)=>row(b,26,83+54*i,473,s,v,'',52,true));
chip(b,'90 × 0.9 ＝ 81 碗',24,263,478,56,soft,deep,20);label(b,'雨天系数由店主预设。鱼籽面近 7 天卖出 370 碗，\n按相同比例折算，明天约需 48 份鱼籽。',24,330,475,83,15,muted)
}}
{
const f=screen('buyers');mainNav(f,4,'会员复购','模拟数据');chip(f,'11.19  —  12.18    ·    近 30 天',889,99,272,39,paper,navy,14,'',line);btn(f,'切到街坊卡',1189,94,197,44,'club');kpis(f,[['消费会员','200 人',0],['复购会员','76 人',2],['复购率','38%',5,primary],['仅消费一次','124 人',8]],171);
let a=pane(f,'复购频次',52,314,682,484),b=pane(f,'口径',753,314,635,484);smallhead(a,'消费频次分布');smallhead(b,'复购率怎么算？');
let a1=circle(a,39,135,270,'D7E6FF','1 次');a1.arcData={startingAngle:0,endingAngle:2*Math.PI,innerRadius:.71};let a2=circle(a,39,135,270,primary,'2 次及以上');a2.arcData={startingAngle:-Math.PI*.5,endingAngle:Math.PI*.26,innerRadius:.71};
label(a,'200 人',83,239,181,60,28,navy,2,'CENTER');
for(let i=0;i<2;i++){circle(a,349,212+89*i,13,i?primary:'D7E6FF');label(a,i?'2 次及以上':'仅消费 1 次',377,201+89*i,166,32,17,navy,1);money(a,512,202+89*i,127,i?'76 人':'124 人',19,navy);label(a,i?'38%':'62%',377,237+89*i,209,25,15,muted)}
chip(b,'76  ÷  200  =  38%',25,95,585,87,soft,primary,29);
['分子    期内有至少 2 笔有效订单的会员','分母    期内有消费的会员'].forEach((s,i)=>label(b,s,32,210+i*57,559,45,17,navy,1));
label(b,'会员去重，不计取消或全额退款的订单。',33,324,548,40,15,muted);
tell(b,'只展示汇总统计，不显示顾客身份。',24,400,585)
}

  // 评价与图文
for (const k of ['inbox','imported']){
 const f=screen(k),isImport=k==='imported';mainNav(f,2,isImport?'导入结果':'评价管理','匿名模拟数据');btn(f,'差评提醒',1029,97,158,41,'alert',1);btn(f,isImport?'返回评价列表':'导入模拟评价',1206,97,182,41,isImport?'inbox':'imported');
 kpis(f,[['全部评价','50 条',0],['好评','36 条',2,green],['中评','9 条',5,orange],['差评','5 条',9,red]],163);
 let n=pane(f,'匿名评价',52,305,1336,511);smallhead(n,isImport?'已导入 50 条模拟数据，未连接外卖平台':'全部评价   /   最近 6 条','查看新差评  ›','draft');
 let q=box(n,'列标题',22,81,1291,39,bg,7);['编号','评价内容','分类','状态','操作'].forEach((s,i)=>label(q,s,[20,166,765,929,1127][i],0,120,39,14,muted,1));
 ['少送了一个卤蛋。','面有点软。','酱和面分开装了，很方便。','黄瓜丝很脆。','酱汁漏出来了。','份量还行。'].forEach((v,i)=>{
 const m=box(n,'R0'+(50-i),22,126+60*i,1290,59,i?paper:'FFF7F2',8),j=[2,1,0,0,2,1][i];
 label(m,'R0'+(50-i),19,0,125,59,15,navy,1);label(m,v,165,0,549,59,16,navy,i?0:2);
 chip(m,['好评','中评','差评'][j],755,15,70,28,[mint,peach,'FFF0ED'][j],[green,orange,red][j],13);
 label(m,i<2?'待回复':'已回复',930,0,144,59,15,i<2?orange:green,1);
 if(i===0)chip(m,'查看详情  ›',1110,12,135,35,primary,paper,14,'draft');else label(m,'模拟样本',1128,0,140,59,14,muted);
 if(i&&i!==5)rule(m,13,58,1250)
 }) }
for(const k of ['draft','confirm','receipt','closeup']){
 const f=screen(k),done=k==='receipt'||k==='closeup',alert=k==='closeup';mainNav(f,2,done?'回复记录':'回复助手','演示模式');btn(f,'返回列表',1218,98,166,41,'inbox',1);
 if(!done){
 let a=pane(f,'匿名评价 R050',52,171,471,643);smallhead(a,'评价详情');
 chip(a,'差评',25,98,73,29,'FFEDE9',red,13);label(a,'R050   ·   12:06',115,93,311,38,15,muted);label(a,'“少送了一个卤蛋。”',23,150,423,56,21,navy,2);rule(a,23,230,420);row(a,24,253,414,'问题标签','漏送餐品');row(a,24,310,414,'状态','待回复');tell(a,'建议先核对打包清单。',23,406,424);label(a,'本页评价为匿名模拟场景。\n不读取真实用户身份。',28,542,404,63,14,muted);
 let b=pane(f,'回复草稿',541,171,847,643);smallhead(b,'回复草稿');chip(b,'未发送',719,19,97,32,peach,orange,14);
 label(b,'回复语气',26,92,101,42,15,muted);chip(b,'自然',135,96,94,34,soft,primary,14);label(b,'简短      诚恳',255,93,239,41,15,muted);
 let g=box(b,'可编辑回复',24,154,797,202,'FBFDFF',12,'BDD2F5');label(g,replyText,24,19,745,91,18,navy);label(g,'草稿   ·   可修改',23,153,337,33,14,muted);
 label(b,'✓  未发现个人信息',523,376,297,40,15,green,1,'RIGHT');tell(b,'只生成回复草稿，必须由店主确认后才会发送。',26,432,795);
 btn(b,'暂不回复',463,559,158,47,'inbox',1);btn(b,'预览回复',638,559,179,47,k==='confirm'?'draft':'confirm');
 if(k==='confirm'){let cover=rect(f,0,0,1440,900,navy,0,'遮罩');cover.opacity=.49;const q=pane(f,'发送确认',408,219,624,454);smallhead(q,'确认发送回复？');chip(q,'模拟评价  R050',24,95,156,33,bg,navy,14);label(q,'少送了一个卤蛋。',198,92,373,40,16,navy,1);
 let x=box(q,'将公开的回复',24,151,576,118,bg,9);label(x,replyText,19,9,540,100,16);
 label(q,'✓  已检查个人信息     ·     仅模拟发送，不连接真实平台',28,289,568,44,15,green);btn(q,'返回修改',250,377,151,46,'draft',1);btn(q,'店主确认发送',414,377,183,46,'receipt')}
 }else{
 let s=pane(f,'发送状态',52,170,1336,94,mint);tick(s,24,27,40);label(s,'已模拟发送',82,16,258,60,22,green,2);label(s,'未向真实平台发送消息',333,16,559,61,16,green,1);
 let l=pane(f,'回复详情',52,284,786,529);smallhead(l,'回复详情');chip(l,'模拟评价  R050',25,103,157,31,bg,muted,14);label(l,'少送了一个卤蛋。',24,152,715,44,18,navy,1);rule(l,24,215,738);label(l,'店主回复',24,235,504,43,17,navy,2);
 let x=box(l,'发送正文',24,293,738,122,soft,12);label(x,replyText,17,12,699,93,17);label(l,'✓  个人信息检查通过',26,445,596,43,15,green,1);
 let m=pane(f,'处理记录',857,284,531,529);smallhead(m,'处理记录');rect(m,51,128,2,234,'C8EADD');
 ['收到差评','提醒店主','店主确认','模拟发送'].forEach((s,i)=>{tick(m,38,111+i*77,28);label(m,s,87,103+i*77,195,44,17,navy,1);label(m,['12:06:00','12:06:01','12:08:12','12:08:13'][i],296,105+i*77,193,42,16,muted,0,'RIGHT')});
 btn(m,alert?'返回手机提醒':'返回评价列表',25,438,480,48,alert?'alert':'inbox')
 }}
for(const k of ['gallery','posts']){
 const f=screen(k),post=k==='posts';mainNav(f,3,'门店图文','AI 生成');sideTabs(f,['海报与菜单','小红书图文'],post?1:0,['gallery','posts']);btn(f,post?'海报与菜单':'查看六张图文',1186,95,201,43,post?'gallery':'posts',1);
 if(!post){
 ['鱼籽炸酱面','拌开这一碗','门店菜单'].forEach((s,i)=>{const r=pane(f,s,52+i*450,220,436,597);let art1=pic(r,'AI 生成 · 原图',i+1,37,20,362,501);art1.fills=[{type:'IMAGE',scaleMode:'FIT',imageHash:H[i+1]}];label(r,s,21,530,263,46,19,navy,2);chip(r,i===2?'菜单预览':'A2 竖版预览',284,539,133,31,bg,primary,13);jump(r,'poster'+(i+1))})
 }else{
 ['在武汉，吃碗鱼籽炸酱面','一勺鱼籽','浇上热乎的肉酱','从碗底翻一翻','20 元，配个卤蛋','打包，酱面分开'].forEach((s,i)=>{let n=pane(f,s,52+i%3*450,221+Math.floor(i/3)*305,436,288);
 pic(n,'AI 生成 · 图文 '+(i+1),i+4,14,16,192,256,null,7);chip(n,i?'正文图  0'+(i+1):'01   封面',225,22,100,28,soft,deep,12);label(n,s,225,64,194,59,18,navy,2);label(n,['橙亮的鱼籽、肉酱和黄瓜丝，\n拌开之前，先看一眼这一碗。','留半勺鱼籽，拌完再放回去。\n轻轻一咬，啵！','肉酱沿着勺边落下来，\n酱汁钻进面条的缝里。','筷子伸到碗底，挑起再松开，\n让每根面都裹上酱。','鱼籽炸酱面 18 元，\n再配一枚卤蛋 2 元。','先把面挑松，倒入肉酱，\n再加黄瓜丝和鱼籽。'][i],225,130,200,79,13,muted);label(n,'查看原图    ›',225,226,180,37,14,primary,1);jump(n,'poster'+(i+4))})
 }}
for(let i=1;i<=9;i++){
let k='poster'+i,f=screen(k);const n=pic(f,'AI 生成 · 视觉原稿',i,156,30,1128,816);n.fills=[{type:'IMAGE',scaleMode:'FIT',imageHash:H[i]}];btn(f,'‹  返回图文',39,33,147,46,i<=3?'gallery':'posts',1);label(f,'0'+i+'   /   09',1242,33,139,46,17,deep,2,'RIGHT');chip(f,'上一张',37,419,125,49,paper,primary,16,'poster'+(i===1?9:i-1),line,15);chip(f,'下一张',1276,419,125,49,paper,primary,16,'poster'+(i===9?1:i+1),line,15);label(f,'陶仙居    /    视觉预览    ·    图片由 AI 生成',368,848,704,37,14,muted,1,'CENTER')
}

  // 演示目录与加购场景
{
const f=screen('start');f.x=160;f.y=-1020;f.cornerRadius=20;
art(f,0,0,0,1440,452);label(f,'陶仙居',66,69,387,136,108,deep,3);chip(f,'陶',419,119,48,49,'B6331D',paper,28);
label(f,'鱼 籽 炸 酱 面',72,211,493,58,32,navy,2);label(f,'青花江城   /   门店交互原型',74,297,536,51,25,deep,1);
const body=box(f,'场景导航',0,412,1440,488,paper,32);label(body,'选择一个场景开始体验',54,23,666,70,26,navy,2);
label(body,'模拟数据   ·   图片由 AI 生成',909,31,474,55,15,muted,0,'RIGHT');
let deck1=auto(body,'五题入口',52,108,1336,242,'',0,'HORIZONTAL',19);
const routes=[['17','扫码点单','从 06 桌到后厨',2,'home'],['18','语音账本','收支日报与明日备料',5,'voice'],['19','评价回复','由店主确认后再发出',9,'inbox'],['20','门店图文','两张海报与六张图文',8,'gallery'],['21','街坊会员','入会、核销与一键退订',3,'join']];
for(const [i,[num,title1,sub,icon,key]] of routes.entries()){
let n=shade(box(deck1,num+' / '+title1,0,0,252,241,paper,17,line));chip(n,'# '+num,17,17,67,29,soft,primary,14);art(n,icon,131,13,102,89,12);
label(n,title1,19,104,216,42,23,navy,2);label(n,sub,19,150,216,31,15,muted);label(n,'进入体验     →',19,191,185,34,15,primary,2);jump(n,key)}
label(body,'店主快捷入口',54,375,156,52,16,navy,2);
[['后厨看板','kitchen'],['改价售罄','manage'],['经营日报','day'],['差评提醒','alert'],['复购统计','buyers']].forEach(([s,k],i)=>chip(body,s,226+190*i,382,170,40,soft,deep,15,k));
label(body,'点击店招或右上角胶囊返回目录',822,435,562,28,12,muted,0,'RIGHT')
}
{
const f=screen('empty');f.y=6470;head(f,'已选菜品','home','11:28',true);let n=pane(f,'空餐篮',15,114,360,270);art(n,2,112,24,137,120,14);label(n,'餐篮还是空的',12,151,336,37,19,navy,2,'CENTER');label(n,'还未下单，选好菜品再结算。',14,197,331,32,14,muted,0,'CENTER');
let v=pane(f,'店里热销',15,403,360,121);dish(v,0,16,20,106,80);label(v,foods[0],136,19,208,36,16,navy,2);label(v,'¥18',136,58,86,33,16,orange,2);chip(v,'加一份',245,52,98,37,primary,paper,14,'home');
note(f,'图片为 AI 生成',551);bottom(f,'问问小陶','chat','加一碗鱼籽面','home')}
for(const [i,food] of [0,1,2,4].entries())for(const success of [false,true]){
const k=(success?'slip':'cart')+i,f=screen(k);f.y=6470+(success?920:0);head(f,success?'后厨已收单':'核对加购',success?'orders':'home','11:28',true);
let a=pane(f,'订单摘要',14,104,362,107);art(a,success?9:2,16,14,86,76,10);label(a,success?'后厨已收到订单':'已加购 1 份',118,13,223,44,18,navy,2);label(a,'堂食  ·  06 桌    /    '+(success?'A0'+(31+i):'到店付款'),118,61,219,30,14,muted);
let v=pane(f,'订单明细',14,229,362,303);label(v,'已选 2 件',16,9,269,39,16,navy,2);const total=price[0]+price[food];
for(let [j,index] of [0,food].entries()){let y=55+j*83;dish(v,index,16,y,86,65);label(v,foods[index],116,y+4,155,31,15,navy,1);label(v,'×1',116,y+35,75,23,13,muted);money(v,265,y+15,77,'¥'+price[index],16,navy)}
rule(v,16,226,331);label(v,'合计',16,238,113,51,15,navy,1);money(v,207,248,137,'¥'+total,21);
note(f,'图片由 AI 生成    /    模拟下单',559);
if(success){chip(f,'订单已送到后厨，请稍候',16,631,357,42,mint,green,14);bottom(f,'返回点单','home','演示目录','start')}
else bottom(f,'移除加购','home','确认下单  ¥'+total,'slip'+i)
}

  // 返回目录和点单页的补充热区
  for (const [key,f] of Object.entries(refs)) {
    if (key === 'start' || key.startsWith('poster')) continue;
    const back = defs[key][3]
      ? f.findOne(n => n.type === 'TEXT' && n.characters === '陶仙居')
      : f.findOne(n => n.name === 'more' || n.name === '操作 · •••   |   ◎');
    if (!back) throw Error('未找到返回入口：' + key);
    jump(back, 'start');
  }
  for (const key of ['home', 'big']) {
    const frame = refs[key];
    jump(frame.findOne(n => n.name === '减量'), 'empty');
    for (const [i,j] of (key === 'home' ? [[1,1],[2,2],[4,3]] : [[1,1],[2,2]])) {
      jump(frame.findOne(n => n.name === '加购 · ' + foods[i]), 'cart' + j);
    }
  }
  return {built, edges, entries, createdNodeIds};
}
