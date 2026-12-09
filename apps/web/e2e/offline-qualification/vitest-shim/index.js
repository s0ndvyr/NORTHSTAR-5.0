import assert from "node:assert/strict";
import util from "node:util";
const tests=[]; let afters=[]; let prefix=[];
export const describe=(n,f)=>{prefix.push(n);f();prefix.pop();};
const mk=(n,f)=>tests.push({name:[...prefix,n].join(" > "),f});
export const it=Object.assign(mk,{each:cases=>(tpl,f)=>cases.forEach(c=>{const a=Array.isArray(c)?c:[c];let i=0;mk(tpl.replace(/%[sd]/g,()=>String(a[i++])),()=>f(...a));})});
export const test=it;
export const afterEach=f=>afters.push(f);
const saved=new Map();
export const vi={stubGlobal:(k,v)=>{if(!saved.has(k))saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});},
 unstubAllGlobals:()=>{for(const [k,d] of saved){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}saved.clear();}};
const ASYM=Symbol("asym");
const match=(a,e)=>{if(e&&e[ASYM])return e.test(a);if(e&&typeof e==="object"&&!Array.isArray(e)){if(a==null||typeof a!=="object")return false;return Object.keys(e).every(k=>match(a[k],e[k]));}
 if(Array.isArray(e))return Array.isArray(a)&&a.length===e.length&&e.every((x,i)=>match(a[i],x));return util.isDeepStrictEqual(a,e);};
const eq=(a,e)=>{ if(e&&e[ASYM])return e.test(a); return util.isDeepStrictEqual(a,e)};
const M=(a,neg)=>{const chk=(ok,msg)=>{if(neg?ok:!ok)throw new assert.AssertionError({message:(neg?"NOT ":"")+msg+" | actual="+util.inspect(a,{depth:3,maxStringLength:200})});};
 return {toBe:e=>chk(Object.is(a,e),"toBe "+util.inspect(e)),toEqual:e=>chk(eq(a,e),"toEqual "+util.inspect(e,{depth:3})),toStrictEqual:e=>chk(eq(a,e),"toStrictEqual"),
 toMatchObject:e=>chk(match(a,e),"toMatchObject "+util.inspect(e,{depth:3})),toHaveLength:n=>chk(a?.length===n,"toHaveLength "+n),toBeGreaterThan:n=>chk(a>n,"> "+n),toBeGreaterThanOrEqual:n=>chk(a>=n,">= "+n),toBeLessThan:n=>chk(a<n,"< "+n),
 toBeCloseTo:(e,d=2)=>chk(Math.abs(a-e)<Math.pow(10,-d)/2,"toBeCloseTo "+e),toBeNull:()=>chk(a===null,"null"),toBeTruthy:()=>chk(!!a,"truthy"),toBeFalsy:()=>chk(!a,"falsy"),toBeUndefined:()=>chk(a===undefined,"undefined"),toBeDefined:()=>chk(a!==undefined,"defined"),toBeNull:()=>chk(a===null,"null"),
 toContain:e=>chk(a.includes(e),"toContain"),toThrow:()=>{let t=false;try{a()}catch{t=true}chk(t,"toThrow")},toBeInstanceOf:c=>chk(a instanceof c,"instanceof")};};
export const expect=Object.assign(a=>{const m=M(a,false);m.not=M(a,true);m.resolves=new Proxy({},{get:(_,k)=>async(...x)=>{const v=await a;const mm=M(v,false);return mm[k](...x);}});return m;},
 {stringContaining:s=>({[ASYM]:1,test:a=>typeof a==="string"&&a.includes(s)}),objectContaining:o=>({[ASYM]:1,test:a=>match(a,o)}),any:c=>({[ASYM]:1,test:a=>a instanceof c||typeof a===c.name.toLowerCase()})});
globalThis.__run=async()=>{let p=0,f=0;for(const t of tests){try{await t.f();p++;}catch(e){f++;console.log("FAIL:",t.name,"\n   ",String(e.message).split("\n")[0]);}finally{for(const a of afters)a();}}console.log(`\nSHIM RESULT: ${p} passed, ${f} failed, ${tests.length} total`);process.exit(f?1:0);};
