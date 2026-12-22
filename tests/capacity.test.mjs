import {test} from 'node:test'
import assert from 'node:assert/strict'
import {capacity} from '../runtime/capacity.mjs'
test('display capacities in base 1024',()=>{
 for(const [bytes,shown] of [[0,'0 B'],[1023,'1023 B'],[1024,'1 KB'],[32768,'32 KB'],[1024**2,'1 MB'],[512*1024**2,'512 MB'],[1024**3,'1 GB'],[1536*1024**2,'1.5 GB'],[1024**4,'1 TB']])assert.equal(capacity(bytes),shown)
})
