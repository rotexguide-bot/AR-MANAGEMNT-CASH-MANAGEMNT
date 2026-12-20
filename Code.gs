/**
 * BHAGWATI TILES — Bhagwati AR & Cash Management Backend (Google Apps Script)
 *
 * SHEET ARCHITECTURE (AUTO-CREATED & AUTO-SYNCED):
 * 1. DAY_YYYY-MM-DD   -> One formatted sheet tab per date matching the PDF register layout!
 *                        Columns: S.No., Particulars / Description, Voucher No., Category / Type,
 *                        Cash In (₹), Cash Out (₹), PhonePe (₹), Debtors (₹), PENDING (₹),
 *                        Status / Action, Mobile / WhatsApp, Remarks & Notes
 * 2. MONTH_YYYY-MM    -> Auto-updated monthly summary tab aggregating every date in that month
 * 3. AR_Pending_Master-> Auto-derived Debtors & Pending receivables list from all day sheets
 * 4. App_Users        -> Strict RBAC user directory with salted SHA-256 PIN hashes
 * 5. Audit_Logs       -> Chronological log of logins, edits, syncs, recoveries, and deletions
 * 6. Followup_Logs    -> Call / WhatsApp / Visit follow-up records
 * 7. App_Config       -> Stores hashed Danger Zone delete password & business metadata
 *
 * DEPLOYMENT INSTRUCTIONS:
 * 1. Create a new Google Sheet -> Extensions -> Apps Script.
 * 2. Replace Code.gs with this file and click Save.
 * 3. Run `setupSheets` once from the dropdown and authorize permissions.
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Paste the Web App URL into Bhagwati AR & Cash Management -> Sheet Sync.
 * 6. Default Owner Login: owner@khataflow.in / PIN: 2468
 *    Default Danger Zone Password: DELETE@2026 (change immediately inside Danger Zone!)
 */

var CONFIG = {
  BUSINESS_NAME: 'BHAGWATI TILES',
  DEFAULT_ADMIN_NAME: 'Business Owner',
  DEFAULT_ADMIN_EMAIL: 'owner@khataflow.in',
  DEFAULT_ADMIN_PIN: '2468',
  DEFAULT_DANGER_PASSWORD: 'DELETE@2026',
  SESSION_TTL_MS: 24 * 60 * 60 * 1000,
  SESSION_PREFIX: 'KF_SESSION_',
  SHEETS: {
    USERS: 'App_Users',
    AUDIT: 'Audit_Logs',
    AR_MASTER: 'AR_Pending_Master',
    FOLLOWUPS: 'Followup_Logs',
    CONFIG: 'App_Config',
  },
  DAY_HEADERS: [
    'S.No.',
    'Particulars / Description',
    'Voucher No.',
    'Category / Type',
    'Cash In (₹)',
    'Cash Out (₹)',
    'PhonePe (₹)',
    'Debtors (₹)',
    'PENDING (₹)',
    'Status / Action',
    'Mobile / WhatsApp',
    'Remarks & Notes',
  ],
  MONTH_HEADERS: [
    'Date',
    'Opening Cash (₹)',
    'Cash In (₹)',
    'Cash Out (₹)',
    'Net Cash Balance (₹)',
    'PhonePe (₹)',
    'Debtors (₹)',
    'Pending (₹)',
    'Total Digital & Recoverable (₹)',
    'Entries',
  ],
  AR_HEADERS: [
    'AR_ID',
    'Source_Date',
    'Row_ID',
    'Party_Name',
    'Voucher_No',
    'Type',
    'Bill_Date',
    'Due_Date',
    'Original_Amount',
    'Paid_Amount',
    'Balance_Due',
    'Status',
    'Phone',
    'Next_Followup_Date',
    'Notes',
    'Updated_At',
  ],
};

