// === Warranty module ===
const MODULE = 'warranty';
const STALE_DAYS = 7;
const LAYOUT_KEY = 'warranty_layout';
const LAYOUT_HEIGHT_KEY = 'warranty_layout_height';
const SORT_KEY = 'warranty_sortKey';
const SORT_DIR_KEY = 'warranty_sortDir';
const MIN_BOTTOM_H = 180;
const MAX_BOTTOM_RATIO = 0.9;

let _state = {
    items: [],
    filter: 'all',
    closedSub: 'all', // sub-filtro de la pestaña Cerrado: all / completada / abandonada / fallida
    search: '',
    sortKey: 'requestDate',
    sortDir: 'desc',
    selectedId: null,
    editMode: null,
    editBaseline: null,
    layout: 'side',
};

const els = {};

function $(id) { return document.getElementById(id); }

function uuid() {
    return 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function todayISO() {
    const d = new Date();
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d - tz).toISOString().slice(0, 10);
}

function nowLocalISO() {
    const d = new Date();
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d - tz).toISOString().slice(0, 16);
}

function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    const datePart = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timePart = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${datePart} ${timePart}`;
}

// === Flatpickr (Spanish locale → Monday-first calendar, 24h clock, DD/MM/YYYY display) ===
const DATE_PICKER_CFG = {
    locale: 'es',
    dateFormat: 'Y-m-d',
    altInput: true,
    altFormat: 'd/m/Y',
    disableMobile: true,
};

const DATETIME_PICKER_CFG = {
    locale: 'es',
    enableTime: true,
    time_24hr: true,
    dateFormat: 'Y-m-d\\TH:i',
    altInput: true,
    altFormat: 'd/m/Y H:i',
    disableMobile: true,
};

function initDatePickers(root) {
    if (typeof flatpickr === 'undefined') return;
    const scope = root || document;
    scope.querySelectorAll('input[type="date"]').forEach(el => flatpickr(el, DATE_PICKER_CFG));
    scope.querySelectorAll('input[type="datetime-local"]').forEach(el => flatpickr(el, DATETIME_PICKER_CFG));
}

function destroyFlatpickrs(root) {
    if (!root) return;
    root.querySelectorAll('input').forEach(el => {
        if (el._flatpickr) el._flatpickr.destroy();
    });
}

function daysSince(iso) {
    if (!iso) return 0;
    const d = new Date(iso);
    if (isNaN(d)) return 0;
    return Math.floor((Date.now() - d.getTime()) / 86400000);
}

// Follow the retry chain forward to the leaf (most recent attempt).
// Only fallido items can spawn a retry (via retryOfId), so non-fallido items
// are always leaves. Returns the leaf item.
function getChainLeaf(item) {
    let current = item;
    const seen = new Set([current.id]);
    while (true) {
        const child = _state.items.find(x => x.retryOfId === current.id);
        if (!child || seen.has(child.id)) return current;
        seen.add(child.id);
        current = child;
    }
}

// Walk the chain backwards (retryOfId) and return the previous attempts,
// oldest first. Guards against cycles from bad manual links.
function getChainAncestors(item) {
    const out = [];
    const seen = new Set([item.id]);
    let current = item;
    while (current.retryOfId) {
        const parent = getItem(current.retryOfId);
        if (!parent || seen.has(parent.id)) break;
        seen.add(parent.id);
        out.unshift(parent);
        current = parent;
    }
    return out;
}

// A case is "resolved" (lives in the Cerrado tab) when it no longer needs
// action: its chain ended in cerrado or in a fallido closed without retry,
// or it's a fallido that already has a newer attempt carrying the case.
function isResolved(item) {
    const leaf = getChainLeaf(item);
    if (leaf.status === 'cerrado') return true;
    if (leaf.status === 'fallido' && leaf.archived) return true;
    return item.status === 'fallido' && hasRetryChild(item);
}

// How a resolved item ended, for the Cerrado tab: completada / abandonada / fallida
function closeOutcome(it) {
    if (it.status === 'cerrado') return it.closeReason === 'abandono' ? 'abandonada' : 'completada';
    return 'fallida';
}

// Resolution recorded when a fallido is closed without a new attempt
const ARCHIVE_REASONS = {
    voucher: 'Refund (voucher)',
    cash: 'Refund (cash)',
    none: 'Solución no especificada',
};

// Garantías that could be linked to `it` after the fact (a new attempt that was
// created separately instead of via "Generar nuevo intento").
// From a pending fallido → later garantías with no previous attempt.
// From any other garantía without previous attempt → earlier pending fallidos.
// Items that look like the same article (UMID / Box ID / Box Name) go first.
function linkCandidates(it) {
    const norm = s => (s || '').trim().toLowerCase();
    const sameArticle = x =>
        (norm(it.umid) && norm(x.umid) === norm(it.umid)) ||
        (norm(it.boxId) && norm(x.boxId) === norm(it.boxId)) ||
        (norm(it.boxName) && norm(x.boxName) === norm(it.boxName));
    let list;
    if (it.status === 'fallido') {
        if (it.archived || hasRetryChild(it)) return [];
        const ancestorIds = new Set(getChainAncestors(it).map(x => x.id));
        list = _state.items.filter(x =>
            x.id !== it.id && !x.retryOfId && !ancestorIds.has(x.id) &&
            !(x.status === 'fallido' && x.archived) &&
            (x.requestDate || '') >= (it.requestDate || ''));
    } else {
        if (it.retryOfId) return [];
        list = _state.items.filter(x =>
            x.id !== it.id && x.status === 'fallido' && !x.archived && !hasRetryChild(x) &&
            (x.requestDate || '') <= (it.requestDate || ''));
    }
    return list
        .map(x => ({ item: x, match: sameArticle(x) }))
        .sort((a, b) => (b.match - a.match) || (b.item.requestDate || '').localeCompare(a.item.requestDate || ''));
}

// Orden de progresión del estado, de menos a más finalizado. El flujo normal
// termina en "entregado" (los cerrados viven en su propia pestaña); fallido y
// cerrado van al final. Se usa al ordenar por la columna Estado.
const STATUS_ORDER = ['pedido', 'llegando', 'recibido', 'entregado', 'fallido', 'cerrado'];
function statusRank(status) {
    const i = STATUS_ORDER.indexOf(status);
    return i === -1 ? STATUS_ORDER.length : i;
}

function statusLabel(s) {
    return ({
        pedido: 'Pedido',
        llegando: 'Llegando',
        recibido: 'Recibido',
        entregado: 'Entregado',
        cerrado: 'Cerrado',
        fallido: 'Fallido',
    })[s] || s;
}

// Compute the previous state for a "Revertir" action. Each step clears
// the fields populated when entering the current state, so the case looks
// as it did before the forward transition. For fallido we infer the prior
// state from whichever date fields are populated.
function revertTarget(it) {
    if (it.status === 'llegando') {
        return { status: 'pedido', clear: ['arrivingDate'] };
    }
    if (it.status === 'recibido') {
        const prev = it.arrivingDate ? 'llegando' : 'pedido';
        return { status: prev, clear: ['receivedDate', 'receivedBy'] };
    }
    if (it.status === 'entregado') {
        return { status: 'recibido', clear: ['deliveredDate', 'deliveredBy'] };
    }
    if (it.status === 'cerrado') {
        if (it.closeReason === 'abandono') {
            return { status: 'recibido', clear: ['closedDate', 'closedBy', 'closeReason', 'closeNote'] };
        }
        return { status: 'entregado', clear: ['closedDate', 'closedBy'] };
    }
    if (it.status === 'fallido' && it.archived) {
        return { status: 'fallido', label: 'Reabrir fallido', clear: ['archived', 'archivedDate', 'archivedBy', 'archiveReason', 'archiveNote'] };
    }
    if (it.status === 'fallido') {
        let prev = 'pedido';
        if (it.deliveredDate) prev = 'entregado';
        else if (it.receivedDate) prev = 'recibido';
        else if (it.arrivingDate) prev = 'llegando';
        return { status: prev, clear: ['failedReason', 'failedDate'] };
    }
    return null;
}

function hasRetryChild(it) {
    return _state.items.some(x => x.retryOfId === it.id);
}

function processingTypeLabel(t) {
    return ({
        RMA_EXT: 'RMA — Garantía externa',
        RMA_INT: 'RMA — Garantía interna',
        RTO: 'RTO',
        RMA: 'RMA',
    })[t] || '';
}

async function copyToClipboard(btn) {
    const value = btn.getAttribute('data-copy');
    if (!value) return;
    try {
        await navigator.clipboard.writeText(value);
        btn.classList.add('copied');
        setTimeout(() => btn.classList.remove('copied'), 900);
    } catch (e) {
        console.warn('Clipboard error:', e);
    }
}

// === Firestore ===
async function load(opts) {
    const data = await loadModuleData(MODULE, opts);
    _state.items = (data && Array.isArray(data.items)) ? data.items : [];
}

async function persist() {
    await saveModuleData(MODULE, { items: _state.items });
}

// === Conflict detection on save ===
// Snapshot an item's updatedAt at the moment the user enters edit mode.
// When they save, we refetch from server and compare — if it has changed,
// someone else edited this warranty and we ask the user how to resolve.
function captureEditBaseline() {
    const it = getItem(_state.selectedId);
    _state.editBaseline = it && it.updatedAt ? it.updatedAt : null;
}

function beginEdit(mode) {
    captureEditBaseline();
    _state.editMode = mode;
    renderDetail();
}

function exitEdit() {
    _state.editMode = null;
    _state.editBaseline = null;
}

// Fetch server copy, detect conflict vs baseline, apply user's mutations, persist.
// Returns true if the save went through, false if aborted (deleted / user cancelled).
async function saveGuarded(mutate) {
    const id = _state.selectedId;
    if (!id) return false;

    let fresh;
    try {
        fresh = await loadModuleData(MODULE, { source: 'server' });
    } catch (e) {
        console.error('[warranty] conflict-check fetch error:', e);
        alert('Error de conexión. Intenta de nuevo.');
        return false;
    }
    const freshItems = (fresh && Array.isArray(fresh.items)) ? fresh.items : [];
    const freshItem = freshItems.find(x => x.id === id);

    if (!freshItem) {
        alert('Esta garantía fue borrada desde otro dispositivo.');
        _state.items = freshItems;
        exitEdit();
        closeDetail();
        renderTable();
        return false;
    }

    const baseline = _state.editBaseline;
    if (freshItem.updatedAt && freshItem.updatedAt !== baseline) {
        const when = fmtDateTime(freshItem.updatedAt);
        const ok = confirm(
            `Alguien modificó esta garantía el ${when}.\n\n` +
            `Aceptar  →  sobrescribir con tus cambios\n` +
            `Cancelar →  recargar y descartar tus cambios`
        );
        if (!ok) {
            _state.items = freshItems;
            exitEdit();
            renderTable();
            renderDetail();
            return false;
        }
    }

    // Replace local item with the fresh server version, then apply the user's
    // mutations on top. This keeps fields the user didn't touch up-to-date.
    const idx = _state.items.findIndex(x => x.id === id);
    if (idx < 0) {
        _state.items = freshItems;
        renderTable();
        return false;
    }
    _state.items[idx] = { ...freshItem };
    const target = _state.items[idx];

    try {
        mutate(target);
    } catch (e) {
        console.error('[warranty] mutation error:', e);
        return false;
    }

    target.updatedAt = new Date().toISOString();
    await persist();
    exitEdit();
    renderTable();
    renderDetail();
    return true;
}

function touchUpdated(it) {
    if (it) it.updatedAt = new Date().toISOString();
}

// Pull fresh data from Firestore and re-render.
// Guard: if the user is in the middle of editing a card (mini-form open),
// we refresh the table and items state but DON'T re-render the detail panel,
// so pending form values stay on screen. On save, getItem(id) finds the
// refreshed item and Object.assign mutates only the fields the form touched.
let _refreshing = false;
async function refresh() {
    if (_refreshing) return;
    _refreshing = true;
    const btn = $('btnRefresh');
    if (btn) btn.classList.add('refreshing');
    const t0 = Date.now();
    try {
        // Force server-side fetch — otherwise Firestore may serve from its local cache
        await load({ source: 'server' });
        console.log(`[warranty] refresh OK · ${_state.items.length} items · ${Date.now() - t0}ms`);
        renderTable();
        if (_state.selectedId) {
            if (!getItem(_state.selectedId)) {
                closeDetail();
            } else if (!_state.editMode) {
                renderDetail();
            }
        }
    } catch (e) {
        console.error('[warranty] refresh error:', e);
    } finally {
        _refreshing = false;
        if (btn) btn.classList.remove('refreshing');
    }
}

// === Render ===
function applyFilters() {
    const q = _state.search.trim().toLowerCase();
    // Las marcadas como atención especial viven en su propia rejilla, no en la tabla
    let items = _state.items.filter(it => !it.attention);
    const f = _state.filter;
    if (f === 'all') {
        // Todos = activos (cadenas no resueltas — leaf no es cerrado)
        items = items.filter(it => !isResolved(it));
    } else if (f === 'cerrado') {
        // Cerrado = casos resueltos, opcionalmente por cómo acabaron
        items = items.filter(it => isResolved(it) &&
            (_state.closedSub === 'all' || closeOutcome(it) === _state.closedSub));
    } else if (f === 'fallido') {
        // Sólo fallidos por decidir — los reintentados o cerrados sin reintento van a "Cerrado"
        items = items.filter(it => it.status === 'fallido' && !isResolved(it));
    } else {
        items = items.filter(it => it.status === f);
    }
    if (q) {
        items = items.filter(it =>
            (it.umid || '').toLowerCase().includes(q) ||
            (it.boxId || '').toLowerCase().includes(q) ||
            (it.boxName || '').toLowerCase().includes(q) ||
            (it.testOrder || '').toLowerCase().includes(q)
        );
    }
    const k = _state.sortKey;
    const dir = _state.sortDir === 'asc' ? 1 : -1;
    items.sort((a, b) => {
        let cmp;
        if (k === 'status') {
            // Por progresión del estado (pedido → … → cerrado), no alfabético
            cmp = statusRank(a.status) - statusRank(b.status);
        } else {
            const va = a[k] || '';
            const vb = b[k] || '';
            cmp = va < vb ? -1 : va > vb ? 1 : 0;
        }
        return cmp * dir;
    });
    return items;
}

function updateCounts() {
    const counts = {
        all: 0, pedido: 0, llegando: 0, recibido: 0, entregado: 0, cerrado: 0, fallido: 0,
        'closed-all': 0, 'closed-completada': 0, 'closed-abandonada': 0, 'closed-fallida': 0,
    };
    _state.items.forEach(it => {
        if (it.attention) return; // fuera de la tabla mientras esté en atención especial
        if (isResolved(it)) {
            counts.cerrado++;
            counts['closed-all']++;
            counts['closed-' + closeOutcome(it)]++;
        } else {
            counts.all++;
            counts[it.status] = (counts[it.status] || 0) + 1;
        }
    });
    document.querySelectorAll('.wf-count').forEach(el => {
        const k = el.getAttribute('data-count');
        el.textContent = counts[k] ?? 0;
    });
}

// El orden elegido se conserva entre sesiones (por dispositivo)
function restoreSort() {
    const k = localStorage.getItem(SORT_KEY);
    const d = localStorage.getItem(SORT_DIR_KEY);
    if (k) _state.sortKey = k;
    if (d === 'asc' || d === 'desc') _state.sortDir = d;
}
function saveSort() {
    localStorage.setItem(SORT_KEY, _state.sortKey);
    localStorage.setItem(SORT_DIR_KEY, _state.sortDir);
}
function updateSortIndicator() {
    document.querySelectorAll('.warranty-table th').forEach(th => {
        th.classList.remove('sorted-asc', 'sorted-desc');
        if (th.getAttribute('data-sort') === _state.sortKey) {
            th.classList.add(_state.sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
        }
    });
}

// Estado badge + "Nº intento" pill when the item continues a failed attempt
function statusCell(it) {
    const prev = getChainAncestors(it).length;
    const pill = prev
        ? `<span class="attempt-pill" title="${prev} intento(s) anterior(es) fallido(s)">${prev + 1}º intento</span>`
        : '';
    return `<span class="status-badge status-${it.status}">${statusLabel(it.status)}</span>${pill}`;
}

// "Cómo acabó" badge for resolved items, with a short detail line underneath
function outcomeCell(it) {
    const o = closeOutcome(it);
    if (o === 'completada') {
        return `<div class="outcome-cell"><span class="status-badge outcome-completada">Completada</span></div>`;
    }
    if (o === 'abandonada') {
        return `<div class="outcome-cell"><span class="status-badge outcome-abandonada">Abandonada</span><span class="outcome-sub">Sale a venta</span></div>`;
    }
    let sub;
    if (hasRetryChild(it)) sub = 'Reintentada';
    else if (it.archiveReason === 'none') sub = '<span class="outcome-sub--warn">Solución no especificada</span>';
    else sub = escapeHtml(ARCHIVE_REASONS[it.archiveReason] || 'Sin reintento');
    return `<div class="outcome-cell"><span class="status-badge outcome-fallida">Fallida</span><span class="outcome-sub">${sub}</span></div>`;
}

function renderTable() {
    renderAttentionGrid();
    updateCounts();
    updateSortIndicator();
    const closedView = _state.filter === 'cerrado';
    $('warrantySubFilters').hidden = !closedView;
    document.querySelectorAll('.wf-sub').forEach(c => {
        c.classList.toggle('active', c.getAttribute('data-sub') === _state.closedSub);
    });
    const statusTh = document.querySelector('.warranty-table th[data-sort="status"]');
    if (statusTh) statusTh.textContent = closedView ? 'Cómo acabó' : 'Estado';
    const tbody = $('warrantyTbody');
    const items = applyFilters();
    const empty = $('warrantyEmpty');
    const table = $('warrantyTable');
    if (_state.items.length === 0) {
        empty.hidden = false;
        table.style.display = 'none';
        tbody.innerHTML = '';
        return;
    }
    empty.hidden = true;
    table.style.display = '';

    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center;padding:1.5rem;color:var(--color-text-lighter)">Sin resultados con estos filtros.</td></tr>`;
        return;
    }

    tbody.innerHTML = items.map(it => {
        const stale = (it.status === 'pedido' || it.status === 'llegando') && daysSince(it.requestDate) >= STALE_DAYS;
        const incomplete = !it.umid || !it.boxId;
        return `
        <tr class="${stale ? 'stale' : ''}" data-id="${it.id}">
            <td>${closedView ? outcomeCell(it) : statusCell(it)}</td>
            <td class="col-copy">${copyCell(it.umid, 'UMID', incomplete)}</td>
            <td>${escapeHtml(it.boxName || '')}</td>
            <td class="col-copy">${copyCell(it.boxId, 'Box ID', incomplete)}</td>
            <td>${it.testOrder ? escapeHtml(it.testOrder) : '<span class="muted">—</span>'}</td>
            <td>${escapeHtml(it.sourceStore || '')}</td>
            <td>${fmtDate(it.requestDate) || '<span class="muted">—</span>'}</td>
            <td>${escapeHtml(it.requestedBy || '')}</td>
            <td>${fmtDate(it.receivedDate) || '<span class="muted">—</span>'}</td>
            <td>${fmtDate(it.deliveredDate) || '<span class="muted">—</span>'}</td>
            <td class="col-icon ${it.comments ? 'has-icon' : ''}" title="${it.comments ? 'Tiene comentarios' : ''}">${it.comments ? ICON_COMMENT : ''}</td>
            ${(() => {
                const calls = it.calls || [];
                if (!calls.length) return `<td class="col-icon"></td>`;
                const contacted = calls.some(c => c.success);
                const cls = contacted ? 'has-contact' : 'no-contact';
                const tip = `${calls.length} llamada(s) · ${contacted ? 'contacto realizado' : 'sin contacto'}`;
                return `<td class="col-icon has-icon ${cls}" title="${tip}">${ICON_PHONE}</td>`;
            })()}
            <td class="col-icon">
                <button class="icon-btn flag-btn" data-flag-id="${it.id}" title="Marcar como atención especial" aria-label="Marcar como atención especial">${ICON_FLAG}</button>
            </td>
        </tr>`;
    }).join('');
}

