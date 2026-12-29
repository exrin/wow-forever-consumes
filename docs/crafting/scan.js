// Reads the addon files WoW saves. parseLua, cbor and unpackRealm match the raid consumables page.
function parseLua(s){let i=0;const n=s.length;
  const ws=()=>{for(;;){while(i<n&&s.charCodeAt(i)<=32)i++;if(s[i]==='-'&&s[i+1]==='-'){if(s[i+2]==='['&&s[i+3]==='['){const e=s.indexOf(']]',i);i=e<0?n:e+2}else{const e=s.indexOf('\n',i);i=e<0?n:e+1}}else break}};
  const ESC={n:'\n',t:'\t',r:'\r',a:'\x07',b:'\b',f:'\f',v:'\v'};
  const str=()=>{const q=s[i++];let o='';while(i<n&&s[i]!==q){if(s[i]==='\\'){i++;const c=s[i];
      if(c>='0'&&c<='9'){let d='';while(d.length<3&&s[i]>='0'&&s[i]<='9')d+=s[i++];o+=String.fromCharCode(+d&255)}
      else if(c==='x'){o+=String.fromCharCode(parseInt(s.substr(i+1,2),16));i+=3}
      else if(c==='\n'||c==='\r'){o+='\n';i++;if((s[i]==='\n'||s[i]==='\r')&&s[i]!==c)i++}
      else if(c==='z'){i++;while(i<n&&s.charCodeAt(i)<=32)i++}
      else{o+=ESC[c]??c;i++}}else o+=s[i++]}i++;return o};
  const val=()=>{ws();const c=s[i];
    if(c==='"'||c==="'")return str();
    if(c==='{'){i++;const o={};let k=1;for(;;){ws();if(s[i]==='}'){i++;return o}
      let key;if(s[i]==='['){i++;key=val();ws();i++;ws();i++;o[key]=val()}
      else{const m=/^[A-Za-z_]\w*\s*=(?!=)/.exec(s.slice(i,i+80));if(m){i+=m[0].length;o[m[0].replace(/\s*=$/,'')]=val()}else o[k++]=val()}
      ws();if(s[i]===','||s[i]===';')i++}}
    const m=/^-?[\d.]+(e[+-]?\d+)?|^true|^false|^nil/.exec(s.slice(i,i+40));if(!m){i++;return null}i+=m[0].length;
    return m[0]==='true'?true:m[0]==='false'?false:m[0]==='nil'?null:+m[0]};
  const out={};while(i<n){ws();const m=/^[A-Za-z_]\w*/.exec(s.slice(i,i+120));if(!m){i++;continue}i+=m[0].length;ws();if(s[i]!=='='){continue}i++;out[m[0]]=val()}return out}
// CBOR (RFC 8949) decoder over a byte string (one char per byte). Byte strings come back as strings, like Lua.
function cbor(b){let i=0;const u8=()=>b.charCodeAt(i++)&255;
  const len=ai=>{if(ai<24)return ai;if(ai===24)return u8();if(ai===25)return u8()*256+u8();if(ai===26){let v=0;for(let k=0;k<4;k++)v=v*256+u8();return v}if(ai===27){let v=0;for(let k=0;k<8;k++)v=v*256+u8();return v}if(ai===31)return -1;throw Error('bad CBOR')};
  const utf=x=>{try{return decodeURIComponent(escape(x))}catch(e){return x}};
  const fl=(nb)=>{const dv=new DataView(new ArrayBuffer(8));for(let k=0;k<nb;k++)dv.setUint8(k,u8());return nb===2?half(dv.getUint16(0)):nb===4?dv.getFloat32(0):dv.getFloat64(0)};
  const half=h=>{const e=(h>>10)&31,f=h&1023,s=h>>15?-1:1;return e===0?s*f*2**-24:e===31?(f?NaN:s*Infinity):s*(1+f/1024)*2**(e-15)};
  const item=()=>{const ib=u8(),mt=ib>>5,ai=ib&31;
    if(mt===7){if(ai===20)return false;if(ai===21)return true;if(ai===22||ai===23)return null;if(ai===25)return fl(2);if(ai===26)return fl(4);if(ai===27)return fl(8);if(ai===31)return BRK;return null}
    const L=len(ai);
    if(mt===0)return L;if(mt===1)return -1-L;
    if(mt===2||mt===3){let o;if(L<0){o='';for(;;){const x=item();if(x===BRK)break;o+=x}}else{o=b.substr(i,L);i+=L}return mt===3?utf(o):o}
    if(mt===4){const a={};let k=1;if(L<0){for(;;){const x=item();if(x===BRK)break;a[k++]=x}}else for(let j=0;j<L;j++)a[k++]=item();return a}
    if(mt===5){const o={};const one=()=>{const k=item();if(k===BRK)return false;o[k]=item();return true};if(L<0){while(one());}else for(let j=0;j<L;j++)one();return o}
    if(mt===6)return item();throw Error('bad CBOR')};
  const BRK={};return item()}