function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.USERS, [
    'User_ID', 'Name', 'Email_Or_Username', 'PIN_Hash', 'Role', 'Status', 'Last_Login', 'Created_At',
  ]);
  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AUDIT, [
    'Log_ID', 'Timestamp', 'User_Name', 'Role', 'Action', 'Target_Module', 'Details',
  ]);
  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AR_MASTER, CONFIG.AR_HEADERS);
  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.FOLLOWUPS, [
    'Log_ID', 'Invoice_ID', 'Party_Name', 'Date', 'Action_Type', 'Remark', 'Next_Date', 'Logged_By',
  ]);
  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.CONFIG, ['Key', 'Value', 'Updated_At']);

  // Seed default Admin account if missing
  var usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  var users = readSheetObjects_(usersSheet);
  var hasAdmin = users.some(function (u) {
    return String(u.Role).toUpperCase() === 'ADMIN';
  });
  if (!hasAdmin) {
    var props = PropertiesService.getScriptProperties();
    var adminEmail = String(props.getProperty('INITIAL_ADMIN_EMAIL') || CONFIG.DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
    var adminPin = String(props.getProperty('INITIAL_ADMIN_PIN') || CONFIG.DEFAULT_ADMIN_PIN).trim();
    usersSheet.appendRow([
      'USR-ADMIN-001',
      sanitizeCell_(CONFIG.DEFAULT_ADMIN_NAME),
      sanitizeCell_(adminEmail),
      hashSecret_(adminPin),
      'ADMIN',
      'ACTIVE',
      '',
      new Date().toISOString(),
    ]);
    logAudit_(CONFIG.DEFAULT_ADMIN_NAME, 'ADMIN', 'SETUP_INIT', 'System', 'Initialized sheets and default ADMIN account: ' + adminEmail);
  }

  // Seed default Danger Zone Password hash if missing
  if (!getConfigValue_(ss, 'DANGER_PASS_HASH')) {
    var propsDanger = PropertiesService.getScriptProperties().getProperty('DANGER_ZONE_PASSWORD');
    setConfigValue_(ss, 'DANGER_PASS_HASH', hashSecret_(propsDanger || CONFIG.DEFAULT_DANGER_PASSWORD));
  }
  if (!getConfigValue_(ss, 'BUSINESS_NAME')) {
    setConfigValue_(ss, 'BUSINESS_NAME', CONFIG.BUSINESS_NAME);
  }

  return 'Bhagwati AR & Cash Management sheets initialized successfully.';
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'ping');

    if (action === 'ping') {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      return jsonResponse_({
        ok: true,
        app: 'BhagwatiARCashManagement',
        ready: !!ss.getSheetByName(CONFIG.SHEETS.USERS) && !!ss.getSheetByName(CONFIG.SHEETS.CONFIG),
        serverTime: new Date().toISOString(),
      });
    }

    var session = requireSession_(params.sessionToken);
    if (!session) return unauthorized_();

    if (action === 'getBootstrap') {
      return jsonResponse_(buildBootstrapPayload_(session));
    }

    return jsonResponse_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var body = parseBody_(e);
    var action = String(body.action || '');

    if (action === 'ping') {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      return jsonResponse_({
        ok: true,
        app: 'BhagwatiARCashManagement',
        ready: !!ss.getSheetByName(CONFIG.SHEETS.USERS),
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'login') return jsonResponse_(handleLogin_(body));
    if (action === 'register') {
      locked = lock.tryLock(10000);
      if (!locked) return jsonResponse_({ ok: false, error: 'Server busy. Please retry.' });
      return jsonResponse_(handleRegister_(body));
    }
    if (action === 'logout') {
      revokeSession_(body.sessionToken);
      return jsonResponse_({ ok: true });
    }

    var session = requireSession_(body.sessionToken);
    if (!session) return unauthorized_();

    if (action === 'getBootstrap') {
      return jsonResponse_(buildBootstrapPayload_(session));
    }

    locked = lock.tryLock(20000);
    if (!locked) return jsonResponse_({ ok: false, error: 'Another sync is running. Please retry.' });

    // EDITOR & ADMIN actions
    if (action === 'saveDaySheet') {
      if (!canWrite_(session.role)) return forbidden_();
      return jsonResponse_(handleSaveDaySheet_(body.payload || {}, session));
    }

    if (action === 'syncAllSheets') {
      if (!canWrite_(session.role)) return forbidden_();
      return jsonResponse_(handleSyncAllSheets_(body.payload || {}, session));
    }

    if (action === 'recordArRecovery') {
      if (!canWrite_(session.role)) return forbidden_();
      return jsonResponse_(handleRecordArRecovery_(body.payload || {}, session));
    }

    if (action === 'updateArMeta') {
      if (!canWrite_(session.role)) return forbidden_();
      return jsonResponse_(handleUpdateArMeta_(body.payload || {}, session));
    }

    if (action === 'addFollowup') {
      if (!canWrite_(session.role)) return forbidden_();
      return jsonResponse_(handleAddFollowup_(body.payload || {}, session));
    }

    // ADMIN User Management
    if (action === 'updateUserStatus') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleUpdateUserStatus_(body.payload || {}, session));
    }
    if (action === 'updateUserRole') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleUpdateUserRole_(body.payload || {}, session));
    }
    if (action === 'resetUserPin') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleResetUserPin_(body.payload || {}, session));
    }
    if (action === 'deleteUser') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleDeleteUser_(body.payload || {}, session));
    }

    // ADMIN Danger Zone (STRICTLY VERIFIED WITH DANGER PASSWORD)
    if (action === 'updateDangerPassword') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleUpdateDangerPassword_(body.payload || {}, session));
    }
    if (action === 'deleteDaySheet') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleDeleteDaySheet_(body.payload || {}, session));
    }
    if (action === 'deleteMonthSheets') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleDeleteMonthSheets_(body.payload || {}, session));
    }
    if (action === 'wipeAllData') {
      if (session.role !== 'ADMIN') return forbidden_();
      return jsonResponse_(handleWipeAllData_(body.payload || {}, session));
    }

    return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || err) });
  } finally {
    if (locked) lock.releaseLock();
  }
}

/* ==================== DAILY & MONTHLY PDF-LAYOUT SHEET SYNC ==================== */

function handleSaveDaySheet_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var date = String(payload.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: 'Invalid date format. Use YYYY-MM-DD.' };
  }
  var rows = Array.isArray(payload.rows) ? payload.rows : [];
  var businessName = String(payload.businessName || getConfigValue_(ss, 'BUSINESS_NAME') || CONFIG.BUSINESS_NAME);
  setConfigValue_(ss, 'BUSINESS_NAME', businessName);

  writeFormattedDayTab_(ss, date, rows, businessName);
  var monthKey = date.slice(0, 7);
  rebuildMonthTab_(ss, monthKey);
  rebuildArMasterTab_(ss, payload.arItems || null);

  logAudit_(session.name, session.role, 'SYNC_DAY_SHEET', 'DAY_' + date, 'Saved ' + rows.length + ' rows and updated MONTH_' + monthKey);
  return { ok: true, syncedAt: new Date().toISOString(), tabName: 'DAY_' + date, monthTab: 'MONTH_' + monthKey };
}

function handleSyncAllSheets_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = Array.isArray(payload.daySheets) ? payload.daySheets : [];
  var businessName = String(payload.businessName || CONFIG.BUSINESS_NAME);
  setConfigValue_(ss, 'BUSINESS_NAME', businessName);

  var monthsTouched = {};
  for (var i = 0; i < sheets.length; i++) {
    var d = sheets[i];
    var date = String(d.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    writeFormattedDayTab_(ss, date, Array.isArray(d.rows) ? d.rows : [], businessName);
    monthsTouched[date.slice(0, 7)] = true;
  }

  var monthKeys = Object.keys(monthsTouched);
  for (var m = 0; m < monthKeys.length; m++) {
    rebuildMonthTab_(ss, monthKeys[m]);
  }
  rebuildArMasterTab_(ss, payload.arItems || null);

  logAudit_(session.name, session.role, 'SYNC_ALL_SHEETS', 'Google_Sheets', 'Synced ' + sheets.length + ' daily tabs & ' + monthKeys.length + ' monthly summaries');
  return { ok: true, syncedAt: new Date().toISOString() };
}

/**
 * Formats a DAY_YYYY-MM-DD tab mirroring the attached BHAGWATI TILES PDF layout.
 */
