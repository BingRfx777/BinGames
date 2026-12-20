(function(root){
'use strict';
const MAX_WORD_LENGTH=15;
// Keep the storage key for previously imported dictionaries on the same origin.
const STORAGE_KEY='bingscrabble-dictionary-v1';
function normalize(value){
 const text=String(value??'').trim().replace(/^"|"$/g,'');
 return /^[a-zA-Z]{2,15}$/.test(text)?text.toUpperCase():'';
}
function parse(text,isCsv=false){
 const result=new Set();
 let first=true;
 for(const raw of String(text).replace(/^\uFEFF/,'').split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith('#'))continue;
  const cells=isCsv?line.split(','):[line];
  if(first&&isCsv&&cells.length===1&&/^"?words?"?$/i.test(cells[0].trim())){first=false;continue;}
  first=false;
  for(const cell of cells){const word=normalize(cell);if(word)result.add(word);}
 }
 return [...result].sort();
}
function fingerprint(words){
 let h=2166136261;
 for(const word of words){for(const c of word+'\n'){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}}
 return (h>>>0).toString(16);
}
function make(builtin,config){
 const mode=config?.mode;
 const words=Array.isArray(config?.words)?[...new Set(config.words.map(normalize).filter(Boolean))].sort():[];
 if(!['custom','combined'].includes(mode)||!words.length)return {id:'built-in',name:'Built-in English',mode:'built-in',words:new Set(builtin),importedCount:0,config:null};
 const set=new Set(mode==='combined'?[...builtin,...words]:words);
 const name=String(config.name||'Imported word list').slice(0,150);
 return {id:mode+':'+words.length+':'+fingerprint(words),name,mode,words:set,importedCount:words.length,config:{mode,name,words}};
}
function read(storage,builtin){
 try{return make(builtin,JSON.parse(storage.getItem(STORAGE_KEY)||'null'));}
 catch{return make(builtin,null);}
}
function persist(storage,info){
 try{if(info.config)storage.setItem(STORAGE_KEY,JSON.stringify(info.config));else storage.removeItem(STORAGE_KEY);return true;}
 catch{return false;}
}
const api={MAX_WORD_LENGTH,STORAGE_KEY,normalize,parse,make,read,persist};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BingDictionary=api;
})(typeof window==='undefined'?globalThis:window);
