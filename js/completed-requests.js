// Completed store requests belong to the signed-in view that loaded them.
// A later sign-in, sign-out, or View as change must not show the previous list.

export function createCompletedRequestStore() {
  let rows = [];
  let scope = "";
  return {
    remember(nextRows, loadedFor, currentScope) {
      if (!loadedFor || loadedFor !== currentScope) return false;
      rows = Array.isArray(nextRows) ? nextRows.slice() : [];
      scope = loadedFor;
      return true;
    },
    clear() {
      rows = [];
      scope = "";
    },
    visible(currentScope) {
      if (!scope || !currentScope || scope !== currentScope) return [];
      return rows.slice();
    },
  };
}
