/**
 * Sheet-backed tables for the operations processor.
 *
 * Implements the same interface as the simulator's spreadsheet handle (rows / append / update / updateAll / replaceAll), so the shared
 * processor core (ProcessorCore.gs, generated from agents/contracts/processor-core.cjs) runs unchanged.
 * Cell layout and encoding come from Tables.gs (generated from agents/contracts/tables.cjs): every cell is TEXT, and every write goes
 * through neutraliseCell, so nothing written here can start a formula.
 *
 * Rules: one load per tab per run (cached); the cache is changed only AFTER the sheet write succeeded, and dropped on any failure;
 * a header that does not match the expected columns stops the run (a reordered column would otherwise corrupt state).
 */

function SheetStore_(spreadsheet, which, tables) {
  this.ss = spreadsheet; this.which = which; this.tables = tables; this.cache = {};
}

SheetStore_.prototype.sheet_ = function (tab) {
  var s = this.ss.getSheetByName(tab);
  if (!s) throw new Error('Missing tab "' + tab + '": run setupOperations()');
  return s;
};

SheetStore_.prototype.load_ = function (tab) {
  if (this.cache[tab]) return this.cache[tab];
  var sheet = this.sheet_(tab), head = this.tables.header(this.which, tab), n = head.length;
  var h = sheet.getRange(1, 1, 1, n).getValues()[0];
  for (var i = 0; i < n; i++) if (String(h[i]) !== head[i]) throw new Error('Tab "' + tab + '": column ' + (i + 1) + ' must be "' + head[i] + '"');
  var entries = [], corrupt = [], last = sheet.getLastRow();
  if (last > 1) {
    var values = sheet.getRange(2, 1, last - 1, n).getValues();
    for (var r = 0; r < values.length; r++) {
      var empty = true;
      for (var c = 0; c < n; c++) if (values[r][c] !== '' && values[r][c] !== null && values[r][c] !== undefined) { empty = false; break; }
      if (empty) continue;
      try { entries.push({ n: r + 2, row: this.tables.decodeRow(this.which, tab, values[r]) }); }
      catch (e) { if (this.which === "control") throw e; corrupt.push({ n: r + 2, cells: values[r] }); }
    }
  }
  this.cache[tab] = { entries: entries, corrupt: corrupt, width: n };
  return this.cache[tab];
};

SheetStore_.prototype.write_ = function (fn) {
  try { return fn(); } catch (e) { this.cache = {}; throw e; }   // never trust the cache after a failed write
};

SheetStore_.prototype.rows = function (tab) {
  return this.load_(tab).entries.map(function (e) { return JSON.parse(JSON.stringify(e.row)); });
};

SheetStore_.prototype.append = function (tab, row) {
  var t = this.load_(tab), sheet = this.sheet_(tab);
  var cells = this.tables.encodeRow(this.which, tab, row);
  var n = sheet.getLastRow() + 1;
  this.write_(function () { sheet.getRange(n, 1, 1, t.width).setValues([cells]); });
  t.entries.push({ n: n, row: this.tables.decodeRow(this.which, tab, cells) });
};

SheetStore_.prototype.updateEntry_ = function (tab, entry, patch) {
  var t = this.load_(tab), sheet = this.sheet_(tab);
  var merged = {};
  for (var k in entry.row) merged[k] = entry.row[k];
  for (var p in patch) merged[p] = patch[p];
  var cells = this.tables.encodeRow(this.which, tab, merged);
  this.write_(function () { sheet.getRange(entry.n, 1, 1, t.width).setValues([cells]); });
  entry.row = this.tables.decodeRow(this.which, tab, cells);
};

function matches_(row, match) {
  for (var k in match) if (row[k] !== match[k]) return false;
  return true;
}

/** Merge `patch` into the first row matching `match`. Returns false if none. */
SheetStore_.prototype.update = function (tab, match, patch) {
  var es = this.load_(tab).entries;
  for (var i = 0; i < es.length; i++) if (matches_(es[i].row, match)) { this.updateEntry_(tab, es[i], patch); return true; }
  return false;
};

SheetStore_.prototype.updateAll = function (tab, match, patch) {
  var es = this.load_(tab).entries.filter(function (e) { return matches_(e.row, match); });
  for (var i = 0; i < es.length; i++) this.updateEntry_(tab, es[i], patch);
  return es.length;
};

/** Replace every data row. New rows are written first (one call), then any leftover old rows are cleared. */
SheetStore_.prototype.replaceAll = function (tab, newRows) {
  var t = this.load_(tab), sheet = this.sheet_(tab), self = this;
  var cells = newRows.map(function (r) { return self.tables.encodeRow(self.which, tab, r); });
  var before = Math.max(sheet.getLastRow() - 1, 0);
  this.write_(function () {
    if (cells.length) sheet.getRange(2, 1, cells.length, t.width).setValues(cells);
    if (before > cells.length) sheet.getRange(2 + cells.length, 1, before - cells.length, t.width).clearContent();
  });
  t.entries = cells.map(function (c, i) { return { n: i + 2, row: self.tables.decodeRow(self.which, tab, c) }; });
  t.corrupt = [];
};

/**
 * Rows that could not be decoded (hand-edited or forged cells). For `operations` they must not block the queue:
 * each one that still looks pending is closed with a rejected result. Returns how many rows were closed.
 */
SheetStore_.prototype.closeCorrupt = function (tab, result) {
  var t = this.load_(tab), sheet = this.sheet_(tab);
  var head = this.tables.header(this.which, tab), statusCol = head.indexOf('status') + 1, resultCol = head.indexOf('result') + 1;
  var closed = 0;
  for (var i = 0; i < t.corrupt.length; i++) {
    var c = t.corrupt[i];
    if (String(c.cells[statusCol - 1]) === 'done') continue;
    var n = c.n;
    this.write_(function () {
      sheet.getRange(n, statusCol, 1, 1).setValues([['done']]);
      sheet.getRange(n, resultCol, 1, 1).setValues([[neutraliseCell(JSON.stringify(result))]]);
    });
    closed++;
  }
  t.corrupt = [];
  return closed;
};

/** Create missing tabs, write headers, force plain-text cells. A tab with a different header is an error, never overwritten. */
function ensureTables_(spreadsheet, which, tables) {
  var names = tables.tabs(which);
  for (var i = 0; i < names.length; i++) {
    var tab = names[i], head = tables.header(which, tab);
    var s = spreadsheet.getSheetByName(tab) || spreadsheet.insertSheet(tab);
    if (s.getLastRow() === 0) s.getRange(1, 1, 1, head.length).setValues([head]);
    else {
      var h = s.getRange(1, 1, 1, head.length).getValues()[0];
      for (var c = 0; c < head.length; c++) if (String(h[c]) !== head[c]) throw new Error('Tab "' + tab + '" exists with different columns; refusing to overwrite');
    }
    if (typeof s.setFrozenRows === 'function') s.setFrozenRows(1);
    formatText_(s, head.length);
  }
}
/** Plain-text number format on the data area: stops Sheets turning IDs, hashes and ISO timestamps into numbers or dates. */
function formatText_(sheet, width) {
  if (typeof sheet.getMaxRows !== 'function') return;
  sheet.getRange(2, 1, Math.max(sheet.getMaxRows() - 1, 1), width).setNumberFormat('@');
}
