/* Spreadsheet table layout and cell codec, shared by
 *   - the Apps Script processor (copied into the bundle by agents/gmail/build.mjs), and
 *   - the gateway's Sheets REST adapter (agents/gateway/adapters/sheets.mjs),
 * so both sides read and write the same columns the same way. Plain ES2019, no imports.
 *
 * Every cell is stored as TEXT:  ints as "3", booleans as "true"/"false", objects/arrays as JSON, null as an empty cell.
 * That avoids Sheets auto-conversion (dates, scientific notation) and means formula neutralisation applies to every cell.
 * Column spec: "name:type[:n]"  type = string | int | bool | json ; ":n" decodes an empty cell as null (otherwise the key is absent).
 */
(function (root) {
  'use strict';

  function cols(list) {
    return list.map(function (spec) {
      var p = spec.split(':');
      return { name: p[0], type: p[1] || 'string', nullable: p[2] === 'n' };
    });
  }

  var CONTROL = {
    tasks: cols(['taskId', 'messageId', 'threadId', 'placeId', 'type', 'priority:int', 'lang', 'observations:json', 'authorisedText:string:n', 'status', 'reason',
      'version:int', 'flags:json', 'claim:json:n', 'exportSuspended:bool', 'createdAtUtc']),
    claims: cols(['claimId', 'taskId', 'agentId', 'expiresAt', 'version:int', 'state', 'opId', 'seqInOp:int']),
    results: cols(['opId', 'actor', 'type', 'taskId', 'idempotencyKey', 'payloadHash', 'result:json', 'patches:json', 'processedAtUtc', 'applied:bool']),
    audit: cols(['ts', 'actor', 'taskId', 'operation', 'outcome', 'version:int', 'opId', 'seqInOp:int']),
    decisions: cols(['taskId', 'placeId', 'decision', 'decidedAtUtc', 'decidedBy', 'reason', 'text', 'withdrawn:bool', 'withdrawnAtUtc']),
    agents: cols(['agentId', 'active:bool']),
    proposals: cols(['opId', 'seqInOp:int', 'taskId', 'actor', 'ts', 'taskVersion:int', 'kind', 'action', 'field:string:n', 'value:string:n', 'sources:json', 'rationale', 'revisedText']),
    drafts: cols(['opId', 'seqInOp:int', 'taskId', 'actor', 'ts', 'text', 'sent:bool']),
    removals: cols(['placeId', 'taskId', 'openedAtUtc', 'status', 'outcome', 'resolvedAtUtc', 'opId', 'seqInOp:int'])
  };
  var WORK = {
    operations: cols(['operationId', 'actor', 'type', 'taskId', 'idempotencyKey', 'payload:json', 'submittedAtUtc', 'seq:int', 'status', 'result:json']),
    tasks: cols(['taskId', 'placeId', 'type', 'priority:int', 'observations:json', 'text:string:n', 'status', 'version:int', 'claim:json'])
  };

  function createTables(ts) {
    function table(which, tab) {
      var t = (which === 'work' ? WORK : CONTROL)[tab];
      if (!t) throw new Error('unknown table ' + which + '.' + tab);
      return t;
    }
    function encodeCell(col, v) {
      if (v === undefined || v === null) return '';
      if (col.type === 'int') return String(v);
      if (col.type === 'bool') return v ? 'true' : 'false';
      if (col.type === 'json') return ts.neutraliseCell(JSON.stringify(v));
      return ts.neutraliseCell(String(v));
    }
    function decodeCell(col, cell) {
      if (cell === undefined || cell === null || cell === '') return col.nullable ? null : undefined;
      if (col.type === 'bool') return cell === true || String(cell).toLowerCase() === 'true';
      if (col.type === 'int') {
        var n = Number(cell);
        if (!isFinite(n)) throw new Error('corrupt cell: ' + col.name);
        return n;
      }
      var text = cell && typeof cell.toISOString === 'function' ? cell.toISOString() : String(cell);   // a Date if Sheets auto-converted one
      if (col.type === 'json') {
        try { return JSON.parse(ts.unneutraliseCell(text)); } catch (e) { throw new Error('corrupt cell: ' + col.name); }
      }
      return ts.unneutraliseCell(text);
    }
    /** object → array of text cells in column order. Unknown fields are an error (they would be lost silently). */
    function encodeRow(which, tab, obj) {
      var t = table(which, tab), known = {};
      for (var i = 0; i < t.length; i++) known[t[i].name] = true;
      for (var k in obj) if (obj[k] !== undefined && known[k] !== true) throw new Error('unknown column ' + tab + '.' + k);
      return t.map(function (col) { return encodeCell(col, obj[col.name]); });
    }
    /** array of cells → object (empty cells are absent, or null for nullable columns). */
    function decodeRow(which, tab, cells) {
      var t = table(which, tab), o = {};
      for (var i = 0; i < t.length; i++) {
        var v = decodeCell(t[i], cells[i]);
        if (v !== undefined) o[t[i].name] = v;
      }
      return o;
    }
    function header(which, tab) { return table(which, tab).map(function (c) { return c.name; }); }
    function tabs(which) { return Object.keys(which === 'work' ? WORK : CONTROL); }
    return { encodeRow: encodeRow, decodeRow: decodeRow, header: header, tabs: tabs };
  }

  var api = { createTables: createTables, CONTROL_TABLES: CONTROL, WORK_TABLES: WORK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else for (var k in api) root[k] = api[k];
})(typeof globalThis !== 'undefined' ? globalThis : this);
