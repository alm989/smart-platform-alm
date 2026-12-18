/** Period locks — prevent create/post in locked date range */
'use strict';

function uid() {
  return 'lock_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function ensureMeta(db) {
  if (!db.payload) db.payload = { stores: {}, meta: {} };
  if (!db.payload.meta) db.payload.meta = {};
  if (!Array.isArray(db.payload.meta.periodLocks)) db.payload.meta.periodLocks = [];
  return db;
}

function listLocks(db) {
  ensureMeta(db);
  return (db.payload.meta.periodLocks || []).filter(function (x) { return x && !x.deleted; });
}

function parseDay(isoOrDate) {
  if (!isoOrDate) return null;
  var d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** returns lock object if date is inside any active lock */
function findLockForDate(db, dateIso) {
  var day = parseDay(dateIso);
  if (day == null) return null;
  var locks = listLocks(db);
  for (var i = 0; i < locks.length; i++) {
    var from = parseDay(locks[i].from);
    var to = parseDay(locks[i].to);
    if (from == null || to == null) continue;
    if (day >= from && day <= to) return locks[i];
  }
  return null;
}

function isDateLocked(db, dateIso) {
  return !!findLockForDate(db, dateIso);
}

function addLock(db, body, user) {
  ensureMeta(db);
  var from = body.from || body.fromDate;
  var to = body.to || body.toDate;
  if (!from || !to) return { ok: false, error: 'از تاریخ و تا تاریخ الزامی است' };
  var f = parseDay(from);
  var t = parseDay(to);
  if (f == null || t == null) return { ok: false, error: 'تاریخ نامعتبر است (ISO مثل 2026-12-18)' };
  if (t < f) return { ok: false, error: 'تا تاریخ نباید قبل از از تاریخ باشد' };

  var row = {
    id: uid(),
    from: new Date(f).toISOString(),
    to: new Date(t + 24 * 3600 * 1000 - 1).toISOString(),
    fromFa: String(body.fromFa || ''),
    toFa: String(body.toFa || ''),
    note: String(body.note || body.description || 'قفل دوره'),
    by: user || 'admin',
    at: new Date().toISOString(),
    deleted: false
  };
  db.payload.meta.periodLocks.unshift(row);
  return { ok: true, lock: row, locks: listLocks(db) };
}

function removeLock(db, id, user) {
  ensureMeta(db);
  var list = db.payload.meta.periodLocks || [];
  var idx = list.findIndex(function (x) { return x && x.id === id; });
  if (idx < 0) return { ok: false, error: 'قفل یافت نشد' };
  list[idx].deleted = true;
  list[idx].removedAt = new Date().toISOString();
  list[idx].removedBy = user || 'admin';
  return { ok: true, locks: listLocks(db) };
}

/** Guard create/post — returns {ok:false,error} if blocked */
function guardDate(db, dateIso, actionLabel) {
  var lock = findLockForDate(db, dateIso || new Date().toISOString());
  if (!lock) return { ok: true };
  return {
    ok: false,
    error: (actionLabel || 'عملیات') + ' در بازه قفل‌شده مجاز نیست (' +
      (lock.fromFa || lock.from.slice(0, 10)) + ' تا ' + (lock.toFa || lock.to.slice(0, 10)) +
      ')' + (lock.note ? ' — ' + lock.note : ''),
    lock: lock
  };
}

module.exports = {
  listLocks: listLocks,
  addLock: addLock,
  removeLock: removeLock,
  isDateLocked: isDateLocked,
  findLockForDate: findLockForDate,
  guardDate: guardDate,
  ensureMeta: ensureMeta
};
