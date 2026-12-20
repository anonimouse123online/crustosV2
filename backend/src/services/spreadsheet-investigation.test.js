import test from 'node:test';
import assert from 'node:assert/strict';
import { addGroqInvestigationExplanations, buildSpreadsheetInvestigation } from './spreadsheet-investigation.js';
import { resetGroqModelCacheForTests } from './ai/groq-client.js';

const makeRow=(overrides={})=>({sourceSheet:'8-2-26-PM',sourceRow:5,businessDate:'2026-08-02',shiftType:'night',branchName:'Biasong',productName:'Monay S.',productKey:'monay s',beginningQty:10,producedQty:2,pullOutQty:1,deliveryReturnQty:0,endingQty:6,quantitySold:4,unitPrice:5,totalAmount:null,amountMatches:false,movementMatches:false,sourceCells:{businessDate:'A5',shiftType:null,productName:'D5',beginningQty:'E5',producedQty:'F5',pullOutQty:'G5',deliveryReturnQty:'H5',endingQty:'I5',quantitySold:'K5',unitPrice:'J5',totalAmount:'L5'},originalValues:{totalAmount:null,quantitySold:4,unitPrice:5},...overrides});
const plan=rows=>({source:{sha256:'a'.repeat(64),branchId:'biasong',branchName:'Biasong'},rows,sheets:[],distribution:{shiftReports:{records:[]}}});

test('investigation findings calculate exact values and preserve stable source locations without inventing cash impact',()=>{
  const rows=[
    makeRow(),
    makeRow({sourceSheet:'8-2-26-PM',sourceRow:6,productName:'Star Bread',productKey:'star bread',beginningQty:12,producedQty:4,pullOutQty:1,endingQty:7,quantitySold:3,unitPrice:10,totalAmount:20,amountMatches:false,sourceCells:{...makeRow().sourceCells,productName:'D6',totalAmount:'L6'},originalValues:{totalAmount:20,quantitySold:3,unitPrice:10}}),
    makeRow({sourceSheet:'8-1-26-PM',sourceRow:9,businessDate:'2026-08-01',shiftType:'night',productName:'Star Bread',productKey:'star bread',beginningQty:5,producedQty:4,pullOutQty:0,endingQty:8,quantitySold:1,unitPrice:9,totalAmount:9,amountMatches:true,sourceCells:{...makeRow().sourceCells,productName:'D9',totalAmount:'L9'},originalValues:{totalAmount:9,quantitySold:1,unitPrice:9}}),
    makeRow({sourceSheet:'8-2-26-AM',sourceRow:4,businessDate:'2026-08-02',shiftType:'morning',productName:'Star Bread',productKey:'star bread',beginningQty:6,producedQty:1,pullOutQty:0,endingQty:6,quantitySold:1,unitPrice:12,totalAmount:12,amountMatches:true,sourceCells:{...makeRow().sourceCells,productName:'D4',totalAmount:'L4'},originalValues:{totalAmount:12,quantitySold:1,unitPrice:12}}),
  ];
  const first=buildSpreadsheetInvestigation({jobId:'august-fixture-job',plan:plan(rows)});
  const second=buildSpreadsheetInvestigation({jobId:'august-fixture-job',plan:plan(rows)});
  const findings=first.investigation.findings;
  const missing=findings.find(item=>item.category==='missing_sales_amount');
  assert.equal(missing.productName,'Monay S.');
  assert.equal(missing.source.sheet,'8-2-26-PM');
  assert.equal(missing.source.row,5);
  assert.equal(missing.source.cells.totalAmount,'L5');
  assert.equal(missing.recordedValues.salesAmount,null);
  assert.equal(missing.estimatedValue.label.includes('not actual cash or financial loss'),true);
  const stock=findings.find(item=>item.category==='stock_reconciliation'&&item.productName==='Monay S.');
  assert.equal(stock.calculatedValues.expectedEndingQty,7);
  assert.equal(stock.recordedValues.endingQty,6);
  assert.equal(stock.difference,1);
  assert.equal(first.rows[0].sourceRowId,second.rows[0].sourceRowId);
  assert.equal(missing.id,second.investigation.findings.find(item=>item.category==='missing_sales_amount').id);
  assert.ok(findings.some(item=>item.category==='product_price_variance'&&item.productName==='Star Bread'));
  assert.ok(findings.some(item=>item.category==='stock_carryover_difference'&&item.businessDate==='2026-08-02'));
  assert.ok(findings.some(item=>item.category==='shift_not_present_in_source'&&item.shiftType==='morning'));
  assert.equal(findings.some(item=>item.category==='cash_shortage'),false,'product sales are never described as cash shortages');
});