function writeFormattedDayTab_(ss, dateIso, rows, businessName) {
  var tabName = 'DAY_' + dateIso;
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }
  sheet.clear();

  var cashInTotal = 0;
  var cashOutTotal = 0;
  var phonePeTotal = 0;
  var debtorsTotal = 0;
  var pendingTotal = 0;

  var bodyValues = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var cIn = Number(r.cashIn || 0);
    var cOut = Number(r.cashOut || 0);
    var pPay = Number(r.phonePe || 0);
    var debt = Number(r.debtors || 0);
    var pend = Number(r.pending || 0);

    cashInTotal += cIn;
    cashOutTotal += cOut;
    phonePeTotal += pPay;
    debtorsTotal += debt;
    pendingTotal += pend;

    bodyValues.push([
      i + 1,
      sanitizeCell_(String(r.particulars || '')),
      sanitizeCell_(String(r.voucherNo || '')),
      sanitizeCell_(String(r.category || '')),
      cIn || '',
      cOut || '',
      pPay || '',
      debt || '',
      pend || '',
      sanitizeCell_(String(r.statusAction || '')),
      sanitizeCell_(String(r.mobileNo || '')),
      sanitizeCell_(String(r.remarks || '')),
    ]);
  }

  var netCash = cashInTotal - cashOutTotal;
  var totalDigitalRecoverable = phonePeTotal + debtorsTotal;
  var parts = dateIso.split('-');
  var displayDate = parts[2] + '-' + parts[1] + '-' + parts[0];

  // Row 1: Title Banner
  sheet.getRange(1, 1, 1, 12).merge()
    .setValue(businessName.toUpperCase())
    .setBackground('#0B192C').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(13).setHorizontalAlignment('center');

  // Row 2: Subtitle Banner
  sheet.getRange(2, 1, 1, 12).merge()
    .setValue('DAILY CASH MANAGEMENT & RECEIVABLES REGISTER | DATE: ' + displayDate)
    .setBackground('#1E293B').setFontColor('#CBD5E1').setFontSize(10).setHorizontalAlignment('center');

  // Row 3-4: Top KPI Summary Strip (mirrors PDF)
  sheet.getRange(3, 1, 1, 3).merge().setValue('CASH IN TODAY').setBackground('#065F46').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  sheet.getRange(4, 1, 1, 3).merge().setValue(cashInTotal).setNumberFormat('₹#,##,##0.00').setFontWeight('bold').setHorizontalAlignment('center');

  sheet.getRange(3, 4, 1, 3).merge().setValue('CASH OUT TODAY').setBackground('#9F1239').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  sheet.getRange(4, 4, 1, 3).merge().setValue(cashOutTotal).setNumberFormat('₹#,##,##0.00').setFontWeight('bold').setHorizontalAlignment('center');

  sheet.getRange(3, 7, 1, 3).merge().setValue('NET CASH BALANCE').setBackground('#1E40AF').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  sheet.getRange(4, 7, 1, 3).merge().setValue(netCash).setNumberFormat('₹#,##,##0.00').setFontWeight('bold').setHorizontalAlignment('center');

  sheet.getRange(3, 10, 1, 3).merge().setValue('PHONEPE RECEIVED').setBackground('#0E7490').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  sheet.getRange(4, 10, 1, 3).merge().setValue(phonePeTotal).setNumberFormat('₹#,##,##0.00').setFontWeight('bold').setHorizontalAlignment('center');

  // Row 5: Column Headers (strictly "Debtors (₹)" — NO Creditors, includes Mobile / WhatsApp)
  sheet.getRange(5, 1, 1, 12).setValues([CONFIG.DAY_HEADERS])
    .setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');

  // Row 6+: Data Rows
  if (bodyValues.length > 0) {
    sheet.getRange(6, 1, bodyValues.length, 12).setValues(bodyValues);
    sheet.getRange(6, 5, bodyValues.length, 5).setNumberFormat('₹#,##,##0.00');
  }

  // Totals row
  var totalRowIdx = 6 + bodyValues.length;
  sheet.getRange(totalRowIdx, 1, 1, 12).setValues([[
    '',
    'TOTAL',
    '',
    '',
    cashInTotal,
    cashOutTotal,
    phonePeTotal,
    debtorsTotal,
    pendingTotal,
    '',
    '',
    '',
  ]]).setBackground('#E2E8F0').setFontWeight('bold');
  sheet.getRange(totalRowIdx, 5, 1, 5).setNumberFormat('₹#,##,##0.00');

  // Closing Footer row
  var footerIdx = totalRowIdx + 2;
  sheet.getRange(footerIdx, 2, 1, 3).merge().setValue('CLOSING NET CASH IN HAND').setFontWeight('bold').setHorizontalAlignment('right');
  sheet.getRange(footerIdx, 5).setValue(netCash).setNumberFormat('₹#,##,##0.00').setFontWeight('bold').setBackground('#DCFCE7');
  sheet.getRange(footerIdx, 7, 1, 2).merge().setValue('TOTAL DIGITAL & RECOVERABLE').setFontWeight('bold').setHorizontalAlignment('right');
  sheet.getRange(footerIdx, 9).setValue(totalDigitalRecoverable).setNumberFormat('₹#,##,##0.00').setFontWeight('bold').setBackground('#DBEAFE');

  sheet.setFrozenRows(5);
}

/**
 * Rebuilds MONTH_YYYY-MM tab summarizing all DAY_YYYY-MM-* tabs inside that month.
 */