const ICON_COMMENT = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
const ICON_PHONE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
const ICON_FLAG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`;

// === Special attention grid ===
// Marking an item pulls it out of the table entirely (any filter, any search)
// and shows it here instead. Unmarking puts it straight back where it belongs
// according to whatever filter/sort is active — no position to "remember".
function renderAttentionGrid() {
    const wrap = $('attnSection');
    const items = _state.items.filter(it => it.attention);
    if (items.length === 0) {
        wrap.hidden = true;
        wrap.innerHTML = '';
        return;
    }
    wrap.hidden = false;
    wrap.innerHTML = `
        <div class="attn-head">
            ${ICON_FLAG}
            <span class="attn-title">Atención especial</span>
            <span class="attn-count">${items.length}</span>
        </div>
        <div class="attn-grid">
            ${items.map(it => `
                <article class="attn-card" data-id="${it.id}">
                    <div class="attn-card-top">
                        <div>
                            <div class="attn-card-name">${escapeHtml(it.boxName || '(sin nombre)')}</div>
                            <div class="attn-card-meta">${escapeHtml(it.boxId || '—')}</div>
                        </div>
                        <button class="attn-unflag" data-unflag-id="${it.id}" title="Quitar de atención especial" aria-label="Quitar de atención especial">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        </button>
                    </div>
                    <span class="status-badge status-${it.status}">${statusLabel(it.status)}</span>
                    ${it.attentionNote ? `<div class="attn-note">${escapeHtml(it.attentionNote)}</div>` : ''}
                    <div class="attn-card-foot">
                        <span>${escapeHtml(it.sourceStore || '')}</span>
                        <span>${fmtDate(it.requestDate) || '—'}</span>
                    </div>
                </article>
            `).join('')}
        </div>
    `;
}

async function flagItem(id) {
    const it = getItem(id);
    if (!it) return;
    const note = prompt('¿Por qué necesita atención especial? (opcional)', '');
    if (note === null) return; // cancelado
    it.attention = true;
    it.attentionNote = note.trim();
    touchUpdated(it);
    await persist();
    renderTable();
}

async function unflagItem(id) {
    const it = getItem(id);
    if (!it) return;
    it.attention = false;
    it.attentionNote = '';
    touchUpdated(it);
    await persist();
    renderTable();
    if (_state.selectedId === id) renderDetail();
}

function copyCell(value, label, incomplete) {
    if (!value) {
        return `<span class="copy-missing${incomplete ? ' copy-missing--warn' : ''}" title="${label} sin rellenar">—</span>`;
    }
    const v = escapeHtml(value);
    return `<button class="copy-btn${incomplete ? ' copy-btn--warn' : ''}" data-copy="${v}" title="Copiar ${label}: ${v}" aria-label="Copiar ${label}">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
    </button>`;
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
}

// === Modal: new / edit ===
function openModal(prefill) {
    const form = $('warrantyForm');
    destroyFlatpickrs(form);
    form.reset();
    $('warrantyModalTitle').textContent = prefill && prefill.id ? 'Editar garantía' : 'Nueva garantía';
    form.dataset.editId = prefill && prefill.id ? prefill.id : '';
    form.dataset.retryOf = prefill && prefill.retryOfId ? prefill.retryOfId : '';

    // Populate source store dropdown
    const sel = $('wfSourceStore');
    sel.innerHTML = '<option value="">— Seleccionar —</option>' +
        ALL_STORES.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

    if (prefill) {
        form.umid.value = prefill.umid || '';
        form.sourceStore.value = prefill.sourceStore || '';
        form.boxId.value = prefill.boxId || '';
        form.boxName.value = prefill.boxName || '';
        form.requestDate.value = prefill.requestDate || todayISO();
        form.requestedBy.value = prefill.requestedBy || '';
        form.inStore.checked = !!prefill.inStore;
        form.testOrder.value = prefill.testOrder || '';
        form.comments.value = prefill.comments || '';
    } else {
        form.requestDate.value = todayISO();
    }
    toggleTestOrderField();
    $('warrantyModalOverlay').classList.add('open');
    initDatePickers(form);
    setTimeout(() => form.umid.focus(), 50);
}

function closeModal() {
    $('warrantyModalOverlay').classList.remove('open');
}

function toggleTestOrderField() {
    const wrap = $('wfTestOrderWrap');
    wrap.hidden = !$('wfInStore').checked;
}

async function handleFormSubmit(e) {
    e.preventDefault();
    const form = $('warrantyForm');
    const editId = form.dataset.editId;
    const retryOf = form.dataset.retryOf;
    const inStore = form.inStore.checked;
    const data = {
        umid: form.umid.value.trim(),
        sourceStore: form.sourceStore.value,
        boxId: form.boxId.value.trim(),
        boxName: form.boxName.value.trim(),
        requestDate: form.requestDate.value,
        requestedBy: form.requestedBy.value.trim(),
        inStore: inStore,
        testOrder: inStore ? form.testOrder.value.trim() : '',
        comments: form.comments.value.trim(),
    };

    const now = new Date().toISOString();
    if (editId) {
        const idx = _state.items.findIndex(it => it.id === editId);
        if (idx >= 0) _state.items[idx] = { ..._state.items[idx], ...data, updatedAt: now };
    } else {
        const item = {
            id: uuid(),
            status: 'pedido',
            createdAt: now,
            updatedAt: now,
            calls: [],
            ...data,
        };
        if (retryOf) item.retryOfId = retryOf;
        _state.items.push(item);
        _state.selectedId = item.id;
    }

    await persist();
    closeModal();
    renderTable();
    if (_state.selectedId) renderDetail();
}

// === Detail panel ===
function openDetail(id) {
    _state.selectedId = id;
    exitEdit();
    renderDetail();
    $('warrantyDetailOverlay').classList.add('open');
    document.body.classList.add('detail-open');
    // Background refresh so what you see is fresh from Firestore
    refresh();
}

function closeDetail() {
    _state.selectedId = null;
    exitEdit();
    $('warrantyDetailOverlay').classList.remove('open');
    document.body.classList.remove('detail-open');
}

// === Layout (side / bottom) ===
const LAYOUT_ICONS = {
    side: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="15" x2="21" y2="15"/></svg>`,
    bottom: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="15" y1="4" x2="15" y2="20"/></svg>`,
};

function getStoredBottomH() {
    const v = parseInt(localStorage.getItem(LAYOUT_HEIGHT_KEY));
    if (!isNaN(v) && v >= MIN_BOTTOM_H) return v;
    return Math.floor(window.innerHeight * 0.55);
}

function setBottomHeight(h) {
    document.documentElement.style.setProperty('--wd-bottom-h', h + 'px');
}

function applyLayout() {
    if (_state.layout === 'bottom') {
        document.body.classList.add('layout-bottom');
        setBottomHeight(getStoredBottomH());
    } else {
        document.body.classList.remove('layout-bottom');
    }
    const btn = $('layoutToggle');
    if (btn) {
        // Show icon of the OPPOSITE layout (i.e. what clicking would switch to)
        btn.innerHTML = _state.layout === 'side' ? LAYOUT_ICONS.bottom : LAYOUT_ICONS.side;
        btn.title = _state.layout === 'side'
            ? 'Cambiar a panel inferior (monitor vertical)'
            : 'Cambiar a panel lateral (monitor horizontal)';
    }
}

function toggleLayout() {
    _state.layout = _state.layout === 'side' ? 'bottom' : 'side';
    localStorage.setItem(LAYOUT_KEY, _state.layout);
    applyLayout();
}

function bindResizeHandle() {
    const handle = $('wdResizeHandle');
    if (!handle) return;
    let startY = 0, startH = 0, active = false;

    const getY = (e) => e.touches ? e.touches[0].clientY : e.clientY;

    const onMove = (e) => {
        if (!active) return;
        if (e.cancelable && e.touches) e.preventDefault();
        const dy = startY - getY(e);
        const maxH = window.innerHeight * MAX_BOTTOM_RATIO;
        const h = Math.max(MIN_BOTTOM_H, Math.min(maxH, startH + dy));
        setBottomHeight(h);
    };

    const onUp = () => {
        if (!active) return;
        active = false;
        handle.classList.remove('dragging');
        document.body.style.userSelect = '';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onUp);
        const h = $('warrantyDetail').offsetHeight;
        localStorage.setItem(LAYOUT_HEIGHT_KEY, String(h));
    };

    const onDown = (e) => {
        if (_state.layout !== 'bottom') return;
        active = true;
        startY = getY(e);
        startH = $('warrantyDetail').offsetHeight;
        handle.classList.add('dragging');
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onUp);
    };

    handle.addEventListener('mousedown', onDown);
    handle.addEventListener('touchstart', onDown, { passive: true });
}

function getItem(id) {
    return _state.items.find(it => it.id === id);
}

function renderDetail() {
    const id = _state.selectedId;
    const it = getItem(id);
    const wd = $('wdContent');
    destroyFlatpickrs(wd);
    if (!it) { wd.innerHTML = ''; return; }

    const actions = renderActions(it);
    const retryChain = renderRetryChain(it);

    wd.innerHTML = `
        <div class="wd-header">
            <div class="wd-header-left">
                ${isResolved(it) ? outcomeCell(it) : statusCell(it)}
                <span class="wd-title">${escapeHtml(it.boxName || '(sin nombre)')}</span>
            </div>
            <div class="wd-header-actions">
                <button class="wd-flag-toggle ${it.attention ? 'active' : ''}" id="wdFlagToggle" title="${it.attention ? 'Quitar de atención especial' : 'Marcar como atención especial'}" aria-label="${it.attention ? 'Quitar de atención especial' : 'Marcar como atención especial'}">
                    ${ICON_FLAG}
                </button>
                <button class="wd-close" id="wdClose">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"/>
                        <line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>
        </div>
        <div class="wd-body">
            ${it.attention ? renderAttentionSection(it) : ''}
            ${actions ? `<div class="wd-actions">${actions}</div>` : ''}
            ${renderAbandonForm(it)}
            ${renderArchiveForm(it)}
            ${renderLinkForm(it)}
            ${retryChain}
            ${renderAbandonSection(it)}
            ${renderRequestSection(it)}
            ${renderArrivingSection(it)}
            ${renderReceptionSection(it)}
            ${renderCallsSection(it)}
            ${renderDeliverySection(it)}
            ${renderDefectiveSection(it)}
            ${it.status === 'fallido' ? renderFailureSection(it) : ''}
            ${renderArchiveSection(it)}
            ${renderCommentsSection(it)}
            <div class="wd-footer">
                <span class="wd-meta">Creado ${fmtDateTime(it.createdAt)}</span>
                <button class="btn-link-danger" id="wdDelete">Eliminar garantía</button>
            </div>
        </div>
    `;

    // Bind events
    $('wdClose').addEventListener('click', closeDetail);
    $('wdFlagToggle').addEventListener('click', () => toggleAttention(it));
    $('wdDelete').addEventListener('click', () => deleteItem(it.id));
    bindDetailEvents(it);
    initDatePickers(wd);

    // When entering edit mode, scroll the editing card to the top of the panel
    if (_state.editMode) {
        const editingSection = wd.querySelector('.wd-mini-form')?.closest('.wd-section');
        if (editingSection) {
            requestAnimationFrame(() => {
                editingSection.scrollIntoView({ block: 'start', behavior: 'smooth' });
            });
        }
    } else {
        wd.scrollTop = 0;
    }
}

function renderActions(it) {
    const a = [];
    if (it.status === 'pedido') {
        a.push(`<button class="btn btn-accent btn-sm" data-action="mark-arriving">Marcar llegando</button>`);
        a.push(`<button class="btn btn-secondary btn-sm" data-action="mark-received">Marcar recibido</button>`);
        a.push(`<button class="btn btn-secondary btn-sm" data-action="mark-failed">Marcar fallido</button>`);
    } else if (it.status === 'llegando') {
        a.push(`<button class="btn btn-accent btn-sm" data-action="mark-received">Marcar recibido</button>`);
        a.push(`<button class="btn btn-secondary btn-sm" data-action="mark-failed">Marcar fallido</button>`);
    } else if (it.status === 'recibido') {
        a.push(`<button class="btn btn-accent btn-sm" data-action="mark-delivered">Marcar entregado</button>`);
        a.push(`<button class="btn btn-warn-soft btn-sm" data-action="abandon" title="El cliente no lo recoge: se cierra y la unidad sale a la venta">Cerrar por abandono</button>`);
    } else if (it.status === 'entregado') {
        a.push(`<button class="btn btn-accent btn-sm" data-action="close-case">Cerrar caso</button>`);
    } else if (it.status === 'fallido' && !it.archived && !hasRetryChild(it)) {
        a.push(`<button class="btn btn-accent btn-sm" data-action="retry">Generar nuevo intento</button>`);
        a.push(`<button class="btn btn-danger-soft btn-sm" data-action="archive">Cerrar sin reintento</button>`);
    }
    // Enlazar a mano intentos que se crearon por separado (solo si hay con qué)
    if (!_state.editMode && linkCandidates(it).length) {
        a.push(it.status === 'fallido'
            ? `<button class="btn btn-secondary btn-sm" data-action="link">Vincular con intento existente</button>`
            : `<button class="btn btn-secondary btn-sm" data-action="link">Vincular a fallido anterior</button>`);
    }
    const rev = revertTarget(it);
    if (rev && !hasRetryChild(it)) {
        const label = rev.label || `Revertir a ${statusLabel(rev.status)}`;
        a.push(`<button class="btn btn-revert btn-sm" data-action="revert-status" title="Volver al estado anterior">← ${label}</button>`);
    }
    return a.join('');
}

function renderAttentionSection(it) {
    return `<div class="wd-section" style="background:#fffbeb;border-color:#fde68a">
        <h4 style="color:#b45309">Atención especial <button class="wd-section-edit" data-action="edit-attention-note" style="color:#b45309">Editar nota</button></h4>
        <div class="wd-comments">${it.attentionNote ? escapeHtml(it.attentionNote) : '<span class="wd-empty-line">Sin nota.</span>'}</div>
        <div class="wd-mini-actions" style="margin-top:0.5rem;display:flex;justify-content:flex-end">
            <button class="btn btn-secondary btn-sm" data-action="unflag-attention">Quitar de atención especial</button>
        </div>
    </div>`;
}

async function toggleAttention(it) {
    if (it.attention) {
        it.attention = false;
        it.attentionNote = '';
    } else {
        const note = prompt('¿Por qué necesita atención especial? (opcional)', '');
        if (note === null) return; // cancelado
        it.attention = true;
        it.attentionNote = note.trim();
    }
    touchUpdated(it);
    await persist();
    renderTable();
    renderDetail();
}

// Full attempt history (backwards) plus, for a retried fallido, a jump to the live attempt
function renderRetryChain(it) {
    let html = '';
    const prev = getChainAncestors(it);
    if (prev.length) {
        html += `<div class="wd-section" style="background:#fffbeb;border-color:#fde68a">
            <h4>Intentos anteriores (${prev.length}) <button class="wd-section-edit" data-action="unlink" title="Quitar el vínculo con el intento anterior">Desvincular</button></h4>
            <ul class="wd-chain">
                ${prev.map((p, i) => `<li>
                    <span class="attempt-pill attempt-pill--fail">${i + 1}º</span>
                    <button class="wd-retry-link" data-action="open-item" data-target-id="${p.id}">${escapeHtml(p.sourceStore || '?')}, ${fmtDate(p.requestDate)}</button>
                    ${p.failedReason ? `<span class="wd-chain-reason">· ${escapeHtml(p.failedReason)}</span>` : ''}
                </li>`).join('')}
            </ul>
        </div>`;
    }
    if (it.status === 'fallido' && hasRetryChild(it)) {
        const leaf = getChainLeaf(it);
        html += `<div class="wd-section">
            <h4>Se reintentó</h4>
            <button class="wd-retry-link" data-action="open-item" data-target-id="${leaf.id}">Ir al intento vigente (${escapeHtml(leaf.sourceStore || '?')}, ${statusLabel(leaf.status).toLowerCase()})</button>
        </div>`;
    }
    return html;
}

function renderAbandonForm(it) {
    if (it.status !== 'recibido' || _state.editMode !== 'abandon') return '';
    return `<div class="wd-section" style="background:#fffbeb;border-color:#fde68a">
        <h4 style="color:#b45309">Cerrar por abandono <button class="wd-section-edit" data-edit-cancel="abandon">Cancelar</button></h4>
        <p class="wd-form-hint">El cliente no ha recogido el artículo. La garantía se cierra y la unidad sale a la venta.</p>
        <div class="wd-mini-form">
            <label>Fecha <input type="date" data-edit="closedDate" value="${todayISO()}"></label>
            <label>Cerrado por <input type="text" data-edit="closedBy" value="" placeholder="Nombre"></label>
            <label class="full">Nota (opcional) <textarea data-edit="closeNote" rows="2" placeholder="Ej.: 4 llamadas sin respuesta desde agosto"></textarea></label>
            <div class="wd-mini-actions">
                <button class="btn btn-warn-soft btn-sm" data-action="save-abandon">Cerrar por abandono</button>
            </div>
        </div>
    </div>`;
}

function renderAbandonSection(it) {
    if (it.status !== 'cerrado' || it.closeReason !== 'abandono') return '';
    return `<div class="wd-section" style="background:#fffbeb;border-color:#fde68a">
        <h4 style="color:#b45309">Cerrado por abandono · sale a venta</h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">Fecha</span><span class="val">${fmtDate(it.closedDate) || '—'}</span></div>
            <div class="wd-row"><span class="lbl">Cerrado por</span><span class="val">${escapeHtml(it.closedBy || '—')}</span></div>
        </div>
        ${it.closeNote ? `<div class="wd-comments" style="margin-top:0.4rem">${escapeHtml(it.closeNote)}</div>` : ''}
    </div>`;
}

function renderArchiveForm(it) {
    if (it.status !== 'fallido' || _state.editMode !== 'archive') return '';
    return `<div class="wd-section" style="border-color:#fecaca">
        <h4 style="color:#b91c1c">Cerrar sin reintento <button class="wd-section-edit" data-edit-cancel="archive">Cancelar</button></h4>
        <p class="wd-form-hint">No se va a pedir otra unidad. El caso sale de Activas y queda en Cerrado › Fallidas.</p>
        <div class="wd-mini-form">
            <fieldset class="wd-radio-group full">
                <legend>¿Cómo se resolvió con el cliente?</legend>
                <label><input type="radio" name="archiveReason" data-edit="archiveReason" value="voucher"> Refund (voucher)</label>
                <label><input type="radio" name="archiveReason" data-edit="archiveReason" value="cash"> Refund (cash)</label>
                <label class="wd-radio-warn"><input type="radio" name="archiveReason" data-edit="archiveReason" value="none"> Solución no especificada <span>(evitar)</span></label>
            </fieldset>
            <label>Fecha <input type="date" data-edit="archivedDate" value="${todayISO()}"></label>
            <label>Por <input type="text" data-edit="archivedBy" value="" placeholder="Nombre"></label>
            <label class="full">Nota (opcional) <textarea data-edit="archiveNote" rows="2" placeholder="Ej.: cliente acepta vale"></textarea></label>
            <div class="wd-mini-actions">
                <button class="btn btn-danger-soft btn-sm" data-action="save-archive">Cerrar fallido</button>
            </div>
        </div>
    </div>`;
}

function renderArchiveSection(it) {
    if (it.status !== 'fallido' || !it.archived) return '';
    const unspecified = it.archiveReason === 'none';
    return `<div class="wd-section">
        <h4>Cerrado sin reintento</h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">Resolución</span><span class="val" ${unspecified ? 'style="color:#b45309"' : ''}>${escapeHtml(ARCHIVE_REASONS[it.archiveReason] || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Fecha</span><span class="val">${fmtDate(it.archivedDate) || '—'}</span></div>
            <div class="wd-row"><span class="lbl">Por</span><span class="val">${escapeHtml(it.archivedBy || '—')}</span></div>
        </div>
        ${it.archiveNote ? `<div class="wd-comments" style="margin-top:0.4rem">${escapeHtml(it.archiveNote)}</div>` : ''}
    </div>`;
}

function renderLinkForm(it) {
    if (_state.editMode !== 'link') return '';
    const cands = linkCandidates(it);
    const fromFailed = it.status === 'fallido';
    return `<div class="wd-section">
        <h4>${fromFailed ? 'Vincular con el intento nuevo' : 'Vincular a un fallido anterior'} <button class="wd-section-edit" data-edit-cancel="link">Cancelar</button></h4>
        <p class="wd-form-hint">${fromFailed
            ? 'Elige la garantía que se pidió para sustituir a esta. Este fallido pasará a Cerrado.'
            : 'Elige el fallido al que sustituye esta garantía. Ese fallido pasará a Cerrado.'}</p>
        <div class="wd-mini-form">
            ${cands.length ? `<div class="wd-link-list full">
                ${cands.map(({ item: x, match }, i) => `<label class="wd-link-option">
                    <input type="radio" name="linkTarget" data-edit="linkTarget" value="${x.id}" ${i === 0 ? 'checked' : ''}>
                    <span>
                        <span class="wd-link-name">${escapeHtml(x.boxName || '(sin nombre)')}${match ? ' <span class="wd-link-match">Mismo artículo</span>' : ''}</span>
                        <span class="wd-link-meta">${statusLabel(x.status)} · ${escapeHtml(x.sourceStore || '?')} · pedido ${fmtDate(x.requestDate) || '—'}</span>
                    </span>
                </label>`).join('')}
            </div>` : '<p class="wd-empty-line full">No hay garantías que se puedan vincular.</p>'}
            <div class="wd-mini-actions">
                ${cands.length ? '<button class="btn btn-accent btn-sm" data-action="save-link">Vincular</button>' : ''}
            </div>
        </div>
    </div>`;
}

function renderRequestSection(it) {
    const editing = _state.editMode === 'request';
    if (editing) {
        return `<div class="wd-section">
            <h4>Pedido <button class="wd-section-edit" data-edit-cancel="request">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label class="full">UMID <input type="text" data-edit="umid" value="${escapeHtml(it.umid || '')}"></label>
                <label class="full">Tienda origen
                    <select data-edit="sourceStore">
                        ${ALL_STORES.map(s => `<option value="${escapeHtml(s)}" ${s === it.sourceStore ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
                    </select>
                </label>
                <label>Box ID <input type="text" data-edit="boxId" value="${escapeHtml(it.boxId || '')}"></label>
                <label>Box Name <input type="text" data-edit="boxName" value="${escapeHtml(it.boxName || '')}"></label>
                <label>Fecha pedido <input type="date" data-edit="requestDate" value="${it.requestDate || ''}"></label>
                <label>Pedido por <input type="text" data-edit="requestedBy" value="${escapeHtml(it.requestedBy || '')}"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-request">Guardar</button>
                </div>
            </div>
        </div>`;
    }
    return `<div class="wd-section">
        <h4>Pedido <button class="wd-section-edit" data-edit="request">Editar</button></h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">UMID</span><span class="val">${escapeHtml(it.umid || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Tienda origen</span><span class="val">${escapeHtml(it.sourceStore || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Box ID</span><span class="val">${escapeHtml(it.boxId || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Box Name</span><span class="val">${escapeHtml(it.boxName || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Fecha pedido</span><span class="val">${fmtDate(it.requestDate) || '—'}</span></div>
            <div class="wd-row"><span class="lbl">Pedido por</span><span class="val">${escapeHtml(it.requestedBy || '—')}</span></div>
        </div>
    </div>`;
}