// Auctionator keeps realms other than the current one packed: {serialized=true, [1]="<CBOR>", [2]=...}; old versions packed each item too.
function unpackRealm(raw,depth=0){if(depth>4)return {};
  if(typeof raw==='string'){let d;try{d=cbor(raw)}catch(e){return {}}return d&&typeof d==='object'&&d.serialized?unpackRealm(d,depth+1):(d&&typeof d==='object'?d:{})}
  if(!raw||typeof raw!=='object')return {};
  if(raw.serialized||typeof raw[1]==='string'){const out={};for(let k=1;raw[k]!=null;k++)Object.assign(out,typeof raw[k]==='object'&&!raw[k].serialized&&typeof raw[k][1]!=='string'?raw[k]:unpackRealm(raw[k],depth+1));return out}
  return raw}
// Reads every realm in Auctionator.lua: {realm: {items: Map(id -> {price, listed, day, usual, usualListed, history}), day}}.
// Auctionator keeps m = the lowest price at the last scan, and for each day h/l = the highest and lowest
// of those prices and a = how many were listed. Days count from its own start date.
function readAuctionator(txt){const db=parseLua(txt).AUCTIONATOR_PRICE_DATABASE;if(!db)return null;const realms={};
  for(let[realm,v]of Object.entries(db)){if(realm.startsWith('__'))continue;
    const items=new Map();let newest=0;
    for(let[key,e]of Object.entries(unpackRealm(v))){
      const id=String(key).match(/^(?:[a-z]+:)?(\d+)/)?.[1];if(!id)continue;
      if(typeof e==='string'){try{e=cbor(e)}catch(x){continue}}
      const price=typeof e==='number'?e:+e?.m;if(!(price>0))continue;
      const high=e?.h||{},low=e?.l||{},listed=e?.a||{};
      const days=Object.keys(high).map(Number).filter(d=>d>0).sort((a,b)=>b-a),day=days[0]||0;
      const history=days.slice(0,15).map(d=>({day:d,price:+(low[d]??high[d]),listed:listed[d]==null?null:+listed[d]})).filter(x=>x.price>0);
      const middle=a=>{a.sort((x,y)=>x-y);return a[a.length>>1]},past=history.filter(x=>x.day!==day).map(x=>x.price),counts=history.map(x=>x.listed).filter(x=>x!=null);
      newest=Math.max(newest,day);
      // Gear can also be filed by item level or suffix. The plain item wins, then the cheapest.
      const plain=/^(i:)?\d+$/.test(key),had=items.get(+id);if(had&&!plain&&(had.plain||had.price<=price))continue;
      items.set(+id,{plain,price,day,listed:listed[day]==null?null:+listed[day],usual:past.length>2?middle(past):null,usualListed:counts.length?middle(counts):null,history})}
    if(items.size)realms[realm]={items,day:newest}}
  return realms}
// Reads characters from TradeSkillMaster.lua, if TSM is installed: profession skills and the recipes
// each one knows. TSM only records a profession after its window has been opened.
const PROFESSIONS=['Engineering','Alchemy'];
function readTSM(txt){const db=parseLua(txt).TradeSkillMasterDB;if(!db)return [];const chars={};
  const who=(name,realm)=>chars[name+'|'+realm]=chars[name+'|'+realm]||{name,realm,skills:{},spells:new Set()};
  for(const[key,v]of Object.entries(db)){if(!v||typeof v!=='object')continue;
    const[scope,where,,field]=key.split('@');
    if(field==='crafts'){for(const[k,c]of Object.entries(v)){const spell=String(k).match(/\d+/)?.[0];
        if(!spell||!PROFESSIONS.includes(c?.profession))continue;
        for(const p of Object.keys(c.players||{}))who(p,where.replace(/^\w+ - /,'')).spells.add(+spell)}}
    else if(field==='playerProfessions'){
      const one=(name,realm,profs)=>{for(const p of PROFESSIONS)if(+profs?.[p]?.level)who(name,realm).skills[p]=+profs[p].level};
      if(scope==='s'){const[name,,...realm]=where.split(' - ');one(name,realm.join(' - '),v)}
      else for(const[name,profs]of Object.entries(v))one(name,where.replace(/^\w+ - /,''),profs)}}
  return Object.values(chars).filter(c=>Object.keys(c.skills).length||c.spells.size)}
// Reads one of TradeSkillMaster's public price files. The region file has sales and the realm file has prices.
function readMarket(txt){const lines=txt.trim().split(/\r?\n/),head=lines[0].split(',');
  if(head[0]!=='itemId'||head[1]!=='name')return null;
  const items=new Map();let updated='';
  for(const line of lines.slice(1)){const c=line.split(','),row={},id=+c[0];if(!id)continue;
    // Names can hold commas, so count the columns from the end.
    for(let k=2;k<head.length;k++)row[head[k]]=c[c.length-head.length+k];
    if(row.updatedAt>updated)updated=row.updatedAt;
    delete row.updatedAt;for(const k in row)row[k]=+row[k];items.set(id,row)}
  return {kind:head.includes('soldPerDay')?'region':'realm',items,updated}}
// Files are read as raw bytes (one char per byte) because Auctionator's packed data is binary.
async function bytesOf(x){const a=x instanceof Uint8Array?x:new Uint8Array(x);let s='';for(let j=0;j<a.length;j+=32768)s+=String.fromCharCode.apply(null,a.subarray(j,j+32768));return s}

if(typeof module!=='undefined')module.exports={parseLua,cbor,readAuctionator,readTSM,readMarket,bytesOf};