function rebuildMonthTab_(ss, monthKey) {
  var tabName = 'MONTH_' + monthKey;
  var sheets = ss.getSheets();
  var dayRows = [];

  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName();
    if (name.indexOf('DAY_' + monthKey + '-') === 0) {
      var dateStr = name.replace('DAY_', '');
      var parsed = parseDayTab_(sheets[i]);
      dayRows.push({
        date: dateStr,
        openingCash: parsed.openingCash,
        cashIn: parsed.cashIn,
        cashOut: parsed.cashOut,
        netCash: parsed.cashIn - parsed.cashOut,
        phonePe: parsed.phonePe,
        debtors: parsed.debtors,
        pending: parsed.pending,
        digitalRec: parsed.phonePe + parsed.debtors,
        count: parsed.rows.length,
      });
    }
  }

  dayRows.sort(function (a, b) { return a.date.localeCompare(b.date); });

  var monthSheet = ss.getSheetByName(tabName);
  if (!monthSheet) monthSheet = ss.insertSheet(tabName);
  monthSheet.clear();

  monthSheet.getRange(1, 1, 1, 10).merge()
    .setValue((getConfigValue_(ss, 'BUSINESS_NAME') || CONFIG.BUSINESS_NAME) + ' — MONTHLY SUMMARY (' + monthKey + ')')
    .setBackground('#0B192C').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(12).setHorizontalAlignment('center');

  monthSheet.getRange(2, 1, 1, 10).setValues([CONFIG.MONTH_HEADERS])
    .setBackground('#1E293B').setFontColor('#FFFFFF').setFontWeight('bold');

  var sumIn = 0, sumOut = 0, sumPhonePe = 0, sumDebt = 0, sumPend = 0, sumEntries = 0;
  var vals = dayRows.map(function (d) {
    sumIn += d.cashIn;
    sumOut += d.cashOut;
    sumPhonePe += d.phonePe;
    sumDebt += d.debtors;
    sumPend += d.pending;
    sumEntries += d.count;
    return [d.date, d.openingCash, d.cashIn, d.cashOut, d.netCash, d.phonePe, d.debtors, d.pending, d.digitalRec, d.count];
  });

  if (vals.length > 0) {
    monthSheet.getRange(3, 1, vals.length, 10).setValues(vals);
    monthSheet.getRange(3, 2, vals.length, 8).setNumberFormat('₹#,##,##0.00');
  }

  var tIdx = 3 + vals.length;
  monthSheet.getRange(tIdx, 1, 1, 10).setValues([[
    'MONTH TOTAL', '', sumIn, sumOut, sumIn - sumOut, sumPhonePe, sumDebt, sumPend, sumPhonePe + sumDebt, sumEntries,
  ]]).setBackground('#E2E8F0').setFontWeight('bold');
  monthSheet.getRange(tIdx, 2, 1, 8).setNumberFormat('₹#,##,##0.00');
  monthSheet.setFrozenRows(2);
}

function rebuildArMasterTab_(ss, providedItems) {
  var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AR_MASTER, CONFIG.AR_HEADERS);
  var existingMeta = {};
  var prevRows = readSheetObjects_(sheet);
  for (var p = 0; p < prevRows.length; p++) {
    existingMeta[String(prevRows[p].AR_ID)] = prevRows[p];
  }

  var items = [];
  if (Array.isArray(providedItems)) {
    items = providedItems;
  } else {
    // Derive automatically from all DAY_* tabs
    var allSheets = ss.getSheets();
    for (var s = 0; s < allSheets.length; s++) {
      var nm = allSheets[s].getName();
      if (nm.indexOf('DAY_') !== 0) continue;
      var dateStr = nm.replace('DAY_', '');
      var parsed = parseDayTab_(allSheets[s]);
      for (var r = 0; r < parsed.rows.length; r++) {
        var row = parsed.rows[r];
        if (Number(row.debtors || 0) > 0) {
          items.push({
            arId: 'AR-D-' + dateStr + '-' + (r + 1),
            sourceDate: dateStr,
            rowId: String(r + 1),
            partyName: row.particulars || row.statusAction || 'Unknown Party',
            voucherNo: row.voucherNo || '',
            type: 'Debtor',
            billDate: dateStr,
            dueDate: dateStr,
            originalAmount: Number(row.debtors),
            paidAmount: 0,
            balanceDue: Number(row.debtors),
            status: 'Pending',
            phone: String(row.mobileNo || ''),
            nextFollowupDate: '',
            notes: row.remarks || row.statusAction || '',
          });
        }
        if (Number(row.pending || 0) > 0) {
          items.push({
            arId: 'AR-P-' + dateStr + '-' + (r + 1),
            sourceDate: dateStr,
            rowId: String(r + 1),
            partyName: row.statusAction || row.particulars || 'Pending Party',
            voucherNo: row.voucherNo || '',
            type: 'Pending',
            billDate: dateStr,
            dueDate: dateStr,
            originalAmount: Number(row.pending),
            paidAmount: 0,
            balanceDue: Number(row.pending),
            status: 'Pending',
            phone: String(row.mobileNo || ''),
            nextFollowupDate: '',
            notes: row.particulars || row.remarks || '',
          });
        }
      }
    }
  }

  sheet.clear();
  sheet.getRange(1, 1, 1, CONFIG.AR_HEADERS.length).setValues([CONFIG.AR_HEADERS])
    .setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold');

  if (items.length > 0) {
    var now = new Date().toISOString();
    var values = items.map(function (it) {
      var prev = existingMeta[String(it.arId)] || {};
      var orig = Number(it.originalAmount || 0);
      var paid = it.paidAmount !== undefined ? Number(it.paidAmount) : Number(prev.Paid_Amount || 0);
      var bal = Math.max(0, orig - paid);
      var st = it.status || (bal === 0 ? 'Settled' : (paid > 0 ? 'Partial' : 'Pending'));
      return [
        sanitizeCell_(String(it.arId)),
        String(it.sourceDate || ''),
        sanitizeCell_(String(it.rowId || '')),
        sanitizeCell_(String(it.partyName || '')),
        sanitizeCell_(String(it.voucherNo || '')),
        String(it.type || 'Pending'),
        String(it.billDate || it.sourceDate || ''),
        String(it.dueDate || it.sourceDate || ''),
        orig,
        paid,
        bal,
        st,
        sanitizeCell_(String(it.phone !== undefined ? it.phone : (prev.Phone || ''))),
        String(it.nextFollowupDate !== undefined ? it.nextFollowupDate : (prev.Next_Followup_Date || '')),
        sanitizeCell_(String(it.notes !== undefined ? it.notes : (prev.Notes || ''))),
        now,
      ];
    });
    sheet.getRange(2, 1, values.length, CONFIG.AR_HEADERS.length).setValues(values);
  }
  sheet.setFrozenRows(1);
}

