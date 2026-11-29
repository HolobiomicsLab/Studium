// Studium SCORM 1.2 launcher. On opening, tell the course platform one thing: this page was opened
// (cmi.core.lesson_status = completed). Nothing else is sent or read, and no network call is made.
// Without a platform API the page just shows.
(function () {
  "use strict";

  var MAX_LEVELS = 8;

  // Walk up from `start` through its parents, at most MAX_LEVELS windows; a window the browser refuses
  // to let us read (another origin) ends that walk.
  function findInChain(start) {
    var current = start;
    for (var level = 0; level < MAX_LEVELS && current; level++) {
      try {
        if (current.API) {
          return current.API;
        }
        var next = current.parent;
        if (!next || next === current) {
          return null;
        }
        current = next;
      } catch (error) {
        return null;
      }
    }
    return null;
  }

  function findApi(win) {
    var api = findInChain(win);
    if (api) {
      return api;
    }
    var opener = null;
    try {
      opener = win.opener;
    } catch (error) {
      return null;
    }
    return opener ? findInChain(opener) : null;
  }

  function report() {
    try {
      var api = findApi(window);
      if (!api || typeof api.LMSInitialize !== "function") {
        return;
      }
      var started = api.LMSInitialize("");
      if (started === false || started === "false") {
        return;
      }
      api.LMSSetValue("cmi.core.lesson_status", "completed");
      api.LMSCommit("");
      api.LMSFinish("");
    } catch (error) {
      // A strict or broken platform must never keep the page from showing.
    }
  }

  report();
})();
