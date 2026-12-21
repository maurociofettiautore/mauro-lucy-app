import test from 'node:test';
import assert from 'node:assert/strict';
import {extractPrologue} from '../prologue.mjs';
test('Solo il prologo, fino al primo capitolo',()=>{
  for(const n of ['I','1'])assert.equal(extractPrologue('\uFEFFPROLOGO\r\nInizio.\r\n\r\nCapitolo '+n+'\r\nPrivato'),'PROLOGO\nInizio.');
});
test('Confini mancanti, ambigui o troppo lunghi bloccano la pubblicazione',()=>{
  for(const sample of ['PROLOGO\nTesto','Testo\nCAPITOLO 1','PROLOGO\n\nCAPITOLO 1','PROLOGO\nTesto\n  CAPITOLO PRIMO\nCAPITOLO 1','PROLOGO\n'+'a'.repeat(80000)+'\nCAPITOLO 1'])
    assert.throws(()=>extractPrologue(sample));
});
