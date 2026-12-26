// Header semantics only. This module never allocates identities or changes raw rows.
const aliases = {
  Position:['position','job position','job title'],Company:['company','company name'],
  'Job Link':['job link','job url','apply link','application link','link'],
  'Company URL':['company url','company link','company website'],
  Recruiter:['recruiter','recruiter name'], 'Application Status':['application status','status','applied status'],
  Contact:['contact','contact name'],Email:['email','email address'],Message:['message','messages'],
  'Serial No':['serial no','sr no','s r no','s no','no'], 'Applied Date':['applied date','date applied'],
  'Source Application ID':['source application id'],'Integration Payload Hash':['integration payload hash'],
};
const normalize = value => String(value||'').toLowerCase().replace(/[._–—-]+/g,' ').replace(/\s+/g,' ').trim();
export function resolveHeaders(cells) {
  const columns = {}, issues = [], labels = cells.map(c=>c?.formattedValue||'');
  labels.forEach((label,index)=>{
    const key=Object.keys(aliases).find(k=>aliases[k].includes(normalize(label)));
    if(key){if(columns[key]!==undefined)issues.push(`DUPLICATE_${key}`);else columns[key]=index;}
  });
  if(columns.Position===undefined||columns.Company===undefined)return null;
  // Existing approved date-block sheets use the first header cell as the block date
  // and numeric first cells as serials. This is structural, not recruiter inference.
  const blockDate=columns.Position===1&&columns.Company===2&&columns['Serial No']!==0&&columns['Applied Date']!==0?labels[0]:'';
  if(columns['Serial No']===undefined&&blockDate)columns['Serial No']=0;
  return {columns,issues,labels,blockDate};
}
export function mapHeaderRow(cells,schema,blockDate='') {
  if(!schema)return {fields:null,issues:['MISSING_HEADERS']};
  const issues=[...schema.issues],fields={};
  for(const [key,index] of Object.entries(schema.columns))fields[key]=cells[index]?.formattedValue||'';
  if(!fields['Applied Date'])fields['Applied Date']=blockDate||schema.blockDate;
  const claimed=new Set(Object.values(schema.columns));
  cells.forEach((cell,index)=>{if((cell?.formattedValue||cell?.hyperlink)&&!claimed.has(index))issues.push(`UNMAPPED_COLUMN_${index+1}`);});
  if(!fields.Position||!fields.Company)issues.push('MISSING_REQUIRED_SOURCE_FIELDS');
  return {fields:issues.length?null:fields,issues};
}
