// This module's part of core's daily report (core v0.1.379, "A module's part of
// the daily report" in docs/MFF-Core_module-core-api.md): one sentence on the day
// that ended, counted from the module's own tables, or null when nothing
// happened. Those tables hold UTC; core gives the day's ends as Dates.
const utc = date => date.toISOString().slice(0, 23).replace('T', ' ');

const some = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const joined = parts => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]);

module.exports = pool => async ({ from, to }) => {
  const day = [utc(from), utc(to)];
  // to_owner / to_test: who a sent e-mail really went to (the staff's test
  // address takes every mail while it is set).
  const [mail] = await pool.query(
    `SELECT COUNT(*) AS imagings,
            SUM(state = 'sent' AND to_email = owner_email) AS to_owner,
            SUM(state = 'sent' AND to_email <> owner_email) AS to_test,
            SUM(state = 'failed') AS failed
       FROM crystaleye_mail_log WHERE attempted_at >= ? AND attempted_at < ?`, day);
  const count = async (table, column, more = '') => Number((await pool.query(
    `SELECT COUNT(*) AS n FROM ${table} WHERE ${column} >= ? AND ${column} < ?${more}`, day))[0].n);
  const scores = await count('crystaleye_drop_scores', 'scored_at');
  const marks = await count('crystaleye_crystal_marks', 'marked_at', ' AND removed_at IS NULL');
  const links = await count('crystaleye_plate_links', 'linked_at', ' AND removed_at IS NULL');

  const imagings = Number(mail.imagings);
  const failed = Number(mail.failed || 0);
  const emails = [
    [Number(mail.to_owner || 0), 'e-mailed to the owner'],
    [Number(mail.to_test || 0), 'e-mailed to the test address'],
    [failed, 'e-mail failed']
  ].filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  const parts = [
    imagings && `${some(imagings, 'new plate imaging', 'new plate imagings')}${emails.length ? ` (${emails.join(', ')})` : ''}`,
    scores && some(scores, 'drop score given', 'drop scores given'),
    marks && some(marks, 'crystal marked', 'crystals marked'),
    links && some(links, 'plate linked to a project', 'plates linked to projects')
  ].filter(Boolean);
  if (parts.length === 0) return null;

  return {
    light: failed ? 'watch' : 'ok',
    sentence: `CrystalEye: ${joined(parts)}.`,
    needs: failed ? [{
      text: `${some(failed, 'imaging e-mail failed and is', 'imaging e-mails failed and are')} not sent again: see why and tell the plate's owner.`,
      link: { label: 'CrystalEye, Sent e-mails', path: '/crystaleye' }
    }] : []
  };
};
