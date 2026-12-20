import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { isConfirmedImportRecords } from '@/lib/imported-records';

export default function ImportedRecordsSummary({ job, records, importResults }) {
  if (!isConfirmedImportRecords(job, records)) return null;
  const productCount = records.products?.length || 0;
  const reportCount = records.reports?.length || 0;
  const lineCount = (records.reports || []).reduce((sum, report) => sum + Number(report.product_line_count || 0), 0);
  const review = records.review_summary || importResults?.reviewSummary || {};
  const sourceCount = records.source_row_count || review.sourceRowCount || job.source_row_count || lineCount;
  const pendingCount = records.pending_review_row_count ?? importResults?.pendingReviewRowCount ?? 0;
  const filter = `?importJobId=${encodeURIComponent(job.id)}`;

  return <div role="status" className="space-y-3 rounded border border-emerald-300 bg-emerald-50 p-3 text-sm">
    <div>
      <p className="font-semibold">Import saved for review: {records.source_file_name}</p>
      <p className="mt-1 text-xs">{productCount} saved products - {reportCount} saved draft Shift Reports - {lineCount} linked product lines</p>
      <p className="mt-1 text-xs">{sourceCount} source rows - {pendingCount} pending-review rows - {review.unresolvedFindingCount ?? 0} unresolved findings - {review.blockingRecordCount ?? 0} blocking rows.</p>
      <p className="mt-1 text-xs">Draft reports remain unapproved and do not update approved finance, POS sales, current inventory, or forecasting history.</p>
    </div>
    <div>
      <p className="mb-2 font-semibold">View Imported Records</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm"><Link to={`/inventory/products${filter}`}>View Imported Products</Link></Button>
        <Button asChild size="sm" variant="outline"><Link to={`/shift-reports${filter}`}>View Imported Shift Reports</Link></Button>
        <Button asChild size="sm" variant="secondary"><Link to={`/shift-reports?importJobId=${encodeURIComponent(job.id)}`}>Review Source Rows and Findings</Link></Button>
      </div>
    </div>
  </div>;
}
