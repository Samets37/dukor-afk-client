function plainText(value, depth = 0) {
  if (depth > 12 || value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(item => plainText(item, depth + 1)).filter(Boolean).join('');
  if (typeof value !== 'object') return '';

  if (typeof value.type === 'string' && Object.prototype.hasOwnProperty.call(value, 'value')) {
    if (value.type === 'string') return plainText(value.value, depth + 1);
    if (value.type === 'compound') return plainText(value.value, depth + 1);
    if (value.type === 'list') return plainText(value.value?.value ?? value.value, depth + 1);
  }

  const parts = [];
  for (const key of ['text', 'fallback', 'translate', 'contents']) {
    if (value[key] !== undefined) {
      const part = plainText(value[key], depth + 1);
      if (part) parts.push(part);
    }
  }
  for (const key of ['with', 'extra', 'children']) {
    if (Array.isArray(value[key])) {
      const part = plainText(value[key], depth + 1);
      if (part) parts.push(part);
    }
  }
  if (parts.length) return parts.join('');
  if (value.value && typeof value.value === 'object') return plainText(value.value, depth + 1);
  return '';
}

function normalizeType(value) {
  return String(value ?? '').replace(/^minecraft:/, '').toLowerCase();
}

function supportedAction(action) {
  if (!action || typeof action !== 'object') return false;
  const type = normalizeType(action.type);
  if (type === 'dynamic/run_command') return typeof action.template === 'string' && action.template.length > 0;
  if (type === 'run_command') return typeof action.command === 'string' && action.command.length > 0;
  if (type === 'dynamic/custom' || type === 'custom') return typeof action.id === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(action.id);
  return false;
}

function prepareDialogView(dialog) {
  if (!dialog || typeof dialog !== 'object') throw new Error('Sunucu dialog verisi geçersiz.');

  const bodyItems = Array.isArray(dialog.body) ? dialog.body : (dialog.body ? [dialog.body] : []);
  const body = bodyItems.map(item => {
    if (item && typeof item === 'object' && item.contents !== undefined) return plainText(item.contents);
    return plainText(item);
  }).filter(Boolean).join('\n');

  const inputs = (Array.isArray(dialog.inputs) ? dialog.inputs : []).map((input, index) => {
    const type = normalizeType(input?.type);
    const key = String(input?.key ?? 'field_' + index);
    const options = (Array.isArray(input?.options) ? input.options : []).map(option => ({
      value: String(option?.id ?? option?.value ?? option?.key ?? option ?? ''),
      label: plainText(option?.display ?? option?.label ?? option?.id ?? option?.value ?? option)
    })).filter(option => option.value !== '');
    const multiline = input?.multiline;
    return {
      key,
      type,
      label: plainText(input?.label) || key,
      initial: input?.initial ?? input?.initial_value ?? (type === 'boolean' ? false : ''),
      maxLength: Math.max(1, Math.min(2048, Number(input?.max_length ?? input?.maxLength ?? 128) || 128)),
      multiline: Boolean(multiline),
      maxLines: Math.max(1, Math.min(16, Number(multiline?.max_lines ?? multiline?.maxLines ?? input?.max_lines ?? 4) || 4)),
      min: Number.isFinite(Number(input?.range?.min ?? input?.min)) ? Number(input?.range?.min ?? input?.min) : 0,
      max: Number.isFinite(Number(input?.range?.max ?? input?.max)) ? Number(input?.range?.max ?? input?.max) : 100,
      step: Number.isFinite(Number(input?.range?.step ?? input?.step)) && Number(input?.range?.step ?? input?.step) > 0 ? Number(input?.range?.step ?? input?.step) : 1,
      options
    };
  });

  const rawActions = Array.isArray(dialog.actions) ? dialog.actions : [];
  const actions = rawActions.map(entry => {
    const action = entry?.action ?? entry;
    return {
      label: plainText(entry?.label) || plainText(action?.label) || 'Devam',
      tooltip: plainText(entry?.tooltip),
      supported: supportedAction(action) && inputs.every(field => ['text','boolean','single_option','number_range'].includes(field.type)),
      action
    };
  });

  for (const key of ['yes', 'no']) {
    if (dialog[key]) {
      const entry = dialog[key];
      const action = entry.action ?? entry;
      actions.push({
        label: plainText(entry.label) || (key === 'yes' ? 'Evet' : 'Hayır'),
        tooltip: plainText(entry.tooltip),
        supported: supportedAction(action),
        action
      });
    }
  }

  if (!actions.length && dialog.action) {
    const action = dialog.action;
    actions.push({ label: 'Devam', tooltip: '', supported: supportedAction(action), action });
  }

  return {
    title: plainText(dialog.title) || 'Sunucu doğrulaması',
    body,
    inputs,
    actions,
    afterAction: normalizeType(dialog.after_action || 'close')
  };
}

function toNbtTag(value) {
  if (value && typeof value === 'object' && typeof value.type === 'string' && Object.prototype.hasOwnProperty.call(value, 'value')) {
    return value;
  }
  if (typeof value === 'string') return { type: 'string', value };
  if (typeof value === 'boolean') return { type: 'byte', value: value ? 1 : 0 };
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Number.isInteger(value) ? { type: 'int', value } : { type: 'float', value };
  }
  if (Array.isArray(value)) {
    const values = value.map(toNbtTag);
    const elementType = values[0]?.type || 'end';
    return { type: 'list', value: { type: elementType, value: values.map(tag => tag.value) } };
  }
  if (value && typeof value === 'object') {
    const children = {};
    for (const [key, child] of Object.entries(value)) children[key] = toNbtTag(child);
    return { type: 'compound', name: '', value: children };
  }
  return { type: 'string', value: '' };
}

