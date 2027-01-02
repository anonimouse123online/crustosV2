import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPrimitives';
import HelpTooltip from '@/components/shift-reports/HelpTooltip';
import ShiftReportWalkthrough from '@/components/shift-reports/ShiftReportWalkthrough';
import { SHIFT_REPORT_GUIDE, walkthroughReducer } from '@/lib/shift-report-guidance';
import { formatPesoCents } from '@/lib/shift-report-currency';
import { getAttachmentStatus, getShiftReportValidationIssues, mapShiftReportApiError } from '@/lib/shift-report-validation';
import { applyReviewedSalesExtraction, validateSalesExtraction } from '@/lib/sales-extraction';
import { AlertTriangle, ArrowLeft, Camera, ImagePlus, Plus, Save, Send, Trash2, X } from 'lucide-react';

const dateManila = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const emptyForm = () => ({ businessDate: dateManila(), shiftType: 'morning', shiftStartTime: '', shiftEndTime: '', cashSales: '0.00', gcashSales: '0.00', mayaSales: '0.00', cardSales: '0.00', bankTransferSales: '0.00', otherNonCashSales: '0.00', refunds: '0.00', discounts: '0.00', cashRefundsPaid: '0.00', openingCash: '0.00', countedClosingCash: '', cashierExplanation: '', notes: '', productSales: [], expenses: [], cashMovements: [], salesAdjustments: [] });
const moneyFields = [
  ['cashSales','Cash sales before returns/discounts'], ['gcashSales','GCash sales'], ['mayaSales','Maya sales'], ['cardSales','Card sales'], ['bankTransferSales','Bank transfer sales'], ['otherNonCashSales','Other non-cash sales'], ['refunds','Refunds and returns (all payment methods)'], ['discounts','Discounts not already included in net sales'], ['cashRefundsPaid','Cash refunds paid from the drawer'], ['openingCash','Opening cash / confirmed starting float'], ['countedClosingCash','Actual counted closing cash'],
];
const expenseCategories = ['transportation','utilities','supplies','emergency_purchases','repairs_maintenance','miscellaneous'];
const paymentMethods = ['cash','gcash','maya','card','bank_transfer','other'];
const paymentSources = ['shift_cash_drawer','branch_bank_account','gcash_wallet','personal_funds','other'];
const movementTypes = ['other_inflow','withdrawal_before_count','deposit_before_count','transfer_in','transfer_out'];
const SALES_IMAGE_TARGET_SIZE = 4 * 1024 * 1024;
const SALES_IMAGE_MAX_SIZE = 10 * 1024 * 1024;

function formatImageSize(size) {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function isSalesImageSizeError(message) {
  return typeof message === 'string' && (message.includes('10 MB or smaller') || message.includes('over 10 MB'));
}

function canvasToImageBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image encoding failed.')), type, quality);
    } catch (error) {
      reject(error);
    }
  });
}

async function compressSalesImage(file) {
  const previewUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('Image could not be decoded.'));
      image.src = previewUrl;
    });

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable.');

    const scales = [1, 0.92, 0.84, 0.76, 0.68, 0.6];
    const qualities = [0.94, 0.9, 0.86, 0.82, 0.78];
    const formats = file.type === 'image/png'
      ? [{ type: 'image/png', qualities: [undefined] }, { type: 'image/webp', qualities }]
      : [{ type: file.type, qualities }];
    let smallestBlob = null;

    for (const scale of scales) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const format of formats) {
        for (const quality of format.qualities) {
          let blob;
          try {
            blob = await canvasToImageBlob(canvas, format.type, quality);
          } catch {
            continue;
          }
          if (blob.size < file.size && (!smallestBlob || blob.size < smallestBlob.size)) smallestBlob = blob;
          if (blob.size <= SALES_IMAGE_TARGET_SIZE) {
            const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
            const outputType = blob.type || format.type;
            if (!extensions[outputType]) continue;
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'sales-image';
            const name = outputType === file.type ? file.name : `${baseName}.${extensions[outputType]}`;
            return new File([blob], name, { type: outputType, lastModified: file.lastModified });
          }
        }
      }
    }

    if (!smallestBlob) return null;
    const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const outputType = smallestBlob.type;
    if (!extensions[outputType]) return null;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'sales-image';
    const name = outputType === file.type ? file.name : `${baseName}.${extensions[outputType]}`;
    return new File([smallestBlob], name, { type: outputType, lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(previewUrl);
  }
}

function cents(value) {
  const match = String(value ?? '0').match(/^(\d{1,12})(?:\.(\d{1,2}))?$/);
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0') : 0n;
}
function pesos(value) { return formatPesoCents(value); }
function dateAtManila(date, time, nextDay = false) {
  if (!date || !time) return null;
  const base = new Date(`${date}T00:00:00.000Z`);
  if (nextDay) base.setUTCDate(base.getUTCDate() + 1);
  return `${base.toISOString().slice(0, 10)}T${time}:00+08:00`;
}
function timeInManila(value) { return value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) : ''; }

function reportToForm(report) {
  return {
    businessDate: report.business_date?.slice(0, 10) || dateManila(), shiftType: report.shift_type,
    shiftStartTime: timeInManila(report.shift_started_at), shiftEndTime: timeInManila(report.shift_ended_at),
    cashSales: String(report.cash_sales ?? '0'), gcashSales: String(report.gcash_sales ?? '0'), mayaSales: String(report.maya_sales ?? '0'),
    cardSales: String(report.card_sales ?? '0'), bankTransferSales: String(report.bank_transfer_sales ?? '0'), otherNonCashSales: String(report.other_non_cash_sales ?? '0'),
    refunds: String(report.refunds ?? '0'), discounts: String(report.discounts ?? '0'), cashRefundsPaid: String(report.cash_refunds_paid ?? '0'),
    openingCash: String(report.opening_cash ?? '0'), countedClosingCash: report.counted_closing_cash == null ? '' : String(report.counted_closing_cash),
    cashierExplanation: report.cashier_explanation || '', notes: report.notes || '',
    expenses: (report.expenses || []).map(({ category, description, amount, payment_method, payment_source, notes }) => ({ category, description, amount: String(amount), paymentMethod: payment_method, paymentSource: payment_source, notes: notes || '' })),
    cashMovements: (report.cash_movements || []).map(({ movement_type, amount, description }) => ({ movementType: movement_type, amount: String(amount), description })),
    salesAdjustments: (report.sales_adjustments || []).map(({ direction, amount, description }) => ({ direction, amount: String(amount), description })),
    productSales: (report.product_sales || []).map(line => ({ productId: line.product_id, kg: line.kg == null ? '' : String(line.kg), beginningQty: String(line.beginning_qty ?? ''), producedQty: String(line.produced_qty ?? 0), pullOutQty: String(line.pull_out_qty ?? 0), deliveryOutQty: String(line.delivery_out_qty ?? 0), returnsInQty: String(line.returns_in_qty ?? 0), endingBalance: String(line.ending_balance ?? ''), quantitySold: String(line.quantity_sold), unitPrice: String(line.unit_price), inventoryCounted: line.inventory_counted !== false, openingStockSource: line.opening_stock_source || 'manual', openingStockExplanation: line.opening_stock_explanation || '', discrepancyExplanation: line.discrepancy_explanation || '' })),
  };
}

