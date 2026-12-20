import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';
import { buildShiftWorkbookPlan } from './services/spreadsheet-import.js';
import { summarizeSpreadsheetImportReview } from './services/spreadsheet-import-review.js';

test('confirm creates only draft report records and retry returns the stored result without duplicates', async () => {
  const originals = {
    secret: process.env.JWT_SECRET,
    staffFindUnique: prisma.staffUser.findUnique,
    branchFindMany: prisma.branch.findMany,
    branchFindUnique: prisma.branch.findUnique,
    productFindMany: prisma.product.findMany,
    reportCreate: prisma.shiftReport.create,
    saleCreateMany: prisma.shiftReportProductSale.createMany,
    reportEventCreate: prisma.shiftReportEvent.create,
    auditCreate: prisma.accountAuditEvent.create,
    queryRaw: prisma.$queryRaw,
    executeRaw: prisma.$executeRaw,
    transaction: prisma.$transaction,
  };
  const branch = { id: 'confirm-branch', name: 'Confirm Bakery', code: 'CB', status: 'active' };
  const user = { id: 'confirm-admin', username: 'confirm-admin', fullName: 'Confirm Admin', role: 'admin', branchId: branch.id, status: 'active', branch, ownedBranch: null };
  const product = { id: 'existing-bread', name: 'Bread', branchId: branch.id, unit: 'piece' };
  const sourceRow = {
    sourceSheet: 'Shift 1', sourceRow: 2, businessDate: '2026-07-29', shiftType: 'morning', branchName: branch.name,
    productId: product.id, productName: product.name, productKey: 'bread', productMatch: 'existing', unit: 'piece', kg: null,
    beginningQty: 5, producedQty: 2, pullOutQty: 1, deliveryReturnQty: 0, endingQty: 4, quantitySold: 2,
    unitPrice: 5, totalAmount: 10, amountMatches: true, movementMatchesWithoutDeliveryReturn: true, movementMatches: true,
    deliveryReturnDisposition: null, validationIssues: [], originalValues: { beginningQty: 5, totalAmount: 10 },
    sourceCells: { beginningQty: 'E2', totalAmount: 'L2' }, sourceRowId: 'confirm-row-2', remarks: null,
  };
  const plan = buildShiftWorkbookPlan({ fileName: 'fixture.xlsx', contentHash: 'fixture-hash', sheetSummaries: [{ name: 'Shift 1', headerRow: 1, sourceRows: 1, headers: [] }], rows: [sourceRow] }, { branchId: branch.id, branchName: branch.name, products: [product] });
  const payload = { ...plan, reviewSummary: summarizeSpreadsheetImportReview(plan), investigation: { findings: [] } };
  const stored = { id: 'confirm-job', branchId: branch.id, sourceHash: 'fixture-hash', sourceFileName: 'fixture.xlsx', status: 'review_ready', payload, distribution: plan.distribution, aiMetadata: { status: 'ai_analyzed' }, createdAt: new Date() };
  const createdReports = [];
  const createdLines = [];
  const reportEvents = [];
  const auditEvents = [];
  let transactionCount = 0;
  let server;
  try {
    process.env.JWT_SECRET = 'spreadsheet-confirm-route-test-secret-at-least-32-chars';
    prisma.staffUser.findUnique = async ({ where }) => where.id === user.id ? user : null;
    prisma.branch.findMany = async () => [branch];
    prisma.branch.findUnique = async () => branch;
    prisma.product.findMany = async () => [product];
    prisma.shiftReport.create = async ({ data }) => { const report = { id: `draft-${createdReports.length + 1}`, ...data }; createdReports.push(report); return report; };
    prisma.shiftReportProductSale.createMany = async ({ data }) => { createdLines.push(...data); return { count: data.length }; };
    prisma.shiftReportEvent.create = async ({ data }) => { reportEvents.push(data); return data; };
    prisma.accountAuditEvent.create = async ({ data }) => { auditEvents.push(data); return data; };
    prisma.$queryRaw = async strings => strings.join(' ').includes('FROM spreadsheet_import_jobs WHERE id =') ? [stored] : [];
    prisma.$executeRaw = async (_strings, ...values) => {
      const nextPayload = JSON.parse(values[0]);
      stored.payload = nextPayload;
      stored.status = values[1];
      return 1;
    };
    prisma.$transaction = async work => { transactionCount += 1; return work(prisma); };

    const { app } = await import('./app.js');
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET);
    const confirm = () => fetch(`${baseUrl}/api/spreadsheet-import/${stored.id}/confirm`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id, 'content-type': 'application/json' },
      body: JSON.stringify({ approveNewCatalogPricing: true, confirmed: true }),
    });

    const firstResponse = await confirm();
    const first = await firstResponse.json();
    assert.equal(firstResponse.status, 200);
    assert.equal(first.status, 'confirmed');
    assert.equal(first.reportsCreated.length, 1);
    assert.equal(first.reportsCreated[0].status, 'draft');
    assert.equal(first.posSalesCreated, 0);
    assert.equal(first.currentInventoryChanged, false);
    assert.equal(createdReports.length, 1);
    assert.equal(createdLines.length, 1);
    assert.equal(reportEvents[0].toStatus, 'draft');
    assert.equal(auditEvents[0].action, 'spreadsheet_import.confirmed');

    const retryResponse = await confirm();
    const retry = await retryResponse.json();
    assert.equal(retryResponse.status, 200);
    assert.equal(retry.idempotent, true);
    assert.equal(retry.currentInventoryChanged, false);
    assert.equal(createdReports.length, 1, 'a retry must not create another report');
    assert.equal(createdLines.length, 1, 'a retry must not duplicate imported product rows');
    assert.equal(transactionCount, 1, 'the confirmed retry returns before opening a transaction');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    process.env.JWT_SECRET = originals.secret;
    prisma.staffUser.findUnique = originals.staffFindUnique;
    prisma.branch.findMany = originals.branchFindMany;
    prisma.branch.findUnique = originals.branchFindUnique;
    prisma.product.findMany = originals.productFindMany;
    prisma.shiftReport.create = originals.reportCreate;
    prisma.shiftReportProductSale.createMany = originals.saleCreateMany;
    prisma.shiftReportEvent.create = originals.reportEventCreate;
    prisma.accountAuditEvent.create = originals.auditCreate;
    prisma.$queryRaw = originals.queryRaw;
    prisma.$executeRaw = originals.executeRaw;
    prisma.$transaction = originals.transaction;
  }
});

