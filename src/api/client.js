const LOCAL_API_BASE = 'http://localhost:5001/api';
const LOCAL_API_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function resolveApiBaseUrl(env = import.meta.env ?? {}) {
  const isProduction = env.PROD === true;
  const configuredApiBase = typeof env.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL.trim() : '';
  if (isProduction && !configuredApiBase) {
    throw new Error('VITE_API_BASE_URL is required and must be an HTTPS API URL in production.');
  }

  let apiUrl;
  try {
    apiUrl = new URL(configuredApiBase || LOCAL_API_BASE);
  } catch {
    throw new Error('VITE_API_BASE_URL must be a valid absolute HTTP(S) API URL.');
  }

  if (!['http:', 'https:'].includes(apiUrl.protocol) || !apiUrl.hostname
    || apiUrl.username || apiUrl.password || apiUrl.search || apiUrl.hash) {
    throw new Error('VITE_API_BASE_URL must be a valid absolute HTTP(S) API URL without credentials, query, or fragment.');
  }

  if (isProduction) {
    if (apiUrl.protocol !== 'https:') {
      throw new Error('VITE_API_BASE_URL must use HTTPS in production.');
    }
  } else if (!LOCAL_API_HOSTS.has(apiUrl.hostname)) {
    throw new Error('Crustos V2 local mode only allows an API URL on this computer.');
  }

  return apiUrl.toString().replace(/\/$/, '');
}

const API_BASE = resolveApiBaseUrl(import.meta.env ?? {});
const TOKEN_KEY = 'crustos_access_token';

export class ApiError extends Error {
  /** @param {string} message @param {number} status @param {string | undefined} code */
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * @param {File} file
 * @param {string} branchId
 * @param {(progress: number) => void} [onProgress]
 * @param {boolean} [aiConsent]
 */
function uploadSpreadsheet(file, branchId, onProgress = () => {}, aiConsent = false) {
  if (typeof XMLHttpRequest === 'undefined') return request('/spreadsheet-import/preview', { method:'POST', body:new Blob([file],{type:file.type||'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), headers:{'X-Branch-Context':branchId,'X-File-Name':encodeURIComponent(file.name),'X-Import-Async':'true','X-Groq-Analysis-Consent':String(aiConsent)}, rawResponse:true });
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST',`${API_BASE}/spreadsheet-import/preview`);xhr.responseType='text';
    const token=localStorage.getItem(TOKEN_KEY);if(token)xhr.setRequestHeader('Authorization',`Bearer ${token}`);
    xhr.setRequestHeader('Content-Type',file.type||'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');xhr.setRequestHeader('X-Branch-Context',branchId);xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));xhr.setRequestHeader('X-Import-Async','true');xhr.setRequestHeader('X-Groq-Analysis-Consent',String(aiConsent));
    xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));};
    xhr.onerror=()=>reject(new ApiError('Network error while uploading the workbook.',0,'NETWORK_ERROR'));
    xhr.onload=()=>{let payload;try{payload=JSON.parse(xhr.responseText);}catch{payload=null;}if(xhr.status>=200&&xhr.status<300)resolve(payload);else reject(new ApiError(payload?.error?.message||`API request failed (${xhr.status})`,xhr.status,payload?.error?.code));};
    xhr.send(file);
  });
}
const resourcePaths = {
  Branch: 'branches', Product: 'products', Ingredient: 'ingredients', Supplier: 'suppliers',
  Recipe: 'recipes', PurchaseOrder: 'purchase-orders',
  SaleTransaction: 'sales', StaffUser: 'staff', InventoryTransaction: 'inventory-transactions',
  InventoryCheck: 'inventory-checks', InventoryBreakdown: 'inventory-breakdowns', Forecast: 'forecasts',
};
const dateFields = new Set(['transactionDate','checkDate','breakdownDate','forecastDate','orderDate','expectedDelivery','businessDate']);
const numericFields = new Set(['sellingPrice','costPrice','currentStock','reorderPoint','safetyStock','maxStock','minOrderQty','costPerUnit','unitCost','rating','batchSize','minimumBatchQty','yieldPercentage','quantity','unitPrice','totalPrice','receivedQuantity','subtotal','discountAmount','taxAmount','totalAmount','amountTendered','changeAmount','loyaltyPointsEarned','loyaltyPointsUsed','beginningQty','endingQty','variance','kg','producedQty','pullOutQty','balanceQty','totalQty','confidenceLevel','forecastQty','actualQty','mape','plannedQuantity','actualQuantity','wasteQuantity','taxRate','lowStockThreshold','defaultReorderPoint','defaultSafetyStock','shelfLifeDays','leadTimeDays']);
const toCamel = key => key.replace(/_([a-z])/g, (_, char) => char.toUpperCase());
const toSnake = key => key.replace(/[A-Z]/g, char => `_${char.toLowerCase()}`);

