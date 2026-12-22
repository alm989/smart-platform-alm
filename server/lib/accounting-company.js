/** نام شرکت / واحد در meta حسابداری */
'use strict';

function getCompany(db) {
  const meta = (db && db.payload && db.payload.meta) || {};
  return {
    ok: true,
    companyName: meta.companyName || meta.company || meta.orgName || '',
    fiscalYear: meta.fiscalYear || '',
    subtitle: meta.subtitle || ''
  };
}

function setCompany(db, body, user) {
  body = body || {};
  if (!db.payload) db.payload = {};
  if (!db.payload.meta) db.payload.meta = {};
  const name = String(body.companyName || body.company || body.name || '').trim();
  if (!name) return { ok: false, error: 'نام شرکت خالی است' };
  if (name.length > 120) return { ok: false, error: 'نام شرکت خیلی بلند است' };
  db.payload.meta.companyName = name;
  if (body.subtitle != null) db.payload.meta.subtitle = String(body.subtitle).slice(0, 120);
  if (body.fiscalYear != null) db.payload.meta.fiscalYear = String(body.fiscalYear).slice(0, 20);
  db.payload.meta.companyUpdatedAt = new Date().toISOString();
  db.payload.meta.companyUpdatedBy = user || 'admin';
  return { ok: true, companyName: name, subtitle: db.payload.meta.subtitle || '', fiscalYear: db.payload.meta.fiscalYear || '' };
}

module.exports = { getCompany, setCompany };