test('an assigned branch owner saves historical rows without acknowledging findings and confirmation remains idempotent', async () => {
  const originals={
    secret:process.env.JWT_SECRET,staff:prisma.staffUser.findUnique,branch:prisma.branch.findUnique,branches:prisma.branch.findMany,products:prisma.product.findMany,
    createProducts:prisma.product.createManyAndReturn,findReport:prisma.shiftReport.findUnique,createReport:prisma.shiftReport.create,
    createLines:prisma.shiftReportProductSale.createMany,createEvent:prisma.shiftReportEvent.create,audit:prisma.accountAuditEvent.create,
    query:prisma.$queryRaw,execute:prisma.$executeRaw,transaction:prisma.$transaction,
  };
  const branch={id:'issue-mode-branch',name:'Issue Mode Bakery',status:'active'};
  const user={id:'issue-mode-owner',username:'issue-mode-owner',fullName:'Issue Mode Owner',role:'owner',branchId:branch.id,status:'active',branch,ownedBranch:null};
  const sourceRows=Array.from({length:589},(_,index)=>{
    const invalid=index>0;
    const productName=index===0?'Safe Bread':`Source Bread ${index}`;
    return {sourceSheet:'August 2026',sourceRow:index+2,sourceRowId:`source-${index}`,businessDate:'2026-08-01',shiftType:'morning',branchName:branch.name,
      productId:`catalog-${index}`,productName,productKey:productName.toLowerCase(),productMatch:'existing',unit:'piece',kg:null,
      beginningQty:0,producedQty:1,pullOutQty:0,deliveryReturnQty:0,endingQty:0,quantitySold:1,unitPrice:5,totalAmount:invalid?null:5,
      amountMatches:!invalid,movementMatchesWithoutDeliveryReturn:true,movementMatches:true,deliveryReturnDisposition:null,
      validationIssues:invalid?[{code:'MISSING_SOURCE_QUANTITY',field:'totalAmount'}]:[],originalValues:{totalAmount:invalid?null:5},sourceCells:{totalAmount:`L${index+2}`},remarks:null};
  });
  const catalog=sourceRows.map((row,index)=>({id:`catalog-${index}`,name:row.productName,branchId:branch.id,unit:'piece'}));
  const plan=buildShiftWorkbookPlan({fileName:'August 2026.xlsx',contentHash:'august-fixture',sheetSummaries:[{name:'August 2026',headerRow:1,sourceRows:sourceRows.length,headers:[]}],rows:sourceRows},{branchId:branch.id,branchName:branch.name,products:catalog});
  const historicalFinding={id:'history-finding-1',title:'Historical value needs review',status:'Open',source:{sourceRowId:'source-1'}};
  const investigation={findings:[historicalFinding]};
  const payload={...plan,reviewSummary:summarizeSpreadsheetImportReview({...plan,investigation}),investigation};
  const stored={id:'issue-mode-job',branchId:branch.id,createdById:user.id,sourceHash:'august-fixture',sourceFileName:'August 2026.xlsx',status:'review_ready',payload,distribution:plan.distribution,aiMetadata:{status:'ai_analyzed'},sourceRowCount:sourceRows.length,createdAt:new Date()};
  const reports=[],lines=[],events=[],audits=[];
  let productCreateCalls=0,transactions=0,server;
  try{
    process.env.JWT_SECRET='issue-mode-confirm-secret-at-least-32-characters-long';
    prisma.staffUser.findUnique=async()=>user;
    prisma.branch.findUnique=async()=>branch;
    prisma.branch.findMany=async()=>[branch];
    prisma.product.findMany=async()=>catalog;
    prisma.product.createManyAndReturn=async()=>{productCreateCalls+=1;throw new Error('Issue mode must not auto-create proposed products.');};
    prisma.shiftReport.findUnique=async()=>null;
    prisma.shiftReport.create=async({data})=>{const report={id:`issue-draft-${reports.length+1}`,...data};reports.push(report);return report;};
    prisma.shiftReportProductSale.createMany=async({data})=>{lines.push(...data);return{count:data.length};};
    prisma.shiftReportEvent.create=async({data})=>{events.push(data);return data;};
    prisma.accountAuditEvent.create=async({data})=>{audits.push(data);return data;};
    prisma.$queryRaw=async(strings)=>strings.join(' ').includes('FROM spreadsheet_import_jobs WHERE id')?[stored]:[];
    prisma.$executeRaw=async(_strings,...values)=>{stored.payload=JSON.parse(values[0]);stored.status=values[1];return 1;};
    prisma.$transaction=async work=>{transactions+=1;return work(prisma);};
    const {app}=await import('./app.js');server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api/spreadsheet-import/${stored.id}/confirm`;
    const token=jwt.sign({sub:user.id},process.env.JWT_SECRET);
    const confirm=()=>fetch(base,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json','x-branch-context':branch.id},body:JSON.stringify({mode:'historical_import',historicalImportAccepted:true,confirmed:true})});
    const missingAcceptance=await fetch(base,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json','x-branch-context':branch.id},body:JSON.stringify({mode:'historical_import',confirmed:true})});
    assert.equal(missingAcceptance.status,400);
    assert.equal((await missingAcceptance.json()).error.code,'HISTORICAL_IMPORT_ACCEPTANCE_REQUIRED');
    assert.equal(transactions,0,'no import is written until the user accepts later review');
    const response=await confirm();const result=await response.json();
    assert.equal(response.status,200);
    assert.equal(result.status,'confirmed');
    assert.equal(result.reviewSummary.sourceRowCount,589);
    assert.equal(result.draftEligibleRowCount,1);
    assert.equal(result.pendingReviewRowCount,588);
    assert.equal(result.reviewSummary.blockingRecordCount,588);
    assert.equal(result.expectedDraftReports,1);
    assert.equal(result.historicalImportAcceptance.mode,'historical_import_review_later');
    assert.equal(result.historicalImportAcceptance.acceptedUnresolvedForLaterReview,true);
    assert.equal(result.historicalImportAcceptance.actorId,user.id);
    assert.equal(reports.length,1);
    assert.equal(reports[0].importJobId,stored.id);
    assert.equal(lines.length,1);
    assert.equal(lines[0].productNameSnapshot,'Safe Bread');
    assert.equal(events[0].toStatus,'draft');
    assert.equal(audits[0].action,'spreadsheet_import.confirmed_with_issues');
    assert.equal(stored.payload.rows.length,589,'every original source row remains persisted after confirmation');
    assert.equal(stored.payload.rows.filter(row=>row.importOutcome.disposition==='draft_linked').length,1);
    assert.equal(stored.payload.rows.filter(row=>row.importOutcome.disposition==='pending_review').length,588);
    assert.equal(stored.payload.rows[1].originalValues.totalAmount,null,'unknown source monetary values remain null');
    assert.equal(stored.payload.investigation.findings[0].acknowledgment,undefined,'saving history does not acknowledge individual findings');
    assert.equal(stored.payload.historicalImportAcceptance.accepted,true);
    assert.equal(stored.payload.historicalImportAcceptance.unresolvedFindingCount,1);
    assert.equal(stored.payload.importAcknowledgement,undefined,'later-review acceptance is not recorded as an acknowledge-all action');
    assert.equal(productCreateCalls,0,'proposed product prices never create catalog records in issue mode');
    const retryResponse=await confirm();const retry=await retryResponse.json();
    assert.equal(retryResponse.status,200);
    assert.equal(retry.idempotent,true);
    assert.equal(reports.length,1);
    assert.equal(lines.length,1);
    assert.equal(transactions,1);
  }finally{
    if(server)await new Promise(resolve=>server.close(resolve));
    process.env.JWT_SECRET=originals.secret;prisma.staffUser.findUnique=originals.staff;prisma.branch.findUnique=originals.branch;prisma.branch.findMany=originals.branches;prisma.product.findMany=originals.products;
    prisma.product.createManyAndReturn=originals.createProducts;prisma.shiftReport.findUnique=originals.findReport;prisma.shiftReport.create=originals.createReport;
    prisma.shiftReportProductSale.createMany=originals.createLines;prisma.shiftReportEvent.create=originals.createEvent;prisma.accountAuditEvent.create=originals.audit;
    prisma.$queryRaw=originals.query;prisma.$executeRaw=originals.execute;prisma.$transaction=originals.transaction;
  }
});

test('a confirmed pending row can be mapped to an active catalog product and linked to its draft with original evidence retained', async () => {
  const originals={
    secret:process.env.JWT_SECRET,staff:prisma.staffUser.findUnique,branch:prisma.branch.findUnique,branches:prisma.branch.findMany,products:prisma.product.findMany,
    findReport:prisma.shiftReport.findUnique,findReports:prisma.shiftReport.findMany,createReport:prisma.shiftReport.create,
    createLines:prisma.shiftReportProductSale.createMany,upsertLine:prisma.shiftReportProductSale.upsert,deleteLines:prisma.shiftReportProductSale.deleteMany,
    reportEvent:prisma.shiftReportEvent.create,audit:prisma.accountAuditEvent.create,query:prisma.$queryRaw,execute:prisma.$executeRaw,transaction:prisma.$transaction,
  };
  const branch={id:'post-confirm-branch',name:'Post Confirm Bakery',status:'active'};
  const user={id:'post-confirm-admin',username:'post-confirm-admin',fullName:'Post Confirm Admin',role:'admin',branchId:branch.id,status:'active',branch,ownedBranch:null};
  const bread={id:'post-bread',name:'Bread',branchId:branch.id,unit:'piece'};
  const scone={id:'post-scone',name:'Scone',branchId:null,unit:'piece'};
  const makeRow=(sourceRow,productName,productId,productMatch)=>{
    const missingSourceValues=sourceRow===3;
    return {
      sourceSheet:'Shift A',sourceRow,sourceRowId:`post-row-${sourceRow}`,businessDate:'2026-08-02',shiftType:'morning',branchName:branch.name,
      productId,productName,productKey:productName.toLowerCase(),productMatch,unit:'piece',kg:null,
      beginningQty:missingSourceValues?null:5,producedQty:2,pullOutQty:1,deliveryReturnQty:0,endingQty:4,quantitySold:2,unitPrice:5,totalAmount:missingSourceValues?null:10,
      amountMatches:!missingSourceValues,movementMatchesWithoutDeliveryReturn:true,movementMatches:true,deliveryReturnDisposition:null,
      validationIssues:missingSourceValues?[
        {code:'MISSING_SOURCE_QUANTITY',field:'beginningQty',message:'Beginning quantity is blank.'},
        {code:'MISSING_FINANCIAL_VALUE',field:'totalAmount',message:'Sales amount is blank.'},
      ]:[],
      originalValues:{productName,productId,beginningQty:missingSourceValues?null:5,totalAmount:missingSourceValues?null:10},
      sourceCells:{productName:`D${sourceRow}`,beginningQty:`E${sourceRow}`,totalAmount:`L${sourceRow}`},remarks:null,
    };
  };
  const initialRows=[makeRow(2,'Bread',bread.id,'existing'),makeRow(3,'Mystery Roll',null,'new')];
  const plan=buildShiftWorkbookPlan({fileName:'pending.xlsx',contentHash:'post-confirm-fixture',sheetSummaries:[{name:'Shift A',headerRow:1,sourceRows:2,headers:[]}],rows:initialRows},{branchId:branch.id,branchName:branch.name,products:[bread,scone]});
  const unrelatedFinding={id:'unrelated-manual-review',category:'manual_review',title:'Keep unrelated review',status:'Under Review',sourceRowId:'post-row-2',sourceRowIds:['post-row-2'],source:{sourceRowId:'post-row-2'},explanation:'Retain this reviewer note.',explanationSource:'reviewer'};
  const payload={...plan,reviewSummary:summarizeSpreadsheetImportReview(plan),investigation:{findings:[unrelatedFinding]}};
  const stored={id:'post-confirm-job',branchId:branch.id,createdById:user.id,sourceHash:'post-confirm-fixture',sourceFileName:'pending.xlsx',status:'review_ready',payload,distribution:plan.distribution,aiMetadata:{status:'ai_analyzed'},sourceRowCount:2,createdAt:new Date()};
  const reports=[],createdLines=[],upsertedLines=[],audits=[],productQueries=[],draftLineStore=new Map();
  let transactions=0,server,simulateConcurrentChange=false;
  try{
    process.env.JWT_SECRET='post-confirm-secret-at-least-32-characters-long';
    prisma.staffUser.findUnique=async()=>user;
    prisma.branch.findUnique=async()=>branch;
    prisma.branch.findMany=async()=>[branch];
    prisma.product.findMany=async args=>{productQueries.push(args);return[bread,scone];};
    prisma.shiftReport.findUnique=async({where})=>{
      const report=reports.find(item=>item.businessDate.toISOString().slice(0,10)===where.branchId_businessDate_shiftType.businessDate.toISOString().slice(0,10)&&item.shiftType===where.branchId_businessDate_shiftType.shiftType);
      return report?{id:report.id,importJobId:report.importJobId,status:report.status}:null;
    };
    prisma.shiftReport.findMany=async()=>reports.map(report=>({id:report.id,businessDate:report.businessDate,shiftType:report.shiftType,status:report.status}));
    prisma.shiftReport.create=async({data})=>{const report={id:`post-draft-${reports.length+1}`,status:'draft',...data};reports.push(report);return report;};
    prisma.shiftReportProductSale.createMany=async({data})=>{createdLines.push(...data);for(const line of data)draftLineStore.set(`${line.reportId}:${line.productId}`,line);return{count:data.length};};
    prisma.shiftReportProductSale.upsert=async({where,create,update})=>{upsertedLines.push({where,create,update});const key=`${where.reportId_productId.reportId}:${where.reportId_productId.productId}`;draftLineStore.set(key,{...(draftLineStore.get(key)||create),...update});return draftLineStore.get(key);};
    prisma.shiftReportProductSale.deleteMany=async()=>({count:0});
    prisma.shiftReportEvent.create=async({data})=>data;
    prisma.accountAuditEvent.create=async({data})=>{audits.push(data);return data;};
    prisma.$queryRaw=async strings=>{
      const sql=strings.join(' ');
      if(sql.includes('SELECT status,payload FROM spreadsheet_import_jobs')&&sql.includes('FOR UPDATE'))return[{status:stored.status,payload:structuredClone(stored.payload)}];
      if(sql.includes('FROM spreadsheet_import_jobs WHERE id'))return[{...stored,payload:structuredClone(stored.payload)}];
      return[];
    };
    prisma.$executeRaw=async(strings,...values)=>{
      const sql=strings.join(' ');
      if(sql.includes('distribution=')){stored.payload=JSON.parse(values[0]);return 1;}
      stored.payload=JSON.parse(values[0]);stored.status=values[1];return 1;
    };
    prisma.$transaction=async work=>{
      transactions+=1;
      if(simulateConcurrentChange){simulateConcurrentChange=false;stored.payload=structuredClone(stored.payload);stored.payload.rows[0].remarks='Concurrent reviewer change';}
      return work(prisma);
    };
    const {app}=await import('./app.js');server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api/spreadsheet-import/${stored.id}`;
    const token=jwt.sign({sub:user.id},process.env.JWT_SECRET);
    const headers={authorization:`Bearer ${token}`,'content-type':'application/json','x-branch-context':branch.id};
    const confirmed=await fetch(`${base}/confirm`,{method:'POST',headers,body:JSON.stringify({mode:'historical_import',historicalImportAccepted:true,confirmed:true})});
    const result=await confirmed.json();
    assert.equal(confirmed.status,200);
    assert.equal(result.draftEligibleRowCount,1);
    assert.equal(result.pendingReviewRowCount,1);
    assert.equal(reports.length,1);
    const optionsResponse=await fetch(`${base}/product-options`,{headers:{authorization:headers.authorization,'x-branch-context':branch.id}});
    const options=await optionsResponse.json();
    assert.equal(optionsResponse.status,200);
    assert.deepEqual(options.products.map(product=>product.id),[bread.id,scone.id]);
    assert.deepEqual(productQueries.at(-1).where.OR,[{branchId:branch.id},{branchId:null}],'mapping options are scoped to local and shared active products');
    const correction={productId:scone.id,beginningQty:5,totalAmount:10};
    const mappedResponse=await fetch(`${base}/rows/1`,{method:'PATCH',headers,body:JSON.stringify(correction)});
    const mapped=await mappedResponse.json();
    assert.equal(mappedResponse.status,200);
    assert.equal(mapped.row.productId,scone.id);
    assert.equal(mapped.row.productName,scone.name);
    assert.equal(mapped.row.productMatch,'existing');
    assert.equal(mapped.row.importOutcome.disposition,'draft_linked');
    assert.equal(mapped.reviewSummary.pendingReviewRowCount,0);
    assert.equal(mapped.row.originalValues.productName,'Mystery Roll');
    assert.equal(mapped.row.corrections.productName.original,'Mystery Roll');
    assert.equal(mapped.row.corrections.productId.reviewerId,user.id);
    assert.equal(mapped.row.originalValues.beginningQty,null);
    assert.equal(mapped.row.corrections.beginningQty.original,null);
    assert.equal(mapped.row.corrections.beginningQty.corrected,5);
    assert.equal(mapped.row.corrections.beginningQty.sourceCell,'E3');
    assert.equal(mapped.row.originalValues.totalAmount,null);
    assert.equal(mapped.row.corrections.totalAmount.original,null);
    assert.equal(mapped.row.corrections.totalAmount.corrected,10);
    assert.equal(mapped.row.corrections.totalAmount.sourceCell,'L3');
    assert.ok(Number.isFinite(Date.parse(mapped.row.corrections.totalAmount.reviewedAt)));
    assert.equal(mapped.row.sourceCells.beginningQty,'E3');
    assert.equal(mapped.row.sourceCells.totalAmount,'L3');
    assert.equal(stored.payload.historicalImportAcceptance.accepted,true,'post-confirm correction preserves historical import acceptance');
    assert.equal(stored.payload.investigation.findings.find(item=>item.id===unrelatedFinding.id).acknowledgment,undefined,'historical save does not acknowledge unrelated findings');
    const preservedFinding=stored.payload.investigation.findings.find(item=>item.id===unrelatedFinding.id);
    assert.ok(preservedFinding,'correction preserves unrelated investigation findings');
    assert.equal(preservedFinding.status,'Under Review');
    assert.equal(preservedFinding.explanation,'Retain this reviewer note.');
    assert.equal(upsertedLines.length,2,'the corrected row and its already-linked peer are synchronized to the draft');
    assert.equal(draftLineStore.size,2);
    const mappedLine=upsertedLines.find(item=>item.create.productId===scone.id);
    assert.ok(mappedLine);
    assert.equal(mappedLine.create.reportId,reports[0].id);
    assert.equal(audits.at(-1).action,'spreadsheet_import.row_corrected');

    const repeatedResponse=await fetch(`${base}/rows/1`,{method:'PATCH',headers,body:JSON.stringify(correction)});
    const repeated=await repeatedResponse.json();
    assert.equal(repeatedResponse.status,200);
    assert.equal(repeated.reviewSummary.pendingReviewRowCount,0);
    assert.equal(upsertedLines.length,4,'repeating a correction updates the same linked draft lines');
    assert.equal(draftLineStore.size,2,'repeated correction does not create duplicate report/product lines');

    const auditCountBeforeConflict=audits.length;
    const upsertCountBeforeConflict=upsertedLines.length;
    simulateConcurrentChange=true;
    const concurrentResponse=await fetch(`${base}/rows/1`,{method:'PATCH',headers,body:JSON.stringify({...correction,remarks:'stale reviewer edit'})});
    const concurrent=await concurrentResponse.json();
    assert.equal(concurrentResponse.status,409);
    assert.equal(concurrent.error.code,'IMPORT_ROW_VERSION_CONFLICT');
    assert.equal(audits.length,auditCountBeforeConflict,'a stale correction does not create an audit record');
    assert.equal(upsertedLines.length,upsertCountBeforeConflict,'a stale correction does not mutate linked draft lines');
    assert.equal(transactions,4,'confirmation, correction, repeated correction, and stale correction use transactional checks');
  }finally{
    if(server)await new Promise(resolve=>server.close(resolve));
    process.env.JWT_SECRET=originals.secret;prisma.staffUser.findUnique=originals.staff;prisma.branch.findUnique=originals.branch;prisma.branch.findMany=originals.branches;prisma.product.findMany=originals.products;
    prisma.shiftReport.findUnique=originals.findReport;prisma.shiftReport.findMany=originals.findReports;prisma.shiftReport.create=originals.createReport;
    prisma.shiftReportProductSale.createMany=originals.createLines;prisma.shiftReportProductSale.upsert=originals.upsertLine;prisma.shiftReportProductSale.deleteMany=originals.deleteLines;
    prisma.shiftReportEvent.create=originals.reportEvent;prisma.accountAuditEvent.create=originals.audit;prisma.$queryRaw=originals.query;prisma.$executeRaw=originals.execute;prisma.$transaction=originals.transaction;
  }
});
