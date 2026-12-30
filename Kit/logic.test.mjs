import test from 'node:test'
import assert from 'node:assert/strict'
import {suggestLink,comparePeriods,distanceM} from '../environment-logic'
const a={id:'a',category:'air',observedAt:'2025-01-02T05:00:00Z',point:{lat:19,lng:72},tags:['Smoke'],closedAt:null}
const b={...a,id:'b',observedAt:'2025-01-02T03:00:00Z'}
const p={radiusM:500,duplicateHours:6,recurrenceDays:30,minOverlap:0.5}
test('distance and overlap',()=>{assert.equal(distanceM(a.point,a.point),0);assert.equal(suggestLink(a,b,p).kind,'duplicate');assert.equal(suggestLink(a,{...b,tags:['dust']},p),null)})
test('recurrence after closure',()=>assert.equal(suggestLink(a,{...b,closedAt:'2025-01-02T04:00:00Z'},p).kind,'recurrence'))
test('unlocated and cross-domain reports',()=>{assert.equal(suggestLink({...a,point:null},b,p),null);assert.equal(suggestLink({...a,category:'water'},b,p),null)})
const hr=3600000
const rows=[4,6,2,3].map((value,i)=>({series:'s',at:new Date((i-2)*hr).toISOString(),value,verified:true}))
const compare=r=>comparePeriods(r,'s',new Date(0).toISOString(),hr,2,1)
test('matched periods only',()=>{assert.equal(compare(rows).percentChange,-50);assert.equal(compare(rows.slice(1)).available,false)})
test('zero and incompatible units',()=>{assert.equal(compare(rows.map(r=>({...r,value:0}))).percentChange,null);assert.equal(compare(rows.map(r=>({...r,series:'other'}))).available,false)})
