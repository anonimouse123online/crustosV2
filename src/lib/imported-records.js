export function isConfirmedImportRecords(job, records) {
  return Boolean(job?.status === 'confirmed' && records?.status === 'confirmed' && records.job_id === job.id);
}

export function filterProductsForImport(products, records, importJobId) {
  if (!importJobId) return products;
  if (records?.status !== 'confirmed' || records.job_id !== importJobId) return [];
  const importedIds = new Set((records.products || []).map(product => product.id));
  return products.filter(product => importedIds.has(product.id));
}

export function filterReportsForImport(reports, records, importJobId) {
  if (!importJobId) return reports;
  if (records?.status !== 'confirmed' || records.job_id !== importJobId) return [];
  const importedIds = new Set((records.reports || []).map(report => report.id));
  return reports.filter(report => importedIds.has(report.id));
}