function renderArrivingSection(it) {
    // Mini-form launched from the "Marcar llegando" button while still pedido
    if (it.status === 'pedido' && _state.editMode === 'arrive') {
        return `<div class="wd-section">
            <h4>Llegando <button class="wd-section-edit" data-edit-cancel="arrive">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label class="full">Fecha en camino <input type="date" data-edit="arrivingDate" value="${todayISO()}"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-arrived">Guardar</button>
                </div>
            </div>
        </div>`;
    }
    // Hide the section until the item has actually passed through llegando
    if (it.status === 'pedido') return '';
    if (!it.arrivingDate && it.status !== 'llegando') return '';

    if (_state.editMode === 'arriving') {
        return `<div class="wd-section">
            <h4>Llegando <button class="wd-section-edit" data-edit-cancel="arriving">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label class="full">Fecha en camino <input type="date" data-edit="arrivingDate" value="${it.arrivingDate || ''}"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-arriving">Guardar</button>
                </div>
            </div>
        </div>`;
    }
    return `<div class="wd-section">
        <h4>Llegando <button class="wd-section-edit" data-edit="arriving">Editar</button></h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">Fecha en camino</span><span class="val">${fmtDate(it.arrivingDate) || '—'}</span></div>
        </div>
    </div>`;
}

function renderReceptionSection(it) {
    if (it.status === 'pedido' || it.status === 'llegando') {
        if (_state.editMode === 'receive') {
            return `<div class="wd-section">
                <h4>Recepción <button class="wd-section-edit" data-edit-cancel="receive">Cancelar</button></h4>
                <div class="wd-mini-form">
                    <label>Fecha recepción <input type="date" data-edit="receivedDate" value="${todayISO()}"></label>
                    <label>Recibido por <input type="text" data-edit="receivedBy" value="" placeholder="Nombre"></label>
                    <div class="wd-mini-actions">
                        <button class="btn btn-accent btn-sm" data-action="save-received">Guardar recepción</button>
                    </div>
                </div>
            </div>`;
        }
        return '';
    }
    const editing = _state.editMode === 'reception';
    if (editing) {
        return `<div class="wd-section">
            <h4>Recepción <button class="wd-section-edit" data-edit-cancel="reception">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label>Fecha recepción <input type="date" data-edit="receivedDate" value="${it.receivedDate || ''}"></label>
                <label>Recibido por <input type="text" data-edit="receivedBy" value="${escapeHtml(it.receivedBy || '')}"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-reception">Guardar</button>
                </div>
            </div>
        </div>`;
    }
    return `<div class="wd-section">
        <h4>Recepción <button class="wd-section-edit" data-edit="reception">Editar</button></h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">Fecha</span><span class="val">${fmtDate(it.receivedDate) || '—'}</span></div>
            <div class="wd-row"><span class="lbl">Recibido por</span><span class="val">${escapeHtml(it.receivedBy || '—')}</span></div>
        </div>
    </div>`;
}

