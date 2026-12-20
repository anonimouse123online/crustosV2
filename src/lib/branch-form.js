const editableFields = ['name', 'code', 'address', 'contact_number', 'manager_name', 'is_commissary', 'status'];

function textOrNull(value) {
  const text = String(value ?? '').trim();
  return text || null;
}

function normalizeBranchForm(form = {}) {
  return {
    name: String(form.name ?? '').trim(),
    code: String(form.code ?? '').trim(),
    address: textOrNull(form.address),
    contact_number: textOrNull(form.contact_number),
    manager_name: textOrNull(form.manager_name),
    is_commissary: form.is_commissary === true,
    status: form.status || 'active',
  };
}

export function buildBranchFormPayload(form, original = null) {
  const next = normalizeBranchForm(form);
  if (!original) return next;
  const current = normalizeBranchForm(original);
  return Object.fromEntries(editableFields.filter(field => next[field] !== current[field]).map(field => [field, next[field]]));
}
