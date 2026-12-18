/* طبقة البيانات في المتصفح: بتكلم السيرفر بتاعنا بس، ومفيش أي مفتاح في الصفحة. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CropStore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  function makeStore() {
    function call(path, body) {
      return fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error(j.error || ("http-" + r.status));
          return j;
        });
      });
    }
    return {
      listPosts: function () {
        return fetch("/api/posts", { cache: "no-store" }).then(function (r) {
          if (!r.ok) throw new Error("read-" + r.status);
          return r.json();
        }).then(function (j) { return j.posts || []; });
      },
      create: function (row) {
        return call("/api/posts", row).then(function (j) { return j.id; });
      },
      markSold: function (id, key, price) {
        return call("/api/sold", { id: id, key: key, price: price });
      },
      reopen: function (id, key) {
        return call("/api/reopen", { id: id, key: key });
      },
      remove: function (id, key) {
        return call("/api/delete", { id: id, key: key });
      },
      report: function (id, device) {
        return call("/api/report", { id: id, device: device }).then(function (j) { return j.added; });
      }
    };
  }
  return { makeStore: makeStore };
});
