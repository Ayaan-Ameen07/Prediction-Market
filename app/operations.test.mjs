import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,unlink,rmdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {inspectJournal,checkpoint} from './operations.mjs'
test('host flags delayed settlement and checkpoints only replay data',async()=>{
  const body={op:'create',m:1,u:3,asset:'SOL',time:1,closesAt:60000,strike:1}
  const result=await inspectJournal(async()=>[{seq:1,body,request_id:'excluded'}],160000)
  assert.equal(result.summary.delayed,1)
  const dir=await mkdtemp(join(tmpdir(),'bm-test-'))
  await checkpoint(dir,result.rows,new Date(0))
  const file=join(dir,'journal-4.json')
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')).rows,[body])
  await unlink(file)
  await rmdir(dir)
  await assert.rejects(inspectJournal(async()=>[{seq:2,body}]),/sequence/)
})
