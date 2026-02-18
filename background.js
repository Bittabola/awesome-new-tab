chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.action === "resolveIcon") {
    resolveIcon(message.pageUrl).then(function (dataUrl) {
      sendResponse({ dataUrl: dataUrl });
    }).catch(function (err) {
      sendResponse({ error: err.message });
    });
    return true; // keep channel open for async response
  }
});

function getParentDomain(hostname) {
  // "scotiaonline.scotiabank.com" → "scotiabank.com"
  // "mail.google.com" → "google.com"
  // "google.com" → null (already root)
  var parts = hostname.split(".");
  if (parts.length <= 2) return null;
  return parts.slice(-2).join(".");
}

function resolveIconForOrigin(origin) {
  return fetch(origin, { redirect: "follow" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      var ct = r.headers.get("content-type") || "";
      if (ct.indexOf("text/html") === -1) throw new Error("not html (" + ct + ")");
      return r.text();
    })
    .then(function (html) {
      return extractIconUrls(html, origin);
    })
    .catch(function () {
      return [];
    })
    .then(function (urls) {
      urls.push(origin + "/apple-touch-icon.png");
      var parsed = new URL(origin);
      urls.push("google:" + parsed.hostname);
      return tryUrls(urls);
    });
}

function resolveIcon(pageUrl) {
  var parsed;
  try {
    parsed = new URL(pageUrl);
  } catch (e) {
    return Promise.reject(new Error("bad url"));
  }

  var origin = parsed.origin;

  // Try the exact page first, then its origin root
  return fetch(pageUrl, { redirect: "follow" })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      var ct = r.headers.get("content-type") || "";
      if (ct.indexOf("text/html") === -1) throw new Error("not html (" + ct + ")");
      return r.text();
    })
    .then(function (html) {
      return extractIconUrls(html, origin);
    })
    .catch(function () {
      return [];
    })
    .then(function (urls) {
      urls.push(origin + "/apple-touch-icon.png");
      urls.push("google:" + parsed.hostname);
      return tryUrls(urls);
    })
    .catch(function () {
      // Exact domain failed — try parent domain
      var parent = getParentDomain(parsed.hostname);
      if (!parent) return Promise.reject(new Error("no parent domain"));
      var parentOrigin = parsed.protocol + "//" + parent;
      return resolveIconForOrigin(parentOrigin);
    });
}

function extractIconUrls(html, origin) {
  var urls = [];
  var touchIcons = [];
  var linkIcons = [];
  var manifestUrl = null;

  // Parse all <link> tags with regex (no DOMParser in service workers)
  var linkRegex = /<link\s[^>]*>/gi;
  var match;
  while ((match = linkRegex.exec(html)) !== null) {
    var tag = match[0];
    var relMatch = tag.match(/rel=["']([^"']+)["']/i);
    if (!relMatch) continue;
    var rel = relMatch[1].toLowerCase();
    var hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    var href = hrefMatch[1];

    if (rel.indexOf("apple-touch-icon") !== -1) {
      var size = 180;
      var sizesMatch = tag.match(/sizes=["'](\d+)x\d+["']/i);
      if (sizesMatch) size = parseInt(sizesMatch[1], 10);
      try {
        touchIcons.push({ url: new URL(href, origin).href, size: size });
      } catch (e) { /* skip malformed URLs */ }
    } else if (rel === "icon" || rel === "shortcut icon") {
      var iconSize = 0;
      var iconSizesMatch = tag.match(/sizes=["'](\d+)x\d+["']/i);
      if (iconSizesMatch) iconSize = parseInt(iconSizesMatch[1], 10);
      if (iconSize >= 48) {
        try {
          linkIcons.push({ url: new URL(href, origin).href, size: iconSize });
        } catch (e) { /* skip */ }
      }
    } else if (rel === "manifest") {
      try {
        manifestUrl = new URL(href, origin).href;
      } catch (e) { /* skip */ }
    }
  }

  // apple-touch-icon first (highest priority), then rel="icon" (largest first)
  touchIcons.sort(function (a, b) { return b.size - a.size; });
  touchIcons.forEach(function (i) { urls.push(i.url); });

  linkIcons.sort(function (a, b) { return b.size - a.size; });
  linkIcons.forEach(function (i) { urls.push(i.url); });

  if (manifestUrl) {
    urls.push("manifest:" + manifestUrl);
  }

  return urls;
}

function getGoogleFaviconUrl(domain) {
  return "https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://" + encodeURIComponent(domain) + "&size=256";
}

function fetchAsDataUrl(url) {
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status + " for " + url);
    var ct = r.headers.get("content-type") || "";
    if (ct.indexOf("image") === -1) throw new Error("not image (" + ct + ") for " + url);
    return r.blob();
  }).then(function (blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onloadend = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  });
}

function fetchManifestIcon(manifestUrl) {
  return fetch(manifestUrl).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }).then(function (manifest) {
    if (!manifest.icons || manifest.icons.length === 0) throw new Error("no icons");

    // Separate icons by purpose: prefer "any" (default), then "maskable", skip "monochrome"
    var anyIcons = [];
    var maskableIcons = [];
    manifest.icons.forEach(function (icon) {
      var purpose = (icon.purpose || "any").toLowerCase();
      if (purpose.indexOf("monochrome") !== -1) return;
      var size = 0;
      if (icon.sizes) { var m = icon.sizes.match(/(\d+)/); if (m) size = parseInt(m[1], 10); }
      var entry = { src: icon.src, size: size };
      if (purpose.indexOf("any") !== -1) {
        anyIcons.push(entry);
      } else if (purpose.indexOf("maskable") !== -1) {
        maskableIcons.push(entry);
      }
    });

    // Sort each group largest first, then concat: "any" icons first, then "maskable"
    anyIcons.sort(function (a, b) { return b.size - a.size; });
    maskableIcons.sort(function (a, b) { return b.size - a.size; });
    var ordered = anyIcons.concat(maskableIcons);

    if (ordered.length === 0) throw new Error("no usable icons in manifest");

    var chain = Promise.reject();
    ordered.forEach(function (icon) {
      chain = chain.catch(function () {
        return fetchAsDataUrl(new URL(icon.src, manifestUrl).href);
      });
    });
    return chain;
  });
}

function tryUrls(urls) {
  var chain = Promise.reject();
  urls.forEach(function (url) {
    chain = chain.catch(function () {
      if (url.indexOf("manifest:") === 0) {
        return fetchManifestIcon(url.slice(9));
      }
      if (url.indexOf("google:") === 0) {
        return fetchAsDataUrl(getGoogleFaviconUrl(url.slice(7)));
      }
      return fetchAsDataUrl(url);
    });
  });
  return chain;
}
