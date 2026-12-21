import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPages,sessionLabel} from '../device-check.mjs';
test('Solo la sessione Google corrente conferma il metodo',()=>{
 assert.match(sessionLabel('google.com'),/Sessione Google attiva/);
 for(const provider of [null,undefined,'password','anonymous'])assert.doesNotMatch(sessionLabel(provider),/Sessione Google attiva/);
});
test('Prova lettore a larghezza telefono, verifica spostamento e ritorno',()=>{
 for(const delta of [0,390,780]){
  let page=0;
  const nodes={overlay:{hidden:false},page:{clientWidth:390},columns:{textContent:'Prologo',getBoundingClientRect:()=>({left:-page*delta})},position:{get textContent(){return 'Pagina '+(page+1)}},forward:{click(){page++}},back:{click(){page--}}};
  const doc={getElementById:name=>nodes[name.slice(7)]};
  assert.equal(checkPages(doc),delta===390);assert.equal(page,0);
  nodes.overlay.hidden=true;assert.equal(checkPages(doc),false);
 }
});
