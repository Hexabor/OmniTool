// === Cloud persistence ===
const MODULE_ID = 'xfer-reg';
let _saveTimer = null;

function saveState() {
    // Debounce saves to avoid flooding Firestore
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(() => {
        const statuses = {};
        const notes = {};
        tableOutput.querySelectorAll('.status-select').forEach(sel => {
            const key = sel.getAttribute('data-key');
            if (key) statuses[key] = sel.value;
        });
        tableOutput.querySelectorAll('.note-input').forEach(inp => {
            const key = inp.getAttribute('data-key');
            if (key) notes[key] = inp.value.trim();
        });
        saveModuleData(MODULE_ID, {
            csv: _lastCSV || null,
            fileName: _lastFileName || null,
            statuses,
            notes
        }).catch(e => console.error('Save failed:', e));
    }, 500);
}

let _lastCSV = null;
let _lastFileName = null;

// === DOM refs ===
const uploadZone = document.getElementById('uploadZone');
const fileInput = document.getElementById('fileInput');
const fileBar = document.getElementById('fileBar');
const fileBarActions = document.getElementById('fileBarActions');
const fileName = document.getElementById('fileName');
const fileCount = document.getElementById('fileCount');
const btnClear = document.getElementById('btnClear');
const tableOutput = document.getElementById('tableOutput');
const headerProgress = document.getElementById('headerProgress');
const headerProgressFill = document.getElementById('headerProgressFill');
const headerProgressLabel = document.getElementById('headerProgressLabel');
const viewToggle = document.getElementById('viewToggle');
const VIEW_MODES = ['sections', 'stores', 'status'];

function getViewMode() {
    return VIEW_MODES[parseInt(viewToggle.dataset.mode) || 0];
}

const STATUS_OPTIONS = [
    '',
    'Enviado',
    'Vendido en tienda',
    'Ya enviado (RMA...)',
    'Printed cover',
    'Buscando no encontrado',
    'No shipeable',
    'REVISAR'
];

// Escape for safe insertion into HTML text or attribute values
function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

const PRINT_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`;

// Full status label on hover (handy when a long status is clipped by the column).
function updateStatusDisplay(select) {
    select.title = select.value || 'Sin estado';
}

const NOTE_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/></svg>`;

// Notes cell for the main table: an icon that flags whether a note exists, plus a
// hidden input that holds the value (so saveState/backup keep reading .note-input).
function noteCell(key, val) {
    const has = (val || '').trim() !== '';
    return `<button type="button" class="note-btn${has ? ' has-note' : ''}" data-key="${esc(key)}" title="${has ? 'Ver/editar nota' : 'Añadir nota'}">${NOTE_ICON}</button>` +
           `<input type="hidden" class="note-input" data-key="${esc(key)}" value="${esc(val || '')}">`;
}

function setNoteBtnState(btn, hasNote) {
    btn.classList.toggle('has-note', hasNote);
    btn.title = hasNote ? 'Ver/editar nota' : 'Añadir nota';
}

// Single shared popover to view/edit a note from the main table
let _notePopover = null;
function closeNotePopover() {
    if (!_notePopover) return;
    _notePopover.el.remove();
    document.removeEventListener('click', _notePopover.onDocClick, true);
    document.removeEventListener('keydown', _notePopover.onKey, true);
    _notePopover = null;
}
function openNotePopover(btn) {
    const cell = btn.closest('.col-notes');
    const input = cell ? cell.querySelector('.note-input') : null;
    if (!input) return;

    const wasSame = _notePopover && _notePopover.btn === btn;
    closeNotePopover();
    if (wasSame) return; // clicking the same icon again closes it

    const pop = document.createElement('div');
    pop.className = 'note-popover';
    pop.innerHTML = `<textarea class="note-popover-text" placeholder="Escribe una nota…"></textarea>`;
    document.body.appendChild(pop);
    const ta = pop.querySelector('textarea');
    ta.value = input.value;

    const r = btn.getBoundingClientRect();
    pop.style.top = `${r.bottom + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8))}px`;
    if (pop.getBoundingClientRect().bottom > window.innerHeight) {
        pop.style.top = `${Math.max(8, r.top - pop.offsetHeight - 6)}px`;
    }
    ta.focus();

    const key = input.getAttribute('data-key');
    ta.addEventListener('input', () => {
        input.value = ta.value;
        setNoteBtnState(btn, ta.value.trim() !== '');
        // Keep the checker note (if open) in sync
        const chk = checkerBody ? checkerBody.querySelector(`.chk-note-input[data-key="${CSS.escape(key)}"]`) : null;
        if (chk) chk.value = ta.value;
        saveState();
    });

    const onDocClick = (ev) => {
        if (!pop.contains(ev.target) && !btn.contains(ev.target)) closeNotePopover();
    };
    const onKey = (ev) => { if (ev.key === 'Escape') closeNotePopover(); };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKey, true);

    _notePopover = { el: pop, btn, onDocClick, onKey };
}

// === Help tooltips on buttons (hover) ===
document.querySelectorAll('.btn-help').forEach(help => {
    let tip = null;
    let pinned = false;
    let autoCloseTimer = null;

    function openTip() {
        if (tip) return;
        tip = document.createElement('div');
        tip.className = 'btn-help-tooltip';
        tip.textContent = help.dataset.help;
        if (help.dataset.helpLink) {
            const a = document.createElement('a');
            a.href = help.dataset.helpLink;
            a.target = '_blank';
            a.rel = 'noopener';
            tip.appendChild(document.createTextNode(' '));
            a.textContent = help.dataset.helpLinkText || 'Enlace';
            a.className = 'btn-help-link';
            tip.appendChild(a);
        }
        tip.addEventListener('click', (ev) => ev.stopPropagation());
        help.parentElement.appendChild(tip);
    }

    function close() {
        if (tip) { tip.remove(); tip = null; }
        pinned = false;
        if (autoCloseTimer) { clearTimeout(autoCloseTimer); autoCloseTimer = null; }
    }

    help.addEventListener('mouseenter', () => { if (!pinned) openTip(); });
    help.addEventListener('mouseleave', (e) => {
        if (pinned) return;
        if (tip && e.relatedTarget && tip.contains(e.relatedTarget)) return;
        close();
    });
    help.parentElement.addEventListener('mouseleave', () => { if (!pinned) close(); });

    help.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (pinned) { close(); return; }
        if (!tip) openTip();
        pinned = true;
        autoCloseTimer = setTimeout(close, 5000);
    });
});

// === Upload handling ===
uploadZone.addEventListener('click', () => {
    if (!uploadZone.classList.contains('has-file')) fileInput.click();
});

uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!uploadZone.classList.contains('has-file')) uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('drag-over');
    if (uploadZone.classList.contains('has-file')) return;
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.csv')) {
        processFile(file);
    }
});

fileInput.addEventListener('change', () => {
    if (fileInput.files[0]) {
        processFile(fileInput.files[0]);
    }
});

btnClear.addEventListener('click', () => {
    if (!confirm('¿Borrar el archivo cargado y todos los estados?')) return;
    if (!confirm('Esta acción no se puede deshacer. ¿Confirmar?')) return;
    uploadZone.classList.remove('has-file');
    fileBarActions.hidden = true;
    syncBoxSearchBar();
    fileName.textContent = '';
    fileCount.textContent = '';
    // Reset progress display
    if (headerProgressFill) headerProgressFill.style.width = '0';
    if (headerProgressLabel) headerProgressLabel.textContent = '0%';
    const phraseEl = document.querySelector('.header-progress-text');
    if (phraseEl) phraseEl.remove();
    tableOutput.innerHTML = '';
    tableOutput.style.height = '';
    fileInput.value = '';
    _lastCSV = null;
    _lastFileName = null;
    _ignorNextSnapshot = true;
    deleteModuleData(MODULE_ID).catch(e => console.error('Clear failed:', e));
});