function fromApi(value) {
  if (Array.isArray(value)) return value.map(fromApi);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, raw] of Object.entries(value)) {
    let legacyKey = key === 'createdAt' ? 'created_date' : key === 'updatedAt' ? 'updated_date'
      : key === 'productNameSnapshot' ? 'product_name' : key === 'ingredientNameSnapshot' ? 'ingredient_name'
        : key === 'itemNameSnapshot' ? 'item_name' : toSnake(key);
    let val = fromApi(raw);
    if (dateFields.has(key) && typeof val === 'string') {
      if (/^\d{4}-\d{2}-\d{2}T/.test(val)) {
        const date = new Date(val);
        if (!Number.isNaN(date.getTime())) {
          val = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        }
      } else val = val.slice(0, 10);
    }
    if (numericFields.has(key) && val !== null && val !== '' && Number.isFinite(Number(val))) val = Number(val);
    out[legacyKey] = val;
  }
  if (out.product && !out.product_name) out.product_name = out.product.name;
  if (out.supplier && !out.supplier_name) out.supplier_name = out.supplier.name;
  if (out.branch && !out.branch_name) out.branch_name = out.branch.name;
  if (out.ingredient && !out.ingredient_name) out.ingredient_name = out.ingredient.name;
  return out;
}

function toApi(value) {
  if (Array.isArray(value)) return value.map(toApi);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    const camel = toCamel(key);
    if (['branchName','productName','supplierName','cashierName','itemName','createdDate','updatedDate'].includes(camel)) continue;
    if (camel === 'ingredientName') out.ingredientNameSnapshot = val;
    else if (camel === 'branchId' && val === '') out.branchId = null;
    else out[camel] = toApi(val);
  }
  return out;
}

function queryString(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(toApi(filters))) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, headers?: Record<string, string>, responseType?: 'blob', rawResponse?: boolean }} [options]
 */
async function request(path, { method = 'GET', body, headers = {}, responseType, rawResponse = false } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const isBlob = typeof Blob !== 'undefined' && body instanceof Blob;
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': isBlob ? body.type : 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: isBlob ? body : JSON.stringify(body) }),
  });
  if (response.ok && responseType === 'blob') return response.blob();
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event('crustos:unauthorized'));
    }
    throw new ApiError(payload?.error?.message || `API request failed (${response.status})`, response.status, payload?.error?.code);
  }
  return rawResponse ? payload : fromApi(payload);
}