test('Groq requires explicit authorization and receives at most forty bounded findings',async()=>{
  const original={key:process.env.GROQ_API_KEY,legacy:process.env.groq_api,model:process.env.GROQ_TEXT_MODEL,fetch:globalThis.fetch};
  try{
    process.env.GROQ_API_KEY='mock-authorized-test-key';process.env.groq_api='';process.env.GROQ_TEXT_MODEL='openai/gpt-oss-20b';resetGroqModelCacheForTests();
    const rows=Array.from({length:45},(_,index)=>makeRow({sourceRow:index+5,productName:`Bread ${index}`,productKey:`bread ${index}`,sourceCells:{...makeRow().sourceCells,totalAmount:`L${index+5}`,productName:`D${index+5}`}}));
    const built=buildSpreadsheetInvestigation({jobId:'authorized-ai-fixture',plan:plan(rows)}).investigation;
    let calls=0;
    globalThis.fetch=async(url,options)=>{
      calls+=1;
      if(String(url).endsWith('/models'))return new Response(JSON.stringify({data:[{id:'openai/gpt-oss-20b'}]}),{status:200});
      const request=JSON.parse(options.body);const source=JSON.parse(request.messages[1].content);
      assert.equal(source.cases.length,40);
      const answer={summary:'Some source rows require review.',explanations:source.cases.slice(0,1).map(item=>({findingId:item.id,explanation:'The source amount is blank; verify the cited cell.',possibleExplanations:['The source cell may be blank.'],recommendedActions:['Check the original source row.']}))};
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}],usage:{total_tokens:60}}),{status:200,headers:{'x-request-id':'mock-investigation-request'}});
    };
    const blocked=await addGroqInvestigationExplanations(built,{branchName:'Biasong',allowExternalAnalysis:false});
    assert.equal(blocked.ai.status,'not_authorized');assert.equal(calls,0);
    const authorized=await addGroqInvestigationExplanations(built,{branchName:'Biasong',allowExternalAnalysis:true});
    assert.equal(authorized.ai.status,'analyzed');assert.equal(authorized.ai.provider,'Groq');assert.equal(authorized.ai.requestId,'mock-investigation-request');
    assert.equal(authorized.findings.filter(item=>item.interpretationSource==='Groq').length,1);
    const interpreted=authorized.findings.find(item=>item.interpretationSource==='Groq');
    assert.equal(interpreted.explanationSource,'deterministic','Groq interpretations do not replace deterministic facts');
    assert.ok(interpreted.aiInterpretation);
    assert.equal(authorized.findings.filter(item=>item.explanationSource==='deterministic').length>0,true);
    assert.equal(calls,2,'one supported-model check and one bounded chat completion are issued');
  }finally{
    globalThis.fetch=original.fetch;
    for(const [name,value] of [['GROQ_API_KEY',original.key],['groq_api',original.legacy],['GROQ_TEXT_MODEL',original.model]])value===undefined?delete process.env[name]:process.env[name]=value;
    resetGroqModelCacheForTests();
  }
});

test('Groq failure returns a safe error category and deterministic findings remain visible',async()=>{
  const original={key:process.env.GROQ_API_KEY,legacy:process.env.groq_api,model:process.env.GROQ_TEXT_MODEL,fetch:globalThis.fetch};
  try{
    process.env.GROQ_API_KEY='mock-authorized-test-key';process.env.groq_api='';process.env.GROQ_TEXT_MODEL='openai/gpt-oss-20b';resetGroqModelCacheForTests();
    const built=buildSpreadsheetInvestigation({jobId:'failure-ai-fixture',plan:plan([makeRow()])}).investigation;
    globalThis.fetch=async url=>String(url).endsWith('/models')?new Response(JSON.stringify({data:[{id:'openai/gpt-oss-20b'}]}),{status:200}):new Response(JSON.stringify({error:{message:'private provider details'}}),{status:401});
    const failed=await addGroqInvestigationExplanations(built,{branchName:'Biasong',allowExternalAnalysis:true});
    assert.equal(failed.ai.status,'failed');assert.equal(failed.ai.errorCode,'GROQ_INVALID_API_KEY');assert.equal(failed.findings.length,built.findings.length);assert.ok(failed.findings.every(item=>item.explanationSource==='deterministic'));
    assert.equal(JSON.stringify(failed).includes('private provider details'),false);
  }finally{
    globalThis.fetch=original.fetch;
    for(const [name,value] of [['GROQ_API_KEY',original.key],['groq_api',original.legacy],['GROQ_TEXT_MODEL',original.model]])value===undefined?delete process.env[name]:process.env[name]=value;
    resetGroqModelCacheForTests();
  }
});

test('unsupported numeric or accusatory Groq prose falls back to deterministic findings',async()=>{
  const original={key:process.env.GROQ_API_KEY,legacy:process.env.groq_api,model:process.env.GROQ_TEXT_MODEL,fetch:globalThis.fetch};
  try{
    process.env.GROQ_API_KEY='mock-authorized-test-key';process.env.groq_api='';process.env.GROQ_TEXT_MODEL='openai/gpt-oss-20b';resetGroqModelCacheForTests();
    const built=buildSpreadsheetInvestigation({jobId:'unsafe-ai-fixture',plan:plan([makeRow()])}).investigation;
    globalThis.fetch=async url=>String(url).endsWith('/models')?new Response(JSON.stringify({data:[{id:'openai/gpt-oss-20b'}]}),{status:200}):new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'The ₱10 discrepancy is likely theft.',explanations:[]})}}]}),{status:200,headers:{'x-request-id':'unsafe-test'}});
    const guarded=await addGroqInvestigationExplanations(built,{branchName:'Biasong',allowExternalAnalysis:true});
    assert.equal(guarded.ai.status,'failed');assert.equal(guarded.ai.errorCode,'AI_UNSUPPORTED_INTERPRETATION');
    assert.equal(guarded.findings[0].explanation,built.findings[0].explanation);assert.equal(guarded.findings[0].interpretationSource,undefined);
  }finally{
    globalThis.fetch=original.fetch;
    for(const [name,value] of [['GROQ_API_KEY',original.key],['groq_api',original.legacy],['GROQ_TEXT_MODEL',original.model]])value===undefined?delete process.env[name]:process.env[name]=value;
    resetGroqModelCacheForTests();
  }
});