function handleRecordArRecovery_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AR_MASTER, CONFIG.AR_HEADERS);
  var rows = readSheetObjectsWithRow_(sheet);
  var match = findByField_(rows, 'AR_ID', String(payload.arId || ''));
  if (!match) return { ok: false, error: 'AR record not found.' };

  var amt = Number(payload.amount || 0);
  if (amt <= 0) return { ok: false, error: 'Amount must be greater than zero.' };
  var orig = Number(match.data.Original_Amount || 0);
  var prevPaid = Number(match.data.Paid_Amount || 0);
  var newPaid = Math.min(orig, prevPaid + amt);
  var newBal = Math.max(0, orig - newPaid);
  var newStatus = newBal === 0 ? 'Settled' : 'Partial';
  var now = new Date().toISOString();

  sheet.getRange(match.rowIndex, 10).setValue(newPaid);
  sheet.getRange(match.rowIndex, 11).setValue(newBal);
  sheet.getRange(match.rowIndex, 12).setValue(newStatus);
  sheet.getRange(match.rowIndex, 16).setValue(now);

  // If recovery day sheet payload provided, sync that updated DAY tab + MONTH tab
  if (payload.recoveryDaySheet && payload.recoveryDaySheet.date) {
    writeFormattedDayTab_(
      ss,
      String(payload.recoveryDaySheet.date).slice(0, 10),
      payload.recoveryDaySheet.rows || [],
      getConfigValue_(ss, 'BUSINESS_NAME') || CONFIG.BUSINESS_NAME
    );
    rebuildMonthTab_(ss, String(payload.recoveryDaySheet.date).slice(0, 7));
  }

  logAudit_(session.name, session.role, 'RECORD_AR_RECOVERY', 'AR_Pending_Master', 'Collected ₹' + amt + ' from ' + match.data.Party_Name + ' (' + payload.paymentMode + ')');
  return { ok: true, syncedAt: now };
}

function handleUpdateArMeta_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AR_MASTER, CONFIG.AR_HEADERS);
  var rows = readSheetObjectsWithRow_(sheet);
  var match = findByField_(rows, 'AR_ID', String(payload.arId || ''));
  if (!match) return { ok: false, error: 'AR record not found.' };

  if (payload.phone !== undefined) {
    var cleanPhone = String(payload.phone).trim();
    sheet.getRange(match.rowIndex, 13).setValue(sanitizeCell_(cleanPhone));
    // Mirror mobile number back into the originating DAY_YYYY-MM-DD sheet tab
    var srcDate = String(match.data.Source_Date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(srcDate)) {
      var dayTab = ss.getSheetByName('DAY_' + srcDate);
      if (dayTab && dayTab.getLastRow() >= 6) {
        var rowNum = Number(String(match.data.Row_ID || '').replace(/\D/g, ''));
        var maxDataRow = dayTab.getLastRow();
        var targetSheetRow = 0;
        if (rowNum > 0 && 5 + rowNum <= maxDataRow) {
          var checkLabel = String(dayTab.getRange(5 + rowNum, 2).getValue() || '').trim();
          if (checkLabel !== 'TOTAL' && checkLabel !== 'CLOSING NET CASH IN HAND') {
            targetSheetRow = 5 + rowNum;
          }
        }
        if (!targetSheetRow) {
          var voucherTarget = String(match.data.Voucher_No || '').trim();
          var partyTarget = String(match.data.Party_Name || '').trim().toLowerCase();
          var vals = dayTab.getRange(6, 1, maxDataRow - 5, 10).getValues();
          for (var vi = 0; vi < vals.length; vi++) {
            var pTxt = String(vals[vi][1] || '').trim();
            if (pTxt === 'TOTAL' || pTxt === 'CLOSING NET CASH IN HAND') break;
            var vTxt = String(vals[vi][2] || '').trim();
            var sTxt = String(vals[vi][9] || '').trim().toLowerCase();
            if ((voucherTarget && vTxt === voucherTarget) || (partyTarget && (pTxt.toLowerCase() === partyTarget || sTxt === partyTarget))) {
              targetSheetRow = 6 + vi;
              break;
            }
          }
        }
        if (targetSheetRow > 0 && dayTab.getLastColumn() >= 12) {
          dayTab.getRange(targetSheetRow, 11).setValue(sanitizeCell_(cleanPhone));
        }
      }
    }
  }
  if (payload.dueDate !== undefined) sheet.getRange(match.rowIndex, 8).setValue(String(payload.dueDate));
  if (payload.nextFollowupDate !== undefined) sheet.getRange(match.rowIndex, 14).setValue(String(payload.nextFollowupDate));
  if (payload.notes !== undefined) sheet.getRange(match.rowIndex, 15).setValue(sanitizeCell_(String(payload.notes)));
  if (payload.status !== undefined) sheet.getRange(match.rowIndex, 12).setValue(String(payload.status));
  sheet.getRange(match.rowIndex, 16).setValue(new Date().toISOString());

  logAudit_(session.name, session.role, 'UPDATE_AR_META', 'AR_Pending_Master', 'Updated mobile/follow-up details for ' + match.data.Party_Name);
  return { ok: true };
}

/* ==================== DANGER ZONE (PASSWORD-PROTECTED DELETION) ==================== */

function verifyDangerPassword_(ss, inputPassword) {
  var stored = getConfigValue_(ss, 'DANGER_PASS_HASH');
  if (!stored) {
    stored = hashSecret_(CONFIG.DEFAULT_DANGER_PASSWORD);
    setConfigValue_(ss, 'DANGER_PASS_HASH', stored);
  }
  return verifySecret_(String(inputPassword || '').trim(), stored);
}

function handleUpdateDangerPassword_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var currentPass = String(payload.currentPassword || '');
  var newPass = String(payload.newPassword || '').trim();
  if (!verifyDangerPassword_(ss, currentPass)) {
    return { ok: false, error: 'Current Danger Zone password is incorrect.' };
  }
  if (newPass.length < 6) {
    return { ok: false, error: 'New Danger Zone password must be at least 6 characters.' };
  }
  setConfigValue_(ss, 'DANGER_PASS_HASH', hashSecret_(newPass));
  logAudit_(session.name, session.role, 'CHANGE_DANGER_PASSWORD', 'Danger_Zone', 'Owner rotated Danger Zone delete password');
  return { ok: true };
}

function handleDeleteDaySheet_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!verifyDangerPassword_(ss, payload.dangerPassword)) {
    return { ok: false, error: 'Incorrect Danger Zone password. Deletion blocked.' };
  }
  var date = String(payload.date || '').slice(0, 10);
  var tab = ss.getSheetByName('DAY_' + date);
  if (tab && ss.getSheets().length > 1) {
    ss.deleteSheet(tab);
  }
  rebuildMonthTab_(ss, date.slice(0, 7));
  rebuildArMasterTab_(ss, null);
  logAudit_(session.name, session.role, 'DELETE_DAY_SHEET', 'Danger_Zone', 'Deleted DAY_' + date + ' tab');
  return { ok: true, syncedAt: new Date().toISOString() };
}

