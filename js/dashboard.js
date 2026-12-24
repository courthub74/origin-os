// page checks for auth on load, then fetches dashboard data and renders the appropriate sections and states based on the response
// console.log("✅ dashboard.js LOADED", new Date().toISOString());
window.__DASH_LOADED = true;

document.addEventListener("DOMContentLoaded", async () => {
  // Dashboard load test
  // console.log("✅ dashboard DOMContentLoaded fired");
  // console.log(
  //   "token?",
  //   !!localStorage.getItem("origin_access"),
  //   "userRaw?",
  //   !!localStorage.getItem("origin_user")
  // );
  // console.log("[Dashboard] DOMContentLoaded, initializing dashboard...");

  const userRaw = localStorage.getItem("origin_user");
  const token = localStorage.getItem("origin_access");

  // 🔒 Hard auth guard
  if (!token || !userRaw) {
    window.location.href = "login.html";
    return;
  }

  // Try parsing user, but don't auto-logout if it fails. Let the auth-guard and apiFetch handle session verification and potential refresh.
  let user = null;
  try {
    user = userRaw ? JSON.parse(userRaw) : null;
  } catch {
    console.warn("Invalid origin_user in localStorage");
    user = null;
  }
  // Do NOT auto-logout just because origin_user is bad.
  // Let auth-guard / apiFetch verify the session with refresh.

  // Older User try/catch
  // let user;
  // try {
  //   user = JSON.parse(userRaw);
  // } catch {
  //   localStorage.removeItem("origin_user");
  //   localStorage.removeItem("origin_access");
  //   window.location.href = "login.html";
  //   return;
  // }

  // Onboarding gate
  if (user.onboardingComplete === false) {
    window.location.href = "onboarding.html";
    return;
  }

  const emptyWorks = document.getElementById("emptyState");
  const activeWorks = document.getElementById("activeState");

  // Helper to navigate, optionally with a workId param for context
  function navTo(go, workId) {
    if (!go) return;
    window.location.href = workId ? `${go}?workId=${workId}` : go;
  }

  function setBtnWithDot(btn, label) {
    if (!btn) return;
    btn.textContent = label + " ";
    const dot = document.createElement("span");
    dot.className = "dot";
    btn.appendChild(dot);
  }

  function renderNextAction(next) {
    const panel = document.getElementById("nextActionPanel");
    if (!panel) return;

    if (!next) {
      panel.setAttribute("hidden", "");
      return;
    }

    panel.removeAttribute("hidden");

    const kickerEl = document.getElementById("nextActionKicker");
    if (kickerEl)
      kickerEl.textContent = next.type === "continue" ? "Up next" : "Next";

    const titleEl = document.getElementById("nextActionTitle");
    if (titleEl) titleEl.textContent = next.title || "Untitled";

    const subEl = document.getElementById("nextActionSub");
    if (subEl) subEl.textContent = next.subtitle || "";

    const pill = document.getElementById("nextActionPill");
    if (pill) pill.textContent = next.type === "continue" ? "Priority" : "Next";

    const primary = document.getElementById("nextActionBtn");
    if (primary) {
      setBtnWithDot(primary, next.primaryCta?.label || "Continue");
      primary.onclick = () =>
        navTo(next.primaryCta?.go || "create.html", next.workId);
    }

    const secondary = document.getElementById("nextActionAltBtn");
    if (secondary) {
      secondary.textContent = next.secondaryCta?.label || "Assign Collection";
      secondary.onclick = () =>
        navTo(next.secondaryCta?.go || "collections.html", next.workId);
    }
  }

  function renderAttention(items = []) {
    const list = document.getElementById("attentionList");
    const pill = document.getElementById("attentionCount");
    if (!list) return;

    list.innerHTML = "";
    if (pill) pill.textContent = `Attention: ${items.length}`;

    if (!items.length) {
      list.innerHTML = `
        <div class="item">
          <div class="meta">
            <div class="name">All clear</div>
            <div class="sub">Nothing needs attention right now.</div>
          </div>
          <div class="tag">✅</div>
        </div>
      `;
      return;
    }

    for (const it of items.slice(0, 5)) {
      const row = document.createElement("div");
      row.className = "item";
      row.innerHTML = `
        <div class="meta">
          <div class="name">“${it.title || "Untitled"}”</div>
          <div class="sub">${it.reason || ""}</div>
        </div>
        <div class="wm-right">
          <div class="tag">${it.tag || ""}</div>
          <button class="btn" type="button">${it.cta?.label || "Open"}</button>
        </div>
      `;
      row
        .querySelector("button")
        ?.addEventListener("click", () =>
          navTo(it.cta?.go || "create.html", it.workId),
        );
      list.appendChild(row);
    }
  }

  function renderContinue(items = []) {
    const wrap = document.getElementById("continueTiles");
    if (!wrap) return;

    wrap.innerHTML = "";

    if (!items.length) {
      const tile = document.createElement("div");
      tile.className = "tile";
      tile.innerHTML = `
        <div class="t">Start a new work</div>
        <div class="d">No drafts to continue yet.</div>
        <div class="go"><span>Create</span><span>↗</span></div>
      `;
      tile.addEventListener("click", () => navTo("create.html"));
      wrap.appendChild(tile);
      return;
    }

    for (const it of items) {
      const tile = document.createElement("div");
      tile.className = "tile";
      tile.innerHTML = `
        <div class="t">“${it.title || "Untitled"}”</div>
        <div class="d">Last edited · ${it.lastEditedText || ""}</div>
        <div class="go"><span>Continue</span><span>↗</span></div>
      `;
      tile.addEventListener("click", () => navTo("create.html", it.workId));
      wrap.appendChild(tile);
    }
  }

  const quickActionsPanel = document.getElementById("quickActionsPanel");
  const recentActivityPanel = document.getElementById("recentActivityPanel");
  const emptyQuickActionsSlot = document.getElementById(
    "emptyQuickActionsSlot",
  );

  // console.log("[Dashboard] emptyWorks?", !!emptyWorks, "activeWorks?", !!activeWorks);

  if (!emptyWorks || !activeWorks) return;

  // API base should match the one used in login.js and auth-guard.js
  const API_BASE = "http://127.0.0.1:4000";

  function getAccessToken() {
    return localStorage.getItem("origin_access");
  }

  async function fetchDashboard() {
    const token = getAccessToken();
    if (!token) throw new Error("Missing token");

    const res = await fetch(`${API_BASE}/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "include",
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load dashboard");
    return data;
  }

  function setKpiValue(label, value) {
    const kpis = document.querySelectorAll(".kpi");
    kpis.forEach((kpi) => {
      const lab = kpi.querySelector(".kpi-label");
      const val = kpi.querySelector(".kpi-value");
      if (!lab || !val) return;
      if (lab.textContent.trim().toLowerCase() === label.toLowerCase()) {
        val.textContent = String(value);
      }
    });
  }

  function showState(worksCount) {
    const showEmpty = Number(worksCount) === 0;

    // Test for counted works
    // console.log("[showState] worksCount =", worksCount, "showEmpty =", showEmpty);

    if (showEmpty) {
      emptyWorks.removeAttribute("hidden");
      activeWorks.setAttribute("hidden", "");
    } else {
      activeWorks.removeAttribute("hidden");
      emptyWorks.setAttribute("hidden", "");
    }

    if (quickActionsPanel) quickActionsPanel.removeAttribute("hidden");

    if (recentActivityPanel) {
      if (showEmpty) recentActivityPanel.setAttribute("hidden", "");
      else recentActivityPanel.removeAttribute("hidden");
    }

    // Empty or Active Dashboard
    // console.log("[showState] after:", {
    //   emptyHidden: emptyWorks.hasAttribute("hidden"),
    //   activeHidden: activeWorks.hasAttribute("hidden")
    // });
  }

  let dash;

  try {
    dash = await fetchDashboard();
  } catch (err) {
    console.warn("[Dashboard] Fetch failed:", err.message);

    setKpiValue("Works", 0);
    setKpiValue("Collections", 0);
    setKpiValue("Drops", 0);
    showState(0);
    return;
  }

  const stats = dash.stats || { works: 0, collections: 0, drops: 0 };

  // Test Dashboard stats
  // console.log("[Dashboard] stats =", stats);

  setKpiValue("Works", stats.works ?? 0);
  setKpiValue("Collections", stats.collections ?? 0);
  setKpiValue("Drops", stats.drops ?? 0);
  showState(stats.works ?? 0);

  // Test Dashboard works amount
  // console.log("[Dashboard] stats.works =", stats.works);

  try {
    renderNextAction(dash.nextAction);
  } catch (e) {
    console.warn("renderNextAction failed:", e);
  }

  try {
    renderAttention(dash.attention);
  } catch (e) {
    console.warn("renderAttention failed:", e);
  }

  try {
    renderContinue(dash.continue);
  } catch (e) {
    console.warn("renderContinue failed:", e);
  }

  try {
    renderRecent(dash.recent);
  } catch (e) {
    console.warn("renderRecent failed:", e);
  }

  /* =========================
     Recent Activity Modal
  ========================= */

  const activityModal = document.getElementById("activityModal");
  const activityModalBackdrop = document.getElementById(
    "activityModalBackdrop",
  );
  const activityModalClose = document.getElementById("activityModalClose");
  const activityModalCancel = document.getElementById("activityModalCancel");
  const activityModalEdit = document.getElementById("activityModalEdit");

  const activityModalMedia = document.getElementById("activityModalMedia");
  const activityModalTitle = document.getElementById("activityModalTitle");
  const activityModalSubtitle = document.getElementById(
    "activityModalSubtitle",
  );
  const activityModalPill = document.getElementById("activityModalPill");

  let activeRecentWork = null;
  let activePreviewObjectUrl = null;

  function getFallbackRecentImageSrc(item) {
    return (
      item.thumbUrl ||
      item.originalUrl ||
      item.imageUrl ||
      item.image ||
      item.previewUrl ||
      item.thumbnailUrl ||
      item.artworkUrl ||
      null
    );
  }

  function cleanupPreviewObjectUrl() {
    if (activePreviewObjectUrl) {
      URL.revokeObjectURL(activePreviewObjectUrl);
      activePreviewObjectUrl = null;
    }
  }

  async function loadRecentImageSrc(item) {
    if (item.imageFileId) {
      const token = getAccessToken();
      if (!token) throw new Error("Missing token for image fetch");

      const res = await fetch(`${API_BASE}/api/images/${item.imageFileId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        credentials: "include",
      });

      if (!res.ok) {
        throw new Error(`Image fetch failed: ${res.status}`);
      }

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      activePreviewObjectUrl = objectUrl;
      return objectUrl;
    }

    return getFallbackRecentImageSrc(item);
  }

  function closeActivityModal() {
    if (!activityModal) return;

    activityModal.classList.add("hidden");
    activityModal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    cleanupPreviewObjectUrl();
  }

  async function openActivityModal(item) {
    if (!activityModal) return;

    activeRecentWork = item;

    if (activityModalTitle) {
      activityModalTitle.textContent = item.title || "Artwork Preview";
    }

    if (activityModalSubtitle) {
      activityModalSubtitle.textContent =
        item.subtitle || "Recently generated artwork.";
    }

    if (activityModalPill) {
      activityModalPill.textContent = item.type || "Generated";
    }

    if (activityModalMedia) {
      activityModalMedia.innerHTML = `
        <span class="activity-modal-placeholder">Loading preview...</span>
      `;
    }

    activityModal.classList.remove("hidden");
    activityModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";

    try {
      cleanupPreviewObjectUrl();

      const imageSrc = await loadRecentImageSrc(item);

      if (!activityModalMedia) return;

      if (imageSrc) {
        activityModalMedia.innerHTML = `
          <img
            src="${imageSrc}"
            alt="${item.title || "Artwork preview"}"
            class="activity-preview-image"
          />
        `;
      } else {
        activityModalMedia.innerHTML = `
          <span class="activity-modal-placeholder">
            No preview image available for this activity yet.
          </span>
        `;
      }
    } catch (err) {
      console.error("[Activity Modal] Failed to load preview image:", err);

      if (activityModalMedia) {
        activityModalMedia.innerHTML = `
          <span class="activity-modal-placeholder">
            Failed to load preview image.
          </span>
        `;
      }
    }
  }

  function initActivityModal() {
    activityModalClose?.addEventListener("click", closeActivityModal);
    activityModalCancel?.addEventListener("click", closeActivityModal);
    activityModalBackdrop?.addEventListener("click", closeActivityModal);

    document.addEventListener("keydown", (e) => {
      if (
        e.key === "Escape" &&
        activityModal &&
        !activityModal.classList.contains("hidden")
      ) {
        closeActivityModal();
      }
    });

    // Handle clicks on recent activity items to open the modal (Revising this to use event delegation for better performance)
    // document.getElementById("recentActivityList")?.addEventListener("click", (e) => {
    //   const row = e.target.closest(".item");
    //   if (!row) return;

    //   const item = {
    //     workId: row.dataset.workId || "",
    //     imageFileId: row.dataset.imageFileId || "",
    //     thumbUrl: row.dataset.thumbUrl || "",
    //     originalUrl: row.dataset.originalUrl || "",
    //     title: row.querySelector(".name")?.textContent?.replace(/[“”"]/g, "") || "Untitled",
    //     subtitle: row.querySelector(".sub")?.textContent || "",
    //     type: row.querySelector(".tag")?.textContent || "Generated"
    //   };

    //   openActivityModal(item);
    // });

    activityModalEdit?.addEventListener("click", () => {
      if (!activeRecentWork?.workId) return;

      // Keep this aligned with the rest of your dashboard navigation pattern.
      window.location.href = `create.html?workId=${encodeURIComponent(activeRecentWork.workId)}`;
    });
  }

  function renderRecent(items = []) {
    const list = document.getElementById("recentActivityList");
    if (!list) return;

    list.innerHTML = "";

    if (!items.length) {
      list.innerHTML = `
        <div class="item">
          <div class="meta">
            <div class="name">No activity yet</div>
            <div class="sub">Create or edit a work to see history here.</div>
          </div>
          <div class="tag">—</div>
        </div>
      `;

      return;
    }

    for (const it of items) {
      const row = document.createElement("div");
      row.className = "item";

      row.dataset.workId = it.workId || "";
      row.dataset.imageFileId = it.imageFileId || "";
      row.dataset.thumbUrl = it.thumbUrl || "";
      row.dataset.originalUrl = it.originalUrl || "";

      row.innerHTML = `
        <div class="meta">
          <div class="name">“${it.title || "Untitled"}”</div>
          <div class="sub">${it.subtitle || ""}</div>
        </div>
        <div class="tag">${it.type || ""}</div>
      `;

      row.setAttribute("role", "button");
      row.setAttribute("tabindex", "0");
      row.setAttribute(
        "aria-label",
        `Open ${it.title || "Untitled"} artwork preview`,
      );

      const openRow = () => {
        openActivityModal({
          ...it,
          workId: it.workId || "",
          title: it.title || "Untitled",
          subtitle: it.subtitle || "",
          type: it.type || "Generated",
        });
      };

      row.addEventListener("click", openRow);

      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openRow();
        }
      });

      list.appendChild(row);
    }
  }

  initActivityModal();
});