function entity(name) {
  const path = resourcePaths[name];
  if (!path) throw new Error(`Unsupported API resource: ${name}`);
  return {
    list: async (sort = '-created_date', limit = 500) => {
      const field = toCamel(String(sort || '-created_date').replace(/^-/, ''));
      const direction = String(sort || '').startsWith('-') ? 'desc' : 'asc';
      return request(`/${path}?limit=${Math.min(Number(limit) || 500, 1000)}&sort=${field}&direction=${direction}`);
    },
    filter: async (filters = {}, sort = '-created_date', limit = 500) => {
      const field = toCamel(String(sort || '-created_date').replace(/^-/, ''));
      const direction = String(sort || '').startsWith('-') ? 'desc' : 'asc';
      return request(`/${path}?limit=${Math.min(Number(limit) || 500, 1000)}&sort=${field}&direction=${direction}&filter=${encodeURIComponent(JSON.stringify(toApi(filters)))}`);
    },
    create: async data => request(`/${path}`, { method: 'POST', body: toApi(data) }),
    update: async (id, data) => {
      const body = toApi(data);
      if (name === 'PurchaseOrder' && body.status === 'received') return request(`/${path}/${encodeURIComponent(id)}/receive`, { method: 'POST', body: {} });
      return request(`/${path}/${encodeURIComponent(id)}`, { method: 'PATCH', body });
    },
    delete: async id => request(`/${path}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    bulkCreate: async records => request(`/${path}/bulk`, { method: 'POST', body: toApi(records) }),
    bulkUpdate: async records => request(`/${path}/bulk`, { method: 'PATCH', body: toApi(records) }),
    deleteMany: async filters => request(`/${path}/bulk?filter=${encodeURIComponent(JSON.stringify(toApi(filters)))}`, { method: 'DELETE' }),
    replaceMany: async (filter, records) => request(`/${path}/replace`, { method: 'PUT', body: { filter: toApi(filter), records: toApi(records) } }),
  };
}

const entityMap = {
  Branch: entity('Branch'), Product: entity('Product'), Ingredient: entity('Ingredient'),
  Supplier: entity('Supplier'), Recipe: entity('Recipe'), PurchaseOrder: entity('PurchaseOrder'),
  SaleTransaction: entity('SaleTransaction'), StaffUser: entity('StaffUser'),
  InventoryTransaction: entity('InventoryTransaction'), InventoryCheck: entity('InventoryCheck'),
  InventoryBreakdown: entity('InventoryBreakdown'), Forecast: entity('Forecast'),
};
const entities = new Proxy(entityMap, {
  get: (target, name, receiver) => Reflect.has(target, name)
    ? Reflect.get(target, name, receiver)
    : typeof name === 'string' ? entity(name) : undefined,
});

export const api = {
  health: () => request('/health'),
  auth: {
    login: async (username, password) => {
      const result = await request('/auth/login', { method: 'POST', body: { username, password } });
      localStorage.setItem(TOKEN_KEY, result.token);
      return result;
    },
    me: () => request('/auth/me'),
    logout: async () => { try { await request('/auth/logout', { method: 'POST' }); } finally { localStorage.removeItem(TOKEN_KEY); } },
  },
  admin: {
  },
  entities,
  settings: {
    get: () => request('/settings'),
    save: data => request('/settings', { method: 'PUT', body: toApi(data) }),
  },
  dashboard: {
    global: () => request('/dashboard/global'),
    branch: (branchId, filters = {}) => request(`/branches/${encodeURIComponent(branchId)}/dashboard${queryString(filters)}`),
    branchPendingImports: (branchId, filters = {}) => request(`/branches/${encodeURIComponent(branchId)}/pending-imports${queryString(filters)}`),
    branchInvestigationSummary: branchId => request(`/branches/${encodeURIComponent(branchId)}/investigations/summary`),
    branchInvestigations: (branchId, filters = {}) => request(`/branches/${encodeURIComponent(branchId)}/investigations${queryString(filters)}`),
  },
  inventory: {
    branch: branchId => request(`/branches/${encodeURIComponent(branchId)}/inventory`),
    opening: (branchId, data) => request(`/branches/${encodeURIComponent(branchId)}/inventory/opening`, { method: 'POST', body: toApi(data) }),
  },
  branches: {
    assignOwner: (branchId, data) => request(`/branches/${encodeURIComponent(branchId)}/owner`, { method: 'POST', body: toApi(data) }),
  },
  shiftReports: {
    list: filters => request(`/shift-reports${queryString(filters)}`),
    openingStock: filters => request(`/shift-reports/opening-stock${queryString(filters)}`),
    summary: filters => request(`/shift-reports/summary${queryString(filters)}`),
    reviewQueue: filters => request(`/shift-reports/review-queue${queryString(filters)}`),
    get: id => request(`/shift-reports/${encodeURIComponent(id)}`),
    history: id => request(`/shift-reports/${encodeURIComponent(id)}/history`),
    importSource: (id, params = {}) => request(`/shift-reports/${encodeURIComponent(id)}/import-source${queryString(params)}`),
    create: data => request('/shift-reports', { method: 'POST', body: toApi(data) }),
    saveDraft: (id, data) => request(`/shift-reports/${encodeURIComponent(id)}/draft`, { method: 'PUT', body: toApi(data) }),
    submit: id => request(`/shift-reports/${encodeURIComponent(id)}/submit`, { method: 'POST', body: {} }),
    confirm: (id, data) => request(`/shift-reports/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: toApi(data) }),
    uploadImage: (id, file) => request(`/shift-reports/${encodeURIComponent(id)}/sales-image`, { method: 'PUT', body: file, headers: { 'X-File-Name': encodeURIComponent(file.name) } }),
    getImage: id => request(`/shift-reports/${encodeURIComponent(id)}/sales-image`, { responseType: 'blob' }),
    deleteImage: id => request(`/shift-reports/${encodeURIComponent(id)}/sales-image`, { method: 'DELETE' }),
    extractSalesImage: id => request(`/shift-reports/${encodeURIComponent(id)}/sales-image/extract`, { method: 'POST', body: {} }),
    startReview: id => request(`/shift-reports/${encodeURIComponent(id)}/start-review`, { method: 'POST', body: {} }),
    approve: id => request(`/shift-reports/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} }),
    requestCorrection: (id, reason) => request(`/shift-reports/${encodeURIComponent(id)}/request-correction`, { method: 'POST', body: { reason } }),
    reject: (id, reason) => request(`/shift-reports/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } }),
  },
  attendance: {
    mine: () => request('/attendance/me'),
    clockIn: () => request('/attendance/me/clock-in', { method: 'POST', body: {} }),
    clockOut: () => request('/attendance/me/clock-out', { method: 'POST', body: {} }),
    staff: filters => request(`/attendance/staff${queryString(filters)}`),
  },
  account: {
    provisioningMode: () => request('/auth/provisioning-mode'),
    activate: (token, password) => request('/auth/activate', { method: 'POST', body: { token, password } }),
    resendActivation: id => request(`/staff/${encodeURIComponent(id)}/activation`, { method: 'POST', body: {} }),
    resetPassword: id => request(`/staff/${encodeURIComponent(id)}/password-reset`, { method: 'POST', body: {} }),
    updateSuperAdminUsername: (id, username) => request(`/staff/${encodeURIComponent(id)}/admin-username`, { method: 'PATCH', body: { username } }),
    updateSuperAdminName: (id, fullName) => request(`/staff/${encodeURIComponent(id)}/admin-name`, { method: 'PATCH', body: { fullName } }),
  },
  spreadsheetImport: {
    preview: (file, branchId, onProgress, aiConsent) => uploadSpreadsheet(file,branchId,onProgress,aiConsent),
    structure: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/structure`, { rawResponse: true }),
    manualMapping: (jobId, mapping) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/manual-mapping`, { method: 'POST', body: toApi(mapping), rawResponse: true }),
    approveMapping: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/approve-mapping`, { method: 'POST', body: { approved: true }, rawResponse: true }),
    reanalyze: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/reanalyze`, { method: 'POST', body: { reanalyze: true, allowExternalAnalysis: true }, rawResponse: true }),
    updateRow: (jobId, rowIndex, data) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/rows/${rowIndex}`, { method: 'PATCH', body: { ...toApi(data), ...(Object.hasOwn(data, 'productName') ? { productName: data.productName } : {}) }, rawResponse: true }),
    excludeShift: (jobId, data) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/shifts/exclusion`, { method: 'POST', body: toApi(data), rawResponse: true }),
    rows: (jobId, params = {}) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/rows${queryString(params)}`, { rawResponse: true }),
    mapProducts: (jobId, data) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/product-mappings`, { method: 'POST', body: toApi(data), rawResponse: true }),
      findings: (jobId, params = {}) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/findings${queryString(params)}`, { rawResponse: true }),
      finding: (jobId, findingId) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/findings/${encodeURIComponent(findingId)}`, { rawResponse: true }),
      findingRows: (jobId, findingId, sourceRowId) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/findings/${encodeURIComponent(findingId)}/rows/${encodeURIComponent(sourceRowId)}`, { rawResponse: true }),
      updateFinding: (jobId, findingId, data) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/findings/${encodeURIComponent(findingId)}`, { method: 'PATCH', body: toApi(data), rawResponse: true }),
      acknowledgeAllFindings: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/findings/acknowledge-all`, { method: 'POST', body: {}, rawResponse: true }),
    get: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}`, { rawResponse: true }),
    productOptions: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/product-options`),
    records: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/records`),
    confirm: (jobId, data) => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/confirm`, { method: 'POST', body: toApi(data), rawResponse: true }),
    approveDrafts: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/approve-drafts`, { method: 'POST', body: {}, rawResponse: true }),
    cancel: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/cancel`, { method: 'POST', body: {}, rawResponse: true }),
    retry: jobId => request(`/spreadsheet-import/${encodeURIComponent(jobId)}/retry`, { method: 'POST', body: {}, rawResponse: true }),
  },
  ai: {
    status: () => request('/ai/status'),
    insights: data => request('/ai/insights', { method: 'POST', body: toApi(data) }),
    forecast: data => request('/forecasting' + queryString(data)),
    productionSuggestions: data => request('/forecasting' + queryString(data)),
    mrp: data => request('/forecasting' + queryString(data)),
  },
  forecasting: {
    overview: filters => request('/forecasting' + queryString(filters)),
    aiRecommendations: data => request('/forecasting/ai-recommendations', { method: 'POST', body: toApi(data) }),
  },
  planning: {
    calculateBudget: data => request('/planning/budget/calculate', { method: 'POST', body: toApi(data) }),
    createDraftPurchaseOrder: data => request('/planning/purchase-orders/draft', { method: 'POST', body: toApi(data) }),
  },
};

export { API_BASE };
