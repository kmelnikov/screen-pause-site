(() => {
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const IP_LITERAL_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|:/;
  const PII_TAG_RE = /(?:^|[_-])(user|uid|cust|customer|client|email|mail|id)[_-]?\d|^\d{5,}$/i;

  function sanitizeTag(value) {
    if (!value) return "";
    const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
    return !cleaned || PII_TAG_RE.test(cleaned) ? "" : cleaned;
  }

  function externalReferrerSource() {
    if (!document.referrer || !/^https?:\/\//i.test(document.referrer)) return "";
    const match = document.referrer.match(/^https?:\/\/([^/:?#]+)/i);
    const host = match ? match[1].toLowerCase().replace(/^www\./, "") : "";
    const selfHost = window.location.hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === selfHost || IP_LITERAL_RE.test(host)) return "";
    return sanitizeTag(host.replace(/\./g, "_"));
  }

  function applyCookielessAttribution() {
    const params = new URLSearchParams(window.location.search);
    const source = sanitizeTag(params.get("utm_source")) || externalReferrerSource();
    const medium = sanitizeTag(params.get("utm_medium"));
    const campaign = sanitizeTag(params.get("utm_campaign"));
    if (!source && !medium && !campaign) return;

    document.querySelectorAll("a[data-gumroad-slot]").forEach((link) => {
      const url = new URL(link.href);
      if (source) url.searchParams.set("utm_source", source);
      if (medium) url.searchParams.set("utm_medium", medium);
      if (campaign) url.searchParams.set("utm_campaign", campaign);
      const slot = sanitizeTag(link.getAttribute("data-gumroad-slot"));
      if (slot) url.searchParams.set("utm_content", slot);
      link.href = url.toString();
    });

    if (source) {
      document.querySelectorAll("a[data-mas-slot]").forEach((link) => {
        const url = new URL(link.href);
        const slot = sanitizeTag(link.getAttribute("data-mas-slot"));
        const prefix = slot && slot !== "site" ? `${slot}_` : "src_";
        url.searchParams.set("ct", `${prefix}${source}`.slice(0, 30));
        link.href = url.toString();
      });
    }

    document.querySelectorAll('a[href^="/"]').forEach((link) => {
      const rawHref = link.getAttribute("href");
      if (!rawHref || rawHref.startsWith("//")) return;
      if (/\.(png|jpe?g|webp|mp4|webm|pdf)$/i.test(rawHref)) return;
      const url = new URL(rawHref, window.location.origin);
      if (source && !url.searchParams.has("utm_source")) url.searchParams.set("utm_source", source);
      if (medium && !url.searchParams.has("utm_medium")) url.searchParams.set("utm_medium", medium);
      if (campaign && !url.searchParams.has("utm_campaign")) url.searchParams.set("utm_campaign", campaign);
      link.setAttribute("href", `${url.pathname}${url.search}${url.hash}`);
    });
  }

  function setupVideoPlayback() {
    const video = document.querySelector("video[data-tour-video]");
    if (!video) return;

    if (!reducedMotion && "IntersectionObserver" in window) {
      let userPaused = false;
      video.addEventListener("pause", () => {
        if (video.dataset.autoPausing === "1") {
          delete video.dataset.autoPausing;
          return;
        }
        if (!video.ended) userPaused = true;
      });
      video.addEventListener("play", () => {
        userPaused = false;
      });
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              if (!userPaused && video.paused) {
                if (video.dataset.startedOnce !== "1") {
                  video.currentTime = 0;
                  video.dataset.startedOnce = "1";
                }
                video.play().catch(() => {});
              }
            } else if (!video.paused) {
              video.dataset.autoPausing = "1";
              video.pause();
            }
          });
        },
        { threshold: 0.35 }
      );
      observer.observe(video);
    }

    document.querySelectorAll("[data-replay-tour]").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        video.currentTime = 0;
        video.play().catch(() => {});
      });
    });
  }

  function copyWithFallback(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = Boolean(document.execCommand && document.execCommand("copy"));
    document.body.removeChild(area);
    return ok;
  }

  function setupCopyButtons() {
    document.querySelectorAll("[data-copy-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-copy-target");
        const el = targetId ? document.getElementById(targetId) : null;
        if (!el) return;
        const text = el.textContent.trim();
        const original = btn.textContent;
        const showStatus = (label) => {
          btn.textContent = label;
          window.setTimeout(() => {
            btn.textContent = original;
          }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showStatus("Copied")).catch(() => {
            showStatus(copyWithFallback(text) ? "Copied" : "Select & copy");
          });
          return;
        }
        showStatus(copyWithFallback(text) ? "Copied" : "Select & copy");
      });
    });
  }

  function queryDemoElements() {
    return {
      triggers: document.querySelectorAll("[data-open-demo], #open-demo"),
      dialog: document.getElementById("pause-demo"),
      closeBtn: document.getElementById("demo-close"),
      extendBtn: document.getElementById("demo-extend"),
      timerEl: document.getElementById("demo-timer"),
      statusEl: document.getElementById("demo-status"),
      nudgeEl: document.getElementById("demo-nudge"),
      progressBar: document.getElementById("demo-progress-bar"),
    };
  }

  function setupInteractiveDemo() {
    const dom = queryDemoElements();
    if (!dom.triggers.length || !dom.dialog || !dom.closeBtn || !dom.timerEl) return;

    const state = { timerId: null, finishId: null, nudgeId: null, lastTrigger: null, totalMs: 10000, endsAt: 0 };

    function clearTimers() {
      if (state.timerId !== null) window.clearInterval(state.timerId);
      if (state.finishId !== null) window.clearTimeout(state.finishId);
      if (state.nudgeId !== null) window.clearTimeout(state.nudgeId);
      state.timerId = null;
      state.finishId = null;
      state.nudgeId = null;
    }

    function stopDemo() {
      clearTimers();
      document.body.classList.remove("pause-is-open");
      dom.dialog.classList.remove("is-nudged", "is-complete");
      if (dom.dialog.open) dom.dialog.close();
      if (state.lastTrigger && typeof state.lastTrigger.focus === "function") {
        state.lastTrigger.focus();
        state.lastTrigger = null;
      }
    }

    function updateCountdown(remainingMs) {
      const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
      const unit = remainingSec === 1 ? "second" : "seconds";
      dom.timerEl.textContent = `${remainingSec} ${unit}`;
      dom.timerEl.setAttribute("aria-label", `${remainingSec} ${unit} remaining`);
      if (dom.progressBar) {
        const pct = Math.max(0, Math.min(100, (remainingMs / state.totalMs) * 100));
        dom.progressBar.style.width = `${pct}%`;
      }
    }

    function flashInputBlocked() {
      if (!dom.dialog.open || dom.dialog.classList.contains("is-complete")) return;
      dom.dialog.classList.add("is-nudged");
      if (dom.nudgeEl) {
        dom.nudgeEl.textContent = "Normal input reveals the timer — it does not dismiss the pause.";
      }
      if (state.nudgeId !== null) window.clearTimeout(state.nudgeId);
      state.nudgeId = window.setTimeout(() => {
        dom.dialog.classList.remove("is-nudged");
      }, 2200);
    }

    function completeDemo() {
      clearTimers();
      dom.dialog.classList.add("is-complete");
      dom.timerEl.textContent = "Break complete — control returned.";
      if (dom.statusEl) dom.statusEl.textContent = "10-second preview finished. Control returned.";
      if (dom.progressBar) dom.progressBar.style.width = "0%";
      state.finishId = window.setTimeout(stopDemo, 1100);
    }

    dom.triggers.forEach((trigger) => {
      trigger.addEventListener("click", () => {
        if (dom.dialog.open) return;
        state.lastTrigger = trigger;
        state.totalMs = 10000;
        state.endsAt = Date.now() + state.totalMs;
        dom.dialog.classList.remove("is-nudged", "is-complete");
        if (dom.nudgeEl) dom.nudgeEl.textContent = "Try pressing any key or clicking — Escape exits this browser preview.";
        if (dom.statusEl) dom.statusEl.textContent = "10-second blackout preview started. Press Escape to exit early.";
        updateCountdown(state.totalMs);
        dom.dialog.showModal();
        dom.dialog.focus({ preventScroll: true });
        document.body.classList.add("pause-is-open");
        state.timerId = window.setInterval(() => {
          const remainingMs = Math.max(0, state.endsAt - Date.now());
          updateCountdown(remainingMs);
          if (remainingMs === 0) completeDemo();
        }, reducedMotion ? 1000 : 100);
      });
    });

    if (dom.extendBtn) {
      dom.extendBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!dom.dialog.open || dom.dialog.classList.contains("is-complete")) return;
        state.endsAt += 5000;
        state.totalMs += 5000;
        updateCountdown(Math.max(0, state.endsAt - Date.now()));
        if (dom.nudgeEl) dom.nudgeEl.textContent = "Added 5 seconds (in the Mac app you can add 1, 2, or 3 minutes).";
      });
    }

    dom.dialog.addEventListener("click", (e) => {
      if (e.target === dom.closeBtn || dom.closeBtn.contains(e.target)) return;
      if (dom.extendBtn && (e.target === dom.extendBtn || dom.extendBtn.contains(e.target))) return;
      flashInputBlocked();
    });

    dom.dialog.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" || e.key === "Tab") return;
      if (document.activeElement === dom.closeBtn || document.activeElement === dom.extendBtn) {
        if (e.key === "Enter" || e.key === " ") return;
      }
      e.preventDefault();
      flashInputBlocked();
    });

    dom.closeBtn.addEventListener("click", stopDemo);
    dom.dialog.addEventListener("close", stopDemo);
  }

  applyCookielessAttribution();
  setupVideoPlayback();
  setupCopyButtons();
  setupInteractiveDemo();
})();