function handleDeleteMonthSheets_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!verifyDangerPassword_(ss, payload.dangerPassword)) {
    return { ok: false, error: 'Incorrect Danger Zone password. Deletion blocked.' };
  }
  var monthKey = String(payload.monthKey || '').slice(0, 7);
  var sheets = ss.getSheets();
  var deleted = 0;
  for (var i = sheets.length - 1; i >= 0; i--) {
    var nm = sheets[i].getName();
    if ((nm.indexOf('DAY_' + monthKey + '-') === 0 || nm === 'MONTH_' + monthKey) && ss.getSheets().length > 1) {
      ss.deleteSheet(sheets[i]);
      deleted++;
    }
  }
  rebuildArMasterTab_(ss, null);
  logAudit_(session.name, session.role, 'DELETE_MONTH_DATA', 'Danger_Zone', 'Deleted ' + deleted + ' tabs for month ' + monthKey);
  return { ok: true, deletedTabs: deleted, syncedAt: new Date().toISOString() };
}

function handleWipeAllData_(payload, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!verifyDangerPassword_(ss, payload.dangerPassword)) {
    return { ok: false, error: 'Incorrect Danger Zone password. Full wipe blocked.' };
  }
  if (String(payload.confirmText || '').trim().toUpperCase() !== 'DELETE') {
    return { ok: false, error: 'Type DELETE to confirm wiping all live records.' };
  }

  // Ensure system tabs stay alive before removing DAY_/MONTH_ tabs
  ensureSheetWithHeaders_(ss, CONFIG.SHEETS.USERS, ['User_ID', 'Name', 'Email_Or_Username', 'PIN_Hash', 'Role', 'Status', 'Last_Login', 'Created_At']);
  var sheets = ss.getSheets();
  var removed = 0;
  for (var i = sheets.length - 1; i >= 0; i--) {
    var nm = sheets[i].getName();
    if (nm.indexOf('DAY_') === 0 || nm.indexOf('MONTH_') === 0) {
      ss.deleteSheet(sheets[i]);
      removed++;
    }
  }

  // Clear AR_Pending_Master & Followup_Logs rows (keep headers)
  clearSheetRows_(ss.getSheetByName(CONFIG.SHEETS.AR_MASTER));
  clearSheetRows_(ss.getSheetByName(CONFIG.SHEETS.FOLLOWUPS));

  logAudit_(session.name, session.role, 'WIPE_ALL_DATA', 'Danger_Zone', 'Wiped all day/month tabs (' + removed + '), AR list, and follow-up logs');
  return { ok: true, removedTabs: removed, syncedAt: new Date().toISOString() };
}

/* ==================== BOOTSTRAP ==================== */

function buildBootstrapPayload_(session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var daySheets = [];

  for (var i = 0; i < sheets.length; i++) {
    var nm = sheets[i].getName();
    if (nm.indexOf('DAY_') === 0) {
      var dateStr = nm.replace('DAY_', '');
      var parsed = parseDayTab_(sheets[i]);
      daySheets.push({
        date: dateStr,
        openingCash: parsed.openingCash,
        rows: parsed.rows,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  daySheets.sort(function (a, b) { return b.date.localeCompare(a.date); });

  var arSheet = ss.getSheetByName(CONFIG.SHEETS.AR_MASTER);
  var arOverrides = arSheet ? readSheetObjects_(arSheet).map(function (r) {
    return {
      arId: String(r.AR_ID),
      sourceDate: String(r.Source_Date || ''),
      rowId: String(r.Row_ID || ''),
      partyName: String(r.Party_Name || ''),
      voucherNo: String(r.Voucher_No || ''),
      type: String(r.Type || 'Pending'),
      billDate: String(r.Bill_Date || ''),
      dueDate: String(r.Due_Date || ''),
      originalAmount: Number(r.Original_Amount || 0),
      paidAmount: Number(r.Paid_Amount || 0),
      balanceDue: Number(r.Balance_Due || 0),
      status: String(r.Status || 'Pending'),
      phone: String(r.Phone || ''),
      nextFollowupDate: String(r.Next_Followup_Date || ''),
      notes: String(r.Notes || ''),
      updatedAt: String(r.Updated_At || ''),
    };
  }) : [];

  var followupsSheet = ss.getSheetByName(CONFIG.SHEETS.FOLLOWUPS);
  var followups = followupsSheet ? readSheetObjects_(followupsSheet).map(function (l) {
    return {
      logId: String(l.Log_ID),
      invoiceId: String(l.Invoice_ID || ''),
      partyName: String(l.Party_Name || ''),
      date: String(l.Date || ''),
      actionType: String(l.Action_Type || 'Call'),
      remark: String(l.Remark || ''),
      nextDate: String(l.Next_Date || ''),
      loggedBy: String(l.Logged_By || ''),
    };
  }) : [];

  var res = {
    ok: true,
    syncedAt: new Date().toISOString(),
    businessName: getConfigValue_(ss, 'BUSINESS_NAME') || CONFIG.BUSINESS_NAME,
    daySheets: daySheets,
    arRecords: arOverrides,
    followups: followups,
  };

  if (session.role === 'ADMIN') {
    res.users = getSafeUsers_();
    res.auditLogs = getAuditLogs_();
  }
  return res;
}

function parseDayTab_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 6) return { openingCash: 0, cashIn: 0, cashOut: 0, phonePe: 0, debtors: 0, pending: 0, rows: [] };
  var colCount = Math.min(12, Math.max(11, sheet.getLastColumn()));
  var data = sheet.getRange(6, 1, lastRow - 5, colCount).getValues();
  var rows = [];
  var cashIn = 0, cashOut = 0, phonePe = 0, debtors = 0, pending = 0, openingCash = 0;

  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var part = String(r[1] || '').trim();
    if (part === 'TOTAL' || part === 'CLOSING NET CASH IN HAND') break;
    if (!part && !r[2] && !r[4] && !r[5] && !r[6] && !r[7] && !r[8]) continue;

    var cIn = Number(r[4] || 0);
    var cOut = Number(r[5] || 0);
    var pPay = Number(r[6] || 0);
    var debt = Number(r[7] || 0);
    var pend = Number(r[8] || 0);

    if (i === 0 && part.toUpperCase().indexOf('OPEN') !== -1) {
      openingCash = cIn;
    }

    cashIn += cIn;
    cashOut += cOut;
    phonePe += pPay;
    debtors += debt;
    pending += pend;

    rows.push({
      rowId: 'R-' + (i + 1),
      sno: i + 1,
      particulars: part,
      voucherNo: String(r[2] || ''),
      category: String(r[3] || ''),
      cashIn: cIn,
      cashOut: cOut,
      phonePe: pPay,
      debtors: debt,
      pending: pend,
      statusAction: String(r[9] || ''),
      mobileNo: colCount >= 12 ? String(r[10] || '') : '',
      remarks: colCount >= 12 ? String(r[11] || '') : String(r[10] || ''),
      highlight: '',
    });
  }

  return { openingCash: openingCash, cashIn: cashIn, cashOut: cashOut, phonePe: phonePe, debtors: debtors, pending: pending, rows: rows };
}

/* ==================== FOLLOW-UPS & AUTH ==================== */

function handleAddFollowup_(p, session) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.FOLLOWUPS, [
    'Log_ID', 'Invoice_ID', 'Party_Name', 'Date', 'Action_Type', 'Remark', 'Next_Date', 'Logged_By',
  ]);
  var logId = 'FLW-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  sheet.appendRow([
    logId,
    sanitizeCell_(String(p.invoiceId || '')),
    sanitizeCell_(String(p.partyName || '')),
    String(p.date || todayIso_()),
    String(p.actionType || 'Call'),
    sanitizeCell_(String(p.remark || '')),
    String(p.nextDate || ''),
    sanitizeCell_(session.name),
  ]);
  logAudit_(session.name, session.role, 'LOG_FOLLOWUP', 'Followup_Logs', p.actionType + ' with ' + p.partyName);
  return { ok: true, logId: logId };
}