// === Local backup / restore ===
document.getElementById('btnBackup').addEventListener('click', () => {
    if (!_lastCSV) return;
    const statuses = {};
    tableOutput.querySelectorAll('.status-select').forEach(sel => {
        const key = sel.getAttribute('data-key');
        if (key) statuses[key] = sel.value;
    });
    const notes = {};
    tableOutput.querySelectorAll('.note-input').forEach(inp => {
        const key = inp.getAttribute('data-key');
        if (key && inp.value.trim()) notes[key] = inp.value.trim();
    });
    const backup = {
        version: 1,
        date: new Date().toISOString(),
        store: getStoreCode() || '',
        fileName: _lastFileName,
        csv: _lastCSV,
        statuses,
        notes
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `xfer-reg-backup_${(getStoreCode() || 'store').replace(/\s+/g, '-')}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
});

const restoreInput = document.getElementById('restoreInput');
document.getElementById('btnRestore').addEventListener('click', () => restoreInput.click());
restoreInput.addEventListener('change', () => {
    const file = restoreInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const backup = JSON.parse(reader.result);
            if (!backup.csv || !backup.fileName) throw new Error('Backup incompleto');
            if (!confirm(`Restaurar backup de ${backup.store || '?'} (${backup.date?.slice(0, 10) || '?'})?\nEsto reemplazará los datos actuales.`)) return;
            _initialLoadDone = true;
            loadCSV(backup.csv, backup.fileName, backup.statuses || {}, backup.notes || {});
        } catch (e) {
            alert('Error al leer el backup: ' + e.message);
        }
    };
    reader.readAsText(file);
    restoreInput.value = '';
});

// === View toggle (Secciones / Tiendas / Estado) ===
const VIEW_LABELS = ['Secciones', 'Tiendas', 'Estado'];
viewToggle.addEventListener('click', () => {
    const current = parseInt(viewToggle.dataset.mode) || 0;
    const next = (current + 1) % VIEW_MODES.length;
    viewToggle.dataset.mode = next;

    // Update button label
    viewToggle.querySelector('.sort-label').textContent = VIEW_LABELS[next];

    if (!_lastCSV) return;

    // Collect current statuses + notes before re-render
    const currentStatuses = {};
    tableOutput.querySelectorAll('.status-select').forEach(sel => {
        const key = sel.getAttribute('data-key');
        if (key) currentStatuses[key] = sel.value;
    });
    const currentNotes = {};
    tableOutput.querySelectorAll('.note-input').forEach(inp => {
        const key = inp.getAttribute('data-key');
        if (key) currentNotes[key] = inp.value;
    });

    const rows = parseCSV(_lastCSV);
    const expanded = expandRows(rows);
    const groups = groupByDestination(expanded);
    const totalItems = expanded.length;

    renderTable(groups, totalItems, currentStatuses, currentNotes);
    updateHeaderProgress();
});

// === Archive (Archivar / Recuperar) ===
function getWeekLabel() {
    const now = new Date();
    const jan1 = new Date(now.getFullYear(), 0, 1);
    const days = Math.floor((now - jan1) / 86400000);
    const week = Math.ceil((days + jan1.getDay() + 1) / 7);
    return `WK${String(week).padStart(2, '0')} ${now.getFullYear()}`;
}

document.getElementById('btnArchive').addEventListener('click', async () => {
    if (!_lastCSV) { alert('No hay datos para archivar.'); return; }

    const defaultLabel = `Xfer Reg ${getWeekLabel()}`;
    const label = prompt('Nombre del archivo:', defaultLabel);
    if (!label) return;
    const archiveId = label.replace(/[^a-zA-Z0-9]/g, '-');

    // Collect current statuses + notes
    const statuses = {};
    tableOutput.querySelectorAll('.status-select').forEach(sel => {
        const key = sel.getAttribute('data-key');
        if (key) statuses[key] = sel.value;
    });
    const notes = {};
    tableOutput.querySelectorAll('.note-input').forEach(inp => {
        const key = inp.getAttribute('data-key');
        if (key && inp.value.trim()) notes[key] = inp.value.trim();
    });

    // Compute summary stats
    const expanded = expandRows(parseCSV(_lastCSV));
    const totalCost = expanded.reduce((s, r) => s + (parseFloat(r['Unit Cost Price']) || 0), 0);
    const totalItems = expanded.length;
    const groups = groupByDestination(expanded);

    const DISCOUNT = ['Printed cover', 'Vendido en tienda', 'Ya enviado (RMA...)', 'No shipeable'];
    let discountCost = 0, coveredCost = 0;
    tableOutput.querySelectorAll('.status-select').forEach(sel => {
        const row = sel.closest('tr');
        if (!row) return;
        const costTd = row.querySelector('.col-cost');
        const cost = costTd ? parseFloat(costTd.textContent) || 0 : 0;
        const status = sel.value;
        if (DISCOUNT.includes(status)) discountCost += cost;
        else if (status === 'Enviado') coveredCost += cost;
    });
    const effectiveCost = totalCost - discountCost;
    const pct = effectiveCost > 0 ? (coveredCost / effectiveCost) * 100 : 0;

    if (!confirm(`Archivar como "${label}"?\n${totalItems} items · ${groups.length} destinos · ${pct.toFixed(1)}% fulfilment`)) return;

    try {
        await saveArchive(MODULE_ID, archiveId, {
            label,
            csv: _lastCSV,
            fileName: _lastFileName,
            statuses,
            notes,
            stats: { totalItems, destinations: groups.length, pct: Math.round(pct * 10) / 10 }
        });
        alert(`Archivado: ${label}`);
    } catch (e) {
        alert('Error al archivar: ' + e.message);
    }
});

// Archive list overlay
const archiveOverlay = document.getElementById('archiveOverlay');
const archiveBody = document.getElementById('archiveBody');
const archiveClose = document.getElementById('archiveClose');

archiveClose.addEventListener('click', () => archiveOverlay.classList.remove('open'));

document.getElementById('btnArchiveList').addEventListener('click', async () => {
    archiveBody.innerHTML = '<p style="text-align:center;padding:2rem 0;color:var(--color-text-lighter)">Cargando...</p>';
    archiveOverlay.classList.add('open');

    try {
        const archives = await listArchives(MODULE_ID);
        if (archives.length === 0) {
            archiveBody.innerHTML = '<p style="text-align:center;padding:2rem 0;color:var(--color-text-lighter)">No hay archivos guardados</p>';
            return;
        }

        let html = '<div class="archive-list">';
        for (const a of archives) {
            const date = a.archivedAt ? new Date(a.archivedAt.seconds * 1000).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
            const stats = a.stats || {};
            html += `<div class="archive-item" data-id="${a.id}">
                <div class="archive-info">
                    <div class="archive-label">${a.label || a.id}</div>
                    <div class="archive-meta">${date} · ${stats.totalItems || '?'} items · ${stats.destinations || '?'} destinos · ${stats.pct ?? '?'}%</div>
                </div>
                <div class="archive-actions">
                    <button class="btn btn-secondary btn-sm archive-load" data-id="${a.id}">Recuperar</button>
                    <button class="btn btn-danger btn-sm archive-delete" data-id="${a.id}" title="Eliminar">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="3 6 5 6 21 6"/>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                        </svg>
                    </button>
                </div>
            </div>`;
        }
        html += '</div>';
        archiveBody.innerHTML = html;

        // Bind load buttons
        archiveBody.querySelectorAll('.archive-load').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.dataset.id;
                try {
                    const data = await loadArchive(MODULE_ID, id);
                    if (!data || !data.csv) { alert('Archivo vacío o corrupto.'); return; }
                    _initialLoadDone = true;
                    loadCSV(data.csv, data.fileName || 'restored.csv', data.statuses || {}, data.notes || {});
                    archiveOverlay.classList.remove('open');
                } catch (e) {
                    alert('Error al recuperar: ' + e.message);
                }
            });
        });

        // Bind delete buttons
        archiveBody.querySelectorAll('.archive-delete').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.dataset.id;
                const item = archives.find(a => a.id === id);
                if (!confirm(`¿Eliminar "${item?.label || id}" del archivo?\nEsta acción no se puede deshacer.`)) return;
                if (!confirm(`¿Estás seguro? Se perderá toda la información de este xfer.`)) return;
                const pwd = prompt('Introduce la contraseña de la tienda para confirmar:');
                if (!pwd) return;
                try {
                    const storeDoc = await db.collection('stores').doc(getStoreCode()).get();
                    if (storeDoc.exists && storeDoc.data().password && storeDoc.data().password !== pwd) {
                        alert('Contraseña incorrecta.');
                        return;
                    }
                    await deleteArchive(MODULE_ID, id);
                    btn.closest('.archive-item').remove();
                    if (archiveBody.querySelectorAll('.archive-item').length === 0) {
                        archiveBody.innerHTML = '<p style="text-align:center;padding:2rem 0;color:var(--color-text-lighter)">No hay archivos guardados</p>';
                    }
                } catch (e) {
                    alert('Error al eliminar: ' + e.message);
                }
            });
        });
    } catch (e) {
        archiveBody.innerHTML = `<p style="color:red;padding:1rem">Error: ${e.message}</p>`;
    }
});

// === CSV parsing ===
function parseCSV(text) {
    const lines = text.split('\n');
    if (lines.length < 2) return [];

    const headers = parseLine(lines[0]);
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const values = parseLine(line);
        const row = {};
        headers.forEach((h, idx) => {
            row[h.trim()] = (values[idx] || '').trim();
        });
        rows.push(row);
    }

    return rows;
}

function parseLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuotes) {
            if (ch === '"' && line[i + 1] === '"') {
                current += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                current += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                result.push(current);
                current = '';
            } else {
                current += ch;
            }
        }
    }
    result.push(current);
    return result;
}

// === Expand rows by quantity ===
function expandRows(rows) {
    const expanded = [];
    for (const row of rows) {
        const qty = parseInt(row['Quantity'], 10) || 1;
        for (let i = 0; i < qty; i++) {
            expanded.push({ ...row, Quantity: '1' });
        }
    }
    return expanded;
}

// === Group by destination, sort ===
function groupByDestination(rows) {
    const groups = {};
    for (const row of rows) {
        const dest = row['Destination'] || 'Sin destino';
        if (!groups[dest]) groups[dest] = [];
        groups[dest].push(row);
    }

    // Sort destinations by total cost descending
    const sortedKeys = Object.keys(groups).sort((a, b) => {
        const costA = groups[a].reduce((s, r) => s + (parseFloat(r['Unit Cost Price']) || 0), 0);
        const costB = groups[b].reduce((s, r) => s + (parseFloat(r['Unit Cost Price']) || 0), 0);
        return costB - costA;
    });

    // Sort items within each group by Unit Cost Price descending
    for (const key of sortedKeys) {
        groups[key].sort((a, b) => {
            const priceA = parseFloat(a['Unit Cost Price']) || 0;
            const priceB = parseFloat(b['Unit Cost Price']) || 0;
            return priceB - priceA;
        });
    }

    return sortedKeys.map(key => ({ destination: key, items: groups[key] }));
}

// === Classify items into 3 blocks ===
function isSoftware(category) {
    const cat = (category || '').toLowerCase();
    return cat.includes('juego') || cat.includes('dvd');
}

function classifyItems(expanded, totalCost) {
    const criticos = [];
    const hardware = [];
    const software = [];

    for (const item of expanded) {
        const cost = parseFloat(item['Unit Cost Price']) || 0;
        const pct = totalCost > 0 ? (cost / totalCost) * 100 : 0;

        if (pct > 0.5) {
            criticos.push(item);
        } else if (!isSoftware(item['Box Category'])) {
            hardware.push(item);
        } else {
            software.push(item);
        }
    }

    return [
        { label: 'Críticos', icon: '!', items: criticos },
        { label: '+Hardware', icon: 'H', items: hardware },
        { label: 'Software', icon: 'S', items: software }
    ];
}

// Build stable unique keys for a list of items (handles duplicates)
function buildItemKeys(items) {
    const map = new WeakMap();
    const counts = {};
    for (const item of items) {
        const base = `${item['Destination'] || ''}|${item['BoxID'] || ''}|${item['Box Name'] || ''}`;
        const n = counts[base] || 0;
        counts[base] = n + 1;
        map.set(item, n === 0 ? base : `${base}|${n}`);
    }
    return (item) => map.get(item) || '';
}

// === Render table ===
function renderTable(groups, totalItems, savedStatuses, savedNotes, mode) {
    if (!mode) mode = getViewMode();
    savedStatuses = savedStatuses || {};
    savedNotes = savedNotes || {};
    const allItems = groups.flatMap(g => g.items);
    const totalCost = allItems.reduce((s, item) => s + (parseFloat(item['Unit Cost Price']) || 0), 0);

    const blocks = classifyItems(allItems, totalCost);

    const itemKey = buildItemKeys(allItems);

    const statusOptions = STATUS_OPTIONS
        .map(s => `<option value="${s}">${s || '—'}</option>`)
        .join('');

    // COL count: spacer + check + status + dest + boxid + name + category + cost + pct + notes + spacer
    const COLS = 11;

    // Build map: destination -> which block icons it appears in
    // and block+destination -> items (for jump button tooltips)
    const destBlockMap = {};
    const destBlockItems = {};
    for (const block of blocks) {
        if (block.items.length === 0) continue;
        for (const item of block.items) {
            const d = item['Destination'] || 'Sin destino';
            if (!destBlockMap[d]) destBlockMap[d] = [];
            const key = `${block.icon}|${d}`;
            if (!destBlockItems[key]) {
                destBlockMap[d].push(block.icon);
                destBlockItems[key] = [];
            }
            destBlockItems[key].push(item);
        }
    }

    const ICON_SLUG = { '!': 'C', 'H': 'H', 'S': 'S' };
    function destId(icon, dest) {
        return `dest-${ICON_SLUG[icon] || icon}-${dest.replace(/[^a-zA-Z0-9]/g, '_')}`;
    }

    const BLOCK_LABELS = { '!': 'C', 'H': 'H', 'S': 'S' };
    const BLOCK_CSS = { '!': 'jump-c', 'H': 'jump-h', 'S': 'jump-s' };

    const colHeaders = `<tr class="col-headers">
                <th class="col-spacer"></th>
                <th class="col-check"></th>
                <th class="col-status">Estado</th>
                <th>Destination</th>
                <th>BoxID</th>
                <th>Box Name</th>
                <th>Box Category</th>
                <th class="col-cost">Unit Cost</th>
                <th class="col-pct">%</th>
                <th class="col-notes col-notes-header">Notas</th>
                <th class="col-spacer"></th>
            </tr>`;

    let html = `<table class="xfer-table">`;

    // Helper to render item rows for a destination group
    function renderDestRows(group, gIdx, jumpBtns, idPrefix) {
        const destPct = group.items.reduce((s, item) => {
            const cost = parseFloat(item['Unit Cost Price']) || 0;
            return s + (totalCost > 0 ? (cost / totalCost) * 100 : 0);
        }, 0);

        let h = `<tbody class="dest-group">
            ${gIdx > 0 ? `<tr class="destination-spacer"><td colspan="${COLS}"></td></tr>` : ''}
            <tr class="destination-header" id="${idPrefix}${group.destination.replace(/[^a-zA-Z0-9]/g, '_')}">
                <td colspan="${COLS}">
                    ${group.destination}
                    <span class="dest-separator">—</span>
                    <span class="dest-count">${group.items.length} items</span>
                    <span class="dest-separator">—</span>
                    <span class="dest-pct">${destPct.toFixed(2)}%</span>
                    ${jumpBtns || ''}
                </td>
            </tr>`;

        for (let i = 0; i < group.items.length; i++) {
            const item = group.items[i];
            const cost = parseFloat(item['Unit Cost Price']) || 0;
            const pct = totalCost > 0 ? ((cost / totalCost) * 100) : 0;

            let pctClass = '';
            if (pct >= 2) pctClass = 'pct-tier-3';
            else if (pct >= 1) pctClass = 'pct-tier-2';
            else if (pct >= 0.5) pctClass = 'pct-tier-1';

            const posClass = (i === 0 ? ' dest-first' : '') +
                             (i === group.items.length - 1 ? ' dest-last' : '');

            const rowKey = itemKey(item);

            h += `<tr class="${pctClass}${posClass}">
                <td class="col-spacer"></td>
                <td class="col-check"><input type="checkbox"></td>
                <td class="col-status"><select class="status-select" data-key="${rowKey.replace(/"/g, '&quot;')}">${statusOptions}</select></td>
                <td>${group.destination}</td>
                <td class="col-boxid">${item['BoxID'] || ''}</td>
                <td>${item['Box Name'] || ''}</td>
                <td>${item['Box Category'] || ''}</td>
                <td class="col-cost">${cost.toFixed(2)} €</td>
                <td class="col-pct">${pct.toFixed(2)}%</td>
                <td class="col-notes">${noteCell(rowKey, savedNotes[rowKey] || '')}</td>
                <td class="col-spacer"></td>
            </tr>`;
        }

        h += '</tbody>';
        return h;
    }

    if (mode === 'status') {
        // Status view: grouped by status, collapsed, internally sorted by destination
        const STATUS_ORDER = ['', 'Enviado', 'Vendido en tienda', 'Ya enviado (RMA...)',
            'Printed cover', 'Buscando no encontrado', 'No shipeable', 'REVISAR'];
        const STATUS_LABELS = { '': 'Sin estado' };

        // Assign status to each item
        const itemsWithStatus = [];
        for (const block of blocks) {
            if (block.items.length === 0) continue;
            const destGroups = groupByDestination(block.items);
            for (const group of destGroups) {
                for (let i = 0; i < group.items.length; i++) {
                    const item = group.items[i];
                    const rowKey = itemKey(item);
                    itemsWithStatus.push({ item, status: savedStatuses[rowKey] || '', rowKey });
                }
            }
        }

        // Group by status
        const statusGroups = {};
        for (const entry of itemsWithStatus) {
            const s = entry.status;
            if (!statusGroups[s]) statusGroups[s] = [];
            statusGroups[s].push(entry);
        }

        // Sort groups by STATUS_ORDER
        const sortedStatuses = STATUS_ORDER.filter(s => statusGroups[s] && statusGroups[s].length > 0);
        // Add any unexpected statuses at the end
        for (const s of Object.keys(statusGroups)) {
            if (!sortedStatuses.includes(s)) sortedStatuses.push(s);
        }

        html += `<tbody class="block-thead">${colHeaders}</tbody>`;

        for (const status of sortedStatuses) {
            const entries = statusGroups[status];
            const label = STATUS_LABELS[status] || status;
            const groupCost = entries.reduce((s, e) => s + (parseFloat(e.item['Unit Cost Price']) || 0), 0);
            const groupPct = totalCost > 0 ? (groupCost / totalCost) * 100 : 0;
            const groupId = `status-group-${status.replace(/[^a-zA-Z0-9]/g, '_') || 'empty'}`;

            html += `<tbody class="dest-group status-group">
                <tr class="destination-header status-toggle" style="cursor:pointer">
                    <td colspan="${COLS}">
                        <span class="chk-expand-arrow">&#9654;</span>
                        ${label}
                        <span class="dest-separator">—</span>
                        <span class="dest-count">${entries.length} items</span>
                        <span class="dest-separator">—</span>
                        <span class="dest-pct">${groupPct.toFixed(2)}%</span>
                    </td>
                </tr>`;

            // Sort entries by destination then cost desc
            // Sort by destination cost (heaviest first), then by item cost desc
            const destCosts = {};
            for (const e of entries) {
                const d = e.item['Destination'] || '';
                destCosts[d] = (destCosts[d] || 0) + (parseFloat(e.item['Unit Cost Price']) || 0);
            }
            entries.sort((a, b) => {
                const da = a.item['Destination'] || '';
                const db = b.item['Destination'] || '';
                if (da !== db) return (destCosts[db] || 0) - (destCosts[da] || 0);
                return (parseFloat(b.item['Unit Cost Price']) || 0) - (parseFloat(a.item['Unit Cost Price']) || 0);
            });

            for (let i = 0; i < entries.length; i++) {
                const { item, rowKey } = entries[i];
                const cost = parseFloat(item['Unit Cost Price']) || 0;
                const pct = totalCost > 0 ? ((cost / totalCost) * 100) : 0;

                let pctClass = '';
                if (pct >= 2) pctClass = 'pct-tier-3';
                else if (pct >= 1) pctClass = 'pct-tier-2';
                else if (pct >= 0.5) pctClass = 'pct-tier-1';

                const posClass = (i === 0 ? ' dest-first' : '') +
                                 (i === entries.length - 1 ? ' dest-last' : '');

                html += `<tr class="${pctClass}${posClass} status-row" hidden>
                    <td class="col-spacer"></td>
                    <td class="col-check"><input type="checkbox"></td>
                    <td class="col-status"><select class="status-select" data-key="${rowKey.replace(/"/g, '&quot;')}">${statusOptions}</select></td>
                    <td>${item['Destination'] || ''}</td>
                    <td class="col-boxid">${item['BoxID'] || ''}</td>
                    <td>${item['Box Name'] || ''}</td>
                    <td>${item['Box Category'] || ''}</td>
                    <td class="col-cost">${cost.toFixed(2)} €</td>
                    <td class="col-pct">${pct.toFixed(2)}%</td>
                    <td class="col-notes">${noteCell(rowKey, savedNotes[rowKey] || '')}</td>
                    <td class="col-spacer"></td>
                </tr>`;
            }

            html += '</tbody>';
        }
    } else if (mode === 'stores') {
        // Flat view: all items grouped by destination, sorted by cost desc
        html += `<tbody class="block-thead">
            ${colHeaders}
        </tbody>`;

        groups.forEach((group, gIdx) => {
            html += renderDestRows(group, gIdx, '', 'dest-all-');
        });
    } else {
        // Sections view: Críticos / Hardware / Software
        let firstBlock = true;

        for (const block of blocks) {
            if (block.items.length === 0) continue;

            const destGroups = groupByDestination(block.items);

            const blockPct = block.items.reduce((s, item) => {
                const cost = parseFloat(item['Unit Cost Price']) || 0;
                return s + (totalCost > 0 ? (cost / totalCost) * 100 : 0);
            }, 0);

            html += `<tbody class="block-thead">
                ${!firstBlock ? `<tr class="block-spacer"><td colspan="${COLS}"></td></tr>` : ''}
                <tr class="block-header-row block-header-${block.icon}">
                    <td colspan="${COLS}">
                        <span class="block-label">${block.label}</span>
                        <span class="block-count">${block.items.length} items</span>
                        <span class="block-pct">${blockPct.toFixed(1)}%</span>
                    </td>
                </tr>
                ${colHeaders}
            </tbody>`;

            firstBlock = false;

            destGroups.forEach((group, gIdx) => {
                const otherBlocks = (destBlockMap[group.destination] || [])
                    .filter(icon => icon !== block.icon);
                const jumpBtns = otherBlocks.map(icon => {
                    const key = `${icon}|${group.destination}`;
                    const items = destBlockItems[key] || [];
                    const itemCount = items.length;
                    const grpPct = items.reduce((s, it) => {
                        const c = parseFloat(it['Unit Cost Price']) || 0;
                        return s + (totalCost > 0 ? (c / totalCost) * 100 : 0);
                    }, 0);
                    const rows = items.map(it => {
                        const c = parseFloat(it['Unit Cost Price']) || 0;
                        const p = totalCost > 0 ? (c / totalCost) * 100 : 0;
                        const name = (it['Box Name'] || '—').replace(/"/g, '&quot;').replace(/</g, '&lt;');
                        return `${name}\t${p.toFixed(2)}%`;
                    });
                    const tipData = `${itemCount}\t${grpPct.toFixed(2)}\t${rows.join('\n')}`;
                    return `<a href="#${destId(icon, group.destination)}" class="jump-btn ${BLOCK_CSS[icon]}" data-tip="${tipData.replace(/"/g, '&quot;')}">${BLOCK_LABELS[icon]}</a>`;
                }).join('');

                html += renderDestRows(group, gIdx, jumpBtns, `dest-${ICON_SLUG[block.icon]}-`);
            });
        }
    }

    html += '</table>';
    tableOutput.innerHTML = html;

    // Responsive scaling — shrink table to fit narrow viewports
    fitTableToContainer();

    // Bind status color changes + persistence
    tableOutput.querySelectorAll('.status-select').forEach(select => {
        const key = select.getAttribute('data-key');
        if (key && savedStatuses[key]) {
            select.value = savedStatuses[key];
            select.setAttribute('data-status', select.value);
        }
        updateStatusDisplay(select);
        select.addEventListener('change', () => {
            select.setAttribute('data-status', select.value);
            updateStatusDisplay(select);
            saveState();
            updateHeaderProgress();
            if (summaryOverlay && summaryOverlay.classList.contains('open')) {
                renderSummary();
            }
        });
    });

    // Notes column — icon flags the note; clicking it opens a popover to view/edit
    closeNotePopover();
    tableOutput.querySelectorAll('.note-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openNotePopover(btn);
        });
    });

    // Status-mode group toggles — toggle sibling rows within same tbody
    tableOutput.querySelectorAll('.status-toggle').forEach(tr => {
        tr.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            const tbody = tr.closest('tbody');
            const rows = tbody.querySelectorAll('.status-row');
            const opening = rows.length > 0 && rows[0].hidden;
            rows.forEach(r => r.hidden = !opening);
            tr.querySelector('.chk-expand-arrow').classList.toggle('open', opening);
            tbody.classList.toggle('open', opening);
        });
    });

    // Flash on jump
    tableOutput.querySelectorAll('.jump-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const target = document.querySelector(btn.getAttribute('href'));
            if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                target.classList.remove('flash');
                void target.offsetWidth;
                target.classList.add('flash');
            }
        });

        // Tooltip on hover
        btn.addEventListener('mouseenter', () => {
            const raw = btn.getAttribute('data-tip');
            if (!raw) return;
            const parts = raw.split('\t');
            const count = parts[0];
            const pct = parts[1];
            const rows = parts.slice(2).join('\t').split('\n').filter(Boolean);

            const tip = document.createElement('div');
            tip.className = 'jump-tooltip';
            tip.innerHTML =
                `<div class="jump-tooltip-header">${count} items · ${pct}%</div>` +
                rows.map(r => {
                    const [name, p] = r.split('\t');
                    return `<div class="jump-tooltip-row"><span>${name}</span><span class="jump-tooltip-pct">${p}</span></div>`;
                }).join('');
            btn.appendChild(tip);

            // Flip above if it overflows the viewport bottom
            const tipRect = tip.getBoundingClientRect();
            if (tipRect.bottom > window.innerHeight) {
                tip.classList.add('jump-tooltip-above');
            }
        });

        btn.addEventListener('mouseleave', () => {
            const tip = btn.querySelector('.jump-tooltip');
            if (tip) tip.remove();
        });
    });

    // Table was rebuilt (view switch, remote sync...) — keep the BOX ID verdict current
    refreshBoxSearch();
}

