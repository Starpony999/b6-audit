// Bills used to be its own page at /bills/. Approval links in emails and texts
// still point here, so send each old address to the same place in the main app.
(function () {
  function inAppHash(hash) {
    var match = /^#\/?(?:(approve|bill)\/([^\/?#]+)|(new|approvals|books|alerts|workflows)(?![^\/?#]))/.exec(String(hash || ""));
    if (!match) return "#/bills";
    return "#/bills/" + (match[1] ? match[1] + "/" + match[2] : match[3]);
  }
  location.replace("../" + inAppHash(location.hash));
})();
