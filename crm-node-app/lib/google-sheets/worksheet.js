import {SheetsError,SPREADSHEET_ID} from './client.js';
import {fingerprint,validateEvidence} from './evidence.cjs';
import {resolveHeaders,mapHeaderRow} from './header-mapping.js';

const invalid=()=>{throw new SheetsError('SHEETS_SOURCE_INVALID');};
const cellText=cell=>cell?.formattedValue??'';
export function sourceDateISO(value){
  const text=String(value||'').trim();
  const make=(year,month,day)=>{
    const y=Number(year),m=Number(month),d=Number(day);
    if(y<1000||y>9999||m<1||m>12||d<1||d>31)return null;
    const date=new Date(Date.UTC(y,m-1,d));
    return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?`${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`:null;
  };
  if(/^\d{4}-\d{2}-\d{2}$/.test(text))return make(...text.split('-'));
  const numeric=text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if(numeric){
    const first=Number(numeric[1]),second=Number(numeric[2]),year=numeric[3];
    if(first>12&&second<=12)return make(year,second,first);
    if(first<=12&&second>12)return make(year,first,second);
    if(first===second)return make(year,first,second);
    return null;
  }
  const months={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
  const named=text.match(/^(\d{1,2})[\s-]+([a-z]{3,9})[,]?[\s-]+(\d{4})$/i)||text.match(/^([a-z]{3,9})[\s-]+(\d{1,2})[,]?[\s-]+(\d{4})$/i);
  if(named){
    const dayFirst=/^\d/.test(named[1]);
    const day=dayFirst?named[1]:named[2],monthText=dayFirst?named[2]:named[1],year=named[3];
    const month=months[monthText.slice(0,3).toLowerCase()];
    if(month)return make(year,month,day);
  }
  return null;
}
export function applicationDateISO(value){
  const known=sourceDateISO(value);if(known)return known;
  const match=String(value||'').trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  return match?sourceDateISO(`${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`):null;
}
function gridRows(sheet,max){
  if(!sheet?.properties||!Array.isArray(sheet.data))invalid();
  const rows=[];
  for(const block of sheet.data){
    if((block.startColumn||0)!==0||!Number.isInteger(block.startRow||0)||(block.startRow||0)<0)invalid();
    for(let i=0;i<(block.rowData||[]).length;i++){
      const n=(block.startRow||0)+i;if(n>=max||rows[n]!==undefined)invalid();
      const cells=block.rowData[i].values||[];
      if(cells.some(c=>typeof cellText(c)!=='string'))invalid();rows[n]=cells;
    }
  }
  return Array.from({length:rows.length},(_,i)=>rows[i]||[]);
}
function link(cell){
  const links=[...new Set([cell?.hyperlink,...(cell?.textFormatRuns||[]).map(x=>x.format?.link?.uri)].filter(Boolean))];
  return {value:links[0]||'',ambiguous:links.length>1};
}
function historical(evidence){
  const all=evidence.occurrences,held=all.filter(r=>r.identity!=='verified');
  return {scope:'historical',verifiedAt:evidence.verifiedAt,totalInspected:all.length,verifiedRecords:all.length-held.length,quarantinedOccurrences:held.length,ambiguous:held.filter(r=>r.identity==='ambiguous').length,insufficient:held.filter(r=>r.identity==='insufficient').length,affectedClients:new Set(held.map(r=>r.sheetId)).size,liveVerificationStatus:'Historical evidence; current job contents are not globally verified.'};
}
export async function readDirectory(client,evidence){
  validateEvidence(evidence);
  const {metadata,grid}=await client.directory();
  if(metadata.spreadsheetId!==SPREADSHEET_ID||grid.spreadsheetId!==SPREADSHEET_ID||!Array.isArray(metadata.sheets)||!Array.isArray(grid.sheets))invalid();
  const find=title=>{const matches=grid.sheets.filter(s=>s.properties?.title===title);if(matches.length!==1)invalid();return gridRows(matches[0],10002);};
  const registry=find('Client_ID_Registry'),index=find('Candidate_Index');
  if(JSON.stringify(registry[0]?.map(cellText))!==JSON.stringify(['Candidate_Name','Unique_Client_ID','Candidate_Sheet_GID','Created_At'])||cellText(index[0]?.[0])!=='Candidate (click name)'||cellText(index[0]?.[1])!=='Total Jobs')invalid();
  const entries=registry.slice(1).map(row=>row.map(cellText)).filter(row=>row.some(v=>v.trim()));
  const indices=index.slice(1).filter(row=>cellText(row[0]).trim());
  if(entries.length!==65||indices.length!==65||new Set(entries.map(r=>r[1])).size!==65||new Set(entries.map(r=>r[2])).size!==65||new Set(indices.map(r=>cellText(r[0]))).size!==65)invalid();
  const clients=entries.map(row=>{
    const [name,sheetClientId,sheetId]=row;
    const owners=evidence.clients.filter(c=>c.sheetClientId===sheetClientId&&c.sheetId===sheetId);
    const tabs=metadata.sheets.filter(s=>String(s.properties?.sheetId)===sheetId);
    const items=indices.filter(r=>cellText(r[0])===name);
    if(owners.length!==1||tabs.length!==1||tabs[0].properties.title!==name||items.length!==1)invalid();
    let url;const target=link(items[0][0]);
    try{url=new URL(target.value,`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit`);}catch{invalid();}
    if(target.ambiguous||!target.value||url.origin!=='https://docs.google.com'||url.username||url.password||url.pathname!==`/spreadsheets/d/${SPREADSHEET_ID}/edit`||new URLSearchParams(url.hash.slice(1)).get('gid')!==sheetId)invalid();
    const count=cellText(items[0][1]).replace(/,/g,'');if(!/^\d+$/.test(count)||Number(count)>50000)invalid();
    return {...owners[0],name,declaredRecords:Number(count),gridRows:tabs[0].properties.gridProperties?.rowCount||null};
  });
  if(new Set(clients.map(c=>c.clientId)).size!==65)invalid();
  clients.sort((a,b)=>a.clientId.localeCompare(b.clientId));
  const version=fingerprint([clients,fingerprint(evidence)]);
  return {clients,version,generation:'g_'+version.slice(0,32),completedAt:null,coverage:{historical:historical(evidence),current:{scope:'registry',verifiedAt:new Date().toISOString(),mappedClients:65,jobContentsVerified:false,declaredRecords:clients.reduce((n,c)=>n+c.declaredRecords,0),liveVerificationStatus:'Registry ownership checked; current job contents not globally verified.'}}};
}
// Evidence-free mode is intentionally conservative: the live Duplicate workbook
// supplies tab names and raw cells, never proof of application identity.
export async function readUnverifiedDirectory(client){
  const {metadata,grid}=await client.directory();
  if(metadata.spreadsheetId!==SPREADSHEET_ID||grid.spreadsheetId!==SPREADSHEET_ID||!Array.isArray(metadata.sheets)||!Array.isArray(grid.sheets))invalid();
  const systemTitles=['Client_ID_Registry','Candidate_Index'];
  const root=title=>{const matches=grid.sheets.filter(s=>s.properties?.title===title);if(matches.length!==1)invalid();return gridRows(matches[0],10002);};
  const registry=root(systemTitles[0]),index=root(systemTitles[1]);
  if(JSON.stringify(registry[0]?.map(cellText))!==JSON.stringify(['Candidate_Name','Unique_Client_ID','Candidate_Sheet_GID','Created_At'])||cellText(index[0]?.[0])!=='Candidate (click name)'||cellText(index[0]?.[1])!=='Total Jobs')invalid();
  const registryRows=registry.slice(1).map(row=>row.map(cellText)).filter(row=>row.some(v=>v.trim()));
  const indexRows=index.slice(1).filter(row=>cellText(row[0]).trim());
  const dataTabs=metadata.sheets.filter(sheet=>!systemTitles.includes(sheet.properties?.title));
  const seenKeys=new Set();
  const clients=dataTabs.map(sheet=>{
    const {sheetId,title}=sheet.properties||{};
    if(!Number.isInteger(sheetId)||typeof title!=='string'||!title.trim())invalid();
    const owners=registryRows.filter(row=>row[2]===String(sheetId)&&row[0]===title);
    const indexMatches=indexRows.filter(row=>cellText(row[0])===title);
    let mappingStatus='unmapped-tab';
    let sheetClientId=null;
    if(owners.length===1&&indexMatches.length===1){
      const [,candidateId,gid]=owners[0],target=link(indexMatches[0][0]);
      let url;
      try{url=new URL(target.value,`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit`);}catch{}
      const count=cellText(indexMatches[0][1]).replace(/,/g,'');
      if(!/^9J-CL-\d{6}$/.test(candidateId)||gid!==String(sheetId)||target.ambiguous||!url||url.origin!=='https://docs.google.com'||url.username||url.password||url.pathname!==`/spreadsheets/d/${SPREADSHEET_ID}/edit`||new URLSearchParams(url.hash.slice(1)).get('gid')!==gid||!/^\d+$/.test(count))invalid();
      sheetClientId=candidateId;
      mappingStatus='observed-in-duplicate-registry';
    }
    const clientId=sheetClientId||`tab:${sheetId}`;
    if(seenKeys.has(clientId))invalid();
    seenKeys.add(clientId);
    return {clientId,sheetClientId,name:title,sheetId:String(sheetId),mappingStatus,gridRows:sheet.properties.gridProperties?.rowCount||null};
  });
  clients.sort((a,b)=>a.name.localeCompare(b.name)||a.sheetId.localeCompare(b.sheetId));
  const version=fingerprint(clients);
  return {clients,version,generation:'g_'+version.slice(0,32),coverage:{historical:{scope:'unavailable',verifiedRecords:0,quarantinedOccurrences:0,liveVerificationStatus:'Historical identity evidence is unavailable in this deployment.'},current:{scope:'live-duplicate-raw',verifiedAt:new Date().toISOString(),mappedClients:clients.filter(c=>c.mappingStatus==='observed-in-duplicate-registry').length,unmappedTabs:clients.filter(c=>c.mappingStatus==='unmapped-tab').length,jobContentsVerified:false,evidenceAvailable:false,liveVerificationStatus:'Live Duplicate tabs can be viewed; no application identity is verified without the private evidence artifact.'}}};
}
function parseWorksheet(sheet){
  const grid=gridRows(sheet,50001),jobs=[];let date='',schema=null;
  for(let row=0;row<grid.length;row++){
    const cells=grid[row],values=Array.from({length:8},(_,i)=>cellText(cells[i]));
    const header=resolveHeaders(cells);
    if(header){schema=header;date=header.blockDate||date;continue;}
    if(/^\d+$/.test(cellText(cells[schema?.columns['Serial No']??0]))&&values.some(v=>v!=='')){
      const company=link(cells[2]),job=link(cells[3]);
      const mapped=mapHeaderRow(cells,schema,date);
      if(mapped.fields){const ci=schema.columns.Company,ji=schema.columns['Job Link'];mapped.fields['Company URL']=schema.columns['Company URL']!==undefined?cellText(cells[schema.columns['Company URL']]):link(cells[ci]).value; if(ji!==undefined)mapped.fields['Job Link']=link(cells[ji]).value||cellText(cells[ji]);}
      jobs.push({values,date,companyUrl:company.value,jobUrl:job.value||values[3],ambiguousLink:company.ambiguous||job.ambiguous,reference:`worksheet-row:${row+1}`,mapped,headerLabels:schema?.labels||[]});continue;
    }
    if(row>=3&&values.slice(1).some(v=>v.trim()))invalid();
  }
  return jobs;
}
const reasonText={AMBIGUOUS_MAPPING:'Source headers are missing or ambiguous; field mapping requires review.',AMBIGUOUS_IDENTITY:'Multiple occurrence bindings; permanent identity is not verified.',INSUFFICIENT_EVIDENCE:'Identity or binding continuity is not verified.',SOURCE_CHANGED:'Current source content differs from approved evidence.',INVALID_SOURCE_FIELDS:'Source fields or link evidence require review.'};
function diagnostic(reference,reason,scope,clientReference){
  return {reference,classification:['AMBIGUOUS_IDENTITY','AMBIGUOUS_MAPPING'].includes(reason)?'ambiguous':'insufficient',reasonCode:reason,reason:reasonText[reason],scope,...(clientReference?{clientReference}:{})};
}
export async function readWorksheet(client,evidence,directory,clientId,{verifyDirectoryAfter=true,sourceSheet=null,mappingReviewOnly=false}={}){
  const owner=directory.clients.find(c=>c.clientId===clientId||c.sheetClientId===clientId);
  if(!owner)throw new SheetsError('INVALID_QUERY',400);
  if(owner.gridRows>50000)throw new SheetsError('SHEETS_SOURCE_TOO_LARGE');
  let jobs=parseWorksheet(sourceSheet||await client.worksheet(owner.sheetId,owner.name));
  if(jobs.some(j=>j.mapped.fields?.['Source Application ID']&&j.headerLabels.length<=10))jobs=parseWorksheet(await client.worksheet(owner.sheetId,owner.name,'M'));
  // CRM display has no receipt writer or sync-state dependency. Only identity
  // bindings already present in the pinned evidence may verify a row.
  const engineReceipts={},sheetsReceipts={};
  const hasReceipt=job=>{
    const id=job.mapped.fields?.['Source Application ID'],receipt=engineReceipts[id];
    const proof=sheetsReceipts[id],f=job.mapped.fields;
    if(proof&&proof.sourceId===id&&proof.clientId===owner.sheetClientId&&proof.sheetId===owner.sheetId&&proof.row===Number(job.reference.split(':')[1])&&proof.payloadHash===f?.['Integration Payload Hash']){
      const actual=[f['Serial No']||'',f.Position||'',f.Company||'',f['Job Link']||'',f.Recruiter||'',f.Contact||'',f.Email||'',f.Message||'',id,f['Integration Payload Hash']||'',f['Applied Date']||'',f['Application Status']||'',f['Company URL']||''];
      if(proof.values?.length===13&&proof.values.every((v,i)=>v===actual[i]))return true;
    }
    return !!(receipt?.duplicate?.status==='verified'&&receipt.duplicate.id===`${owner.sheetId}:${job.reference.split(':')[1]}`&&receipt.original?.clientId===owner.sheetClientId&&receipt.original?.sourceId===id&&receipt.payloadHash===job.mapped.fields?.['Integration Payload Hash']&&Object.keys(receipt.fields||{}).length&&Object.entries(receipt.fields).every(([key,value])=>String(job.mapped.fields?.[key]||'')===String(value||'')));
  };
  if(jobs.length!==owner.declaredRecords){
    const historical=evidence.occurrences.filter(r=>r.sheetId===owner.sheetId).length,appended=jobs.filter(hasReceipt).length;
    if(owner.declaredRecords!==historical||jobs.length!==historical+appended)invalid();
  }
  const groups=new Map();
  for(const r of evidence.occurrences.filter(r=>r.sheetId===owner.sheetId)){const list=groups.get(r.fingerprint)||[];list.push(r);groups.set(r.fingerprint,list);}
  const observed=new Map();
  for(const j of jobs){j.fingerprint=fingerprint([j.values,j.date,j.companyUrl,j.jobUrl]);observed.set(j.fingerprint,(observed.get(j.fingerprint)||0)+1);}
  const records=[],quarantine=[];
  for(const job of jobs){
    let bindings=groups.get(job.fingerprint)||[];
    const proofId=job.mapped.fields?.['Source Application ID'];
    const receiptVerified=hasReceipt(job);
    if(receiptVerified)bindings=[{sourceRecordId:proofId,sourceRow:Number(job.reference.split(':')[1]),identity:'verified'}];
    let reason=null;
    if(!job.values[1]||!job.values[2]||job.ambiguousLink)reason='INVALID_SOURCE_FIELDS';
    else if(observed.get(job.fingerprint)>1&&!receiptVerified||bindings.length>1||bindings[0]?.identity==='ambiguous')reason='AMBIGUOUS_IDENTITY';
    else if(!bindings.length)reason='SOURCE_CHANGED';
    else if(bindings[0].sourceRow!==Number(job.reference.split(':')[1]))reason='SOURCE_CHANGED';
    else if(bindings[0].identity!=='verified')reason='INSUFFICIENT_EVIDENCE';
    if(!reason&&!mappingReviewOnly&&!job.mapped.fields)reason='AMBIGUOUS_MAPPING';
    if(reason){
      const item=diagnostic(job.reference,reason,'selected_worksheet');
      item.detailCodes=[...(reason==='AMBIGUOUS_MAPPING'?job.mapped.issues:[]),...(!job.values[1]?['MISSING_POSITION']:[]),...(!job.values[2]?['MISSING_COMPANY']:[]),...(job.ambiguousLink?['AMBIGUOUS_LINK']:[]),...(observed.get(job.fingerprint)>1?['REPEATED_CONTENT_OCCURRENCES']:[]),...(bindings.length>1?['MULTIPLE_HISTORICAL_BINDINGS']:[]),...(bindings[0]?.identity==='ambiguous'?['AUTHORITATIVE_IDENTITY_AMBIGUOUS']:[]),...(!bindings.length?['NO_APPROVED_FINGERPRINT_BINDING']:[]),...(bindings.length&&bindings[0].sourceRow!==Number(job.reference.split(':')[1])?['SOURCE_ROW_DIFFERS_FROM_EVIDENCE']:[]),...(bindings.length&&bindings[0].identity==='insufficient'?['PERMANENT_IDENTITY_NOT_VERIFIED']:[])];
      quarantine.push(item);continue;
    }
    const v=job.values,b=bindings[0];let jobLink='';
    try{const u=new URL(job.jobUrl);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)jobLink=job.jobUrl;}catch{/* Preserve raw evidence only. */}
    records.push({id:`sheet:${b.sourceRecordId}`,sourceRecordId:b.sourceRecordId,clientId:owner.clientId,sourceSheetId:owner.sheetId,title:v[1],company:v[2],posted_at:job.date,job_link:jobLink,source:'duplicate-sheet',source_fields:{Candidate:owner.name,'Applied Date':job.date,'Serial No':v[0],Position:v[1],Company:v[2],'Company URL':job.companyUrl,'Job Link':job.jobUrl,Recruiter:v[4],Contact:v[5],Email:v[6],Message:v[7],'Source Row':job.reference}});
    const record=records[records.length-1];
    if(mappingReviewOnly)record.mappingReview={headers:job.headerLabels,...job.mapped};
    else {record.source_fields={Candidate:owner.name,...job.mapped.fields,'Source Row':job.reference};record.title=job.mapped.fields.Position;record.company=job.mapped.fields.Company;record.posted_at=job.mapped.fields['Applied Date'];record.job_link=job.mapped.fields['Job Link']||'';}
  }
  if(verifyDirectoryAfter){
    const after=await readDirectory(client,evidence);
    if(after.version!==directory.version)throw new SheetsError('SHEETS_SOURCE_CHANGED',409);
  }
  // Version only, not an allocated source-record identity or a source completion claim.
  const version=fingerprint([directory.version,fingerprint(evidence),owner.sheetId,jobs.map(j=>j.fingerprint)]);
  return {clients:directory.clients,records,quarantine,generation:'g_'+version.slice(0,32),completedAt:null,coverage:{historical:directory.coverage.historical,current:{scope:'selected_worksheet',verifiedAt:new Date().toISOString(),totalInspected:jobs.length,verifiedRecords:records.length,quarantinedOccurrences:quarantine.length,ambiguous:quarantine.filter(r=>r.classification==='ambiguous').length,insufficient:quarantine.filter(r=>r.classification==='insufficient').length,jobContentsVerified:true,liveVerificationStatus:'Selected worksheet inspected; quarantined identities remain unverified. Global job contents not verified.'}}};
}
// Admin observations retain every classified physical occurrence. A row locator
// is diagnostic only and must never be used as an application identity.
export async function readWorksheetObservations(client,evidence,directory,clientId){
  const owner=directory.clients.find(c=>c.clientId===clientId||c.sheetClientId===clientId);
  if(!owner)throw new SheetsError('INVALID_QUERY',400);
  const sheet=await client.worksheet(owner.sheetId,owner.name,'M');
  const snapshot=await readWorksheet(client,evidence,directory,owner.clientId,{sourceSheet:sheet});
  const verified=new Map(snapshot.records.map(r=>[r.source_fields['Source Row'],r]));
  const held=new Map(snapshot.quarantine.map(r=>[r.reference,r]));
  const rows=gridRows(sheet,50001);
  const observations=parseWorksheet(sheet).map(job=>{
    const record=verified.get(job.reference),diagnostic=held.get(job.reference);
    if(Boolean(record)===Boolean(diagnostic))invalid();
    return {reference:job.reference,status:record?'verified':'quarantined',
      sourceApplicationId:record?.sourceRecordId||null,
      reasonCode:diagnostic?.reasonCode||null,detailCodes:diagnostic?.detailCodes||[],
      fields:job.mapped.fields||null,
      cells:rows[Number(job.reference.split(':')[1])-1].map(cellText)};
  });
  if(observations.length!==snapshot.coverage.current.totalInspected)invalid();
  return {generation:snapshot.generation,client:{clientId:owner.clientId,sheetClientId:owner.sheetClientId,name:owner.name,sheetId:owner.sheetId},
    coverage:snapshot.coverage,observations,refreshedAt:new Date().toISOString()};
}
export async function readUnverifiedWorksheetObservations(client,directory,clientId){
  const owner=directory.clients.find(c=>c.clientId===clientId||c.sheetClientId===clientId);
  if(!owner)throw new SheetsError('INVALID_QUERY',400);
  const sheet=await client.worksheet(owner.sheetId,owner.name,'M');
  const rows=gridRows(sheet,50001),observations=[];
  let schema=null,date='';
  for(let index=0;index<rows.length;index++){
    const cells=rows[index],values=cells.map(cellText);
    if(!values.some(value=>value.trim()))continue;
    const header=resolveHeaders(cells);
    if(header){schema=header;date=header.blockDate||date;continue;}
    const mapped=schema?mapHeaderRow(cells,schema,date):{fields:null,issues:['MISSING_HEADERS']};
    const serialColumn=schema?.columns['Serial No']??0;
    const applicationLike=/^\d+$/.test(cellText(cells[serialColumn]));
    observations.push({reference:`worksheet-row:${index+1}`,status:'quarantined',sourceApplicationId:null,
      reasonCode:applicationLike?(mapped.fields?'IDENTITY_EVIDENCE_UNAVAILABLE':'AMBIGUOUS_MAPPING'):'UNCLASSIFIED_NONEMPTY_ROW',
      detailCodes:applicationLike?mapped.issues:[],fields:mapped.fields||null,cells:values,
      recordKind:applicationLike?'application-candidate':'unclassified-row'});
  }
  const generation='g_'+fingerprint([owner.sheetId,observations.map(row=>[row.reference,row.cells])]).slice(0,32);
  return {generation,client:{clientId:owner.clientId,sheetClientId:owner.sheetClientId,name:owner.name,sheetId:owner.sheetId,mappingStatus:owner.mappingStatus},
    coverage:{historical:{scope:'unavailable',verifiedRecords:0,quarantinedOccurrences:0,liveVerificationStatus:'No historical identity evidence is loaded.'},current:{scope:'selected-worksheet-raw',verifiedAt:new Date().toISOString(),totalInspected:observations.length,verifiedRecords:0,quarantinedOccurrences:observations.length,ambiguous:observations.filter(r=>r.reasonCode==='AMBIGUOUS_MAPPING').length,insufficient:observations.filter(r=>r.reasonCode==='IDENTITY_EVIDENCE_UNAVAILABLE').length,unclassifiedRows:observations.filter(r=>r.recordKind==='unclassified-row').length,jobContentsVerified:false,evidenceAvailable:false,liveVerificationStatus:'All non-empty rows are visible; every row is quarantined because identity evidence is unavailable.'}},observations,refreshedAt:new Date().toISOString()};
}
export function worksheetPage(snapshot,evidence,kind,options){
  if(options.generation&&options.generation!==snapshot.generation)throw new SheetsError('SHEETS_SOURCE_CHANGED',409);
  const directory=kind==='clients';
  let items=directory?snapshot.clients:snapshot.records||[];
  let held=snapshot.quarantine||evidence.occurrences.filter(r=>r.identity!=='verified').map(r=>diagnostic(r.reference,r.identity==='ambiguous'?'AMBIGUOUS_IDENTITY':'INSUFFICIENT_EVIDENCE','historical',evidence.clients.find(c=>c.sheetId===r.sheetId).reference));
  if(options.view==='quarantine')items=[];
  if(options.clientId&&directory)items=items.filter(r=>r.clientId===options.clientId||r.sheetClientId===options.clientId);
  if(options.q)items=items.filter(r=>(directory?[r.name,r.clientId,r.sheetClientId]:[r.title,r.company,r.source_fields.Candidate]).some(v=>v.toLowerCase().includes(options.q)));
  if(!directory&&(options.dateFrom||options.dateTo))items=items.filter(r=>{const date=applicationDateISO(r.posted_at);return date&&(!options.dateFrom||date>=options.dateFrom)&&(!options.dateTo||date<=options.dateTo);});
  items=[...items];
  const sortKey=directory&&options.sort==='clientId'?'sheetClientId':options.sort;
  if(!directory&&options.sort==='appliedDate'){
    const dateKey=applicationDateISO;
    const direction=options.direction==='asc'?1:-1;
    items=items.map((record,index)=>({record,index,date:dateKey(record.posted_at)})).sort((a,b)=>{
      if(!a.date||!b.date)return a.date?-1:b.date?1:a.index-b.index;
      return (a.date.localeCompare(b.date)||a.index-b.index)*direction;
    }).map(item=>item.record);
  }
  else if(options.sort!=='source')items.sort((a,b)=>(a[sortKey].localeCompare(b[sortKey])||(a.id||a.clientId).localeCompare(b.id||b.clientId))*(options.direction==='desc'?-1:1));
  else if(options.direction==='desc')items.reverse();
  held=[...held];if(options.direction==='desc')held.reverse();
  const response={generation:snapshot.generation,completedAt:null,total:items.length,limit:options.limit,offset:options.offset,[kind]:items.slice(options.offset,options.offset+options.limit).map(r=>directory?{clientId:r.clientId,sheetClientId:r.sheetClientId,sheetId:r.sheetId,name:r.name,mappingStatus:'verified-registry'}:r),coverage:snapshot.coverage};
  if(!directory)response.quarantine={scope:options.clientId?'selected_worksheet':'historical',total:held.length,ambiguous:held.filter(r=>r.classification==='ambiguous').length,insufficient:held.filter(r=>r.classification==='insufficient').length,items:options.view==='quarantine'?held.slice(options.offset,options.offset+options.limit):[],identitiesVerified:false};
  return response;
}