// === Process file ===
function processFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
        const text = e.target.result;
        _initialLoadDone = true;
        loadCSV(text, file.name);
    };
    reader.readAsText(file, 'UTF-8');
}

// Migrate old key format (destination|BoxID|index) to new (Destination|BoxID|Box Name)
function migrateStatusKeys(statuses, csvText) {
    if (!statuses || Object.keys(statuses).length === 0) return statuses;

    // Detect: old format has numeric last segment
    const firstKey = Object.keys(statuses)[0];
    const lastPart = firstKey.split('|').pop();
    if (isNaN(parseInt(lastPart))) return statuses; // Already new format

    // Rebuild old keys from CSV to create mapping
    const rows = parseCSV(csvText);
    const expanded = expandRows(rows);
    const totalCost = expanded.reduce((s, r) => s + (parseFloat(r['Unit Cost Price']) || 0), 0);
    const blocks = classifyItems(expanded, totalCost);

    const migItemKey = buildItemKeys(expanded);
    const oldToNew = {};
    for (const block of blocks) {
        if (block.items.length === 0) continue;
        const destGroups = groupByDestination(block.items);
        for (const group of destGroups) {
            for (let i = 0; i < group.items.length; i++) {
                const item = group.items[i];
                const oldKey = `${group.destination}|${item['BoxID'] || ''}|${i}`;
                oldToNew[oldKey] = migItemKey(item);
            }
        }
    }

    const migrated = {};
    for (const [key, value] of Object.entries(statuses)) {
        if (value) migrated[oldToNew[key] || key] = value;
    }
    return migrated;
}