function renderCallsSection(it) {
    const calls = (it.calls || []).slice().sort((a, b) => (a.datetime || '').localeCompare(b.datetime || ''));
    return `<div class="wd-section">
        <h4>Llamadas al cliente <span style="color:var(--color-text-lighter);font-weight:500">${calls.length}</span></h4>
        ${calls.length === 0 ? '<p class="wd-empty-line">Sin llamadas registradas.</p>' : `
        <ul class="wd-calls">
            ${calls.map((c, i) => `
                <li class="wd-call" data-call-i="${i}">
                    <span class="wd-call-time">
                        <input type="datetime-local" data-call-time="${i}" value="${(c.datetime || '').slice(0,16)}">
                    </span>
                    <button class="wd-call-success ${c.success ? 'yes' : 'no'}" data-call-toggle="${i}">${c.success ? 'Sí contactó' : 'No contactó'}</button>
                    <button class="wd-call-del" data-call-del="${i}" title="Eliminar">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="3 6 5 6 21 6"/>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                        </svg>
                    </button>
                </li>`).join('')}
        </ul>`}
        <button class="wd-call-add" data-action="add-call">+ Añadir llamada</button>
    </div>`;
}

function renderDeliverySection(it) {
    if (it.status === 'pedido' || it.status === 'fallido') return '';
    if (it.status === 'recibido' && _state.editMode === 'deliver') {
        return `<div class="wd-section">
            <h4>Entrega <button class="wd-section-edit" data-edit-cancel="deliver">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label>Fecha entrega <input type="date" data-edit="deliveredDate" value="${todayISO()}"></label>
                <label>Entregado por <input type="text" data-edit="deliveredBy" value="" placeholder="Nombre"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-delivered">Guardar entrega</button>
                </div>
            </div>
        </div>`;
    }
    if (it.status === 'recibido') return '';
    const editing = _state.editMode === 'delivery';
    if (editing) {
        return `<div class="wd-section">
            <h4>Entrega <button class="wd-section-edit" data-edit-cancel="delivery">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label>Fecha entrega <input type="date" data-edit="deliveredDate" value="${it.deliveredDate || ''}"></label>
                <label>Entregado por <input type="text" data-edit="deliveredBy" value="${escapeHtml(it.deliveredBy || '')}"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-delivery">Guardar</button>
                </div>
            </div>
        </div>`;
    }
    return `<div class="wd-section">
        <h4>Entrega <button class="wd-section-edit" data-edit="delivery">Editar</button></h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">Fecha</span><span class="val">${fmtDate(it.deliveredDate) || '—'}</span></div>
            <div class="wd-row"><span class="lbl">Entregado por</span><span class="val">${escapeHtml(it.deliveredBy || '—')}</span></div>
        </div>
    </div>`;
}

