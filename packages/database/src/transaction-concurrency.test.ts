import { expect, it } from 'vitest';
import { InMemoryTrustStore } from './trust-store';
it('serializes memory transactions so a failed concurrent claim cannot erase the winner',async()=>{
  const store=new InMemoryTrustStore();await store.append('invitations',{id:'one',claimed:false});
  const claim=()=>store.transaction(async tx=>{const row=(await tx.list<{id:string;claimed:boolean}>('invitations'))[0];if(row.claimed)throw Error('ALREADY_CLAIMED');await new Promise(resolve=>setTimeout(resolve,5));await tx.replace('invitations',{...row,claimed:true});await tx.append('claims',{id:'winner'});});
  const results=await Promise.allSettled([claim(),claim()]);expect(results.filter(row=>row.status==='fulfilled')).toHaveLength(1);expect(await store.list('claims')).toEqual([{id:'winner'}]);
});