function loadCSV(text, name, savedStatuses, savedNotes) {
    _lastCSV = text;
    _lastFileName = name;

    // Migrate old-format keys if needed
    let migrated = false;
    if (savedStatuses) {
        const result = migrateStatusKeys(savedStatuses, text);
        if (result !== savedStatuses) { migrated = true; savedStatuses = result; }
    }

    const rows = parseCSV(text);
    const expanded = expandRows(rows);
    const groups = groupByDestination(expanded);
    const totalItems = expanded.length;

    // Update UI — transform the upload zone into file-info mode
    uploadZone.classList.add('has-file');
    fileBarActions.hidden = false;
    syncBoxSearchBar();
    fileName.textContent = name;
    fileCount.textContent = `${totalItems} items · ${groups.length} destinos`;

    renderTable(groups, totalItems, savedStatuses, savedNotes);
    updateHeaderProgress();
    if (!savedStatuses || migrated) saveState();
}

// === Responsive table scaling ===
function fitTableToContainer() {
    const table = tableOutput.querySelector('.xfer-table');
    if (!table) return;

    // Reset any previous transform so we measure the natural width
    table.style.transform = '';
    table.style.transformOrigin = '';
    tableOutput.style.height = '';

    const containerW = tableOutput.clientWidth;
    const tableW = table.scrollWidth;

    if (tableW > containerW) {
        const scale = containerW / tableW;
        table.style.transformOrigin = 'top left';
        table.style.transform = `scale(${scale})`;
        // Adjust container height so it doesn't leave blank space
        tableOutput.style.height = (table.offsetHeight * scale) + 'px';
    }
}

window.addEventListener('resize', fitTableToContainer);

// === Header progress bar ===
function updateHeaderProgress() {
    if (!headerProgressFill || !headerProgressLabel || !_lastCSV) return;

    const DISCOUNT = ['Printed cover', 'Vendido en tienda', 'Ya enviado (RMA...)', 'No shipeable'];
    let totalCost = 0, discountCost = 0, coveredCost = 0;

    tableOutput.querySelectorAll('.status-select').forEach(sel => {
        // Get cost from the same row
        const row = sel.closest('tr');
        if (!row) return;
        const costTd = row.querySelector('.col-cost');
        const cost = costTd ? parseFloat(costTd.textContent) || 0 : 0;
        totalCost += cost;

        const status = sel.value;
        if (DISCOUNT.includes(status)) {
            discountCost += cost;
        } else if (status === 'Enviado') {
            coveredCost += cost;
        }
    });

    const effective = totalCost - discountCost;
    const pct = effective > 0 ? (coveredCost / effective) * 100 : 0;

    const isGreen = pct >= 95;
    headerProgressFill.style.width = Math.min(pct, 100) + '%';

    if (isGreen) {
        headerProgressFill.style.background = '#22c55e';
    } else {
        // Blue gradient: very light at 0%, full primary at 94%
        const t = Math.min(pct / 95, 1);
        const lightness = Math.round(93 - t * 40); // 93% (very light) → 53% (saturated blue)
        headerProgressFill.style.background = `hsl(217, 91%, ${lightness}%)`;
    }
    headerProgressFill.className = 'header-progress-fill';

    // Phrase based on progress
    let phrase = '';
    if (pct >= 100)     phrase = 'Fulfilment perfecto';
    else if (pct >= 95)  phrase = 'Casi perfecto';
    else if (pct >= 80)  phrase = 'En la recta final';
    else if (pct >= 70)  phrase = 'Buen ritmo';
    else if (pct >= 50)  phrase = 'Ya vamos pillando ritmo';
    else if (pct >= 35)  phrase = 'Esto va tomando forma';
    else if (pct >= 20)  phrase = 'Paso a paso';
    else if (pct > 0)    phrase = 'Esto acaba de comenzar';
    else                 phrase = 'Sin envíos registrados';

    headerProgressLabel.textContent = pct.toFixed(1) + '%';
    headerProgressLabel.style.color = isGreen ? '#22c55e' : 'var(--color-text)';

    // Progress mascot — capybara matches the % bucket (0/20/40/60/80/100).
    // Only "upgrades" once each 20% threshold is fully crossed.
    const capi = document.getElementById('xferProgressCapi');
    if (capi) {
        const bucket = Math.min(100, Math.max(0, Math.floor(pct / 20) * 20));
        const nextSrc = `assets/${bucket}.png`;
        if (!capi.src.endsWith(nextSrc)) capi.src = nextSrc;
    }

    // Update or create phrase element inside progress-info
    let textEl = document.querySelector('.header-progress-text');
    if (!textEl) {
        textEl = document.createElement('div');
        textEl.className = 'header-progress-text';
        headerProgressLabel.parentElement.appendChild(textEl);
    }
    textEl.textContent = phrase;
}

// === Real-time sync from Firestore ===
let _unsubscribe = null;
let _initialLoadDone = false;

// After initial load, stop reacting to snapshots (we only write, never re-read)
const _origSaveState = saveState;

function startRealtimeSync() {
    // Detach previous listener if any
    if (_unsubscribe) _unsubscribe();

    const ref = storeDocRef(MODULE_ID);
    if (!ref) return;

    _unsubscribe = ref.onSnapshot(snap => {
        if (_initialLoadDone) return;

        const data = snap.exists ? snap.data() : null;
        if (data && data.csv) {
            _initialLoadDone = true;
            loadCSV(data.csv, data.fileName || 'restored.csv', data.statuses || {}, data.notes || {});
        } else if (!data || !data.csv) {
            // Remote cleared — reset UI if we had data loaded
            if (_lastCSV) {
                uploadZone.classList.remove('has-file');
                fileBarActions.hidden = true;
                syncBoxSearchBar();
                if (headerProgressFill) headerProgressFill.style.width = '0';
                if (headerProgressLabel) headerProgressLabel.textContent = '0%';
                const pEl = document.querySelector('.header-progress-text');
                if (pEl) pEl.remove();
                tableOutput.innerHTML = '';
                tableOutput.style.height = '';
                _lastCSV = null;
                _lastFileName = null;
            }
        }
    }, err => {
        console.error('Realtime sync error:', err);
    });
}