function buildDialogNbt(action, inputs, values) {
  const entries = {};
  const additions = action?.additions;
  if (additions && typeof additions === 'object' && !Array.isArray(additions)) {
    for (const [key, value] of Object.entries(additions)) entries[key] = toNbtTag(value);
  }

  for (const field of inputs || []) {
    if (!Object.prototype.hasOwnProperty.call(values || {}, field.key)) continue;
    const value = values[field.key];
    if (field.type === 'boolean') entries[field.key] = toNbtTag(Boolean(value));
    else if (field.type === 'number_range') {
      const number = Number(value);
      if (Number.isFinite(number)) entries[field.key] = toNbtTag(number);
    } else entries[field.key] = toNbtTag(String(value ?? '').slice(0, field.maxLength || 2048));
  }

  if (!Object.keys(entries).length) return null;
  return { type: 'compound', name: '', value: entries };
}

function isNbtTag(value) {
  return Boolean(value && typeof value === 'object' &&
    ['compound', 'list', 'string'].includes(value.type) &&
    Object.prototype.hasOwnProperty.call(value, 'value'));
}

function readDialogRegistry(packet) {
  const registryId = String(packet?.id ?? packet?.registry ?? '').toLowerCase();
  if (registryId !== 'minecraft:dialog') return null;
  const entries = Array.isArray(packet?.entries) ? packet.entries : [];
  return entries.map((entry, index) => ({
    index,
    key: String(entry?.key ?? ''),
    value: entry?.value ?? null
  }));
}

function resolveDialogDefinition(packet, registryEntries = []) {
  const holder = packet?.dialog ?? packet;
  const inline = holder && typeof holder === 'object' && Object.prototype.hasOwnProperty.call(holder, 'data')
    ? holder.data
    : holder;

  if (isNbtTag(inline)) return inline;

  // Configuration packets can carry an inline definition or an object wrapper.
  if (inline && typeof inline === 'object' &&
      (inline.title !== undefined || inline.body !== undefined || inline.inputs !== undefined ||
       (typeof inline.type === 'string' && inline.type.startsWith('minecraft:')))) {
    return inline;
  }

  // minecraft-protocol decodes registryEntryHolder as { dialog: zeroBasedIndex }.
  // The registry index is already zero-based, so it must not be decremented again.
  const directReference = holder && typeof holder === 'object' ? holder.dialog : holder;
  if (typeof directReference === 'string' && directReference.includes(':')) {
    const entry = registryEntries.find(item => item.key === directReference);
    if (entry?.value) return entry.value;
  }
  if (Number.isInteger(directReference) && directReference >= 0) {
    const entry = registryEntries[directReference];
    if (entry?.value) return entry.value;
    throw new Error('Sunucunun kayıtlı Dialog kaydı (' + directReference + ') minecraft:dialog listesinde bulunamadı.');
  }

  // Backward-compatible wrappers used by older protocol adapters.
  const legacyId = holder?.dialogId ?? holder?.dialog_id ?? holder?.id;
  if (typeof legacyId === 'string' && legacyId.includes(':')) {
    const entry = registryEntries.find(item => item.key === legacyId);
    if (entry?.value) return entry.value;
  }
  const legacyReference = Number(legacyId);
  if (Number.isInteger(legacyReference) && legacyReference > 0) {
    const entry = registryEntries[legacyReference - 1];
    if (entry?.value) return entry.value;
    throw new Error('Sunucunun kayıtlı Dialog kimliği (' + legacyReference + ') çözülemedi.');
  }

  throw new Error('Sunucu Dialog paketi ne satır içi form ne de çözülebilir bir kayıt kimliği içeriyor.');
}

module.exports = {
  plainText, normalizeType, supportedAction, prepareDialogView, toNbtTag, buildDialogNbt,
  isNbtTag, readDialogRegistry, resolveDialogDefinition
};
