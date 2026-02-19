(function () {
  var TILES_PER_PAGE = 20;
  var CACHE_KEY = "iconCache";

  var sectionsContainer = document.querySelector(".sections-container");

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

  function collectUrls(node) {
    var urls = [];
    if (node.url) {
      urls.push({ url: node.url, title: node.title });
    }
    if (node.children) {
      node.children.forEach(function (child) {
        urls = urls.concat(collectUrls(child));
      });
    }
    return urls;
  }

  function buildSections(bookmarksBar) {
    var sections = [];
    var rootBookmarks = [];

    (bookmarksBar.children || []).forEach(function (child) {
      if (child.url) {
        rootBookmarks.push({ url: child.url, title: child.title });
      } else if (child.children) {
        // Flush any accumulated root bookmarks before this folder
        if (rootBookmarks.length > 0) {
          sections.push({ title: "General", bookmarks: rootBookmarks });
          rootBookmarks = [];
        }
        var folderBookmarks = collectUrls(child);
        if (folderBookmarks.length > 0) {
          sections.push({ title: child.title, bookmarks: folderBookmarks });
        }
      }
    });

    // Flush remaining root bookmarks
    if (rootBookmarks.length > 0) {
      sections.push({ title: "General", bookmarks: rootBookmarks });
    }

    return sections;
  }

  function createTile(bm, forceRefresh) {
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
      img.src = getFaviconUrl(bm.url);
      img.onerror = function () { this.style.display = "none"; };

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

    return a;
  }

  function renderSection(section, forceRefresh) {
    var bookmarks = section.bookmarks;
    var wrapper = document.createElement("div");
    wrapper.className = "section";

    if (section.title !== null) {
      var heading = document.createElement("h2");
      heading.className = "section-title";
      heading.textContent = section.title;
      wrapper.appendChild(heading);
    }

    var viewport = document.createElement("div");
    viewport.className = "grid-viewport" + (bookmarks.length <= 10 ? " single-row" : "");

    var track = document.createElement("div");
    track.className = "grid-track";
    var sectionTotalPages = Math.ceil(bookmarks.length / TILES_PER_PAGE) || 1;
    var sectionCurrentPage = 0;

    for (var p = 0; p < sectionTotalPages; p++) {
      var page = document.createElement("div");
      page.className = "grid-page";

      var start = p * TILES_PER_PAGE;
      var end = Math.min(start + TILES_PER_PAGE, bookmarks.length);

      for (var i = start; i < end; i++) {
        page.appendChild(createTile(bookmarks[i], forceRefresh));
      }

      track.appendChild(page);
    }

    viewport.appendChild(track);
    wrapper.appendChild(viewport);

    if (sectionTotalPages > 1) {
      var dotsContainer = document.createElement("div");
      dotsContainer.className = "pagination-dots";

      var goToPage = function (index) {
        if (index < 0 || index >= sectionTotalPages) return;
        sectionCurrentPage = index;
        var pageWidth = track.children[0] ? track.children[0].offsetWidth : viewport.offsetWidth;
        track.style.transform = "translateX(-" + sectionCurrentPage * pageWidth + "px)";
        dotsContainer.querySelectorAll(".dot").forEach(function (dot, i) {
          dot.classList.toggle("active", i === sectionCurrentPage);
        });
      };

      for (var d = 0; d < sectionTotalPages; d++) {
        var dot = document.createElement("button");
        dot.className = "dot" + (d === 0 ? " active" : "");
        dot.setAttribute("aria-label", "Page " + (d + 1));
        dot.dataset.page = d;
        dot.addEventListener("click", function () {
          goToPage(parseInt(this.dataset.page, 10));
        });
        dotsContainer.appendChild(dot);
      }

      wrapper.appendChild(dotsContainer);
    }

    return wrapper;
  }

  function renderSections(sections, forceRefresh) {
    sectionsContainer.innerHTML = "";

    sections.forEach(function (section) {
      sectionsContainer.appendChild(renderSection(section, forceRefresh));
    });
  }

  function loadBookmarks(forceRefresh) {
    chrome.bookmarks.getTree(function (tree) {
      var bookmarksBar = tree[0].children.find(function (node) {
        return node.id === "1";
      });

      if (!bookmarksBar) {
        bookmarksBar = tree[0].children[0];
      }

      if (forceRefresh) {
        iconCache = {};
        chrome.storage.local.remove(CACHE_KEY);
      }

      var sections = buildSections(bookmarksBar);
      renderSections(sections, forceRefresh);
    });
  }

  document.addEventListener("keydown", function (e) {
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