// Start sync when store is ready
if (getStoreCode()) {
    startRealtimeSync();
}
window.addEventListener('storeReady', startRealtimeSync);

// === Checker ===
const checkerOverlay = document.getElementById('checkerOverlay');
const checkerBody = document.getElementById('checkerBody');
const checkerClose = document.getElementById('checkerClose');
const btnChecker = document.getElementById('btnChecker');
const checkerInput = document.getElementById('checkerInput');

if (btnChecker && checkerInput) {
    btnChecker.addEventListener('click', () => checkerInput.click());
    btnChecker.addEventListener('dragover', (e) => { e.preventDefault(); btnChecker.classList.add('drag-over'); });
    btnChecker.addEventListener('dragleave', () => btnChecker.classList.remove('drag-over'));
    btnChecker.addEventListener('drop', (e) => {
        e.preventDefault();
        btnChecker.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.name.endsWith('.csv')) processChecker(file);
    });
    checkerInput.addEventListener('change', () => {
        if (checkerInput.files[0]) processChecker(checkerInput.files[0]);
        checkerInput.value = '';
    });
}

if (checkerClose) {
    checkerClose.addEventListener('click', () => checkerOverlay.classList.remove('open'));
}

function processChecker(file) {
    const reader = new FileReader();
    reader.onload = (e) => runChecker(e.target.result);
    reader.readAsText(file, 'UTF-8');
}

