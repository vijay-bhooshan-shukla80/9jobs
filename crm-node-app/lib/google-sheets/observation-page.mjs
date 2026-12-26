export function observationPage(snapshot,{limit=25,offset=0,q='',status='all',generation=null}={}){
  if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>50000||typeof q!=='string'||q.length>200||!['all','verified','quarantined'].includes(status))throw Error('INVALID_QUERY');
  if(generation&&generation!==snapshot.generation)throw Error('SOURCE_CHANGED');
  const search=q.trim().toLowerCase();
  const rows=snapshot.observations.filter(r=>(status==='all'||r.status===status)&&(!search||[...r.cells,r.reference,r.reasonCode||''].some(v=>v.toLowerCase().includes(search))));
  return {generation:snapshot.generation,client:snapshot.client,coverage:snapshot.coverage,refreshedAt:snapshot.refreshedAt,
    total:rows.length,limit,offset,observations:rows.slice(offset,offset+limit)};
}