function renderDefectiveSection(it) {
    // Close-case mini-form (only when entregado + editMode='close')
    if (it.status === 'entregado' && _state.editMode === 'close') {
        return `<div class="wd-section">
            <h4>Cerrar caso <button class="wd-section-edit" data-edit-cancel="close">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label>Fecha cierre <input type="date" data-edit="closedDate" value="${todayISO()}"></label>
                <label>Cerrado por <input type="text" data-edit="closedBy" value="" placeholder="Nombre"></label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-close">Confirmar cierre</button>
                </div>
            </div>
        </div>`;
    }

    // Edit mode for the defective fields
    if (_state.editMode === 'defective') {
        const t = it.processingType || '';
        return `<div class="wd-section">
            <h4>Defectuoso del cliente <button class="wd-section-edit" data-edit-cancel="defective">Cancelar</button></h4>
            <div class="wd-mini-form">
                <label class="full" style="flex-direction:row;align-items:center;gap:0.5rem;font-weight:500;text-transform:none;letter-spacing:0;font-size:0.82rem;color:var(--color-text);cursor:pointer">
                    <input type="checkbox" data-edit="inStore" ${it.inStore ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer">
                    <span>El defectuoso queda en tienda</span>
                </label>
                <label class="full">Test Order <input type="text" data-edit="testOrder" value="${escapeHtml(it.testOrder || '')}" placeholder="Solo si queda en tienda"></label>
                <label>Fecha de venta <input type="date" data-edit="saleDate" value="${it.saleDate || ''}"></label>
                <label>Tipo de procesamiento
                    <select data-edit="processingType">
                        <option value="" ${!t ? 'selected' : ''}>—</option>
                        <option value="RMA_EXT" ${t === 'RMA_EXT' ? 'selected' : ''}>RMA — Garantía externa</option>
                        <option value="RMA_INT" ${t === 'RMA_INT' ? 'selected' : ''}>RMA — Garantía interna</option>
                        <option value="RTO" ${t === 'RTO' ? 'selected' : ''}>RTO</option>
                    </select>
                </label>
                <label class="full" title="Solo para casos de RTO a franquicia">Tienda destino RTO <input type="text" data-edit="processingStore" value="${escapeHtml(it.processingStore || '')}" placeholder="Tienda o proveedor"></label>
                <label class="full">Investigado / cubierto por <input type="text" data-edit="investigatedBy" value="${escapeHtml(it.investigatedBy || '')}"></label>
                <label class="full">Descripción del defecto
                    <textarea data-edit="defectDescription" rows="3" placeholder="Detalles para agilizar el procesamiento">${escapeHtml(it.defectDescription || '')}</textarea>
                </label>
                <div class="wd-mini-actions">
                    <button class="btn btn-accent btn-sm" data-action="save-defective">Guardar</button>
                </div>
            </div>
        </div>`;
    }

    // Display mode
    const processingDisplay = it.processingType
        ? processingTypeLabel(it.processingType)
        : (it.defectiveProcessed ? processingTypeLabel(it.defectiveProcessed) : '—');

    // Abandono tiene su propio bloque (renderAbandonSection)
    const closingBlock = (it.status === 'cerrado' && it.closeReason !== 'abandono')
        ? `<div class="wd-grid" style="margin-top:0.5rem;padding-top:0.5rem;border-top:1px dashed var(--color-border)">
                <div class="wd-row"><span class="lbl">Cerrado</span><span class="val">${fmtDate(it.closedDate || it.defectiveProcessedDate) || '—'}</span></div>
                <div class="wd-row"><span class="lbl">Cerrado por</span><span class="val">${escapeHtml(it.closedBy || it.defectiveProcessedBy || '—')}</span></div>
           </div>`
        : '';

    return `<div class="wd-section">
        <h4>Defectuoso del cliente <button class="wd-section-edit" data-edit="defective">Editar</button></h4>
        <div class="wd-grid">
            <div class="wd-row"><span class="lbl">Queda en tienda</span><span class="val">${it.inStore ? 'Sí' : 'No'}</span></div>
            <div class="wd-row"><span class="lbl">Test Order</span><span class="val ${it.testOrder ? '' : 'muted'}">${escapeHtml(it.testOrder || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Fecha de venta</span><span class="val ${it.saleDate ? '' : 'muted'}">${fmtDate(it.saleDate) || '—'}</span></div>
            <div class="wd-row"><span class="lbl">Tipo</span><span class="val ${it.processingType || it.defectiveProcessed ? '' : 'muted'}">${processingDisplay}</span></div>
            <div class="wd-row" title="Solo para casos de RTO a franquicia"><span class="lbl">Tienda destino RTO</span><span class="val ${it.processingStore ? '' : 'muted'}">${escapeHtml(it.processingStore || '—')}</span></div>
            <div class="wd-row"><span class="lbl">Investigado por</span><span class="val ${it.investigatedBy ? '' : 'muted'}">${escapeHtml(it.investigatedBy || '—')}</span></div>
        </div>
        <div class="wd-row" style="margin-top:0.55rem">
            <span class="lbl">Descripción del defecto</span>
            <div class="wd-comments" style="margin-top:0.3rem">${it.defectDescription ? escapeHtml(it.defectDescription) : '<span class="wd-empty-line">Sin descripción.</span>'}</div>
        </div>
        ${closingBlock}
    </div>`;
}