// Normalize store names to handle mojibake encoding
function normStore(name) {
    let s = (name || '').trim();
    // Fix common UTF-8 mojibake (double-encoded)
    s = s.replace(/Ã¡/g, 'á').replace(/Ã©/g, 'é').replace(/Ã­/g, 'í')
         .replace(/Ã³/g, 'ó').replace(/Ãº/g, 'ú').replace(/Ã±/g, 'ñ')
         .replace(/Ã¼/g, 'ü').replace(/Ã /g, 'à').replace(/Â­/g, '')
         .replace(/Âª/g, 'ª').replace(/Â /g, ' ');
    // Strip accents for comparison
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Strip trailing condition letter (A/B/C) from Box ID for similarity matching
function baseBoxId(id) {
    const s = (id || '').trim();
    if (/[ABC]$/i.test(s) && s.length > 3) return s.slice(0, -1);
    return s;
}

function statusBadge(status) {
    if (!status) return '<span style="color:var(--color-text-lighter)">—</span>';
    return `<span class="chk-status-badge" data-status="${status}">${status}</span>`;
}

function runChecker(stockCSV) {
    if (!_lastCSV) {
        if (checkerBody) checkerBody.innerHTML = '<p style="text-align:center;padding:2rem;color:var(--color-text-lighter)">Primero carga un archivo Xfer Reg</p>';
        checkerOverlay.classList.add('open');
        return;
    }

    // 1. Parse both CSVs
    const xferRows = parseCSV(_lastCSV);
    const xferExpanded = expandRows(xferRows);
    const stockRows = parseCSV(stockCSV);

    // Expand stock rows by QTY too
    const stockExpanded = [];
    for (const row of stockRows) {
        const qty = parseInt(row['QTY'], 10) || 1;
        for (let i = 0; i < qty; i++) {
            stockExpanded.push({ ...row, QTY: '1' });
        }
    }

    // 2. Filter stock to Out transfers only
    const myStore = normStore(getStoreCode());
    const stockOuts = stockExpanded.filter(r =>
        normStore(r['Source Store']) === myStore &&
        (r['Stock Transfer Type'] || '').toLowerCase().includes('out')
    );

    // 3. Read current statuses from DOM
    const allBlocks = classifyItems(xferExpanded,
        xferExpanded.reduce((s, r) => s + (parseFloat(r['Unit Cost Price']) || 0), 0));
    const chkItemKey = buildItemKeys(xferExpanded);
    const xferItems = [];
    for (const block of allBlocks) {
        if (block.items.length === 0) continue;
        const destGroups = groupByDestination(block.items);
        for (const group of destGroups) {
            for (let i = 0; i < group.items.length; i++) {
                const item = group.items[i];
                const key = chkItemKey(item);
                const sel = tableOutput.querySelector(`.status-select[data-key="${CSS.escape(key)}"]`);
                const noteInp = tableOutput.querySelector(`.note-input[data-key="${CSS.escape(key)}"]`);
                xferItems.push({
                    key,
                    boxId: (item['BoxID'] || '').trim(),
                    boxName: item['Box Name'] || '',
                    category: item['Box Category'] || '',
                    destination: (item['Destination'] || '').trim(),
                    cost: parseFloat(item['Unit Cost Price']) || 0,
                    status: sel ? sel.value : '',
                    note: noteInp ? noteInp.value : ''
                });
            }
        }
    }

    // 4. Build matching pools (group stock by normalized dest + boxId)
    // For each xfer item, consume one matching stock row
    const stockPool = stockOuts.map(r => ({
        boxId: (r['Box ID'] || '').trim(),
        boxName: r['Box Name'] || '',
        destination: (r['Destination Store'] || '').trim(),
        type: (r['Stock Transfer Type'] || '').trim(),
        cost: parseFloat(r['Unit Cost Value']) || 0,
        used: false
    }));

    const XFER_TYPE = 'XFER Regular Transfer Out';
    const DISCOUNT_STATUSES = ['Printed cover', 'Vendido en tienda', 'Ya enviado (RMA...)', 'No shipeable'];

    const matched = [];       // Correct: boxId + dest + XFER type
    const wrongType = [];     // boxId + dest match but wrong type
    const justified = [];     // Not sent but has a justified status
    const missing = [];       // Not sent, no justified status
    const reviewing = [];     // Status is REVISAR (treated as no status)

    for (const xItem of xferItems) {
        // Items the user has justified as not-XFER (RMA, Vendido en tienda, Printed cover,
        // No shipeable) must NOT consume a stock match — otherwise an identical line that
        // actually went out via XFER ends up orphaned and shown as pending.
        if (DISCOUNT_STATUSES.includes(xItem.status)) {
            justified.push(xItem);
            continue;
        }

        const xDest = normStore(xItem.destination);
        const xBox = xItem.boxId;

        // Try exact match with correct type first
        let found = stockPool.find(s =>
            !s.used && s.boxId === xBox && normStore(s.destination) === xDest && s.type === XFER_TYPE
        );

        if (found) {
            found.used = true;
            matched.push({ xfer: xItem, stock: found });
            continue;
        }

        // Try exact match with wrong type
        found = stockPool.find(s =>
            !s.used && s.boxId === xBox && normStore(s.destination) === xDest && s.type !== XFER_TYPE
        );

        if (found) {
            found.used = true;
            wrongType.push({ xfer: xItem, stock: found });
            continue;
        }

        // Not found in stock — REVISAR or no status → missing
        missing.push(xItem);
    }

    // 5. Find similar items for missing ones
    // Similarity by name: extract significant words and compute overlap
    function nameWords(name) {
        return (name || '').toLowerCase()
            .replace(/[,()"/]/g, ' ')
            .split(/\s+/)
            .filter(w => w.length > 2 && !['sin', 'con', 'the', 'caja', 'dlc'].includes(w));
    }

    function nameSimilarity(a, b) {
        const wa = nameWords(a);
        const wb = nameWords(b);
        if (wa.length === 0 || wb.length === 0) return 0;
        const common = wa.filter(w => wb.includes(w)).length;
        return common / Math.max(wa.length, wb.length);
    }

    for (const m of missing) {
        const mDest = normStore(m.destination);
        const mBase = baseBoxId(m.boxId);

        // Level 1: similar Box ID to same dest
        let similar = stockPool.find(s =>
            !s.used && normStore(s.destination) === mDest &&
            s.boxId !== m.boxId && baseBoxId(s.boxId) === mBase
        );

        // Level 2: similar Box Name to same dest, XFER type, unused
        if (!similar) {
            let bestScore = 0;
            let bestMatch = null;
            for (const s of stockPool) {
                if (s.used) continue;
                if (normStore(s.destination) !== mDest) continue;
                if (s.type !== XFER_TYPE) continue;
                const score = nameSimilarity(m.boxName, s.boxName);
                if (score > bestScore && score >= 0.4) {
                    bestScore = score;
                    bestMatch = s;
                }
            }
            if (bestMatch) {
                similar = bestMatch;
                similar._matchType = 'name';
                similar._matchScore = bestScore;
            }
        }

        m._similar = similar || null;
    }

    // 6. Extra sends: stock items not matched to any xfer item
    const extras = stockPool.filter(s => !s.used);

    // 7. Compute stats (only XFER type counts for %)
    const totalXfer = xferItems.length;
    const totalCostAll = xferItems.reduce((s, it) => s + it.cost, 0);
    const justifiedCost = justified.reduce((s, it) => s + it.cost, 0);
    const effectiveCost = totalCostAll - justifiedCost;
    const totalJustified = justified.length;
    const effective = totalXfer - totalJustified;
    const correctCount = matched.length;
    const correctPct = effective > 0 ? (correctCount / effective) * 100 : 0;
    const correctCost = matched.reduce((s, m) => s + m.xfer.cost, 0);
    const correctCostPct = effectiveCost > 0 ? (correctCost / effectiveCost) * 100 : 0;

    // 8. Render
    let html = `
        <div class="chk-stats">
            <div class="chk-stat chk-stat-green">
                <div class="chk-stat-value">${correctCostPct.toFixed(1)}%</div>
                <div class="chk-stat-label">Enviado XFER (coste)</div>
            </div>
            <div class="chk-stat chk-stat-blue">
                <div class="chk-stat-value">${correctCount}/${effective}</div>
                <div class="chk-stat-label">Items (${correctPct.toFixed(1)}%)</div>
            </div>
            <div class="chk-stat chk-stat-yellow">
                <div class="chk-stat-value">${wrongType.length}</div>
                <div class="chk-stat-label">Tipo incorrecto</div>
            </div>
            <div class="chk-stat chk-stat-red">
                <div class="chk-stat-value">${missing.length}</div>
                <div class="chk-stat-label">Faltan por enviar</div>
            </div>
        </div>
    `;

    // Wrong type section
    if (wrongType.length > 0) {
        html += `<div class="chk-section">
            <div class="chk-section-title">Enviados con tipo incorrecto <span class="chk-section-count">${wrongType.length}</span></div>
            <table class="chk-table"><thead><tr><th>Box Name</th><th>Destino</th><th>Estado</th><th>Tipo usado</th><th>%</th></tr></thead><tbody>`;
        for (const w of wrongType) {
            const pct = effectiveCost > 0 ? (w.xfer.cost / effectiveCost) * 100 : 0;
            html += `<tr>
                <td>${w.xfer.boxName}</td>
                <td>${w.xfer.destination}</td>
                <td>${statusBadge(w.xfer.status)}</td>
                <td><span class="chk-type-badge chk-type-wrong">${w.stock.type}</span></td>
                <td class="s-pct">${pct.toFixed(2)}%</td>
            </tr>`;
        }
        html += '</tbody></table></div>';
    }

    // Justified section
    if (justified.length > 0) {
        html += `<div class="chk-section">
            <div class="chk-section-title">Justificados por estado <span class="chk-section-count">${justified.length}</span></div>
            <table class="chk-table"><thead><tr><th>Box Name</th><th>Destino</th><th>Estado</th><th>%</th></tr></thead><tbody>`;
        for (const j of justified) {
            const pct = totalCostAll > 0 ? (j.cost / totalCostAll) * 100 : 0;
            html += `<tr>
                <td>${j.boxName}</td>
                <td>${j.destination}</td>
                <td>${statusBadge(j.status)}</td>
                <td class="s-pct">${pct.toFixed(2)}%</td>
            </tr>`;
        }
        html += '</tbody></table></div>';
    }

    // Missing section
    if (missing.length > 0) {
        html += `<div class="chk-section">
            <div class="chk-section-title">Pendientes de enviar <span class="chk-section-count">${missing.length}</span>
                <button class="btn-chk-print" data-print="missing" title="Imprimir lista">${PRINT_ICON}</button>
            </div>
            <table class="chk-table"><thead><tr><th>Box Name</th><th>Box ID</th><th>Destino</th><th>Estado</th><th>Penaliza</th><th>Posible sustituto</th><th>Notas</th></tr></thead><tbody>`;
        for (const m of missing) {
            const penPct = effectiveCost > 0 ? (m.cost / effectiveCost) * 100 : 0;
            let sim = '—';
            if (m._similar) {
                const pct = m._similar._matchScore ? `${Math.round(m._similar._matchScore * 100)}%` : 'ID';
                sim = `<span class="chk-similar">${m._similar.boxName}<br><small>${m._similar.boxId} · coincidencia: ${pct}</small></span>`;
            }
            html += `<tr>
                <td>${m.boxName}</td>
                <td class="chk-boxid">${m.boxId}</td>
                <td>${m.destination}</td>
                <td>${statusBadge(m.status)}</td>
                <td class="s-pct">${penPct.toFixed(2)}%</td>
                <td>${sim}</td>
                <td class="chk-note"><textarea class="chk-note-input" data-key="${esc(m.key)}" placeholder="…">${esc(m.note || '')}</textarea></td>
            </tr>`;
        }
        html += '</tbody></table></div>';
    }

    // Extras section — collapse non-XFER types into summary rows
    if (extras.length > 0) {
        // Separate XFER Regular Transfer Out extras from other types
        const xferExtras = extras.filter(e => e.type === XFER_TYPE);
        const otherExtras = extras.filter(e => e.type !== XFER_TYPE);

        // Group other types
        const otherByType = {};
        for (const e of otherExtras) {
            const key = e.type || 'Sin tipo';
            if (!otherByType[key]) otherByType[key] = [];
            otherByType[key].push(e);
        }

        html += `<div class="chk-section">
            <div class="chk-section-title">Envíos no solicitados <span class="chk-section-count">${extras.length}</span>
                ${xferExtras.length > 0 ? `<button class="btn-chk-print" data-print="extras" title="Imprimir XFER Regular Transfer Out (${xferExtras.length})">${PRINT_ICON}</button>` : ''}
            </div>
            <table class="chk-table"><thead><tr><th>Box Name</th><th>Box ID</th><th>Destino</th><th>Tipo</th></tr></thead><tbody>`;

        // Show individual XFER extras (these are relevant)
        for (const e of xferExtras) {
            html += `<tr>
                <td>${e.boxName}</td>
                <td class="chk-boxid">${e.boxId}</td>
                <td>${e.destination}</td>
                <td><span class="chk-type-badge chk-type-ok">${e.type}</span></td>
            </tr>`;
        }

        // Collapse other types — expandable or summary depending on type
        const EXPANDABLE_TYPES = ['RMA Stock Out'];
        for (const [type, items] of Object.entries(otherByType)) {
            const expandable = EXPANDABLE_TYPES.some(t => type.includes(t));
            if (expandable) {
                const groupId = `chk-group-${type.replace(/[^a-zA-Z0-9]/g, '_')}`;
                html += `<tr style="opacity:0.6;cursor:pointer" onclick="document.querySelectorAll('.${groupId}').forEach(r=>r.hidden=!r.hidden);this.querySelector('.chk-expand-arrow').classList.toggle('open')">
                    <td><span class="chk-expand-arrow">&#9654;</span> ${items.length} items</td>
                    <td class="chk-boxid">—</td>
                    <td>—</td>
                    <td><span class="chk-type-badge chk-type-wrong">${type}</span></td>
                </tr>`;
                for (const e of items) {
                    html += `<tr class="${groupId}" hidden style="opacity:0.6">
                        <td>${e.boxName}</td>
                        <td class="chk-boxid">${e.boxId}</td>
                        <td>${e.destination}</td>
                        <td><span class="chk-type-badge chk-type-wrong">${type}</span></td>
                    </tr>`;
                }
            } else {
                html += `<tr style="opacity:0.4">
                    <td>${items.length} items</td>
                    <td class="chk-boxid">—</td>
                    <td>—</td>
                    <td><span class="chk-type-badge chk-type-wrong">${type}</span></td>
                </tr>`;
            }
        }

        html += '</tbody></table></div>';
    }

    // Items that did go out (match in stock CSV) but the user didn't mark as "Enviado".
    // Cause of cabecera vs Revisión drift: the sum of these % equals that gap.
    const matchedUnmarked = matched.filter(m => m.xfer.status !== 'Enviado');
    const matchedOk = matched.filter(m => m.xfer.status === 'Enviado');

    if (matchedUnmarked.length > 0) {
        html += `<div class="chk-section">
            <div class="chk-section-title">Enviado pero no marcado como Enviado <span class="chk-section-count">${matchedUnmarked.length}</span></div>
            <table class="chk-table"><thead><tr><th>Box Name</th><th>Destino</th><th>Estado actual</th><th>%</th></tr></thead><tbody>`;
        for (const m of matchedUnmarked) {
            const pct = effectiveCost > 0 ? (m.xfer.cost / effectiveCost) * 100 : 0;
            html += `<tr>
                <td>${m.xfer.boxName}</td>
                <td>${m.xfer.destination}</td>
                <td>${statusBadge(m.xfer.status)}</td>
                <td class="s-pct">${pct.toFixed(2)}%</td>
            </tr>`;
        }
        html += '</tbody></table></div>';
    }

    if (matchedOk.length > 0) {
        html += `<div class="chk-section">
            <div class="chk-section-title">Enviados correctamente <span class="chk-section-count">${matchedOk.length}</span></div>
            <table class="chk-table"><thead><tr><th>Box Name</th><th>Destino</th><th>Estado</th></tr></thead><tbody>`;
        for (const m of matchedOk) {
            html += `<tr><td>${m.xfer.boxName}</td><td>${m.xfer.destination}</td><td>${statusBadge(m.xfer.status)}</td></tr>`;
        }
        html += '</tbody></table></div>';
    }

    // Add print button for "Buscando no encontrado" in missing
    const searchingMissing = missing.filter(m => m.status === 'Buscando no encontrado');
    if (searchingMissing.length > 0) {
        html += `<div class="chk-section">
            <div class="summary-alert summary-alert-warn">
                Buscando no encontrado: ${searchingMissing.length} items
                <button class="btn-print-searching" title="Imprimir lista">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="6 9 6 2 18 2 18 9"/>
                        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
                        <rect x="6" y="14" width="12" height="8"/>
                    </svg>
                </button>
            </div>
        </div>`;
    }

    checkerBody.innerHTML = html;

    // Bind print button in checker
    const chkPrintBtn = checkerBody.querySelector('.btn-print-searching');
    if (chkPrintBtn) {
        const searchData = searchingMissing.map(m => ({
            boxId: m.boxId, name: m.boxName, dest: m.destination,
            category: m.category || '',
            pct: effectiveCost > 0 ? (m.cost / effectiveCost) * 100 : 0
        }));
        chkPrintBtn.addEventListener('click', () => printSearchingList(searchData, getStoreCode()));
    }

    // Bind editable notes in "Pendientes de enviar" — sync to main table + persist
    checkerBody.querySelectorAll('.chk-note-input').forEach(inp => {
        inp.addEventListener('change', () => {
            const key = inp.getAttribute('data-key');
            const main = tableOutput.querySelector(`.note-input[data-key="${CSS.escape(key)}"]`);
            if (main) main.value = inp.value;
            const btn = tableOutput.querySelector(`.note-btn[data-key="${CSS.escape(key)}"]`);
            if (btn) setNoteBtnState(btn, inp.value.trim() !== '');
            saveState();
        });
    });

    // Helper: read the latest note for an item (main table is source of truth)
    const liveNote = (key, fallback) => {
        const inp = tableOutput.querySelector(`.note-input[data-key="${CSS.escape(key)}"]`);
        return inp ? inp.value : (fallback || '');
    };

    // Bind print buttons — "Pendientes de enviar" and "Envíos no solicitados" (XFER only)
    checkerBody.querySelectorAll('.btn-chk-print').forEach(btn => {
        btn.addEventListener('click', () => {
            const store = getStoreCode();
            if (btn.dataset.print === 'missing') {
                printCheckerList('Pendientes de enviar', store, missing, [
                    { label: 'Destino', get: m => m.destination },
                    { label: 'Box ID', get: m => m.boxId },
                    { label: 'Box Name', get: m => m.boxName },
                    { label: 'Estado', get: m => m.status || '—' },
                    { label: '%', get: m => (effectiveCost > 0 ? (m.cost / effectiveCost) * 100 : 0).toFixed(2) + '%', align: 'pct' },
                    { label: 'Notas', get: m => liveNote(m.key, m.note) }
                ]);
            } else if (btn.dataset.print === 'extras') {
                const xferExtrasForPrint = extras.filter(e => e.type === XFER_TYPE);
                printCheckerList('Envíos no solicitados — XFER Regular Transfer Out', store, xferExtrasForPrint, [
                    { label: 'Destino', get: e => e.destination },
                    { label: 'Box ID', get: e => e.boxId },
                    { label: 'Box Name', get: e => e.boxName }
                ]);
            }
        });
    });

    checkerOverlay.classList.add('open');
}

// === Summary panel ===
const summaryOverlay = document.getElementById('summaryOverlay');
const summaryBody = document.getElementById('summaryBody');
const summaryClose = document.getElementById('summaryClose');
const btnSummary = document.getElementById('btnSummary');

if (btnSummary) {
    btnSummary.addEventListener('click', (e) => {
        e.preventDefault();
        renderSummary();
        summaryOverlay.classList.add('open');
    });
}

if (summaryClose) {
    summaryClose.addEventListener('click', () => {
        summaryOverlay.classList.remove('open');
    });
}


function renderSummary() {
    if (!summaryBody || !_lastCSV) {
        if (summaryBody) summaryBody.innerHTML = '<p style="color:var(--color-text-lighter);text-align:center;padding:2rem 0">No hay datos cargados</p>';
        return;
    }

    const rows = parseCSV(_lastCSV);
    const expanded = expandRows(rows);
    const totalItems = expanded.length;
    const totalCost = expanded.reduce((s, r) => s + (parseFloat(r['Unit Cost Price']) || 0), 0);

    // Read current statuses from the DOM
    const statusMap = {};
    tableOutput.querySelectorAll('.status-select').forEach(sel => {
        const key = sel.getAttribute('data-key');
        if (key) statusMap[key] = sel.value;
    });

    // Assign status to each expanded item
    const groups = groupByDestination(expanded);
    const allItemsWithStatus = [];
    const allBlocks = classifyItems(expanded, totalCost);
    const sumItemKey = buildItemKeys(expanded);

    for (const block of allBlocks) {
        if (block.items.length === 0) continue;
        const destGroups = groupByDestination(block.items);
        for (const group of destGroups) {
            for (let i = 0; i < group.items.length; i++) {
                const item = group.items[i];
                const key = sumItemKey(item);
                allItemsWithStatus.push({
                    ...item,
                    _status: statusMap[key] || '',
                    _cost: parseFloat(item['Unit Cost Price']) || 0
                });
            }
        }
    }

    // Statuses that discount items (REVISAR = no status effectively)
    const DISCOUNT_STATUSES = ['Printed cover', 'Vendido en tienda', 'Ya enviado (RMA...)', 'No shipeable'];
    const COVERED_STATUS = 'Enviado';
    const SEARCHING_STATUS = 'Buscando no encontrado';

    // Compute discount breakdown
    const discountRows = DISCOUNT_STATUSES.map(status => {
        const items = allItemsWithStatus.filter(it => it._status === status);
        const count = items.length;
        const cost = items.reduce((s, it) => s + it._cost, 0);
        const pct = totalCost > 0 ? (cost / totalCost) * 100 : 0;
        const boxIds = items.map(it => it['BoxID'] || '').filter(Boolean);
        // For "Printed cover" only: TSV of BoxID + Box Name + Box Category
        // so it pastes directly into the cover-request spreadsheet template
        // (columns B, C, D — first three data columns after the row number).
        const tsv = status === 'Printed cover'
            ? items.map(it => [
                  (it['BoxID'] || '').trim(),
                  (it['Box Name'] || '').trim(),
                  (it['Box Category'] || '').trim()
              ].join('\t')).join('\n')
            : '';
        return { status, count, cost, pct, boxIds, tsv };
    });

    const totalDiscountCount = discountRows.reduce((s, r) => s + r.count, 0);
    const totalDiscountCost = discountRows.reduce((s, r) => s + r.cost, 0);
    const totalDiscountPct = totalCost > 0 ? (totalDiscountCost / totalCost) * 100 : 0;

    // Effective values
    const effectiveItems = totalItems - totalDiscountCount;
    const effectiveCost = totalCost - totalDiscountCost;

    // Covered (Enviado)
    const coveredItems = allItemsWithStatus.filter(it => it._status === COVERED_STATUS);
    const coveredCount = coveredItems.length;
    const coveredCost = coveredItems.reduce((s, it) => s + it._cost, 0);
    const coveredPctCost = effectiveCost > 0 ? (coveredCost / effectiveCost) * 100 : 0;
    const coveredPctItems = effectiveItems > 0 ? (coveredCount / effectiveItems) * 100 : 0;

    // Searching
    const searchingItems = allItemsWithStatus.filter(it => it._status === SEARCHING_STATUS);
    const searchingCount = searchingItems.length;
    const searchingCost = searchingItems.reduce((s, it) => s + it._cost, 0);
    const searchingPct = effectiveCost > 0 ? (searchingCost / effectiveCost) * 100 : 0;

    // Progress bar color
    let pctClass = 'pct-green';
    if (coveredPctCost < 85) pctClass = 'pct-red';
    else if (coveredPctCost < 95) pctClass = 'pct-yellow';

    const storeName = getStoreCode() || 'Tienda';

    summaryBody.innerHTML = `
        <div class="summary-store">${storeName}</div>
        <div class="summary-total">${totalItems} items · ${totalCost.toFixed(2)} €</div>

        <div class="summary-section-title">Descontado por estado</div>
        <table class="summary-table">
            <thead>
                <tr>
                    <th class="s-label">Estado</th>
                    <th class="s-count">Uds</th>
                    <th class="s-cost">Unit price</th>
                    <th class="s-pct">%</th>
                    <th class="s-copy" title="Copiar para global fulfilment">IDs</th>
                    <th class="s-copy" title="Copiar para petición de printing">Carátulas</th>
                </tr>
            </thead>
            <tbody>
            ${discountRows.map(r => `
                <tr>
                    <td class="s-label">${r.status}</td>
                    <td class="s-count">${r.count}</td>
                    <td class="s-cost">${r.cost.toFixed(2)} €</td>
                    <td class="s-pct">${r.pct.toFixed(2)}%</td>
                    <td class="s-copy">${r.count > 0 ? `
                        <button class="btn-copy-ids" data-ids="${r.boxIds.join('\n').replace(/"/g, '&quot;')}" title="Copiar BoxIDs">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        </button>
                    ` : ''}</td>
                    <td class="s-copy">${r.status === 'Printed cover' && r.count > 0 ? `
                        <button class="btn-copy-tsv" data-tsv="${r.tsv.replace(/"/g, '&quot;')}" title="Copiar BoxID + Nombre + Categoría para pegar en la plantilla de carátulas (cols. B, C, D)">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/></svg>
                        </button>
                    ` : ''}</td>
                </tr>
            `).join('')}
            <tr class="s-total-row">
                <td class="s-label">Total no penalizado</td>
                <td class="s-count">${totalDiscountCount}</td>
                <td class="s-cost">${totalDiscountCost.toFixed(2)} €</td>
                <td class="s-pct">${totalDiscountPct.toFixed(2)}%</td>
                <td class="s-copy"></td>
                <td class="s-copy"></td>
            </tr>
            </tbody>
        </table>

        <div class="summary-section-title">Valor efectivo</div>
        <div class="summary-effective">${effectiveItems} items · ${effectiveCost.toFixed(2)} €</div>

        <div class="summary-section-title">Cubierto (Enviado)</div>
        <div class="summary-progress-wrap">
            <div class="summary-progress-bar">
                <div class="summary-progress-fill ${pctClass}" style="width: ${Math.min(coveredPctCost, 100)}%"></div>
            </div>
            <div class="summary-progress-labels">
                <span class="summary-progress-main">${coveredPctCost.toFixed(2)}% coste</span>
                <span class="summary-progress-secondary">${coveredPctItems.toFixed(2)}% items</span>
            </div>
        </div>

        ${searchingCount > 0 ? `
            <div class="summary-alert summary-alert-warn">
                Buscando no encontrado: ${searchingCount} items · ${searchingCost.toFixed(2)} € · ${searchingPct.toFixed(2)}%
                <button class="btn-print-searching" title="Imprimir lista">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="6 9 6 2 18 2 18 9"/>
                        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
                        <rect x="6" y="14" width="12" height="8"/>
                    </svg>
                </button>
            </div>
        ` : `
            <div class="summary-alert summary-alert-ok">
                No hay items pendientes de buscar
            </div>
        `}
    `;

    // Bind print button for searching items
    const printBtn = summaryBody.querySelector('.btn-print-searching');
    if (printBtn) {
        const effCost = effectiveCost;
        const searchData = searchingItems.map(it => ({
            boxId: it['BoxID'] || '',
            name: it['Box Name'] || '',
            dest: it['Destination'] || '',
            category: it['Box Category'] || '',
            pct: effCost > 0 ? (it._cost / effCost) * 100 : 0
        }));
        printBtn.addEventListener('click', () => printSearchingList(searchData, getStoreCode()));
    }
}

// === Print "Buscando no encontrado" list ===
function printSearchingList(items, store) {
    const totalPct = items.reduce((s, it) => s + (it.pct || 0), 0);
    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html><head><title>Buscando no encontrado</title>
        <style>
            body { font-family: Arial, sans-serif; font-size: 9pt; margin: 1cm; }
            h2 { font-size: 12pt; margin-bottom: 0.3cm; }
            .meta { font-size: 8pt; color: #666; margin-bottom: 0.5cm; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #ccc; padding: 3px 6px; text-align: left; }
            th { background: #f0f0f0; font-size: 8pt; }
            .pct { text-align: right; }
            .total { font-weight: bold; border-top: 2px solid #333; }
            @media print { @page { size: landscape; margin: 0.5cm; } }
        </style></head><body>
        <h2>Buscando no encontrado — ${store}</h2>
        <div class="meta">${items.length} items · ${totalPct.toFixed(2)}% del fulfilment · ${new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
        <table><thead><tr><th>Destino</th><th>Box ID</th><th>Box Name</th><th>Categoría</th><th class="pct">%</th></tr></thead><tbody>
        ${items.map(it => `<tr><td>${it.dest}</td><td>${it.boxId}</td><td>${it.name}</td><td>${it.category}</td><td class="pct">${(it.pct || 0).toFixed(2)}%</td></tr>`).join('')}
        <tr class="total"><td colspan="4">Total</td><td class="pct">${totalPct.toFixed(2)}%</td></tr>
        </tbody></table></body></html>`);
    win.document.close();
    win.print();
}

// === Generic checker list print (Pendientes / Envíos no solicitados) ===
// Same landscape compact format as printSearchingList. `columns` is an array of
// { label, get:(item)=>value, align? } so each section can pick its own columns.
function printCheckerList(title, store, items, columns) {
    const win = window.open('', '_blank');
    const headCols = columns.map(c => `<th${c.align ? ` class="${c.align}"` : ''}>${esc(c.label)}</th>`).join('');
    const bodyRows = items.map(it =>
        '<tr>' + columns.map(c => `<td${c.align ? ` class="${c.align}"` : ''}>${esc(c.get(it))}</td>`).join('') + '</tr>'
    ).join('');
    win.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title>
        <style>
            body { font-family: Arial, sans-serif; font-size: 9pt; margin: 1cm; }
            h2 { font-size: 12pt; margin-bottom: 0.3cm; }
            .meta { font-size: 8pt; color: #666; margin-bottom: 0.5cm; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #ccc; padding: 3px 6px; text-align: left; }
            th { background: #f0f0f0; font-size: 8pt; }
            .pct { text-align: right; }
            @media print { @page { size: landscape; margin: 0.5cm; } }
        </style></head><body>
        <h2>${esc(title)} — ${esc(store)}</h2>
        <div class="meta">${items.length} items · ${new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
        <table><thead><tr>${headCols}</tr></thead><tbody>${bodyRows}</tbody></table>
        </body></html>`);
    win.document.close();
    win.print();
}

// === Copy BoxIDs buttons (summary panel) ===
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-copy-ids');
    if (!btn) return;
    const ids = btn.dataset.ids;
    if (!ids) return;
    navigator.clipboard.writeText(ids).then(() => {
        btn.classList.add('copied');
        setTimeout(() => btn.classList.remove('copied'), 1500);
    });
});

// Printed cover: copy BoxID + Name + Category as TSV for the cover-request
// spreadsheet. Pastes directly into columns B/C/D starting at the first data row.
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-copy-tsv');
    if (!btn) return;
    const tsv = btn.dataset.tsv;
    if (!tsv) return;
    navigator.clipboard.writeText(tsv).then(() => {
        btn.classList.add('copied');
        setTimeout(() => btn.classList.remove('copied'), 1500);
    });
});

// === BOX ID search (pistola lectora) ===
// Read-only lookup against the loaded list: never changes statuses.
const boxSearchBar = document.getElementById('boxSearchBar');
const boxSearchInput = document.getElementById('boxSearchInput');
const boxSearchClear = document.getElementById('boxSearchClear');
const boxSearchResult = document.getElementById('boxSearchResult');
const BS_DISCOUNT = ['Printed cover', 'Vendido en tienda', 'Ya enviado (RMA...)', 'No shipeable'];
let _bsIndexCSV = null;
let _bsIndex = [];
let _bsTimer = null;

function syncBoxSearchBar() {
    boxSearchBar.hidden = fileBarActions.hidden;
    if (boxSearchBar.hidden) clearBoxSearch();
}

// One entry per BoxID + destination, with the row keys of all its units
function getBoxSearchIndex() {
    if (_bsIndexCSV === _lastCSV) return _bsIndex;
    const expanded = expandRows(parseCSV(_lastCSV || ''));
    const itemKey = buildItemKeys(expanded);
    const map = new Map();
    for (const item of expanded) {
        const boxId = (item['BoxID'] || '').trim();
        if (!boxId) continue;
        const dest = (item['Destination'] || '').trim();
        const k = `${boxId}|${dest}`;
        if (!map.has(k)) map.set(k, { boxId, norm: boxId.toUpperCase(), name: item['Box Name'] || '', dest, keys: [] });
        map.get(k).keys.push(itemKey(item));
    }
    _bsIndexCSV = _lastCSV;
    _bsIndex = [...map.values()];
    return _bsIndex;
}

function bsStatus(key) {
    const sel = tableOutput.querySelector(`.status-select[data-key="${CSS.escape(key)}"]`);
    return sel ? sel.value : '';
}

function bsIsPending(status) {
    return !status || status === 'Buscando no encontrado' || status === 'REVISAR';
}

function bsOneEditApart(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; continue; }
        if (++edits > 1) return false;
        if (a.length > b.length) i++;
        else if (b.length > a.length) j++;
        else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
}

// Highlight the characters of the list ID that differ from what was scanned
function bsDiffId(id, q) {
    let out = '';
    for (let i = 0; i < id.length; i++) {
        out += id[i].toUpperCase() === q[i] ? esc(id[i]) : `<mark>${esc(id[i])}</mark>`;
    }
    return out;
}

function bsHit(entry, q, reason) {
    const statuses = entry.keys.map(bsStatus);
    const sent = statuses.filter(s => s === 'Enviado').length;
    const chips = [...new Set(statuses)].map(statusBadge).join(' ');
    const jumpKey = entry.keys[statuses.findIndex(s => s !== 'Enviado')] || entry.keys[0];
    // Character highlight only makes sense when both IDs line up from the start
    const aligned = reason && (entry.norm.length === q.length || entry.norm.startsWith(q) || q.startsWith(entry.norm));
    return `<div class="bs-hit">
        <div class="bs-hit-main">
            <span class="bs-hit-id">${aligned ? bsDiffId(entry.boxId, q) : esc(entry.boxId)}</span>
            <span class="bs-hit-name">${esc(entry.name)}</span>
            <span class="bs-hit-meta">→ <b>${esc(entry.dest)}</b> · ${entry.keys.length} en lista · ${sent} enviada${sent === 1 ? '' : 's'} ${chips}
                ${reason ? `<span class="bs-reason">${reason}</span>` : ''}</span>
        </div>
        <button class="btn btn-secondary btn-sm bs-jump" data-key="${esc(jumpKey)}">Ir a la fila</button>
    </div>`;
}

function bsVerdict(cls, icon, title, sub, hits) {
    boxSearchResult.innerHTML = `<div class="bs-verdict bs-${cls}" role="status">
        <div class="bs-head"><span class="bs-icon">${icon}</span>${title}</div>
        <div class="bs-sub">${sub}</div>
        ${hits ? `<div class="bs-hits">${hits}</div>` : ''}
    </div>`;
    boxSearchResult.hidden = false;
}

function runBoxSearch() {
    const q = boxSearchInput.value.trim().toUpperCase();
    boxSearchClear.hidden = !q;
    if (q.length < 3 || !_lastCSV) {
        boxSearchResult.hidden = true;
        boxSearchResult.innerHTML = '';
        return;
    }
    const index = getBoxSearchIndex();

    // 1. Exact match
    const exact = index.filter(e => e.norm === q);
    if (exact.length) {
        const statuses = exact.flatMap(e => e.keys.map(bsStatus));
        const pending = statuses.filter(bsIsPending).length;
        const hits = exact.map(e => bsHit(e, q)).join('');
        if (pending > 0) {
            const dests = [...new Set(exact.map(e => e.dest))].map(esc).join(', ');
            bsVerdict('ok', '✓', 'Sí, está en la lista',
                `Envíalo a <b>${dests}</b>. Queda${pending === 1 ? '' : 'n'} ${pending} por enviar.`, hits);
        } else if (statuses.every(s => s === 'Enviado')) {
            bsVerdict('warn', '!', 'Está en la lista, pero ya está todo enviado',
                `${statuses.length === 1 ? 'La unidad de este BOX ID ya está marcada' : `Las ${statuses.length} unidades de este BOX ID ya están marcadas`} como Enviado. Si tienes otra en la mano, no la mandes.`, hits);
        } else {
            const just = statuses.find(s => BS_DISCOUNT.includes(s));
            bsVerdict('info', 'i', 'Está en la lista, pero ya está justificado',
                `Marcado como <b>${esc(just)}</b>. Revisa antes de enviarlo.`, hits);
        }
        return;
    }

    // 2. Partial matches: other condition letter, truncated/longer ID, one character off
    const qBase = baseBoxId(q);
    const partial = [];
    for (const e of index) {
        let reason = '';
        if (baseBoxId(e.norm) === qBase) {
            const listCond = e.norm.length > qBase.length ? e.norm.slice(-1) : 'sin letra';
            const qCond = q.length > qBase.length ? q.slice(-1) : 'sin letra';
            reason = `Otra condición: en la lista ${listCond}, escaneado ${qCond}`;
        } else if (q.length >= 5 && (e.norm.includes(q) || q.includes(e.norm))) {
            reason = 'ID incompleto o más largo';
        } else if (q.length >= 6 && bsOneEditApart(q, e.norm)) {
            reason = 'Un carácter distinto';
        }
        if (reason) partial.push(bsHit(e, q, reason));
    }
    if (partial.length) {
        bsVerdict('warn', '!', 'Ojo: no coincide exactamente',
            `<b>${esc(q)}</b> no está en la lista, pero se parece a ${partial.length === 1 ? 'este artículo' : 'estos artículos'}. Comprueba la etiqueta antes de enviarlo.`,
            partial.slice(0, 8).join(''));
        return;
    }

    // 3. Not in the list
    bsVerdict('bad', '✕', 'No está en la lista', `<b>${esc(q)}</b> no aparece en este Xfer. No lo envíes.`);
}

function refreshBoxSearch() {
    if (boxSearchInput.value.trim()) runBoxSearch();
}

function clearBoxSearch() {
    boxSearchInput.value = '';
    runBoxSearch();
}

boxSearchInput.addEventListener('input', () => {
    // Small debounce: a scanner types the whole code in a few ms
    clearTimeout(_bsTimer);
    _bsTimer = setTimeout(runBoxSearch, 150);
});

boxSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(_bsTimer);
        runBoxSearch();
        boxSearchInput.select(); // next scan replaces this one
    } else if (e.key === 'Escape') {
        clearBoxSearch();
    }
});

