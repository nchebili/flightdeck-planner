import test from 'node:test'
import assert from 'node:assert/strict'
import {demoState,newState,loadState,saveState,STORAGE_KEY} from '../src/state.js'
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)}}
test('new state contains no demo events or credentials',()=>{const s=newState();assert.equal(s.demo,false);assert.deepEqual(s.busy,{manual:[],ics:[],google:[]});assert.equal(s.googleClientId,'');assert.equal(s.history.length,0)})
test('demo is explicitly labeled, state persists and corrupted storage recovers',()=>{
  const store=storage(),d=loadState(store);assert.equal(d.demo,true)
  const fresh=newState();fresh.tasks[0].done=10;saveState(fresh,store)
  assert.equal(loadState(store).tasks[0].done,10)
  store.setItem(STORAGE_KEY,'invalid json')
  assert.equal(loadState(store).demo,true)
})