function renderFailureSection(it) {
    return `<div class="wd-section" style="border-color:#fecaca">
        <h4 style="color:#b91c1c">Motivo del fallo</h4>
        <div class="wd-comments">${escapeHtml(it.failedReason || '—')}</div>
        <p class="wd-meta" style="margin-top:0.4rem">${fmtDate(it.failedDate)}</p>
    </div>`;
}

function renderCommentsSection(it) {
    const editing = _state.editMode === 'comments';
    if (editing) {
        return `<div class="wd-section">
            <h4>Comentarios <button class="wd-section-edit" data-edit-cancel="comments">Cancelar</button></h4>
            <textarea class="wd-comments-edit" rows="3" data-edit="comments">${escapeHtml(it.comments || '')}</textarea>
            <div class="wd-mini-actions" style="margin-top:0.5rem;display:flex;justify-content:flex-end;gap:0.4rem">
                <button class="btn btn-accent btn-sm" data-action="save-comments">Guardar</button>
            </div>
        </div>`;
    }
    return `<div class="wd-section">
        <h4>Comentarios <button class="wd-section-edit" data-edit="comments">Editar</button></h4>
        <div class="wd-comments">${it.comments ? escapeHtml(it.comments) : '<span class="wd-empty-line">Sin comentarios.</span>'}</div>
    </div>`;
}