export default function ShiftReportForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const initializedFor = useRef(null);
  const initializedOpeningFor = useRef(null);
  const inFlight = useRef(false);
  const [form, setForm] = useState(emptyForm);
  const [salesImage, setSalesImage] = useState(null);
  const [imageError, setImageError] = useState('');
  const [imageSaved, setImageSaved] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageRemoved, setImageRemoved] = useState(false);
  const [guideLocale, setGuideLocale] = useState('en');
  const [walkthrough, dispatchWalkthrough] = useReducer(walkthroughReducer, { open: false, step: 0 });
  const [validationFeedback, setValidationFeedback] = useState(null);
  const [duplicateReport, setDuplicateReport] = useState(null);
  const walkthroughButtonRef = useRef(null);
  const imageSelectionRef = useRef(0);
  const salesGalleryInputRef = useRef(null);
  const salesCameraInputRef = useRef(null);
  const savedImageQuerySelectionRef = useRef(0);
  const [salesImageSourceOpen, setSalesImageSourceOpen] = useState(false);
  const [reportId, setReportId] = useState(id || null);
  const [version, setVersion] = useState(1);
  const [isDirty, setIsDirty] = useState(!id);
  const reportQuery = useQuery({ queryKey: ['shift-report', id], queryFn: () => api.shiftReports.get(id), enabled: Boolean(id), retry: false });
  const productsQuery = useQuery({ queryKey: ['shift-report-products', user?.id || user?.sub], queryFn: () => api.entities.Product.filter({ status: 'active' }), enabled: Boolean(user) });
  const operationalBranchId = user?.operational_branch_id || '';
  const openingStockQuery = useQuery({ queryKey: ['shift-opening-stock', user?.id || user?.sub, form.businessDate, form.shiftType], queryFn: () => api.shiftReports.openingStock({ businessDate: form.businessDate, shiftType: form.shiftType }), enabled: Boolean(user && !id && form.businessDate && form.shiftType), retry: false });
  const savedImageQuery = useQuery({ queryKey: ['shift-report-image', id], queryFn: () => { savedImageQuerySelectionRef.current = imageSelectionRef.current; return api.shiftReports.getImage(id); }, enabled: Boolean(id && reportQuery.data?.sales_image), retry: false });
  const aiStatusQuery = useQuery({ queryKey: ['ai-status'], queryFn: () => api.ai.status(), retry: false, staleTime: 60_000 });
  const [savedImageUrl, setSavedImageUrl] = useState('');
  const [salesExtraction, setSalesExtraction] = useState(null);
  const [extractingSales, setExtractingSales] = useState(false);
  const [extractionError, setExtractionError] = useState('');
  const availableProducts = (productsQuery.data || []).filter(product => !['admin','owner'].includes(user?.role) || Boolean(operationalBranchId && (!product.branch_id || product.branch_id === operationalBranchId)));
  const extractionValidation = salesExtraction ? validateSalesExtraction(salesExtraction, availableProducts) : null;
  const guideSteps = SHIFT_REPORT_GUIDE[guideLocale] || SHIFT_REPORT_GUIDE.en;
  const activeGuideTarget = walkthrough.open ? guideSteps[walkthrough.step]?.target : null;
  const guideClass = target => activeGuideTarget === target ? 'scroll-mt-6 ring-2 ring-primary ring-offset-2' : '';
  const fieldErrors = validationFeedback?.fieldErrors || {};
  const fieldError = fieldId => fieldErrors[fieldId] || '';
  const fieldAttrs = fieldId => ({ id: fieldId, 'aria-invalid': Boolean(fieldError(fieldId)), 'aria-describedby': fieldError(fieldId) ? `${fieldId}-error` : undefined, className: `mt-1 ${fieldError(fieldId) ? 'border-destructive ring-1 ring-destructive' : ''}` });

  useEffect(() => {
    if (reportQuery.data && initializedFor.current !== id) {
      initializedFor.current = id;
      setReportId(reportQuery.data.id);
      setVersion(reportQuery.data.version);
      setForm(reportToForm(reportQuery.data));
      setIsDirty(false);
    }
  }, [id, reportQuery.data]);
  useEffect(() => {
    const openingKey = `${form.businessDate}:${form.shiftType}`;
    if (id || !openingStockQuery.data || initializedOpeningFor.current === openingKey) return;
    initializedOpeningFor.current = openingKey;
    setForm(current => current.productSales.length ? current : ({ ...current, productSales: openingStockQuery.data.products.map(item => ({ productId: item.product_id || item.productId, kg: item.kg || '', beginningQty: String(item.ending_balance ?? item.beginning_qty ?? item.beginningQty ?? ''), producedQty: '0', pullOutQty: '0', deliveryOutQty: '0', returnsInQty: '0', endingBalance: '', quantitySold: '', unitPrice: String(item.unit_price ?? item.unitPrice ?? '0.00'), inventoryCounted: true, openingStockSource: 'previous_shift', openingStockExplanation: '', discrepancyExplanation: '' })) }));
  }, [id, form.businessDate, form.shiftType, openingStockQuery.data]);
  useEffect(() => {
    if (!isDirty) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);
  useEffect(() => () => { if (salesImage?.previewUrl) URL.revokeObjectURL(salesImage.previewUrl); }, [salesImage?.previewUrl]);
  useEffect(() => {
    if (!savedImageQuery.data) return undefined;
    const url = URL.createObjectURL(savedImageQuery.data);
    setSavedImageUrl(url);
    if (savedImageQuery.data.size <= SALES_IMAGE_MAX_SIZE && savedImageQuerySelectionRef.current === imageSelectionRef.current) {
      setImageError(current => isSalesImageSizeError(current) ? '' : current);
      setExtractionError(current => isSalesImageSizeError(current) ? '' : current);
    }
    return () => URL.revokeObjectURL(url);
  }, [savedImageQuery.data]);

  const grossCents = useMemo(() => ['cashSales','gcashSales','mayaSales','cardSales','bankTransferSales','otherNonCashSales'].reduce((sum, key) => sum + cents(form[key]), 0n), [form]);
  const rowCalculation = row => {
    const fields = ['beginningQty','producedQty','returnsInQty','pullOutQty','deliveryOutQty','endingBalance'];
    if (!fields.every(key => /^\d+$/.test(String(row[key] ?? '')))) return { available: null, quantitySold: null, lineTotal: null };
    const available = Number(row.beginningQty) + Number(row.producedQty) + Number(row.returnsInQty) - Number(row.pullOutQty) - Number(row.deliveryOutQty);
    const quantitySold = available - Number(row.endingBalance);
    return { available, quantitySold, lineTotal: cents(row.unitPrice) * BigInt(quantitySold) };
  };
  const productSalesCents = form.productSales.reduce((sum, row) => sum + (rowCalculation(row).lineTotal ?? 0n), 0n);
  const totalItemsSold = form.productSales.reduce((sum, row) => sum + (rowCalculation(row).quantitySold ?? 0), 0);
  const salesReconciliation = grossCents - productSalesCents;
  const invalidProductRows = form.productSales.some(row => {
    const calc = rowCalculation(row);
    return !row.productId || calc.quantitySold == null || !/^\d{1,10}(?:\.\d{1,2})?$/.test(row.unitPrice)
      || (row.kg !== '' && !/^\d{1,7}(?:\.\d{1,3})?$/.test(row.kg))
      || (row.openingStockSource === 'manual' && row.openingStockExplanation.trim().length < 3)
      || (calc.quantitySold < 0 && row.discrepancyExplanation.trim().length < 3);
  });
  const refundCents = cents(form.refunds); const discountCents = cents(form.discounts);
  const adjustmentCents = form.salesAdjustments.reduce((sum, row) => sum + (row.direction === 'addition' ? cents(row.amount) : -cents(row.amount)), 0n);
  const salesTotal = grossCents - refundCents - discountCents + adjustmentCents;
  const totalExpenses = form.expenses.reduce((sum, row) => sum + cents(row.amount), 0n);
  const drawerExpenses = form.expenses.reduce((sum, row) => sum + (row.paymentSource === 'shift_cash_drawer' ? cents(row.amount) : 0n), 0n);
  const cashIn = form.cashMovements.reduce((sum, row) => sum + (['other_inflow','transfer_in'].includes(row.movementType) ? cents(row.amount) : 0n), 0n);
  const cashOut = form.cashMovements.reduce((sum, row) => sum + (['withdrawal_before_count','deposit_before_count','transfer_out'].includes(row.movementType) ? cents(row.amount) : 0n), 0n);
  const expectedCash = cents(form.openingCash) + cents(form.cashSales) + cashIn - cents(form.cashRefundsPaid) - drawerExpenses - cashOut;
  const variance = form.countedClosingCash === '' ? null : cents(form.countedClosingCash) - expectedCash;
  const userId = user?.id || user?.sub;
  const importedDraftManager = Boolean(reportQuery.data?.import_job_id && ['admin','owner'].includes(user?.role));
  const editable = !id || (['admin','owner','manager','cashier','production_staff'].includes(user?.role) && (reportQuery.data?.reporter_id === userId || importedDraftManager) && reportQuery.data?.branch_id === operationalBranchId && ['draft','correction_requested'].includes(reportQuery.data?.status));
  const clearFieldError = fieldId => setValidationFeedback(current => {
    if (!current?.fieldErrors?.[fieldId]) return current;
    const fieldErrors = { ...current.fieldErrors };
    delete fieldErrors[fieldId];
    return { ...current, fieldErrors };
  });
  const set = (key, value) => { setForm(current => ({ ...current, [key]: value })); setIsDirty(true); clearFieldError(key); };
  const mutateRow = (key, index, field, value) => {
    setForm(current => ({ ...current, [key]: current[key].map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row) }));
    setIsDirty(true);
    const errorField = key === 'productSales' ? `product-${index}-${field}` : key === 'expenses' ? `expense-${index}-${field}` : key === 'cashMovements' ? `movement-${index}-${field}` : `adjustment-${index}-${field}`;
    clearFieldError(errorField);
  };
  const addExpense = () => setForm(current => ({ ...current, expenses: [...current.expenses, { category: 'supplies', description: '', amount: '0.00', paymentMethod: 'cash', paymentSource: 'shift_cash_drawer', notes: '' }] }));
  const addMovement = () => setForm(current => ({ ...current, cashMovements: [...current.cashMovements, { movementType: 'other_inflow', amount: '0.00', description: '' }] }));
  const addAdjustment = () => setForm(current => ({ ...current, salesAdjustments: [...current.salesAdjustments, { direction: 'addition', amount: '0.00', description: '' }] }));
  const addProductSale = () => { setForm(current => ({ ...current, productSales: [...current.productSales, { productId: '', kg: '', beginningQty: '', producedQty: '0', pullOutQty: '0', deliveryOutQty: '0', returnsInQty: '0', endingBalance: '', quantitySold: '', unitPrice: '0.00', inventoryCounted: true, openingStockSource: 'manual', openingStockExplanation: '', discrepancyExplanation: '' }] })); setIsDirty(true); };
  const revealField = fieldId => {
    if (!fieldId) return;
    requestAnimationFrame(() => {
      const field = document.getElementById(fieldId);
      field?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      field?.focus?.({ preventScroll: true });
    });
  };
  const closeWalkthrough = useCallback(() => {
    dispatchWalkthrough({ type: 'skip' });
    setTimeout(() => walkthroughButtonRef.current?.focus(), 0);
  }, []);
  const finishWalkthrough = useCallback(() => {
    dispatchWalkthrough({ type: 'finish' });
    setTimeout(() => walkthroughButtonRef.current?.focus(), 0);
  }, []);
  const showApiValidation = async error => {
    const mapped = mapShiftReportApiError(error);
    let fieldIds = mapped.fieldIds || [];
    if (!fieldIds.length && mapped.code === 'PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED') {
      const index = form.productSales.findIndex(row => rowCalculation(row).quantitySold < 0);
      if (index >= 0) fieldIds = [`product-${index}-discrepancyExplanation`];
    }
    if (!fieldIds.length && mapped.code === 'OPENING_STOCK_EXPLANATION_REQUIRED') {
      const index = form.productSales.findIndex(row => row.openingStockSource === 'manual');
      if (index >= 0) fieldIds = [`product-${index}-openingStockExplanation`];
    }
    if (!fieldIds.length && mapped.code === 'OPENING_STOCK_CARRYOVER_MISMATCH') {
      const index = form.productSales.findIndex(row => row.openingStockSource === 'previous_shift');
      if (index >= 0) fieldIds = [`product-${index}-beginningQty`];
    }
    if (!fieldIds.length && mapped.code === 'PRODUCT_UNAVAILABLE') fieldIds = ['product-0-product'];
    if (!fieldIds.length && mapped.code === 'INVALID_PRODUCT_QUANTITY') fieldIds = ['product-0-beginningQty'];
    if (!fieldIds.length && mapped.code === 'INVALID_PRODUCT_KG') fieldIds = ['product-0-kg'];
    if (!fieldIds.length && mapped.code === 'INVALID_PRODUCT_TOTAL') fieldIds = ['product-0-unitPrice'];
    if (!fieldIds.length && mapped.code === 'INVALID_AMOUNT') fieldIds = ['cashSales'];
    const nextFieldErrors = Object.fromEntries(fieldIds.map(fieldId => [fieldId, mapped.message]));
    setValidationFeedback({ ...mapped, fieldErrors: nextFieldErrors });
    if (mapped.action === 'find-existing') {
      setDuplicateReport(null);
      try {
        const reports = await api.shiftReports.list({ businessDate: form.businessDate, shiftType: form.shiftType });
        const existing = reports.find(report => report.shift_type === form.shiftType && report.branch_id === operationalBranchId);
        setDuplicateReport(existing || null);
      } catch { setDuplicateReport(null); }
    }
    revealField(fieldIds[0]);
    toast({ title: mapped.title, description: mapped.message, variant: 'destructive' });
  };
  const doAction = (mutation, action) => {
    if (inFlight.current || saving) return;
    const issues = getShiftReportValidationIssues(form, action);
    if (issues.length) {
      const nextFieldErrors = {};
      for (const issue of issues) for (const fieldId of issue.fieldIds) nextFieldErrors[fieldId] ||= issue.message;
      setValidationFeedback({ title: 'Review these fields before you continue', message: issues[0].message, issues, fieldErrors: nextFieldErrors });
      setDuplicateReport(null);
      revealField(issues[0].fieldIds[0]);
      return;
    }
    setValidationFeedback(null);
    setDuplicateReport(null);
    inFlight.current = true;
    mutation.mutate(undefined, { onSettled: () => { inFlight.current = false; } });
  };
  const openSalesImageControl = () => {
    if (window.matchMedia('(max-width: 639px)').matches) {
      setSalesImageSourceOpen(true);
      return;
    }
    salesCameraInputRef.current?.click();
  };
  const selectSalesImageSource = inputRef => {
    setSalesImageSourceOpen(false);
    inputRef.current?.click();
  };
  const selectSalesImage = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const selectionId = ++imageSelectionRef.current;
    setImageError('');
    setImageRemoved(false);
    setSalesExtraction(null);
    setExtractionError('');
    setImageProcessing(false);
    setExtractingSales(false);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setImageError('Choose a JPG, PNG, or WebP image.'); return; }
    if (file.size > SALES_IMAGE_MAX_SIZE) { setImageError(`Image must be 10 MB or smaller. Selected image: ${formatImageSize(file.size)}.`); return; }
    setImageSaved(false);
    setImageProcessing(file.size >= SALES_IMAGE_TARGET_SIZE);
    setSalesImage({ file, name: file.name, previewUrl: URL.createObjectURL(file), originalSize: file.size, selectionId, compressed: false, compressionFailed: false });
    if (file.size < SALES_IMAGE_TARGET_SIZE) return;

    try {
      const compressedFile = await compressSalesImage(file);
      if (selectionId !== imageSelectionRef.current) return;
      if (!compressedFile) {
        setSalesImage(current => current?.selectionId === selectionId ? { ...current, compressionFailed: true } : current);
        return;
      }

      const compressedPreviewUrl = URL.createObjectURL(compressedFile);
      if (compressedFile.size > SALES_IMAGE_MAX_SIZE) {
        setSalesImage(current => current?.selectionId === selectionId ? { ...current, file: null, previewUrl: compressedPreviewUrl, compressed: true, compressedSize: compressedFile.size } : current);
        setImageError('The compressed image is still over 10 MB. Choose a smaller image.');
        return;
      }

      setSalesImage(current => current?.selectionId === selectionId ? { ...current, file: compressedFile, previewUrl: compressedPreviewUrl, compressed: true, compressedSize: compressedFile.size } : current);
    } catch {
      if (selectionId === imageSelectionRef.current) {
        setSalesImage(current => current?.selectionId === selectionId ? { ...current, compressionFailed: true } : current);
      }
    } finally {
      if (selectionId === imageSelectionRef.current) setImageProcessing(false);
    }
  };
  const selectProduct = (index, productId) => {
    const product = productsQuery.data?.find(item => item.id === productId);
    const carried = openingStockQuery.data?.products?.find(item => (item.product_id || item.productId) === productId);
    setForm(current => ({ ...current, productSales: current.productSales.map((row, rowIndex) => rowIndex === index ? { ...row, productId, beginningQty: carried ? String(carried.ending_balance ?? carried.beginning_qty ?? carried.beginningQty) : row.beginningQty, openingStockSource: carried ? 'previous_shift' : 'manual', openingStockExplanation: carried ? '' : row.openingStockExplanation, unitPrice: product ? Number(product.selling_price).toFixed(2) : '0.00' } : row) }));
    setIsDirty(true);
    clearFieldError(`product-${index}-product`);
  };
  const ensureReport = async () => {
    if (reportId) return reportId;
    const created = await api.shiftReports.create({ businessDate: form.businessDate, shiftType: form.shiftType, idempotencyKey: crypto.randomUUID() });
    const nextId = created.report.id;
    setReportId(nextId); setVersion(created.report.version);
    await queryClient.invalidateQueries({ queryKey: ['shift-reports'] });
    return nextId;
  };
  const uploadSalesImage = async () => {
    if (!salesImage?.file || imageProcessing) return;
    if (salesImage.file.size > SALES_IMAGE_MAX_SIZE) { setImageError('Image must be 10 MB or smaller.'); return; }
    const selectionId = salesImage.selectionId;
    setImageUploading(true);
    setImageError('');
    try {
      const currentId = await ensureReport();
      await api.shiftReports.uploadImage(currentId, salesImage.file);
      if (selectionId !== imageSelectionRef.current) return;
      setImageSaved(true);
      await queryClient.invalidateQueries({ queryKey: ['shift-report', currentId] });
      await queryClient.invalidateQueries({ queryKey: ['shift-report-image', currentId] });
      toast({ title: 'Sales image attached to shift report' });
    } catch (error) { if (selectionId === imageSelectionRef.current) { const message = error.message || 'Could not attach this image to the report.'; setImageError(message); toast({ title: 'Could not attach sales image', description: message, variant: 'destructive' }); } }
    finally { setImageUploading(false); }
  };
  const removeSalesImage = async () => {
    imageSelectionRef.current += 1;
    setImageProcessing(false);
    setExtractingSales(false);
    if ((imageSaved || reportQuery.data?.sales_image) && reportId) {
      try { await api.shiftReports.deleteImage(reportId); setImageSaved(false); await queryClient.invalidateQueries({ queryKey: ['shift-report', reportId] }); await queryClient.invalidateQueries({ queryKey: ['shift-report-image', reportId] }); }
      catch (error) { setImageError(error.message || 'Could not remove the attached image.'); return; }
    }
    setSalesImage(null);
    setImageError('');
    setExtractionError('');
    setImageRemoved(true);
    setSalesExtraction(null);
  };
  const extractSalesImage = async () => {
    if (!reportId || !imageSaved || !aiStatusQuery.data?.vision_ready) return;
    const selectionId = imageSelectionRef.current;
    setExtractingSales(true);
    setExtractionError('');
    setSalesExtraction(null);
    try {
      const extraction = await api.shiftReports.extractSalesImage(reportId);
      if (selectionId === imageSelectionRef.current) setSalesExtraction(extraction);
    } catch (error) {
      if (selectionId === imageSelectionRef.current) setExtractionError(error.message || 'Sales image extraction is unavailable.');
    } finally { if (selectionId === imageSelectionRef.current) setExtractingSales(false); }
  };
  const updateExtractionProduct = (index, key, value) => setSalesExtraction(current => current ? ({ ...current, products: current.products.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line) }) : current);
  const applySalesExtraction = () => {
    if (!salesExtraction?.products?.length) return;
    const result = applyReviewedSalesExtraction(form.productSales, salesExtraction, availableProducts);
    if (!result.applied) {
      const firstIssue = result.errors.find(row => row.length)?.[0];
      setExtractionError(firstIssue || 'Review the extracted rows before applying them.');
      return;
    }
    setForm(current => ({ ...current, productSales: result.rows }));
    setIsDirty(true);
    setValidationFeedback(null);
    setExtractionError('');
    toast({ title: 'Reviewed extraction applied', description: result.preservedCount ? `${result.preservedCount} existing staff-entered values were preserved. Check all quantities and prices before saving or submitting.` : 'Values were added to the form. Check all quantities and prices before saving or submitting.' });
  };
  const payload = () => ({
    version, cashSales: form.cashSales || '0.00', gcashSales: form.gcashSales || '0.00', mayaSales: form.mayaSales || '0.00',
    cardSales: form.cardSales || '0.00', bankTransferSales: form.bankTransferSales || '0.00', otherNonCashSales: form.otherNonCashSales || '0.00',
    refunds: form.refunds || '0.00', discounts: form.discounts || '0.00', cashRefundsPaid: form.cashRefundsPaid || '0.00',
    openingCash: form.openingCash || '0.00', countedClosingCash: form.countedClosingCash === '' ? null : form.countedClosingCash,
    cashierExplanation: form.cashierExplanation, notes: form.notes,
    shiftStartedAt: dateAtManila(form.businessDate, form.shiftStartTime),
    shiftEndedAt: dateAtManila(form.businessDate, form.shiftEndTime, form.shiftType === 'night' && form.shiftStartTime && form.shiftEndTime < form.shiftStartTime),
     productSales: form.productSales.map(row => ({ productId: row.productId, kg: row.kg === '' ? null : row.kg, beginningQty: Number(row.beginningQty), producedQty: Number(row.producedQty), pullOutQty: Number(row.pullOutQty), deliveryOutQty: Number(row.deliveryOutQty), returnsInQty: Number(row.returnsInQty), endingBalance: Number(row.endingBalance), quantitySold: rowCalculation(row).quantitySold, unitPrice: row.unitPrice, inventoryCounted: true, openingStockSource: row.openingStockSource, openingStockExplanation: row.openingStockExplanation, discrepancyExplanation: row.discrepancyExplanation })),
     expenses: form.expenses, cashMovements: form.cashMovements, salesAdjustments: form.salesAdjustments,
  });
  const saveMutation = useMutation({ mutationFn: async () => {
    const currentId = await ensureReport();
    return api.shiftReports.saveDraft(currentId, payload());
  }, onSuccess: async saved => {
    setReportId(saved.id); setVersion(saved.version); setIsDirty(false);
    queryClient.setQueryData(['shift-report', saved.id], saved);
    await queryClient.invalidateQueries({ queryKey: ['shift-reports'] });
    await queryClient.invalidateQueries({ queryKey: ['global-dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] });
    toast({ title: 'Shift report draft saved' });
  }, onError: showApiValidation });
  const submitMutation = useMutation({ mutationFn: async () => {
    const currentId = await ensureReport();
    const saved = await api.shiftReports.saveDraft(currentId, payload());
    setVersion(saved.version);
    return api.shiftReports.submit(currentId);
  }, onSuccess: async submitted => {
    setIsDirty(false);
    await queryClient.invalidateQueries({ queryKey: ['shift-reports'] });
    await queryClient.invalidateQueries({ queryKey: ['shift-report-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['global-dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['branch-dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['global-branch-dashboard'] });
    toast({ title: 'Shift report submitted', description: `Revision ${submitted.revision} is waiting for owner review.` });
    navigate(`/shift-reports/${submitted.id}`);
  }, onError: showApiValidation });
  const saving = saveMutation.isPending || submitMutation.isPending;
  const cancel = () => { if (isDirty && !window.confirm('Discard unsaved changes to this shift report?')) return; navigate('/shift-reports'); };

  if (id && reportQuery.isLoading) return <main className="p-6 text-sm text-muted-foreground">Loading shift report…</main>;
  if (id && (reportQuery.isError || !reportQuery.data)) return <main className="p-6"><Card><CardContent className="p-5 text-sm text-destructive">Could not load this shift report. {reportQuery.error?.message}<Button asChild className="ml-3" size="sm" variant="outline"><Link to="/shift-reports/mine">Return to my reports</Link></Button></CardContent></Card></main>;
  if (!id && !operationalBranchId) return <main className="p-6"><Card><CardContent role="alert" className="p-5 text-sm text-destructive">This account has no valid operational bakery assignment. Ask an administrator to configure the account before creating a shift report.</CardContent></Card></main>;
  if (!id && openingStockQuery.isError) return <main className="p-6"><Card><CardContent className="p-5 text-sm text-destructive">Could not check previous shift stock. {openingStockQuery.error?.message}<Button className="ml-3" size="sm" variant="outline" onClick={() => openingStockQuery.refetch()}>Retry</Button></CardContent></Card></main>;
  if (!editable) return <main className="p-6"><Card><CardContent className="p-5 text-sm">This report is {reportQuery.data?.status?.replaceAll('_',' ')} and cannot be edited. <Button asChild className="ml-2" size="sm" variant="outline"><Link to={`/shift-reports/${id}`}>View report</Link></Button></CardContent></Card></main>;

  const varianceLabel = variance == null ? 'Enter counted closing cash' : variance < 0n ? 'Cash shortage — requires explanation' : variance > 0n ? 'Cash overage — requires explanation' : 'Balanced';
  return <main className="shift-report-form mx-auto max-w-5xl space-y-5 p-5 md:p-6">
    <DashboardPageHeader title={id ? 'Edit Shift Report' : 'New Shift Report'} subtitle={`${user?.operational_branch_name || 'Assigned bakery'} · ${user?.full_name || user?.username}`} action={<div className="flex gap-2"><Button ref={walkthroughButtonRef} type="button" variant="outline" size="sm" onClick={() => dispatchWalkthrough({ type: 'open' })}>How to Fill This Report</Button><Button variant="outline" size="sm" onClick={cancel}><ArrowLeft className="mr-2 h-4 w-4" />My reports</Button></div>} />
    {validationFeedback && <section role="alert" aria-live="assertive" className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm">
      <h2 className="font-semibold text-destructive">{validationFeedback.title}</h2><p className="mt-1">{validationFeedback.message}</p>
      {validationFeedback.issues?.length > 1 && <ul className="mt-2 list-inside list-disc space-y-1">{validationFeedback.issues.map((issue, index) => <li key={`${issue.code}-${index}`}><button type="button" className="text-left underline underline-offset-2" onClick={() => revealField(issue.fieldIds[0])}>{issue.message}</button></li>)}</ul>}
      {duplicateReport && <p className="mt-3"><Link className="font-medium underline underline-offset-2" to={`/shift-reports/${duplicateReport.id}`}>Open the existing {duplicateReport.shift_type} report</Link></p>}
    </section>}
    {reportQuery.data?.status === 'correction_requested' && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><b>Correction requested.</b> Review the owner’s note in report history, update the draft, and resubmit it.</div>}
    <Card id="shift-info" className={guideClass('shift-info')}><CardHeader><CardTitle className="text-base">Shift information</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div><Label htmlFor="businessDate">Business date</Label><Input {...fieldAttrs('businessDate')} type="date" value={form.businessDate} disabled={Boolean(id)} onChange={event => set('businessDate', event.target.value)} /></div>
      <div><Label>Shift</Label><select disabled={Boolean(id)} value={form.shiftType} onChange={event => set('shiftType', event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="morning">Morning Shift</option><option value="night">Night Shift</option></select></div>
      <div><Label>Shift start (Manila time)</Label><Input type="time" value={form.shiftStartTime} onChange={event => set('shiftStartTime', event.target.value)} className="mt-1" /></div>
      <div><Label>Shift end (Manila time)</Label><Input type="time" value={form.shiftEndTime} onChange={event => set('shiftEndTime', event.target.value)} className="mt-1" /></div>
      <div><Label>Staff member</Label><p className="mt-2 text-sm">{user?.full_name || user?.username || 'Authenticated staff'}</p></div><div><Label>Report status</Label><p className="mt-2"><Badge variant="outline" className="capitalize">{reportQuery.data?.status?.replaceAll('_',' ') || 'Draft'}</Badge></p></div>
      <p className="sm:col-span-2 lg:col-span-4 text-xs text-muted-foreground">One report is allowed per bakery, business date, and shift. Night shifts that cross midnight remain assigned to the date they started.</p>
    </CardContent></Card>

    <Card id="sales-images" className={guideClass('sales-images')}><CardHeader><CardTitle className="text-base">Sales Record</CardTitle><p className="text-xs text-muted-foreground">Upload a sales sheet for reference, or record products manually below.</p></CardHeader><CardContent className="space-y-4">
      <div className="rounded-lg border border-dashed p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Attach sales image or receipt</h3><p className="mt-1 text-xs text-muted-foreground">JPG, PNG, or WebP · up to 10 MB · select a saved image or use your phone camera</p></div>
          <button type="button" className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium hover:bg-muted" onClick={openSalesImageControl}><ImagePlus className="h-4 w-4" />Choose or capture</button>
          <input ref={salesGalleryInputRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="sr-only" aria-label="Choose sales image from gallery" onChange={selectSalesImage} />
          <input ref={salesCameraInputRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Take a sales image photo" onChange={selectSalesImage} />
          <Dialog open={salesImageSourceOpen} onOpenChange={setSalesImageSourceOpen}>
            <DialogContent className="sales-image-source-dialog max-w-sm">
              <DialogHeader>
                <DialogTitle>Choose image source</DialogTitle>
                <DialogDescription>Select a saved image or take a photo.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2 max-[639px]:gap-3">
                <Button type="button" variant="outline" className="w-full justify-start" onClick={() => selectSalesImageSource(salesGalleryInputRef)}><ImagePlus className="h-4 w-4" />Choose from gallery</Button>
                <Button type="button" variant="outline" className="w-full justify-start" onClick={() => selectSalesImageSource(salesCameraInputRef)}><Camera className="h-4 w-4" />Take a photo</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
        {imageError && <p role="alert" className="mt-3 text-sm text-destructive">{imageError}</p>}
        {salesImage && <div className="mt-4 flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-start">
          <img src={salesImage.previewUrl} alt={`Preview of ${salesImage.name}`} className="max-h-64 w-full rounded object-contain sm:w-64" />
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm">{salesImage.name}</p>
              <p role="status" className="mt-1 text-xs text-muted-foreground">
                {imageProcessing ? 'Compressing image in your browser…' : getAttachmentStatus({ uploading: imageUploading, saved: imageSaved, selected: Boolean(salesImage), removed: imageRemoved, error: imageError }) === 'uploading' ? 'Uploading and attaching image…' : imageSaved ? 'Image saved with this shift report.' : imageError ? salesImage.file ? 'Image was not attached. You can retry or remove it.' : 'Image cannot be attached. Remove it or choose a smaller image.' : 'Image selected. Save it to attach it to this report.'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Selected image size: {formatImageSize(salesImage.originalSize)}</p>
              {salesImage.compressed && <p role="status" className="mt-1 text-xs text-muted-foreground">Before: {formatImageSize(salesImage.originalSize)} · After: {formatImageSize(salesImage.compressedSize)}</p>}
              {salesImage.compressionFailed && <p role="status" className="mt-1 text-xs text-muted-foreground">Compression was unavailable. Before: {formatImageSize(salesImage.originalSize)} · Uploading the original: {formatImageSize(salesImage.file.size)}.</p>}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" disabled={imageSaved || imageUploading || imageProcessing || !salesImage.file} onClick={uploadSalesImage}>{imageProcessing ? 'Compressing…' : imageUploading ? 'Uploading…' : imageSaved ? 'Attached' : 'Save image'}</Button>
              <Button type="button" variant="outline" size="sm" disabled={imageUploading} onClick={removeSalesImage}><X className="mr-1.5 h-4 w-4" />Remove</Button>
            </div>
          </div>
        </div>}
        {!salesImage && imageRemoved && <p role="status" className="mt-3 text-xs text-muted-foreground">Sales image removed from this report.</p>}
        {!salesImage && reportQuery.data?.sales_image && <div className="mt-4 flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-start">{savedImageUrl && <img src={savedImageUrl} alt={`Attached ${reportQuery.data.sales_image.file_name}`} className="max-h-64 w-full rounded object-contain sm:w-64" />}<div className="flex flex-1 items-center justify-between gap-2"><div><p className="text-sm font-medium">{reportQuery.data.sales_image.file_name}</p><p className="text-xs text-muted-foreground">Attached to this bakery’s shift report</p></div><Button type="button" size="sm" variant="outline" onClick={removeSalesImage}>Remove attachment</Button></div></div>}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"><Button type="button" variant="outline" disabled={!imageSaved || !aiStatusQuery.data?.vision_ready || extractingSales} onClick={extractSalesImage}><ImagePlus className="mr-2 h-4 w-4" />{extractingSales ? 'Extracting…' : aiStatusQuery.data?.vision_ready ? 'Extract Sales with AI' : 'AI extraction unavailable'}</Button><p role="status" className="text-xs text-muted-foreground">{aiStatusQuery.data?.extraction_message || 'Checking Groq availability…'} AI values require review before application. Manual entry remains available.</p></div>
        <p className="text-xs text-muted-foreground">If you request extraction, this image will be sent to Groq for processing. Upload only images you are permitted to share with that provider. Manual reporting remains available if AI is unavailable.</p>
        {extractionError && <p role="alert" className="text-sm text-destructive">{extractionError}</p>}
      </div>
    </CardContent></Card>
    {salesExtraction && <Card aria-label="AI extraction review"><CardHeader><CardTitle className="text-base">Review extracted sales information</CardTitle><p className="text-xs text-muted-foreground">The image is treated as untrusted input. Verify every value; nothing is saved or submitted until you review and continue through the normal form workflow. Applying fills blank fields only and preserves existing staff-entered values.</p></CardHeader><CardContent className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)]">
      <div className="space-y-3"><div className="rounded-md border bg-muted/20 p-3"><p className="text-sm font-medium">Source image</p>{salesImage?.previewUrl || savedImageUrl ? <img src={salesImage?.previewUrl || savedImageUrl} alt="Sales sheet used for extraction" className="mt-2 max-h-[30rem] w-full rounded object-contain" /> : <p className="mt-2 text-sm text-muted-foreground">The attached image preview is unavailable.</p>}</div><div className="space-y-1 text-xs"><p>Detected date: <b>{salesExtraction.report_date || 'Unreadable or not shown'}</b></p><p>Detected shift: <b>{salesExtraction.shift || 'Unreadable or not shown'}</b></p><p>Total shown: <b>{salesExtraction.total_sales == null ? 'Unreadable or not shown' : pesos(cents(salesExtraction.total_sales))}</b></p>{salesExtraction.report_date && salesExtraction.report_date !== form.businessDate && <p className="text-amber-800">Detected date differs from this report date; the report header was not changed.</p>}{salesExtraction.shift && salesExtraction.shift.toLowerCase() !== form.shiftType && <p className="text-amber-800">Detected shift differs from this report; the report header was not changed.</p>}</div>{salesExtraction.warnings?.length > 0 && <ul className="list-inside list-disc space-y-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">{salesExtraction.warnings.map((warning,index) => <li key={index}>{warning}</li>)}</ul>}{salesExtraction.handwritten_notes?.length > 0 && <div className="rounded-md border p-3 text-xs"><p className="font-medium">Recognized notes (not applied)</p><ul className="mt-1 list-inside list-disc">{salesExtraction.handwritten_notes.map((note,index) => <li key={index}>{note}</li>)}</ul></div>}</div>
      <div className="space-y-3">{salesExtraction.products.length ? salesExtraction.products.map((line,index) => { const selectedId = line.selectedProductId || line.match?.matched_product_id || ''; const hasMissingValues = ['beginning_qty','produced_qty','pull_out_qty','delivery_out_qty','returns_in_qty','ending_balance','unit_price'].some(field => line[field] == null); const rowErrors = extractionValidation?.errors[index] || []; return <details key={index} open={index === 0} className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-semibold">{line.product_name || `Extracted item ${index + 1}`} <Badge className="ml-2" variant="outline">{line.match?.status || 'needs_review'}</Badge></summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs sm:col-span-2">Catalog product<select aria-invalid={!selectedId || rowErrors.some(error => error.includes('selected more than once'))} value={selectedId} onChange={event => updateExtractionProduct(index,'selectedProductId',event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"><option value="">Choose a product</option>{availableProducts.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>{[['beginning_qty','Beginning'],['produced_qty','Produced'],['pull_out_qty','Pull-outs'],['delivery_out_qty','Delivery out'],['returns_in_qty','Returns in'],['ending_balance','Ending balance'],['unit_price','Unit price']].map(([field,label]) => <label key={field} className="text-xs">{label}{line[field] == null && <span className="ml-1 text-amber-700">· unreadable</span>}<Input aria-invalid={rowErrors.some(error => error.toLowerCase().includes(field.replaceAll('_',' ')))} type="number" min="0" step={field === 'unit_price' ? '0.01' : '1'} value={line[field] ?? ''} onChange={event => updateExtractionProduct(index,field,event.target.value === '' ? null : Number(event.target.value))} className="mt-1" /></label>)}<p className="text-xs text-muted-foreground sm:col-span-2">Confidence: {line.confidence == null ? 'not provided' : `${Math.round(line.confidence * 100)}%`}{hasMissingValues ? ' · One or more fields need manual review.' : ' · Review values before applying.'}</p>{rowErrors.length > 0 && <ul role="alert" className="list-inside list-disc text-xs text-destructive sm:col-span-2">{rowErrors.map(error => <li key={error}>{error}</li>)}</ul>}<Button type="button" variant="ghost" size="sm" className="justify-self-start sm:col-span-2" onClick={() => setSalesExtraction(current => ({ ...current, products: current.products.filter((_,rowIndex) => rowIndex !== index) }))}><Trash2 className="mr-2 h-4 w-4" />Remove extracted row</Button></div></details>}) : <p className="rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">No product rows were confidently readable. Continue with manual entry.</p>}<div className="flex flex-wrap justify-end gap-2 border-t pt-3"><Button type="button" variant="outline" onClick={() => setSalesExtraction(null)}>Cancel</Button><Button type="button" onClick={applySalesExtraction} disabled={!extractionValidation?.valid}>Apply reviewed values</Button></div></div>
    </CardContent></Card>}
    <Card id="product-breakdown" className={guideClass('product-breakdown')}><CardHeader><CardTitle className="text-base">Product and Inventory Breakdown</CardTitle><p className="text-xs text-muted-foreground">Available = beginning + produced + returns in − pull-outs − deliveries out. Quantity sold = available − ending balance. Total amount = quantity sold × unit price.</p></CardHeader><CardContent>
      {productsQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading branch products…</p> : productsQuery.isError ? <div className="text-sm text-destructive">Could not load available products. {productsQuery.error?.message}<Button size="sm" variant="outline" className="ml-2" onClick={() => productsQuery.refetch()}>Retry</Button></div> : availableProducts.length ? <>
        <div className="mb-3 flex justify-end"><Button size="sm" variant="outline" onClick={addProductSale}><Plus className="mr-1 h-4 w-4" />Add product</Button></div>
        {openingStockQuery.isLoading && !id && <p className="mb-3 text-xs text-muted-foreground">Checking the previous shift for stock carryover…</p>}
        {openingStockQuery.data?.prior_shift ? <p className="mb-3 rounded-md border bg-muted/40 p-3 text-xs">Opening stock carried from {openingStockQuery.data.prior_shift.shift_type} report on {openingStockQuery.data.prior_shift.business_date} ({openingStockQuery.data.prior_shift.status}).</p> : !id && openingStockQuery.data && <p className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">No prior shift report was found. Enter and explain opening stock for each product; the entry is recorded in report history.</p>}
        {form.productSales.length === 0 ? <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Add a catalog product to begin this report.</p> : <div className="overflow-x-auto rounded-lg border"><table className="min-w-[1450px] w-full text-sm"><thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{[['Product'],['KG'],['Beginning','beginning'],['Produced','produced'],['Pull-outs','pullOuts'],['Delivery out / Peddler','deliveryOut'],['Returns in','returnsIn'],['Ending balance','endingBalance'],['Unit price','unitPrice'],['Quantity sold','quantitySold'],['Total amount'],['']].map(([label, helpKey]) => <th key={label} className="px-2 py-2">{label}{helpKey && <HelpTooltip helpKey={helpKey} label={label} locale={guideLocale} />}</th>)}</tr></thead><tbody>{form.productSales.map((row, index) => {
          const calc = rowCalculation(row);
          const selectedIds = form.productSales.filter((_, rowIndex) => rowIndex !== index).map(item => item.productId);
          const quantityField = (field, label) => { const fieldId = `product-${index}-${field}`; return <><Input id={fieldId} aria-label={`${label} ${index + 1}`} aria-invalid={Boolean(fieldError(fieldId))} aria-describedby={fieldError(fieldId) ? `${fieldId}-error` : undefined} className={`min-w-20 ${fieldError(fieldId) ? 'border-destructive ring-1 ring-destructive' : ''}`} type="number" min="0" step="1" inputMode="numeric" value={row[field]} onChange={event => mutateRow('productSales', index, field, event.target.value)} />{fieldError(fieldId) && <span id={`${fieldId}-error`} className="sr-only">{fieldError(fieldId)}</span>}</>; };
          return <React.Fragment key={index}><tr className="border-t">
            <td className="min-w-48 px-2 py-2"><select id={`product-${index}-product`} aria-invalid={Boolean(fieldError(`product-${index}-product`))} aria-label={`Product ${index + 1}`} value={row.productId} onChange={event => selectProduct(index, event.target.value)} className={`h-10 w-full rounded-md border bg-background px-2 ${fieldError(`product-${index}-product`) ? 'border-destructive ring-1 ring-destructive' : ''}`}><option value="">Select product</option>{availableProducts.filter(product => !selectedIds.includes(product.id)).map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></td>
            <td className="px-2"><Input id={`product-${index}-kg`} aria-invalid={Boolean(fieldError(`product-${index}-kg`))} aria-label={`KG ${index + 1}`} type="number" min="0" step="0.001" value={row.kg} onChange={event => mutateRow('productSales', index, 'kg', event.target.value)} className={`min-w-20 ${fieldError(`product-${index}-kg`) ? 'border-destructive ring-1 ring-destructive' : ''}`} /></td>
            <td className="px-2">{quantityField('beginningQty','Beginning')}</td><td className="px-2">{quantityField('producedQty','Produced')}</td><td className="px-2">{quantityField('pullOutQty','Pull-outs')}</td><td className="px-2">{quantityField('deliveryOutQty','Delivery out')}</td><td className="px-2">{quantityField('returnsInQty','Returns in')}</td><td className="px-2">{quantityField('endingBalance','Ending balance')}</td>
            <td className="px-2"><Input id={`product-${index}-unitPrice`} aria-invalid={Boolean(fieldError(`product-${index}-unitPrice`))} aria-label={`Unit price ${index + 1}`} type="number" min="0" step="0.01" inputMode="decimal" value={row.unitPrice} onChange={event => mutateRow('productSales', index, 'unitPrice', event.target.value)} className={`min-w-24 ${fieldError(`product-${index}-unitPrice`) ? 'border-destructive ring-1 ring-destructive' : ''}`} /></td>
            <td className={`px-2 text-right tabular-nums ${calc.quantitySold < 0 ? 'font-semibold text-destructive' : ''}`}>{calc.quantitySold == null ? '—' : calc.quantitySold}</td><td className="px-2 text-right tabular-nums">{calc.lineTotal == null ? '—' : pesos(calc.lineTotal)}</td>
            <td className="px-2"><Button aria-label={`Remove ${row.productId || 'product row'}`} variant="ghost" size="icon" onClick={() => setForm(current => ({ ...current, productSales: current.productSales.filter((_, rowIndex) => rowIndex !== index) }))}><Trash2 className="h-4 w-4" /></Button></td>
          </tr>{row.openingStockSource === 'manual' && <tr className="border-t bg-muted/20"><td colSpan={12} className="px-3 py-2"><Label>Opening stock explanation <HelpTooltip helpKey="openingExplanation" label="Opening stock explanation" locale={guideLocale} /></Label><Input id={`product-${index}-openingStockExplanation`} aria-invalid={Boolean(fieldError(`product-${index}-openingStockExplanation`))} aria-label={`Opening stock explanation ${index + 1}`} value={row.openingStockExplanation} onChange={event => mutateRow('productSales', index, 'openingStockExplanation', event.target.value)} placeholder="Required when no previous shift stock is available" className={`mt-1 ${fieldError(`product-${index}-openingStockExplanation`) ? 'border-destructive ring-1 ring-destructive' : ''}`} /></td></tr>}{calc.quantitySold < 0 && <tr className="border-t bg-destructive/5"><td colSpan={12} className="px-3 py-2"><Label>Inventory discrepancy explanation <HelpTooltip helpKey="discrepancy" label="Inventory discrepancy" locale={guideLocale} /></Label><Input id={`product-${index}-discrepancyExplanation`} aria-invalid={Boolean(fieldError(`product-${index}-discrepancyExplanation`))} aria-label={`Inventory discrepancy explanation ${index + 1}`} value={row.discrepancyExplanation} onChange={event => mutateRow('productSales', index, 'discrepancyExplanation', event.target.value)} placeholder="Explain the negative calculated quantity or correct counts" className={`mt-1 ${fieldError(`product-${index}-discrepancyExplanation`) ? 'border-destructive ring-1 ring-destructive' : ''}`} /></td></tr>}</React.Fragment>;
        })}</tbody></table></div>}
        {invalidProductRows && <p role="alert" className="mb-3 text-sm text-destructive">Complete each product’s stock counts, document manual opening stock, and explain any negative calculated quantity.</p>}
        <div className="flex flex-wrap justify-end gap-x-6 gap-y-2 border-t pt-3 text-sm"><span>Total quantity sold <b className="ml-2 tabular-nums">{totalItemsSold}</b></span><span>Total Shift Sales <b className="ml-2 tabular-nums">{pesos(productSalesCents)}</b></span><span>Payment total <b className="ml-2 tabular-nums">{pesos(grossCents)}</b></span><span>Reconciliation difference <b className={`ml-2 tabular-nums ${salesReconciliation === 0n ? '' : 'text-amber-700'}`}>{pesos(salesReconciliation)}</b></span></div>
        {salesReconciliation !== 0n && <p role="status" className="mt-2 text-xs text-amber-800">Product totals differ from gross payment totals. Review the itemization or payment amounts before submitting.</p>}
      </> : <p className="text-sm text-muted-foreground">No active products are available for this branch.</p>}
    </CardContent></Card>

    <Card id="sales-payments" className={guideClass('sales-payments')}><CardHeader><CardTitle className="text-base">Sales and payments</CardTitle><p className="text-xs text-muted-foreground">Enter gross amounts before separately entered refunds and discounts. Net reported sales are calculated automatically.</p></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {moneyFields.slice(0, 8).map(([key, label]) => <div key={key}><Label htmlFor={key}>{label}{key === 'refunds' && <HelpTooltip helpKey="refunds" label={label} locale={guideLocale} />}</Label><Input id={key} aria-invalid={Boolean(fieldError(key))} aria-describedby={fieldError(key) ? `${key}-error` : undefined} type="number" min="0" step="0.01" inputMode="decimal" value={form[key]} onChange={event => set(key, event.target.value)} className={`mt-1 text-right tabular-nums ${fieldError(key) ? 'border-destructive ring-1 ring-destructive' : ''}`} />{fieldError(key) && <p id={`${key}-error`} className="mt-1 text-xs text-destructive">{fieldError(key)}</p>}</div>)}
      <div className="sm:col-span-2 lg:col-span-3"><div className="mb-2 flex items-center justify-between"><div><p className="text-sm font-medium">Declared sales adjustments</p><p className="text-xs text-muted-foreground">Describe additions or deductions separately from returns and discounts.</p></div><Button size="sm" variant="outline" onClick={addAdjustment}><Plus className="mr-1 h-4 w-4" />Add adjustment</Button></div>
        {form.salesAdjustments.map((row, index) => <div key={index} className="mb-2 grid gap-2 sm:grid-cols-[150px_1fr_140px_40px]"><select aria-label="Adjustment direction" value={row.direction} onChange={event => mutateRow('salesAdjustments', index, 'direction', event.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm"><option value="addition">Addition</option><option value="deduction">Deduction</option></select><Input id={`adjustment-${index}-description`} aria-invalid={Boolean(fieldError(`adjustment-${index}-description`))} aria-label="Adjustment description" value={row.description} onChange={event => mutateRow('salesAdjustments', index, 'description', event.target.value)} placeholder="Reason" /><Input id={`adjustment-${index}-amount`} aria-label="Adjustment amount" type="number" min="0" step="0.01" value={row.amount} onChange={event => mutateRow('salesAdjustments', index, 'amount', event.target.value)} /><Button aria-label="Remove adjustment" variant="ghost" size="icon" onClick={() => setForm(current => ({ ...current, salesAdjustments: current.salesAdjustments.filter((_, i) => i !== index) }))}><Trash2 className="h-4 w-4" /></Button></div>)}
      </div>
      <div className="sm:col-span-2 lg:col-span-3 rounded-lg bg-muted/50 p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs text-muted-foreground">Calculated net reported sales</p><p className="mt-1 text-xl font-semibold tabular-nums">{pesos(salesTotal)}</p></div><Badge variant="outline">All payment methods</Badge></div><p className="mt-2 text-xs text-muted-foreground">Gross payments − refunds − discounts + additions − deductions. Discounts entered here must not already be deducted from payment amounts.</p></div>
    </CardContent></Card>

    <Card id="expenses-cash" className={guideClass('expenses-cash')}><CardHeader><CardTitle className="text-base">Expenses</CardTitle><p className="text-xs text-muted-foreground">Only expenses paid in cash from this shift’s drawer reduce expected cash.</p></CardHeader><CardContent><div className="mb-3 flex justify-end"><Button size="sm" variant="outline" onClick={addExpense}><Plus className="mr-1 h-4 w-4" />Add expense</Button></div>
      {form.expenses.length === 0 ? <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">No expenses recorded.</p> : form.expenses.map((row, index) => <div key={index} className="mb-3 grid gap-2 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-6">
        <select aria-label="Expense category" value={row.category} onChange={event => mutateRow('expenses', index, 'category', event.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">{expenseCategories.map(category => <option key={category} value={category}>{category.replaceAll('_',' ')}</option>)}</select>
        <Input id={`expense-${index}-description`} aria-invalid={Boolean(fieldError(`expense-${index}-description`))} aria-label="Expense description" value={row.description} onChange={event => mutateRow('expenses', index, 'description', event.target.value)} placeholder="Description" />
        <Input id={`expense-${index}-amount`} aria-label="Expense amount" type="number" min="0" step="0.01" value={row.amount} onChange={event => mutateRow('expenses', index, 'amount', event.target.value)} />
        <select aria-label="Expense payment method" value={row.paymentMethod} onChange={event => { const method = event.target.value; mutateRow('expenses', index, 'paymentMethod', method); if (method !== 'cash' && row.paymentSource === 'shift_cash_drawer') mutateRow('expenses', index, 'paymentSource', method === 'gcash' || method === 'maya' ? 'gcash_wallet' : 'other'); }} className="h-9 rounded-md border bg-background px-2 text-sm">{paymentMethods.map(method => <option key={method} value={method}>{method.replaceAll('_',' ')}</option>)}</select>
        <select aria-label="Expense payment source" value={row.paymentSource} onChange={event => mutateRow('expenses', index, 'paymentSource', event.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">{paymentSources.filter(source => source !== 'shift_cash_drawer' || row.paymentMethod === 'cash').map(source => <option key={source} value={source}>{source.replaceAll('_',' ')}</option>)}</select>
        <Button aria-label="Remove expense" variant="ghost" size="icon" onClick={() => setForm(current => ({ ...current, expenses: current.expenses.filter((_, i) => i !== index) }))}><Trash2 className="h-4 w-4" /></Button>
        <Input aria-label="Expense notes" value={row.notes} onChange={event => mutateRow('expenses', index, 'notes', event.target.value)} placeholder="Optional notes" className="sm:col-span-2 lg:col-span-6" />
      </div>)}
      <div className="mt-4 flex flex-wrap justify-end gap-6 border-t pt-3 text-sm"><span>Total expenses <b className="ml-2 tabular-nums">{pesos(totalExpenses)}</b></span><span>Drawer cash expenses <b className="ml-2 tabular-nums">{pesos(drawerExpenses)}</b></span></div>
    </CardContent></Card>

    <Card><CardHeader><CardTitle className="text-base">Cash reconciliation</CardTitle><p className="text-xs text-muted-foreground">The backend recalculates expected cash and variance when you save and submit.</p></CardHeader><CardContent>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{moneyFields.slice(8).map(([key, label]) => <div key={key}><Label htmlFor={key}>{label}{key === 'countedClosingCash' && ' *'}{key === 'openingCash' && <HelpTooltip helpKey="openingCash" label={label} locale={guideLocale} />}{key === 'countedClosingCash' && <HelpTooltip helpKey="countedCash" label={label} locale={guideLocale} />}{key === 'cashRefundsPaid' && <HelpTooltip helpKey="cashRefunds" label={label} locale={guideLocale} />}</Label><Input id={key} aria-invalid={Boolean(fieldError(key))} aria-describedby={fieldError(key) ? `${key}-error` : undefined} type="number" min="0" step="0.01" inputMode="decimal" value={form[key]} onChange={event => set(key, event.target.value)} className={`mt-1 text-right tabular-nums ${fieldError(key) ? 'border-destructive ring-1 ring-destructive' : ''}`} />{fieldError(key) && <p id={`${key}-error`} className="mt-1 text-xs text-destructive">{fieldError(key)}</p>}</div>)}
        <div className="sm:col-span-2 lg:col-span-3"><div className="mb-2 flex items-center justify-between"><div><p className="text-sm font-medium">Cash inflows and removals</p><p className="text-xs text-muted-foreground">Record cash separately from expenses to avoid duplicate deductions.</p></div><Button size="sm" variant="outline" onClick={addMovement}><Plus className="mr-1 h-4 w-4" />Add movement</Button></div>
          {form.cashMovements.map((row, index) => <div key={index} className="mb-2 grid gap-2 sm:grid-cols-[190px_1fr_140px_40px]"><select aria-label="Cash movement category" value={row.movementType} onChange={event => mutateRow('cashMovements', index, 'movementType', event.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">{movementTypes.map(type => <option key={type} value={type}>{type.replaceAll('_',' ')}</option>)}</select><Input id={`movement-${index}-description`} aria-invalid={Boolean(fieldError(`movement-${index}-description`))} aria-label="Cash movement description" value={row.description} onChange={event => mutateRow('cashMovements', index, 'description', event.target.value)} placeholder="Description" /><Input id={`movement-${index}-amount`} aria-label="Cash movement amount" type="number" min="0" step="0.01" value={row.amount} onChange={event => mutateRow('cashMovements', index, 'amount', event.target.value)} /><Button aria-label="Remove cash movement" variant="ghost" size="icon" onClick={() => setForm(current => ({ ...current, cashMovements: current.cashMovements.filter((_, i) => i !== index) }))}><Trash2 className="h-4 w-4" /></Button></div>)}
        </div>
        <div className="sm:col-span-2 lg:col-span-3"><Label htmlFor="cashierExplanation">Cashier explanation <HelpTooltip helpKey="cashierExplanation" label="Cashier explanation" locale={guideLocale} />{variance != null && variance !== 0n ? '*' : '(optional)'}</Label><Textarea id="cashierExplanation" aria-invalid={Boolean(fieldError('cashierExplanation'))} aria-describedby={fieldError('cashierExplanation') ? 'cashierExplanation-error' : undefined} value={form.cashierExplanation} onChange={event => set('cashierExplanation', event.target.value)} placeholder="Explain any difference between counted and expected cash." rows={3} className={`mt-1 ${fieldError('cashierExplanation') ? 'border-destructive ring-1 ring-destructive' : ''}`} />{fieldError('cashierExplanation') && <p id="cashierExplanation-error" className="mt-1 text-xs text-destructive">{fieldError('cashierExplanation')}</p>}</div>
      </div>
      <div className={`mt-4 rounded-lg border p-4 ${variance == null || variance === 0n ? 'bg-muted/40' : 'border-amber-300 bg-amber-50 text-amber-950'}`}><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" /><p className="text-sm font-semibold">{varianceLabel}</p></div><div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p>Expected closing cash <b className="ml-1 tabular-nums">{pesos(expectedCash)}</b></p><p>Counted closing cash <b className="ml-1 tabular-nums">{form.countedClosingCash === '' ? 'Not entered' : pesos(cents(form.countedClosingCash))}</b></p><p>Variance <b className="ml-1 tabular-nums">{variance == null ? 'Not calculated' : pesos(variance)}</b></p></div><p className="mt-2 text-xs">Negative values mean shortage; positive values mean overage. These are exceptions for verification, not evidence of theft.</p></div>
      <div className="mt-4"><Label>Additional notes</Label><Textarea value={form.notes} onChange={event => set('notes', event.target.value)} rows={2} className="mt-1" /></div>
    </CardContent></Card>

    <div id="review-submit" className={`flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between ${guideClass('review-submit')}`}><Button asChild variant="ghost"><Link to="/shift-reports">Back to Shift Reports</Link></Button><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => doAction(saveMutation, 'save')} disabled={saving}><Save className="mr-2 h-4 w-4" />{saving ? 'Saving…' : 'Save Draft'}</Button><Button onClick={() => doAction(submitMutation, 'submit')} disabled={saving}><Send className="mr-2 h-4 w-4" />{saving ? 'Submitting…' : reportQuery.data?.status === 'correction_requested' ? 'Resubmit for Review' : 'Submit Shift Report'}</Button></div></div>
    <p className="text-center text-xs text-muted-foreground">Images attached here are saved with the report. AI extraction is optional and requires backend configuration; manual entry works fully without it.</p>
    <ShiftReportWalkthrough open={walkthrough.open} stepIndex={walkthrough.step} locale={guideLocale} onLocaleChange={setGuideLocale} onPrevious={() => dispatchWalkthrough({ type: 'previous' })} onNext={() => dispatchWalkthrough({ type: 'next', lastStep: guideSteps.length - 1 })} onSkip={closeWalkthrough} onFinish={finishWalkthrough} />
  </main>;
}