function handleLogin_(body) {
  var identifier = String(body.emailOrUsername || '').trim().toLowerCase();
  var pin = String(body.pin || '').trim();
  if (!identifier || !pin) return { ok: false, error: 'Please enter email/username and PIN.' };

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  if (!sheet) return { ok: false, error: 'Run setupSheets() in Apps Script first.' };

  var rows = readSheetObjectsWithRow_(sheet);
  var match = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].data.Email_Or_Username).trim().toLowerCase() === identifier) {
      match = rows[i];
      break;
    }
  }
  if (!match || !verifySecret_(pin, String(match.data.PIN_Hash))) {
    return { ok: false, error: 'Invalid username or PIN.' };
  }
  var status = String(match.data.Status).toUpperCase();
  if (status === 'PENDING') {
    return { ok: false, code: 'PENDING', error: 'Access Pending — Waiting for Owner Approval.', user: safeUser_(match.data) };
  }
  if (status === 'BLOCKED') {
    return { ok: false, code: 'BLOCKED', error: 'Your account has been blocked by the Owner.' };
  }
  var now = new Date().toISOString();
  sheet.getRange(match.rowIndex, 7).setValue(now);
  var token = createSession_(String(match.data.User_ID));
  logAudit_(String(match.data.Name), String(match.data.Role).toUpperCase(), 'LOGIN', 'Auth', 'Signed in');
  return { ok: true, sessionToken: token, user: safeUser_(match.data) };
}

function handleRegister_(body) {
  var name = String(body.name || '').trim();
  var identifier = String(body.emailOrUsername || '').trim().toLowerCase();
  var pin = String(body.pin || '').trim();
  if (!name || !identifier || pin.length < 4) return { ok: false, error: 'Name, email/username, and PIN (min 4 chars) are required.' };

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  if (!sheet) return { ok: false, error: 'Run setupSheets() first.' };

  var existing = readSheetObjects_(sheet);
  if (existing.some(function (u) { return String(u.Email_Or_Username).trim().toLowerCase() === identifier; })) {
    return { ok: false, error: 'Account already exists.' };
  }
  var userId = 'USR-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  var now = new Date().toISOString();
  sheet.appendRow([userId, sanitizeCell_(name), sanitizeCell_(identifier), hashSecret_(pin), 'VIEWER', 'PENDING', '', now]);
  logAudit_(name, 'VIEWER', 'SIGNUP_REQUEST', 'Auth', 'Pending approval for ' + identifier);
  return { ok: true, status: 'PENDING', user: { userId: userId, name: name, emailOrUsername: identifier, role: 'VIEWER', status: 'PENDING', createdAt: now } };
}

function handleUpdateUserStatus_(p, session) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.USERS);
  var match = findByField_(readSheetObjectsWithRow_(sheet), 'User_ID', String(p.userId || ''));
  if (!match) return { ok: false, error: 'User not found.' };
  if (String(match.data.User_ID) === session.userId) return { ok: false, error: 'Cannot block your own Admin account.' };
  sheet.getRange(match.rowIndex, 6).setValue(String(p.status || 'ACTIVE').toUpperCase());
  if (p.role) sheet.getRange(match.rowIndex, 5).setValue(String(p.role).toUpperCase());
  logAudit_(session.name, session.role, 'UPDATE_USER_STATUS', 'App_Users', match.data.Name + ' -> ' + p.status);
  return { ok: true, users: getSafeUsers_() };
}

function handleUpdateUserRole_(p, session) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.USERS);
  var match = findByField_(readSheetObjectsWithRow_(sheet), 'User_ID', String(p.userId || ''));
  if (!match) return { ok: false, error: 'User not found.' };
  if (String(match.data.User_ID) === session.userId) return { ok: false, error: 'Cannot change your own Admin role.' };
  sheet.getRange(match.rowIndex, 5).setValue(String(p.role || 'VIEWER').toUpperCase());
  logAudit_(session.name, session.role, 'UPDATE_USER_ROLE', 'App_Users', match.data.Name + ' -> ' + p.role);
  return { ok: true, users: getSafeUsers_() };
}

