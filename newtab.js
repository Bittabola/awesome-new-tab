(function () {
  var TILES_PER_PAGE = 30;
  var CACHE_KEY = "iconCache";

  var viewport = document.querySelector(".grid-viewport");
  var track = document.querySelector(".grid-track");
  var dotsContainer = document.querySelector(".pagination-dots");

  var currentPage = 0;
  var totalPages = 1;
  var iconCache = {};
  var saveCacheTimer = null;

  function getDomain(url) {
    try {
      return new URL(url).host;
    } catch (e) {
      return null;
    }
  }

  function getFaviconUrl(pageUrl) {
    return chrome.runtime.getURL(
      "/_favicon/?pageUrl=" + encodeURIComponent(pageUrl) + "&size=32"
    );
  }

  function loadCache() {
    return new Promise(function (resolve) {
      chrome.storage.local.get(CACHE_KEY, function (result) {
        resolve(result[CACHE_KEY] || {});
      });
    });
  }

  function scheduleSaveCache() {
    clearTimeout(saveCacheTimer);
    saveCacheTimer = setTimeout(function () {
      var data = {};
      data[CACHE_KEY] = iconCache;
      chrome.storage.local.set(data);
    }, 500);
  }

  function goToPage(index) {
    if (index < 0 || index >= totalPages) return;
    currentPage = index;
    track.style.transform = "translateX(-" + currentPage * viewport.offsetWidth + "px)";
    dotsContainer.querySelectorAll(".dot").forEach(function (dot, i) {
      dot.classList.toggle("active", i === currentPage);
    });
  }

  function render(bookmarks, forceRefresh) {
    totalPages = Math.ceil(bookmarks.length / TILES_PER_PAGE) || 1;
    track.innerHTML = "";
    dotsContainer.innerHTML = "";

    for (var p = 0; p < totalPages; p++) {
      var page = document.createElement("div");
      page.className = "grid-page";

      var start = p * TILES_PER_PAGE;
      var end = Math.min(start + TILES_PER_PAGE, bookmarks.length);

      for (var i = start; i < end; i++) {
        (function (bm) {
          var a = document.createElement("a");
          a.className = "tile";
          a.href = bm.url;

          var icon = document.createElement("div");
          icon.className = "tile-icon";

          var img = document.createElement("img");
          img.alt = "";
          var domain = getDomain(bm.url);

          if (!forceRefresh && domain && iconCache[domain]) {
            img.src = iconCache[domain];
            img.onerror = function () { this.style.display = "none"; };
          } else if (domain) {
            // Show Chrome favicon immediately as placeholder
            img.src = getFaviconUrl(bm.url);
            img.onerror = function () { this.style.display = "none"; };

            // Resolve high-res icon via service worker (bypasses CORS)
            chrome.runtime.sendMessage(
              { action: "resolveIcon", pageUrl: bm.url },
              function (response) {
                if (chrome.runtime.lastError) return;
                if (response && response.dataUrl) {
                  iconCache[domain] = response.dataUrl;
                  img.style.display = "";
                  img.src = response.dataUrl;
                  img.onerror = function () { this.style.display = "none"; };
                  scheduleSaveCache();
                }
              }
            );
          }

          icon.appendChild(img);
          a.appendChild(icon);

          var title = document.createElement("span");
          title.className = "tile-title";
          title.textContent = bm.title || domain || "";
          a.appendChild(title);

          page.appendChild(a);
        })(bookmarks[i]);
      }

      track.appendChild(page);
    }

    if (totalPages > 1) {
      dotsContainer.classList.remove("hidden");
      for (var d = 0; d < totalPages; d++) {
        var dot = document.createElement("button");
        dot.className = "dot" + (d === 0 ? " active" : "");
        dot.setAttribute("aria-label", "Page " + (d + 1));
        dot.dataset.page = d;
        dot.addEventListener("click", function () {
          goToPage(parseInt(this.dataset.page, 10));
        });
        dotsContainer.appendChild(dot);
      }
    } else {
      dotsContainer.classList.add("hidden");
    }
  }

  function loadBookmarks(forceRefresh) {
    chrome.bookmarks.getTree(function (tree) {
      var bookmarksBar = tree[0].children.find(function (node) {
        return node.id === "1";
      });

      if (!bookmarksBar) {
        bookmarksBar = tree[0].children[0];
      }

      var urlBookmarks = (bookmarksBar.children || []).filter(function (child) {
        return child.url !== undefined;
      });

      if (forceRefresh) {
        iconCache = {};
        chrome.storage.local.remove(CACHE_KEY);
      }

      render(urlBookmarks, forceRefresh);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") {
      goToPage(currentPage - 1);
    } else if (e.key === "ArrowRight") {
      goToPage(currentPage + 1);
    }

    if ((e.ctrlKey || e.metaKey) && e.key === "r") {
      e.preventDefault();
      loadBookmarks(true);
    }
  });

  loadCache().then(function (cache) {
    iconCache = cache;
    loadBookmarks(false);
  });
})();