boxSearchClear.addEventListener('click', () => {
    clearBoxSearch();
    boxSearchInput.focus();
});

// Status changed in the table → verdict counts must follow
tableOutput.addEventListener('change', (e) => {
    if (e.target.classList.contains('status-select')) refreshBoxSearch();
});

boxSearchResult.addEventListener('click', (e) => {
    const btn = e.target.closest('.bs-jump');
    if (!btn) return;
    const sel = tableOutput.querySelector(`.status-select[data-key="${CSS.escape(btn.dataset.key)}"]`);
    const row = sel && sel.closest('tr');
    if (!row) return;
    // "Por estado" view: open the collapsed group first
    if (row.hidden) {
        const toggle = row.closest('tbody').querySelector('.status-toggle');
        if (toggle) toggle.click();
    }
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('bs-flash');
    void row.offsetWidth;
    row.classList.add('bs-flash');
});

// A scan that lands while the focus is elsewhere (a status dropdown, the page...)
// goes to the search box instead — otherwise it could change a dropdown's value.
document.addEventListener('keydown', (e) => {
    if (boxSearchBar.hidden || e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1 || e.key === ' ') return;
    if (document.querySelector('.checker-overlay.open, .summary-overlay.open, .settings-overlay.open, .changelog-overlay.open')) return;
    const el = document.activeElement;
    if (el === boxSearchInput) return;
    const typing = el && (el.tagName === 'TEXTAREA' || el.isContentEditable ||
        (el.tagName === 'INPUT' && ['text', 'search', 'password', 'number', 'email', 'tel', 'url'].includes(el.type)));
    if (typing) return;
    e.preventDefault();
    boxSearchInput.value = e.key;
    boxSearchInput.focus();
    boxSearchInput.dispatchEvent(new Event('input'));
}, true);
