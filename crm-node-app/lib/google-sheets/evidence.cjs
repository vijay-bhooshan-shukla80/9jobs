// Pure evidence preparation/validation. No file, network, database or ID allocation.
const {createHash}=require('node:crypto');
const SPREADSHEET_ID='1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU';
const UUID=/^9JOBS-CL-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const fingerprint=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const invalid=()=>{throw new Error('SHEETS_EVIDENCE_INVALID');};
function validateEvidence(value){
  if(value?.version!==1||value.spreadsheetId!==SPREADSHEET_ID||!Number.isFinite(Date.parse(value.verifiedAt))||Date.parse(value.verifiedAt)>Date.now()+300000||!Array.isArray(value.clients)||value.clients.length!==65||!Array.isArray(value.occurrences)||value.occurrences.length>50000)invalid();
  const ids=new Set(),gids=new Set(),sheetIds=new Set(),zohoIds=new Set(),clientRefs=new Set(),refs=new Set(),recordIds=new Set();
  for(const c of value.clients){
    if(!UUID.test(c.clientId)||!/^9J-CL-\d{6}$/.test(c.sheetClientId)||!/^\d+$/.test(c.sheetId)||c.zohoCandidateId!==undefined&&(!/^\d+$/.test(c.zohoCandidateId)||zohoIds.has(c.zohoCandidateId))||!/^\/clients\/\d+$/.test(c.reference)||clientRefs.has(c.reference)||ids.has(c.clientId)||gids.has(c.sheetId)||sheetIds.has(c.sheetClientId))invalid();
    ids.add(c.clientId);gids.add(c.sheetId);sheetIds.add(c.sheetClientId);if(c.zohoCandidateId!==undefined)zohoIds.add(c.zohoCandidateId);clientRefs.add(c.reference);
  }
  for(const r of value.occurrences){
    if(!gids.has(r.sheetId)||!HASH.test(r.fingerprint)||!Number.isInteger(r.sourceRow)||r.sourceRow<1||r.sourceRow>50000||!/^\/rows\/\d+$/.test(r.reference)||refs.has(r.reference)||!['verified','ambiguous','insufficient'].includes(r.identity)||r.sourceRecordId!==null&&!HASH.test(r.sourceRecordId))invalid();
    if(r.identity==='verified'&&!r.sourceRecordId||r.sourceRecordId&&recordIds.has(r.sourceRecordId))invalid();
    if(r.sourceRecordId)recordIds.add(r.sourceRecordId);
    refs.add(r.reference);
  }
  return value;
}
function buildEvidence(source,registry,audit){
  if(source?.spreadsheetId!==SPREADSHEET_ID||!Array.isArray(source.rows)||!Array.isArray(source.clients)||!Array.isArray(registry)||source.total!==source.rows.length||audit?.historicalSourceAt!==source.at||audit.occurrences?.length!==audit.summary?.remainingUnresolved)invalid();
  const clients=source.clients.map((c,index)=>{
    const found=registry.filter(r=>r.clientId===c.clientId);if(found.length!==1)invalid();
    return {clientId:found[0].backendUuid,sheetClientId:c.clientId,sheetId:c.gid,zohoCandidateId:found[0].candidateId,reference:`/clients/${index}`};
  });
  const decisions=new Map(audit.occurrences.map(r=>[r.snapshotOccurrencePointer,r.classification]));
  if(decisions.size!==audit.occurrences.length)invalid();
  const occurrences=source.rows.map((r,index)=>{
    const owner=clients.find(c=>c.sheetClientId===r.clientId),p=r.payload,b=r.identityEvidence,raw=r.rawSource;
    if(!owner||r.backendUuid!==owner.clientId||r.gid!==owner.sheetId||r.candidateId!==owner.zohoCandidateId||!raw||fingerprint([raw.values,raw.dateText,raw.companyUrl,raw.jobUrl])!==r.sourceRawHash)invalid();
    const reference=`/rows/${index}`;
    const verified=b?.authority==='EXISTING_BACKEND_BINDING'&&HASH.test(r.sourceRecordId||'')&&b.spreadsheetId===SPREADSHEET_ID&&b.sourceRecordId===r.sourceRecordId&&b.clientId===r.clientId&&b.backendUuid===owner.clientId&&b.gid===owner.sheetId&&b.sourceRow===r.sourceRow&&b.sourceFingerprint===r.sourceRawHash&&p&&b.payloadFingerprint===fingerprint(p)&&p.Source_Record_ID===r.sourceRecordId&&p.Candidate?.id===owner.zohoCandidateId&&p.JOBS_Client_ID===r.clientId;
    const identity=verified?'verified':!r.sourceRecordId?'ambiguous':'insufficient';
    if(verified&&decisions.has(reference)||!verified&&decisions.get(reference)!==(identity==='ambiguous'?'AMBIGUOUS MATCH':'INSUFFICIENT EVIDENCE'))invalid();
    return {sheetId:owner.sheetId,fingerprint:r.sourceRawHash,sourceRow:r.sourceRow,sourceRecordId:r.sourceRecordId||null,identity,reference};
  });
  const value=validateEvidence({version:1,spreadsheetId:SPREADSHEET_ID,verifiedAt:source.at,clients,occurrences});
  if(value.occurrences.filter(r=>r.identity!=='verified').length!==audit.summary.remainingUnresolved)invalid();
  return value;
}
module.exports={SPREADSHEET_ID,fingerprint,validateEvidence,buildEvidence};