function bindDetailEvents(it) {
    const wd = $('warrantyDetail');

    wd.querySelectorAll('[data-edit]').forEach(btn => {
        if (btn.tagName !== 'BUTTON') return;
        btn.addEventListener('click', () => {
            beginEdit(btn.getAttribute('data-edit'));
        });
    });

    wd.querySelectorAll('[data-edit-cancel]').forEach(btn => {
        btn.addEventListener('click', () => {
            exitEdit();
            renderDetail();
        });
    });

    wd.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', (e) => handleDetailAction(e, it));
    });

    wd.querySelectorAll('[data-call-toggle]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const i = parseInt(btn.getAttribute('data-call-toggle'));
            const calls = it.calls || [];
            if (calls[i]) {
                calls[i].success = !calls[i].success;
                touchUpdated(it);
                await persist();
                renderTable();
                renderDetail();
            }
        });
    });

    wd.querySelectorAll('[data-call-del]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const i = parseInt(btn.getAttribute('data-call-del'));
            it.calls.splice(i, 1);
            touchUpdated(it);
            await persist();
            renderTable();
            renderDetail();
        });
    });

    wd.querySelectorAll('[data-call-time]').forEach(input => {
        input.addEventListener('change', async () => {
            const i = parseInt(input.getAttribute('data-call-time'));
            if (it.calls[i]) {
                it.calls[i].datetime = input.value;
                touchUpdated(it);
                await persist();
            }
        });
    });
}

function getEditValues() {
    const wd = $('warrantyDetail');
    const out = {};
    wd.querySelectorAll('[data-edit]').forEach(el => {
        if (el.tagName === 'BUTTON') return;
        const key = el.getAttribute('data-edit');
        if (el.type === 'radio') {
            if (el.checked) out[key] = el.value;
        } else if (el.type === 'checkbox') {
            out[key] = el.checked;
        } else {
            out[key] = el.value;
        }
    });
    return out;
}