function handleResetUserPin_(p, session) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.USERS);
  var match = findByField_(readSheetObjectsWithRow_(sheet), 'User_ID', String(p.userId || ''));
  if (!match) return { ok: false, error: 'User not found.' };
  var newPin = String(p.newPin || '').trim();
  if (newPin.length < 4) return { ok: false, error: 'PIN must be at least 4 characters.' };
  sheet.getRange(match.rowIndex, 4).setValue(hashSecret_(newPin));
  logAudit_(session.name, session.role, 'RESET_USER_PIN', 'App_Users', 'Reset PIN for ' + match.data.Name);
  return { ok: true };
}

function handleDeleteUser_(p, session) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.USERS);
  var match = findByField_(readSheetObjectsWithRow_(sheet), 'User_ID', String(p.userId || ''));
  if (!match) return { ok: false, error: 'User not found.' };
  if (String(match.data.User_ID) === session.userId) return { ok: false, error: 'Cannot delete Admin account.' };
  sheet.deleteRow(match.rowIndex);
  logAudit_(session.name, session.role, 'DELETE_USER', 'App_Users', 'Removed ' + match.data.Name);
  return { ok: true, users: getSafeUsers_() };
}

/* ==================== HELPERS ==================== */

function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function clearSheetRows_(sheet) {
  if (!sheet) return;
  var last = sheet.getLastRow();
  if (last > 1) {
    sheet.deleteRows(2, last - 1);
  }
}

function getConfigValue_(ss, key) {
  var sheet = ss.getSheetByName(CONFIG.SHEETS.CONFIG);
  if (!sheet || sheet.getLastRow() <= 1) return '';
  var rows = readSheetObjects_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Key) === key) return String(rows[i].Value || '');
  }
  return '';
}

function setConfigValue_(ss, key, val) {
  var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.CONFIG, ['Key', 'Value', 'Updated_At']);
  var rows = readSheetObjectsWithRow_(sheet);
  var match = findByField_(rows, 'Key', key);
  var now = new Date().toISOString();
  if (match) {
    sheet.getRange(match.rowIndex, 2).setValue(String(val));
    sheet.getRange(match.rowIndex, 3).setValue(now);
  } else {
    sheet.appendRow([key, String(val), now]);
  }
}

function createSession_(userId) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty(
    CONFIG.SESSION_PREFIX + token,
    JSON.stringify({ userId: userId, expiresAt: Date.now() + CONFIG.SESSION_TTL_MS })
  );
  return token;
}

function revokeSession_(token) {
  if (!token) return;
  PropertiesService.getScriptProperties().deleteProperty(CONFIG.SESSION_PREFIX + String(token));
}

function requireSession_(token) {
  if (!token) return null;
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty(CONFIG.SESSION_PREFIX + String(token));
  if (!raw) return null;
  var parsed;
  try { parsed = JSON.parse(raw); } catch (e) { return null; }
  if (!parsed || Date.now() > Number(parsed.expiresAt || 0)) {
    props.deleteProperty(CONFIG.SESSION_PREFIX + String(token));
    return null;
  }
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.USERS);
  if (!sheet) return null;
  var users = readSheetObjects_(sheet);
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].User_ID) === String(parsed.userId) && String(users[i].Status).toUpperCase() === 'ACTIVE') {
      return safeUser_(users[i]);
    }
  }
  return null;
}

function hashSecret_(secret) {
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + secret, Utilities.Charset.UTF_8);
  return salt + '$' + bytesToHex_(digest);
}

function verifySecret_(secret, storedHash) {
  var parts = String(storedHash).split('$');
  if (parts.length !== 2) return false;
  var actual = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, parts[0] + ':' + secret, Utilities.Charset.UTF_8));
  return constantTimeEqual_(actual, parts[1]);
}

function bytesToHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]).toString(16);
    hex += v.length === 1 ? '0' + v : v;
  }
  return hex;
}

function constantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function canWrite_(role) { return role === 'ADMIN' || role === 'EDITOR'; }
function unauthorized_() { return jsonResponse_({ ok: false, error: 'Unauthorized or expired session.', code: 'UNAUTHORIZED' }); }
function forbidden_() { return jsonResponse_({ ok: false, error: 'Permission denied.', code: 'FORBIDDEN' }); }

function safeUser_(u) {
  return {
    userId: String(u.User_ID),
    name: String(u.Name),
    emailOrUsername: String(u.Email_Or_Username),
    role: String(u.Role).toUpperCase(),
    status: String(u.Status).toUpperCase(),
    lastLogin: String(u.Last_Login || ''),
    createdAt: String(u.Created_At || ''),
  };
}

function getSafeUsers_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.USERS);
  return sheet ? readSheetObjects_(sheet).map(safeUser_) : [];
}

function getAuditLogs_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEETS.AUDIT);
  if (!sheet) return [];
  return readSheetObjects_(sheet).map(function (l) {
    return {
      logId: String(l.Log_ID),
      timestamp: String(l.Timestamp),
      userName: String(l.User_Name),
      role: String(l.Role),
      action: String(l.Action),
      targetModule: String(l.Target_Module),
      details: String(l.Details),
    };
  }).reverse().slice(0, 300);
}

function logAudit_(userName, role, action, targetModule, details) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AUDIT, ['Log_ID', 'Timestamp', 'User_Name', 'Role', 'Action', 'Target_Module', 'Details']);
  sheet.appendRow(['AUD-' + Utilities.getUuid().slice(0, 8).toUpperCase(), new Date().toISOString(), sanitizeCell_(userName), role, action, targetModule, sanitizeCell_(details)]);
}

function sanitizeCell_(val) {
  var s = String(val == null ? '' : val);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function todayIso_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
}

function parseBody_(e) {
  if (!e || !e.postData || !e.postData.contents) return {};
  return JSON.parse(e.postData.contents);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function readSheetObjects_(sheet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var out = [];
  for (var r = 1; r < data.length; r++) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var v = data[r][c];
      obj[headers[c]] = v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : v;
    }
    out.push(obj);
  }
  return out;
}

function readSheetObjectsWithRow_(sheet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var out = [];
  for (var r = 1; r < data.length; r++) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var v = data[r][c];
      obj[headers[c]] = v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : v;
    }
    out.push({ rowIndex: r + 1, data: obj });
  }
  return out;
}

function findByField_(rows, field, value) {
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].data[field]) === value) return rows[i];
  }
  return null;
}
