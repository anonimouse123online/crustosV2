import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import * as XLSX from 'xlsx';
import { prisma } from './db.js';

test('POST /api/spreadsheet-import/preview parses, persists, and keeps fresh uploads as distinct jobs', async () => {
  const originals = {
    secret: process.env.JWT_SECRET,
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_TEXT_MODEL,
    staffFindUnique: prisma.staffUser.findUnique,
    branchFindMany: prisma.branch.findMany,
    branchFindUnique: prisma.branch.findUnique,
    productFindMany: prisma.product.findMany,
    auditEventCreate: prisma.accountAuditEvent.create,
    auditEventCreateMany: prisma.accountAuditEvent.createMany,
    queryRaw: prisma.$queryRaw,
    executeRaw: prisma.$executeRaw,
    transaction: prisma.$transaction,
    fetch: globalThis.fetch,
  };
  const branch = { id: 'preview-biasong', name: 'Biasong', code: 'BIASONG', status: 'active' };
  const foreignBranch = { id: 'preview-other', name: 'Other Bakery', code: 'OTHER', status: 'active' };
  const admin = { id: 'preview-admin', username: 'preview-admin', fullName: 'Preview Admin', role: 'admin', branchId: 'preview-biasong', status: 'active', branch, ownedBranch: null };
  const owner = { id: 'preview-owner', username: 'preview-owner', fullName: 'Preview Owner', role: 'owner', branchId: null, status: 'active', branch: null, ownedBranch: branch };
  const unassignedAdmin = { ...admin, id: 'preview-unassigned', branchId: null, branch: null };
  let jobId;
  const initialStored = { id: null, branchId: branch.id, createdById: admin.id, sourceFileName: 'JULY-2026.xlsx', sourceHash: null, sourceData: null, sourceExpiresAt: null, sourcePurgedAt: null, status: 'queued', stage: 'queued', progress: 0, sourceRowCount: 0, payload: null, distribution: null, aiMetadata: null, errors: null, createdAt: new Date() };
  let stored = initialStored;
  const storedJobs = new Map();
  let insertCount = 0;
  let groqCalls = 0;
  let failNextAuditBatch = false;
  const auditEvents=[];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['breakdown_date','branch_name','shift','product_name','beg_qty','produced_qty','pull_out_qty','Delivery_return','balance_qty','unit_price','total_qty_sold','total_amount'],
    [46232,'Biasong','Morning','Pandesal',5,2,1,0,4,5,2,10],
    [46232,'Biasong','Morning','Monay S.',5,2,1,0,4,5,2,9],
    ...Array.from({length:258},(_,index)=>[46232,'Biasong','Morning',`Filler ${index+1}`,5,2,1,0,4,5,2,10]),
    [46232,'Biasong','Morning','Off Page Bread',5,2,1,0,4,5,2,8],
  ]), '7-29-26-AM');
  const bytes = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const serverModule = await import('./app.js');
  let server;
  try {
    process.env.JWT_SECRET = 'spreadsheet-preview-route-test-secret-at-least-32-chars';
    process.env.GROQ_API_KEY = 'mock-configured-groq-key';
    process.env.GROQ_TEXT_MODEL = 'mock-text-model';
    prisma.staffUser.findUnique = async ({ where }) => ({ [admin.id]: admin, [owner.id]: owner, [unassignedAdmin.id]: unassignedAdmin })[where.id] || null;
    prisma.branch.findMany = async () => [branch];
    prisma.branch.findUnique = async () => branch;
    prisma.product.findMany = async () => [];
    prisma.accountAuditEvent.create = async ({data}) => { const event={id:`audit-${auditEvents.length+1}`,actorId:data.actorId,actorName:admin.fullName,branchId:data.branchId,action:data.action,details:data.details,createdAt:new Date()};auditEvents.push(event);return event; };
    prisma.accountAuditEvent.createMany = async ({data}) => {
      if (failNextAuditBatch) { failNextAuditBatch = false; throw new Error('fixture audit batch insert failed'); }
      for (const eventData of data) auditEvents.push({id:`audit-${auditEvents.length+1}`,actorId:eventData.actorId,actorName:admin.fullName,branchId:eventData.branchId,action:eventData.action,details:eventData.details,createdAt:new Date()});
      return { count: data.length };
    };
    prisma.$transaction = async work => {
      const payloadBefore = structuredClone(stored.payload);
      const auditCountBefore = auditEvents.length;
      try { return await work(prisma); }
      catch (error) { stored.payload = payloadBefore; auditEvents.length = auditCountBefore; throw error; }
    };
    prisma.$queryRaw = async (strings, ...values) => {
      const sql = strings.join(' ');
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('SELECT id,status,stage,progress FROM spreadsheet_import_jobs')) {
        const sourceHash = values[1];
        if (stored.sourceHash !== sourceHash) return [];
        const confirmedLookup = sql.includes("status='confirmed'");
        return (confirmedLookup ? stored.status === 'confirmed' : stored.sourceData && stored.sourceExpiresAt > new Date() && ['queued','processing','mapping_required','review_ready'].includes(stored.status))
          ? [{ id: stored.id, status: stored.status, stage: stored.stage, progress: stored.progress }]
          : [];
      }
      if (sql.includes('INSERT INTO spreadsheet_import_jobs')) {
        insertCount += 1;
        const [id, branchId, createdById, sourceFileName, sourceHash, sourceData, sourceExpiresAt, aiJson] = values;
        stored = { ...initialStored, id, branchId, createdById, sourceFileName, sourceHash, sourceData: new Uint8Array(sourceData), sourceExpiresAt, aiMetadata: JSON.parse(aiJson) };
        storedJobs.set(id, stored);
        return [{ id, status: stored.status, stage: stored.stage, progress: stored.progress }];
      }
      if (sql.includes('FROM spreadsheet_import_jobs WHERE id =')) return [storedJobs.get(values[0])].filter(Boolean);
      if (sql.includes('SELECT status,payload FROM spreadsheet_import_jobs')&&sql.includes('FOR UPDATE')) { const job=storedJobs.get(values[0]);return job?[{status:job.status,payload:job.payload}]:[]; }
      if (sql.includes('SELECT payload FROM spreadsheet_import_jobs')&&sql.includes('FOR UPDATE')) { const job=storedJobs.get(values[0]);return job?[{payload:job.payload}]:[]; }
      if (sql.includes('FROM account_audit_events')) return auditEvents.filter(event=>event.details.jobId===values[1]&&event.details.findingId===values[2]);
      throw new Error(`Unexpected preview query: ${sql}`);
    };
    prisma.$executeRaw = async (strings, ...values) => {
      const sql = strings.join(' ');
      if (sql.includes("SET status='review_ready'")) {
        const job = storedJobs.get(values.at(-1)) || stored;
        job.status = 'review_ready'; job.stage = 'review_ready'; job.progress = 100;
        job.sourceRowCount = values[0]; job.payload = JSON.parse(values[1]); job.distribution = JSON.parse(values[2]); job.aiMetadata = JSON.parse(values[3]);
        return 1;
      }
      if (sql.includes('SET payload=')) { const job=storedJobs.get(values.at(-1))||stored;job.payload=JSON.parse(values[0]);return 1; }
      throw new Error(`Unexpected preview update: ${sql}`);
    };
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://api.groq.com/')) groqCalls += 1;
      return originals.fetch(url, options);
    };

    server = serverModule.app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ sub: admin.id }, process.env.JWT_SECRET);
    const headers = {
      authorization: `Bearer ${token}`,
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'x-branch-context': branch.id,
      'x-file-name': encodeURIComponent('JULY-2026.xlsx'),
      'x-groq-analysis-consent': 'false',
    };
    const postPreview = () => fetch(`${baseUrl}/api/spreadsheet-import/preview`, { method: 'POST', headers, body: bytes });

    const firstResponse = await postPreview();
    const first = await firstResponse.json();
    jobId = first.importJob.id;
    assert.equal(firstResponse.status, 200);
    assert.equal(first.previewOnly, true);
    assert.equal(first.importJob.id, jobId);
    assert.equal(first.importJob.status, 'review_ready');
    assert.equal(first.rows[0].productName, 'Pandesal');
    assert.equal(first.rows[0].sourceRowId.length>20,true,'source rows receive stable server-generated IDs');
    assert.equal(first.distribution.shiftReports.records.length, 1);
    assert.equal(first.investigation.title,'CRUSTOS AI — Bakery Investigation Report');
    assert.equal(stored.sourceData.length, bytes.length, 'the original source bytes are persisted on the review job');
    assert.equal(stored.payload.rows[0].productName, 'Pandesal', 'parsed rows are persisted for refresh and editing');
    assert.equal(stored.payload.investigation.findings.some(item=>item.category==='sales_amount_mismatch'&&item.productName==='Monay S.'),true);
    assert.equal(insertCount, 1);
    assert.equal(groqCalls, 0, 'Groq is not called when workbook sharing is not authorized');

    const repeatedResponse = await postPreview();
    const repeated = await repeatedResponse.json();
    assert.equal(repeatedResponse.status, 200);
    assert.notEqual(repeated.importJob.id, jobId, 'a fresh upload gets its own job rather than reopening the prior upload');
    assert.equal(insertCount, 2, 'each explicit fresh upload persists its own job');
    stored = storedJobs.get(jobId);

    const restoredResponse = await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}`, { headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id } });
    const restored = await restoredResponse.json();
    assert.equal(restoredResponse.status, 200);
    assert.equal(restored.status, 'review_ready', 'the persisted preview job can be restored after page refresh');
    assert.equal(restored.sourceExpired, false);
    const restoredRowsResponse = await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/rows?offset=0&limit=1`, { headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id } });
    const restoredRows = await restoredRowsResponse.json();
    assert.equal(restoredRowsResponse.status, 200);
    assert.equal(restoredRows.total, 261);
    assert.equal(restoredRows.rows[0].productName, 'Pandesal');
    const exactSourceRowResponse = await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/rows?sourceRowId=${encodeURIComponent(restoredRows.rows[0].sourceRowId)}`, { headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id } });
    const exactSourceRow = await exactSourceRowResponse.json();
    assert.equal(exactSourceRowResponse.status, 200);
    assert.equal(exactSourceRow.rows.length, 1);
    assert.equal(exactSourceRow.rows[0].sourceRowId, restoredRows.rows[0].sourceRowId, 'dashboard links can reopen a precise row beyond current pagination');

    const findingsResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings?limit=30`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const findingsPage=await findingsResponse.json();
    const monayFinding=findingsPage.findings.find(item=>item.category==='sales_amount_mismatch'&&item.productName==='Monay S.');
    assert.equal(findingsResponse.status,200);
    assert.ok(findingsPage.unresolvedSummary.totalUnresolved > 0);
    assert.equal(monayFinding.source.sheet,'7-29-26-AM');assert.equal(monayFinding.source.row,3);assert.equal(monayFinding.source.cells.totalAmount,'L3');
    const exactRowResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${monayFinding.id}/rows/${monayFinding.sourceRowId}`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const exactRow=await exactRowResponse.json();
    assert.equal(exactRowResponse.status,200);assert.equal(exactRow.targetSourceRowId,monayFinding.sourceRowId);assert.equal(exactRow.rows.find(row=>row.sourceRowId===monayFinding.sourceRowId).sourceRow,3);
    const offPageFinding=findingsPage.findings.find(item=>item.category==='sales_amount_mismatch'&&item.productName==='Off Page Bread');
    assert.equal(offPageFinding.source.row,262);
    const offPageResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${offPageFinding.id}/rows/${offPageFinding.sourceRowId}`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const offPage=await offPageResponse.json();
    assert.equal(offPageResponse.status,200);assert.equal(offPage.offset,250);assert.equal(offPage.rows.find(row=>row.sourceRowId===offPage.targetSourceRowId).sourceRow,262,'the server locates an exact finding row beyond the initial 250 row page');
    const updateFindingResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${monayFinding.id}`,{method:'PATCH',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:JSON.stringify({status:'Under Review',note:'Checked original shift book.',supportingEvidence:'Source page reviewed.'})});
    const updatedFinding=await updateFindingResponse.json();
    assert.equal(updateFindingResponse.status,200);assert.equal(updatedFinding.finding.status,'Under Review');assert.equal(updatedFinding.finding.comments.length,1);
    const findingDetailResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${monayFinding.id}`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const findingDetail=await findingDetailResponse.json();
    assert.equal(findingDetail.events.length,2,'status decisions and notes are kept in the account audit history');
    const acknowledgmentPath = `${baseUrl}/api/spreadsheet-import/${jobId}/findings/acknowledge-all`;
    const acknowledgedResponse = await fetch(acknowledgmentPath, { method:'POST', headers:{ authorization:`Bearer ${token}`, 'x-branch-context':branch.id, 'content-type':'application/json' }, body:'{}' });
    const acknowledged = await acknowledgedResponse.json();
    assert.equal(acknowledgedResponse.status,200);
    assert.equal(acknowledged.summary.totalUnresolved,findingsPage.unresolvedSummary.totalUnresolved,'acknowledgment preserves unresolved count');
    assert.equal(acknowledged.summary.acknowledgedUnresolved,acknowledged.summary.totalUnresolved);
    const acknowledgedFinding = stored.payload.investigation.findings.find(item=>item.id===monayFinding.id);
    assert.equal(acknowledgedFinding.status,'Under Review','acknowledgment does not change review or resolution status');
    assert.equal(acknowledgedFinding.comments.length,1,'acknowledgment preserves existing comments');
    assert.equal(acknowledgedFinding.acknowledgment.acknowledgedById,admin.id);
    const auditCountAfterAcknowledgment = auditEvents.length;
    const repeatedAckResponse = await fetch(acknowledgmentPath, { method:'POST', headers:{ authorization:`Bearer ${token}`, 'x-branch-context':branch.id, 'content-type':'application/json' }, body:'{}' });
    const repeatedAck = await repeatedAckResponse.json();
    assert.equal(repeatedAckResponse.status,200);
    assert.equal(repeatedAck.newlyAcknowledged,0,'repeated acknowledgment creates no duplicate acknowledgment event');
    assert.equal(auditEvents.length,auditCountAfterAcknowledgment);
    const resolveOneResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${monayFinding.id}`,{method:'PATCH',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:JSON.stringify({status:'Resolved'})});
    assert.equal(resolveOneResponse.status,200);
    const afterResolveResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings?limit=30`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const afterResolve=await afterResolveResponse.json();
    assert.equal(afterResolve.unresolvedSummary.totalUnresolved,acknowledged.summary.totalUnresolved-1,'explicit resolution decreases unresolved count by exactly one');
    assert.equal(afterResolve.unresolvedSummary.acknowledgedUnresolved,acknowledged.summary.acknowledgedUnresolved-1);
    const acknowledgedDetailResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${monayFinding.id}`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const acknowledgedDetail=await acknowledgedDetailResponse.json();
    assert.equal(acknowledgedDetail.events.filter(item=>item.action.endsWith('.acknowledged')).length,1,'acknowledgment is available in finding audit history');

    const sourceInvestigation = stored.payload.investigation;
    const smallFindings = Array.from({length:9},(_,index)=>({id:`small-${index+1}`,status:'Open',severity:index===0?'high':'medium',comments:[{note:'Keep this existing note.'}],supportingEvidence:['Original workbook preserved.']}));
    stored.status='review_ready';
    stored.payload.investigation={...sourceInvestigation,findings:smallFindings};
    const smallAckResponse=await fetch(acknowledgmentPath,{method:'POST',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:'{}'});
    const smallAck=await smallAckResponse.json();
    assert.equal(smallAckResponse.status,200);assert.equal(smallAck.newlyAcknowledged,9,'all nine small-fixture findings are acknowledged');
    assert.equal(smallAck.summary.totalUnresolved,9);assert.equal(smallAck.summary.acknowledgedUnresolved,9);

    const largeFindings=Array.from({length:681},(_,index)=>({id:`large-${index+1}`,status:'Open',severity:index<56?'high':index<591?'medium':'low',comments:[{note:'Existing reviewer comment.'}],supportingEvidence:['Existing evidence.']}));
    stored.status='confirmed';
    stored.payload.investigation={...sourceInvestigation,findings:largeFindings};
    const largeAuditCountBefore=auditEvents.length;
    failNextAuditBatch=true;
    const failedLargeAckResponse=await fetch(acknowledgmentPath,{method:'POST',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:'{}'});
    const failedLargeAck=await failedLargeAckResponse.json();
    assert.equal(failedLargeAckResponse.status,500,'simulated batch audit failure returns an error');
    assert.equal(stored.payload.investigation.findings.filter(item=>item.acknowledgment?.acknowledgedAt).length,0,'atomic rollback preserves all findings when audit batch fails');
    assert.equal(auditEvents.length,largeAuditCountBefore,'atomic rollback leaves no partial audit events');
    const largeAckResponse=await fetch(acknowledgmentPath,{method:'POST',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:'{}'});
    const largeAck=await largeAckResponse.json();
    assert.equal(largeAckResponse.status,200);assert.equal(largeAck.newlyAcknowledged,681);
    assert.equal(largeAck.summary.totalUnresolved,681);assert.equal(largeAck.summary.acknowledgedUnresolved,681);
    assert.equal(largeAck.summary.highSeverity,56);assert.equal(largeAck.summary.mediumSeverity,535);assert.equal(largeAck.summary.lowSeverity,90);
    assert.equal(stored.payload.investigation.findings.filter(item=>item.status==='Resolved').length,0,'acknowledgment does not resolve findings');
    assert.equal(stored.payload.investigation.findings[0].comments[0].note,'Existing reviewer comment.');
    assert.equal(stored.payload.investigation.findings[0].supportingEvidence[0],'Existing evidence.');
    assert.equal(auditEvents.length-largeAuditCountBefore,681,'one audit event is written for each finding');
    const repeatedLargeAckResponse=await fetch(acknowledgmentPath,{method:'POST',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:'{}'});
    const repeatedLargeAck=await repeatedLargeAckResponse.json();
    assert.equal(repeatedLargeAckResponse.status,200);assert.equal(repeatedLargeAck.newlyAcknowledged,0);
    assert.equal(auditEvents.length-largeAuditCountBefore,681,'retry after success does not duplicate acknowledgment events');
    assert.equal(failedLargeAck.error.message,'Internal server error');

    stored.status='review_ready';
    stored.payload.investigation={...sourceInvestigation,findings:smallFindings.map(item=>({...item,acknowledgment:undefined}))};
    prisma.branch.findMany=async()=>[];
    const unauthorizedAckResponse=await fetch(acknowledgmentPath,{method:'POST',headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id,'content-type':'application/json'},body:'{}'});
    assert.equal(unauthorizedAckResponse.status,403,'bulk acknowledgment enforces operational branch isolation');
    stored.payload.investigation=sourceInvestigation;
    const revokedResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings/${monayFinding.id}/rows/${monayFinding.sourceRowId}`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    assert.equal(revokedResponse.status,403,'row evidence lookup enforces current branch authorization');
    prisma.branch.findMany=async()=>[branch];

    const structureResponse = await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/structure`, { headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id } });
    const structure = await structureResponse.json();
    assert.equal(structureResponse.status, 200, 'PostgreSQL-style Uint8Array source bytes are accepted by the structure endpoint');
    assert.equal(structure.sheets.length, 1);

    const legacyPayload=structuredClone(stored.payload);delete legacyPayload.investigation;delete legacyPayload.rows[0].sourceRowId;
    stored.payload=legacyPayload;
    const legacyFindingsResponse=await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/findings?limit=5`,{headers:{authorization:`Bearer ${token}`,'x-branch-context':branch.id}});
    const legacyFindings=await legacyFindingsResponse.json();
    assert.equal(legacyFindingsResponse.status,200);assert.ok(stored.payload.investigation,'existing review jobs are upgraded without reparsing or re-importing');
    assert.ok(stored.payload.rows[0].sourceRowId,'source row IDs are backfilled deterministically for existing jobs');
    assert.equal(legacyFindings.ai.status,'deterministic_only','legacy upgrades do not send workbook content to Groq');

    stored.sourceData = null;
    stored.sourceExpiresAt = new Date(Date.now() - 1000);
    stored.sourcePurgedAt = new Date();
    const expiredResponse = await fetch(`${baseUrl}/api/spreadsheet-import/${jobId}/structure`, { headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id } });
    const expired = await expiredResponse.json();
    assert.equal(expiredResponse.status, 410);
    assert.equal(expired.error.code, 'IMPORT_SOURCE_EXPIRED');
    assert.equal(expired.error.message, 'Source file expired — please upload again.');
    const ownerWorkbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(ownerWorkbook, XLSX.utils.aoa_to_sheet([
      ['breakdown_date','branch_name','shift','product_name','kg','beg_qty','produced_qty','pull_out_qty','Delivery_return','balance_qty','unit_price','total_qty_sold','total_amount'],
      [46232,'Biasong','Morning','Owner Fixture Bread',null,5,2,1,0,4,5,2,10],
    ]), '7-29-26-AM');
    const ownerBytes = XLSX.write(ownerWorkbook, { type: 'buffer', bookType: 'xlsx' });
    const ownerToken = jwt.sign({ sub: owner.id }, process.env.JWT_SECRET);
    const ownerUpload = await fetch(`${baseUrl}/api/spreadsheet-import/preview`, { method:'POST', headers:{ authorization:`Bearer ${ownerToken}`, 'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'x-branch-context':branch.id, 'x-file-name':'OWNER-PERIOD.xlsx', 'x-groq-analysis-consent':'false' }, body:ownerBytes });
    const ownerPreview = await ownerUpload.json();
    assert.equal(ownerUpload.status, 200, 'Branch Owner can upload and preview a new assigned-bakery workbook');
    assert.equal(ownerPreview.importJob.status, 'review_ready');
    assert.equal(stored.createdById, owner.id);
    assert.equal(stored.branchId, branch.id);
    const ownerCorrection = await fetch(`${baseUrl}/api/spreadsheet-import/${stored.id}/rows/0`, { method:'PATCH', headers:{ authorization:`Bearer ${ownerToken}`, 'x-branch-context':branch.id, 'content-type':'application/json' }, body:JSON.stringify({kg:1.25}) });
    const correctedOwnerRow = await ownerCorrection.json();
    assert.equal(ownerCorrection.status, 200, 'the assigned owner can correct a verified optional source weight');
    assert.equal(correctedOwnerRow.row.kg, 1.25);
    assert.equal(correctedOwnerRow.row.unit, 'kg');
    assert.equal(correctedOwnerRow.row.corrections.kg.original, null);
    assert.equal(correctedOwnerRow.row.corrections.kg.corrected, 1.25);
    assert.equal(correctedOwnerRow.row.corrections.kg.reviewerId, owner.id);
    assert.equal(correctedOwnerRow.row.corrections.kg.reviewerName, owner.fullName);
    assert.equal(correctedOwnerRow.row.corrections.kg.sourceCell, 'E2');
    assert.equal(stored.payload.rows[0].originalValues.kg, null, 'the original blank source value stays unchanged');
    assert.equal(stored.payload.rows[0].sourceCells.kg, 'E2', 'the original worksheet cell remains available after correction');
    assert.equal(stored.payload.rows[0].corrections.kg.corrected, 1.25, 'the selected correction remains in the persisted import job');

    prisma.branch.findMany = async () => [branch, foreignBranch];
    stored.branchId = foreignBranch.id;
    const crossBranchWrite = await fetch(`${baseUrl}/api/spreadsheet-import/${stored.id}/cancel`, { method:'POST', headers:{ authorization:`Bearer ${token}`, 'x-branch-context':branch.id, 'content-type':'application/json' }, body:'{}' });
    const crossBranchError = await crossBranchWrite.json();
    assert.equal(crossBranchWrite.status, 403, 'an admin with global read access cannot mutate a foreign-branch job');
    assert.equal(crossBranchError.error.code, 'BRANCH_FORBIDDEN');

    stored.branchId = branch.id;
    const beforeUnassignedUpload = insertCount;
    const unassignedToken = jwt.sign({ sub: unassignedAdmin.id }, process.env.JWT_SECRET);
    const unassignedUpload = await fetch(`${baseUrl}/api/spreadsheet-import/preview`, { method:'POST', headers:{ authorization:`Bearer ${unassignedToken}`, 'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'x-branch-context':branch.id, 'x-file-name':'unassigned.xlsx', 'x-groq-analysis-consent':'false' }, body:ownerBytes });
    const unassignedError = await unassignedUpload.json();
    assert.equal(unassignedUpload.status, 403);
    assert.equal(unassignedError.error.code, 'OPERATIONAL_BRANCH_REQUIRED');
    assert.equal(insertCount, beforeUnassignedUpload, 'unassigned admin upload is denied before a job is written');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    process.env.JWT_SECRET = originals.secret;
    if (originals.groqKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = originals.groqKey;
    if (originals.groqModel === undefined) delete process.env.GROQ_TEXT_MODEL; else process.env.GROQ_TEXT_MODEL = originals.groqModel;
    prisma.staffUser.findUnique = originals.staffFindUnique;
    prisma.branch.findMany = originals.branchFindMany;
    prisma.branch.findUnique = originals.branchFindUnique;
    prisma.product.findMany = originals.productFindMany;
    prisma.accountAuditEvent.create = originals.auditEventCreate;
    prisma.accountAuditEvent.createMany = originals.auditEventCreateMany;
    prisma.$queryRaw = originals.queryRaw;
    prisma.$executeRaw = originals.executeRaw;
    prisma.$transaction = originals.transaction;
    globalThis.fetch = originals.fetch;
  }
});