async function handleDetailAction(e, it) {
    const action = e.currentTarget.getAttribute('data-action');

    // === Edit-mode transitions (capture baseline for conflict detection) ===
    if (action === 'mark-arriving')  { beginEdit('arrive'); return; }
    if (action === 'mark-received')  { beginEdit('receive'); return; }
    if (action === 'mark-delivered') { beginEdit('deliver'); return; }
    if (action === 'close-case')     { beginEdit('close'); return; }
    if (action === 'abandon')        { beginEdit('abandon'); return; }
    if (action === 'archive')        { beginEdit('archive'); return; }
    if (action === 'link')           { beginEdit('link'); return; }

    if (action === 'save-abandon') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.status = 'cerrado';
            target.closeReason = 'abandono';
            target.closedDate = v.closedDate || todayISO();
            target.closedBy = (v.closedBy || '').trim();
            target.closeNote = (v.closeNote || '').trim();
        });
        return;
    }
    if (action === 'save-archive') {
        const v = getEditValues();
        if (!v.archiveReason) {
            alert('Elige cómo se resolvió con el cliente.');
            return;
        }
        await saveGuarded(target => {
            target.archived = true;
            target.archiveReason = v.archiveReason;
            target.archivedDate = v.archivedDate || todayISO();
            target.archivedBy = (v.archivedBy || '').trim();
            target.archiveNote = (v.archiveNote || '').trim();
        });
        return;
    }

    // Linking touches the retryOfId of whichever side is the newer attempt.
    // Validated again against current state in case something changed meanwhile.
    if (action === 'save-link') {
        const v = getEditValues();
        const cand = linkCandidates(it).find(c => c.item.id === v.linkTarget);
        if (!cand) {
            alert('Esa garantía ya no se puede vincular. Refresca e inténtalo de nuevo.');
            return;
        }
        const child = it.status === 'fallido' ? cand.item : it;
        const parent = it.status === 'fallido' ? it : cand.item;
        child.retryOfId = parent.id;
        touchUpdated(child);
        await persist();
        exitEdit();
        renderTable();
        renderDetail();
        return;
    }
    if (action === 'unlink') {
        if (!it.retryOfId) return;
        if (!confirm('¿Quitar el vínculo con el intento anterior?\nEse fallido volverá a Activas › Fallido.')) return;
        delete it.retryOfId;
        touchUpdated(it);
        await persist();
        renderTable();
        renderDetail();
        return;
    }

    if (action === 'revert-status') {
        const tgt = revertTarget(it);
        if (!tgt) return;
        if (hasRetryChild(it)) {
            alert('No se puede revertir: este caso ya tiene un reintento generado.');
            return;
        }
        const question = tgt.label
            ? `¿${tgt.label}? Volverá a Activas › ${statusLabel(tgt.status)}.`
            : `¿Revertir esta garantía al estado "${statusLabel(tgt.status)}"?`;
        if (!confirm(`${question}\nSe limpiarán los datos del estado actual.`)) return;
        captureEditBaseline();
        await saveGuarded(target => {
            target.status = tgt.status;
            tgt.clear.forEach(f => { delete target[f]; });
        });
        return;
    }

    // === Prompt-based transitions ===
    if (action === 'mark-failed') {
        captureEditBaseline();
        const reason = prompt('Motivo del fallo (la tienda origen no lo enviará, etc.):');
        if (!reason) return;
        await saveGuarded(target => {
            target.status = 'fallido';
            target.failedReason = reason.trim();
            target.failedDate = todayISO();
        });
        return;
    }

    // === Mini-form saves (with conflict detection) ===
    if (action === 'save-arrived') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.arrivingDate = v.arrivingDate || todayISO();
            target.status = 'llegando';
        });
        return;
    }
    if (action === 'save-arriving') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.arrivingDate = v.arrivingDate || target.arrivingDate;
        });
        return;
    }
    if (action === 'save-received') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.receivedDate = v.receivedDate || todayISO();
            target.receivedBy = (v.receivedBy || '').trim();
            target.status = 'recibido';
        });
        return;
    }
    if (action === 'save-delivered') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.deliveredDate = v.deliveredDate || todayISO();
            target.deliveredBy = (v.deliveredBy || '').trim();
            target.status = 'entregado';
        });
        return;
    }
    if (action === 'save-close') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.closedDate = v.closedDate || todayISO();
            target.closedBy = (v.closedBy || '').trim();
            target.status = 'cerrado';
        });
        return;
    }
    if (action === 'save-defective') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.inStore = !!v.inStore;
            target.testOrder = target.inStore ? (v.testOrder || '').trim() : '';
            target.saleDate = v.saleDate || '';
            target.processingType = v.processingType || '';
            target.processingStore = (v.processingStore || '').trim();
            target.investigatedBy = (v.investigatedBy || '').trim();
            target.defectDescription = (v.defectDescription || '').trim();
        });
        return;
    }
    if (action === 'save-request') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.umid = (v.umid || '').trim();
            target.sourceStore = v.sourceStore || '';
            target.boxId = (v.boxId || '').trim();
            target.boxName = (v.boxName || '').trim();
            target.requestDate = v.requestDate || target.requestDate;
            target.requestedBy = (v.requestedBy || '').trim();
        });
        return;
    }
    if (action === 'save-reception') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.receivedDate = v.receivedDate || target.receivedDate;
            target.receivedBy = (v.receivedBy || '').trim();
        });
        return;
    }
    if (action === 'save-delivery') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.deliveredDate = v.deliveredDate || target.deliveredDate;
            target.deliveredBy = (v.deliveredBy || '').trim();
        });
        return;
    }
    if (action === 'save-comments') {
        const v = getEditValues();
        await saveGuarded(target => {
            target.comments = (v.comments || '').trim();
        });
        return;
    }

    // === Navigation / modal openers ===
    if (action === 'retry') {
        openModal({
            umid: it.umid,
            boxId: it.boxId,
            boxName: it.boxName,
            sourceStore: '',
            requestDate: todayISO(),
            requestedBy: '',
            inStore: it.inStore,
            testOrder: it.testOrder,
            comments: '',
            retryOfId: it.id,
        });
        return;
    }
    if (action === 'open-item') {
        const targetId = e.currentTarget.getAttribute('data-target-id');
        if (targetId && getItem(targetId)) openDetail(targetId);
        return;
    }

    if (action === 'unflag-attention') {
        it.attention = false;
        it.attentionNote = '';
        touchUpdated(it);
        await persist();
        renderTable();
        renderDetail();
        return;
    }
    if (action === 'edit-attention-note') {
        const note = prompt('Nota de atención especial:', it.attentionNote || '');
        if (note === null) return;
        it.attentionNote = note.trim();
        touchUpdated(it);
        await persist();
        renderDetail();
        return;
    }

    // === Instant mutations (append-only, low collision risk — no conflict check) ===
    if (action === 'add-call') {
        if (!it.calls) it.calls = [];
        it.calls.push({ datetime: nowLocalISO(), success: false });
        touchUpdated(it);
        await persist(); renderTable(); renderDetail();
        return;
    }
}

async function deleteItem(id) {
    const it = getItem(id);
    if (!it) return;
    if (!confirm(`¿Eliminar la garantía de ${it.boxName || it.boxId || it.umid}?`)) return;
    _state.items = _state.items.filter(x => x.id !== id);
    await persist();
    closeDetail();
    renderTable();
}

// === Wiring ===
function bindUI() {
    // Filters
    document.querySelectorAll('.wf-chip[data-filter]').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.wf-chip[data-filter]').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            _state.filter = chip.getAttribute('data-filter');
            _state.closedSub = 'all';
            renderTable();
        });
    });

    // Sub-filtro de Cerrado (cómo acabó)
    document.querySelectorAll('.wf-sub').forEach(chip => {
        chip.addEventListener('click', () => {
            _state.closedSub = chip.getAttribute('data-sub');
            renderTable();
        });
    });

    // Search
    $('warrantySearch').addEventListener('input', (e) => {
        _state.search = e.target.value;
        renderTable();
    });

    // Sort
    document.querySelectorAll('.warranty-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const k = th.getAttribute('data-sort');
            if (_state.sortKey === k) {
                _state.sortDir = _state.sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                _state.sortKey = k;
                // Estado arranca ascendente (de menos a más finalizado); el resto, descendente
                _state.sortDir = (k === 'status') ? 'asc' : 'desc';
            }
            saveSort();
            renderTable();
        });
    });

    // New
    $('btnNewWarranty').addEventListener('click', () => openModal());

    // Layout toggle
    $('layoutToggle').addEventListener('click', toggleLayout);

    // Manual refresh
    $('btnRefresh').addEventListener('click', refresh);

    // Auto-refresh when tab regains focus / visibility
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && getStoreCode()) refresh();
    });

    // Row click → detail (or copy / flag if click was on one of those icon buttons)
    $('warrantyTbody').addEventListener('click', (e) => {
        const copyBtn = e.target.closest('.copy-btn');
        if (copyBtn) {
            e.stopPropagation();
            copyToClipboard(copyBtn);
            return;
        }
        const flagBtn = e.target.closest('.flag-btn');
        if (flagBtn) {
            e.stopPropagation();
            flagItem(flagBtn.getAttribute('data-flag-id'));
            return;
        }
        const tr = e.target.closest('tr');
        if (!tr || !tr.dataset.id) return;
        openDetail(tr.dataset.id);
    });

    // Attention grid: card opens detail, × unflags without opening it
    $('attnSection').addEventListener('click', (e) => {
        const unflagBtn = e.target.closest('.attn-unflag');
        if (unflagBtn) {
            e.stopPropagation();
            unflagItem(unflagBtn.getAttribute('data-unflag-id'));
            return;
        }
        const card = e.target.closest('.attn-card');
        if (card) openDetail(card.getAttribute('data-id'));
    });

    // Modal
    $('warrantyModalClose').addEventListener('click', closeModal);
    $('warrantyFormCancel').addEventListener('click', closeModal);
    $('warrantyForm').addEventListener('submit', handleFormSubmit);
    $('wfInStore').addEventListener('change', toggleTestOrderField);


    // ESC closes panels
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if ($('warrantyModalOverlay').classList.contains('open')) closeModal();
        else if ($('warrantyDetailOverlay').classList.contains('open')) closeDetail();
    });
}

async function init() {
    _state.layout = localStorage.getItem(LAYOUT_KEY) || 'side';
    restoreSort();
    bindUI();
    bindResizeHandle();
    applyLayout();
    await load();
    renderTable();
}

if (getStoreCode()) {
    init();
}
window.addEventListener('storeReady', init);
