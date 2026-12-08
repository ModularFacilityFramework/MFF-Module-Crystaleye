// An administrator may rename a user (core v0.1.327). This module's tables name
// people by MFF username, because the CrystalEye desktop tools write them too, so
// every such column follows the new name.
const COLUMNS = [
  ['crystaleye_plate_links', 'linked_by_name'],
  ['crystaleye_plate_links', 'removed_by_name'],
  ['crystaleye_drop_scores', 'scored_by'],
  ['crystaleye_crystal_marks', 'marked_by'],
  ['crystaleye_crystal_marks', 'removed_by'],
  ['crystaleye_setup', 'saved_by'],
  ['crystaleye_user_map', 'set_by']
];
// The narrowest of those columns.
const MAX_NAME = 64;

// -> the handler for coreApi.onUsernameChange.
module.exports = function followRename(pool) {
  return async ({ from, to, dryRun }) => {
    if (to.length > MAX_NAME) return { refuse: `CrystalEye keeps user names of at most ${MAX_NAME} characters` };
    if (dryRun || from === to) return undefined;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const [table, column] of COLUMNS) {
        await conn.query(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, [to, from]);
      }
      // A RockMaker user left under the new name belonged to someone else.
      await conn.query('DELETE FROM crystaleye_user_map WHERE mff_username = ?', [to]);
      await conn.query('UPDATE crystaleye_user_map SET mff_username = ? WHERE mff_username = ?', [to, from]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return undefined;
  };
};
