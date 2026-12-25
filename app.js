(function () {
  var CFG = window.PAYTM_CONFIG;
  var db = null;
  var allLeads = [];
  var allTickets = [];
  var allAgents = [];
  var allBans = [];
  var activeLeadId = null;
  var SESSION_KEY = "paytm_agent_logged_in_v1";
  var DEVICE_ID_KEY = "paytm_device_id_v1";

  function getDeviceId() {
    var did = localStorage.getItem(DEVICE_ID_KEY);
    if (!did) {
      var raw = [
        navigator.userAgent,
        screen.width + "x" + screen.height,
        Intl.DateTimeFormat().resolvedOptions().timeZone || ""
      ].join("|");
      var h = 0;
      for (var i = 0; i < raw.length; i++) {
        h = (h << 5) - h + raw.charCodeAt(i);
        h |= 0;
      }
      did = "DEV-" + Math.abs(h).toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
      localStorage.setItem(DEVICE_ID_KEY, did);
    }
    return did;
  }
  var CURRENT_DEVICE_ID = getDeviceId();

  // Paytm Refresh / Loading Splash
  window.addEventListener("load", function () {
    setTimeout(function () {
      var preloader = document.getElementById("paytmPreloader");
      if (preloader) preloader.classList.add("fade-out");
    }, 550);
  });

  var leadsContainer = document.getElementById("leadsContainer");
  var ticketsContainer = document.getElementById("ticketsContainer");
  var openTicketBadge = document.getElementById("openTicketBadge");

  async function initDB() {
    if (!CFG.isFirebaseConfigured()) {
      return null;
    }
    if (db) return db;
    var appMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
    var app = appMod.initializeApp(CFG.firebaseConfig);
    db = fsMod.getFirestore(app);
    return db;
  }

  // ---------------- Workspace Tabs ----------------
  document.querySelectorAll(".ws-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".ws-tab").forEach(function (t) {
        t.classList.remove("active");
      });
      document.querySelectorAll(".ws-panel").forEach(function (p) {
        p.classList.add("hidden");
      });
      tab.classList.add("active");
      var targetId = tab.getAttribute("data-tab");
      document.getElementById(targetId).classList.remove("hidden");
    });
  });

  // ---------------- Leads Management ----------------
  async function loadLeads() {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      var q = fsMod.query(
        fsMod.collection(firestore, CFG.COLLECTION_NAME),
        fsMod.orderBy("createdAt", "desc")
      );
      fsMod.onSnapshot(q, function (snap) {
        allLeads = snap.docs.map(function (d) {
          return d.data();
        });
        renderDashboard();
        renderTallyReport();
      });
    } else {
      allLeads = JSON.parse(localStorage.getItem(CFG.LOCAL_STORAGE_KEY) || "[]");
      renderDashboard();
      renderTallyReport();
    }
  }

  async function updateLead(id, updates) {
    var existingLead = allLeads.find(function (l) {
      return l.id === id;
    });
    if (existingLead && existingLead.status === "cancelled") {
      alert("This order is already cancelled and locked. Status cannot be edited again.");
      return;
    }

    var currentAgent = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (
      existingLead &&
      existingLead.assignedAgentEmpId &&
      currentAgent &&
      existingLead.assignedAgentEmpId !== currentAgent.empId
    ) {
      alert("Already Agent Assigned! Another agent (" + existingLead.assignedAgentName + ") accepted this order.");
      return;
    }

    if (currentAgent && existingLead && !existingLead.assignedAgentEmpId) {
      updates.assignedAgentEmpId = currentAgent.empId;
      updates.assignedAgentName = currentAgent.name;
    }

    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      await fsMod.updateDoc(fsMod.doc(firestore, CFG.COLLECTION_NAME, id), updates);
    }
    var existing = JSON.parse(localStorage.getItem(CFG.LOCAL_STORAGE_KEY) || "[]");
    var idx = existing.findIndex(function (item) {
      return item.id === id;
    });
    if (idx !== -1) {
      existing[idx] = Object.assign({}, existing[idx], updates);
      localStorage.setItem(CFG.LOCAL_STORAGE_KEY, JSON.stringify(existing));
      if (!firestore) {
        allLeads = existing;
        renderDashboard();
      }
    }
  }

  function buildMapUrl(lead) {
    var loc = lead.location || {};
    if (loc.mode === "gps" && loc.lat && loc.lng) {
      return "https://www.google.com/maps/dir/?api=1&destination=" + loc.lat + "," + loc.lng;
    }
    var queryText = [loc.manualAddress, lead.area, "Balasore", "Odisha"].filter(Boolean).join(", ");
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(queryText);
  }

  function getMonthKey(isoDate) {
    if (!isoDate) return "Unknown";
    return isoDate.slice(0, 7); // YYYY-MM
  }

  function formatMonthLabel(ym) {
    if (ym === "all") return "All Time (1-Yr History)";
    var parts = ym.split("-");
    if (parts.length !== 2) return ym;
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
    return d.toLocaleString("en-IN", { month: "long", year: "numeric" });
  }

  function populateMonthFilter() {
    var filterMonth = document.getElementById("filterMonth");
    var currentMonth = getMonthKey(new Date().toISOString());
    var prevVal = filterMonth.value || currentMonth;

    var monthsSet = {};
    monthsSet[currentMonth] = true;
    allLeads.forEach(function (l) {
      if (l.createdAt) monthsSet[getMonthKey(l.createdAt)] = true;
    });

    var months = Object.keys(monthsSet).sort().reverse();
    var html = months
      .map(function (m) {
        return '<option value="' + m + '">' + formatMonthLabel(m) + "</option>";
      })
      .join("");
    html += '<option value="all">All Time (1-Yr History)</option>';
    filterMonth.innerHTML = html;
    filterMonth.value = months.indexOf(prevVal) !== -1 || prevVal === "all" ? prevVal : currentMonth;
  }

  function renderMonthlyStrip() {
    var strip = document.getElementById("monthlyHistoryStrip");
    var counts = {};
    allLeads.forEach(function (l) {
      var m = getMonthKey(l.createdAt);
      if (!counts[m]) counts[m] = { total: 0, done: 0 };
      counts[m].total += 1;
      if (l.status === "completed") counts[m].done += 1;
    });
    var keys = Object.keys(counts).sort().reverse();
    if (!keys.length) {
      strip.innerHTML = "";
      return;
    }
    strip.innerHTML = keys
      .map(function (m) {
        return (
          '<span class="month-pill">' +
          formatMonthLabel(m) +
          ": " +
          counts[m].total +
          " Orders (" +
          counts[m].done +
          " Done)</span>"
        );
      })
      .join("");
  }

  function updateStats(monthLeads) {
    document.getElementById("statTotal").textContent = monthLeads.length;
    document.getElementById("statPending").textContent = monthLeads.filter(function (l) {
      return l.status === "pending";
    }).length;
    document.getElementById("statReplied").textContent = monthLeads.filter(function (l) {
      return l.status === "replied";
    }).length;
    document.getElementById("statCompleted").textContent = monthLeads.filter(function (l) {
      return l.status === "completed";
    }).length;
    document.getElementById("statCancelled").textContent = monthLeads.filter(function (l) {
      return l.status === "cancelled";
    }).length;
  }

  function renderDashboard() {
    populateMonthFilter();
    renderMonthlyStrip();

    var search = document.getElementById("searchInput").value.trim().toLowerCase();
    var monthFilter = document.getElementById("filterMonth").value;
    var serviceFilter = document.getElementById("filterService").value;
    var statusFilter = document.getElementById("filterStatus").value;
    var areaFilter = document.getElementById("filterArea").value;

    // Monthly stats reset per selected month (defaults to current month = 0 on new month)
    var statsScope =
      monthFilter === "all"
        ? allLeads
        : allLeads.filter(function (l) {
            return getMonthKey(l.createdAt) === monthFilter;
          });
    updateStats(statsScope);

    var filtered = allLeads.filter(function (lead) {
      var matchSearch =
        !search ||
        lead.name.toLowerCase().indexOf(search) !== -1 ||
        lead.phone.indexOf(search) !== -1 ||
        lead.shopName.toLowerCase().indexOf(search) !== -1 ||
        lead.id.toLowerCase().indexOf(search) !== -1;
      // When searching by name/phone/ID, search across ALL months automatically so 1-yr old orders appear!
      var matchMonth = search ? true : monthFilter === "all" || getMonthKey(lead.createdAt) === monthFilter;
      var matchService = serviceFilter === "all" || lead.service === serviceFilter;
      var matchStatus = statusFilter === "all" || lead.status === statusFilter;
      var matchArea = areaFilter === "all" || (lead.area && lead.area.indexOf(areaFilter) !== -1);
      return matchSearch && matchMonth && matchService && matchStatus && matchArea;
    });

    if (!filtered.length) {
      leadsContainer.innerHTML =
        '<div class="empty-state">' +
        '<i class="fa-solid fa-inbox" style="font-size:2.4rem;margin-bottom:10px;color:#94a3b8;"></i>' +
        "<h3>No Merchant Applications Found</h3>" +
        "<p>New applications submitted on the Customer Website will appear here instantly.</p>" +
        "</div>";
      return;
    }

    var expandedSet = window.__expandedLeads || {};
    window.__expandedLeads = expandedSet;

    leadsContainer.innerHTML = filtered
      .map(function (lead) {
        var loc = lead.location || {};
        var mapUrl = buildMapUrl(lead);
        var locDisplay =
          loc.mode === "gps" && loc.lat
            ? "<strong>GPS Confirmed:</strong> " +
              loc.lat +
              ", " +
              loc.lng +
              (loc.landmark ? " (" + loc.landmark + ")" : "")
            : "<strong>Manual Address:</strong> " + (loc.manualAddress || "Not provided");

        var dateStr = lead.createdAt
          ? new Date(lead.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
          : "";

        var isCancelled = lead.status === "cancelled";
        var isNew = lead.status === "pending";
        var isOpen = !!expandedSet[lead.id];
        var currentAgent = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
        var lockedByOtherAgent =
          lead.assignedAgentEmpId && currentAgent && lead.assignedAgentEmpId !== currentAgent.empId;

        var actionsAndControlsHtml = "";
        if (lockedByOtherAgent) {
          actionsAndControlsHtml =
            '<div class="lead-locked-note" onclick="alert(\'Already Agent Assigned! Another agent (' +
            (lead.assignedAgentName || "Agent").replace(/'/g, "") +
            ') accepted this order.\')">' +
            '<i class="fa-solid fa-user-lock"></i> Already Agent Assigned &mdash; Accepted by <strong>' +
            (lead.assignedAgentName || "Another Agent") +
            "</strong> (" +
            lead.assignedAgentEmpId +
            ")" +
            "</div>";
        } else {
          var fieldBtns =
            '<div class="field-actions">' +
            '<a href="tel:+91' +
            lead.phone +
            '" class="action-call"><i class="fa-solid fa-phone"></i> Call</a>' +
            '<a href="' +
            mapUrl +
            '" target="_blank" rel="noopener" class="action-map"><i class="fa-solid fa-diamond-turn-right"></i> Google Maps</a>' +
            "</div>";

          var ctrlBtns = isCancelled
            ? '<div class="lead-locked-note"><i class="fa-solid fa-lock"></i> Order Cancelled — Permanently Locked (Cannot Edit or Complete)</div>'
            : '<div class="agent-controls">' +
              '<button type="button" class="ctrl-btn reply" onclick="openReplyModal(\'' +
              lead.id +
              '\')"><i class="fa-solid fa-reply"></i> Reply / Delay</button>' +
              '<button type="button" class="ctrl-btn done" onclick="markCompleted(\'' +
              lead.id +
              '\')"><i class="fa-solid fa-circle-check"></i> Complete</button>' +
              '<button type="button" class="ctrl-btn cancel" onclick="openCancelModal(\'' +
              lead.id +
              '\')"><i class="fa-solid fa-ban"></i> Cancel</button>' +
              "</div>";

          actionsAndControlsHtml = fieldBtns + ctrlBtns;
        }

        return (
          '<article class="lead-card" ondblclick="toggleLeadExpand(\'' +
          lead.id +
          '\')" title="Double-click to expand or collapse">' +
          '<div class="lead-compact-row">' +
          '<div class="lead-compact-left">' +
          '<span class="lead-compact-id">' +
          lead.id +
          "</span>" +
          '<span class="lead-compact-name">' +
          lead.name +
          "</span>" +
          "</div>" +
          '<div class="lead-compact-right">' +
          (isNew ? '<span class="new-req-pill">New Request</span>' : "") +
          '<span class="status-badge status-' +
          lead.status +
          '">' +
          lead.status +
          "</span>" +
          "</div>" +
          "</div>" +
          '<div class="lead-details-body ' +
          (isOpen ? "" : "hidden") +
          '" id="leadBody-' +
          lead.id +
          '">' +
          '<div class="lead-top">' +
          "<div>" +
          '<div class="lead-id">' +
          dateStr +
          "</div>" +
          '<div class="lead-shop"><i class="fa-solid fa-store"></i> ' +
          lead.shopName +
          " &bull; " +
          lead.area +
          "</div>" +
          "</div>" +
          "</div>" +
          '<div class="lead-product"><strong>' +
          lead.service +
          "</strong> &mdash; " +
          lead.plan +
          "</div>" +
          '<div class="docs-row">' +
          '<span class="doc-pill"><i class="fa-solid fa-check"></i> Aadhaar</span>' +
          '<span class="doc-pill"><i class="fa-solid fa-check"></i> PAN</span>' +
          '<span class="doc-pill"><i class="fa-solid fa-check"></i> Bank A/C</span>' +
          '<span class="doc-pill"><i class="fa-solid fa-check"></i> Physical Shop</span>' +
          "</div>" +
          '<div class="location-block"><i class="fa-solid fa-location-dot" style="color:#0284c7;"></i> ' +
          locDisplay +
          "</div>" +
          (lead.agentReply ? '<div class="msg-note"><strong>Agent Reply:</strong> ' + lead.agentReply + "</div>" : "") +
          (lead.cancelReason
            ? '<div class="msg-note cancelled-note"><strong>Cancelled:</strong> ' + lead.cancelReason + "</div>"
            : "") +
          actionsAndControlsHtml +
          "</div>" +
          "</article>"
        );
      })
      .join("");
  }

  window.toggleLeadExpand = function (id) {
    window.__expandedLeads = window.__expandedLeads || {};
    var body = document.getElementById("leadBody-" + id);
    if (!body) return;
    var willOpen = body.classList.contains("hidden");
    body.classList.toggle("hidden");
    window.__expandedLeads[id] = willOpen;
  };

  // Mobile touch support: single tap on compact row expands/collapses on touchscreens
  leadsContainer.addEventListener("pointerup", function (e) {
    if (e.pointerType !== "touch") return;
    var row = e.target.closest(".lead-compact-row");
    if (!row) return;
    var card = row.closest(".lead-card");
    if (!card) return;
    var body = card.querySelector(".lead-details-body");
    if (!body) return;
    var id = body.id.replace("leadBody-", "");
    window.toggleLeadExpand(id);
  });

  var adminOffersListEl = document.getElementById("adminOffersList");
  if (adminOffersListEl) {
    adminOffersListEl.addEventListener("pointerup", function (e) {
      if (e.pointerType !== "touch") return;
      var row = e.target.closest(".lead-compact-row");
      if (!row) return;
      var card = row.closest(".lead-card");
      if (!card) return;
      var body = card.querySelector(".lead-details-body");
      if (!body) return;
      body.classList.toggle("hidden");
    });
  }

  ["searchInput", "filterMonth", "filterService", "filterStatus", "filterArea"].forEach(function (id) {
    document.getElementById(id).addEventListener("input", renderDashboard);
    document.getElementById(id).addEventListener("change", renderDashboard);
  });

  document.getElementById("refreshBtn").addEventListener("click", function () {
    loadLeads();
    loadTickets();
  });

  // Modals
  var replyModal = document.getElementById("replyModal");
  var cancelModal = document.getElementById("cancelModal");
  var replyText = document.getElementById("replyText");
  var cancelReasonText = document.getElementById("cancelReasonText");

  window.openReplyModal = function (id) {
    activeLeadId = id;
    var lead = allLeads.find(function (l) {
      return l.id === id;
    });
    document.getElementById("replyTargetInfo").textContent = lead.name + " (" + lead.phone + ") — " + lead.shopName;
    replyText.value = lead.agentReply || "";
    replyModal.classList.remove("hidden");
  };

  window.openCancelModal = function (id) {
    activeLeadId = id;
    var lead = allLeads.find(function (l) {
      return l.id === id;
    });
    document.getElementById("cancelTargetInfo").textContent = lead.name + " (" + lead.phone + ") — " + lead.shopName;
    cancelReasonText.value = "";
    cancelModal.classList.remove("hidden");
  };

  window.markCompleted = async function (id) {
    await updateLead(id, { status: "completed" });
  };

  document.querySelectorAll("[data-close]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.getElementById(btn.getAttribute("data-close")).classList.add("hidden");
    });
  });

  document.querySelectorAll(".chip:not(.cancel-chip)").forEach(function (chip) {
    chip.addEventListener("click", function () {
      replyText.value = chip.getAttribute("data-msg");
    });
  });

  document.querySelectorAll(".cancel-chip").forEach(function (chip) {
    chip.addEventListener("click", function () {
      cancelReasonText.value = chip.getAttribute("data-msg");
    });
  });

  document.getElementById("saveReplyBtn").addEventListener("click", async function () {
    var msg = replyText.value.trim();
    if (!msg) return alert("Please enter a reply message.");
    await updateLead(activeLeadId, { status: "replied", agentReply: msg });
    replyModal.classList.add("hidden");
  });

  document.getElementById("confirmCancelBtn").addEventListener("click", async function () {
    var reason = cancelReasonText.value.trim();
    if (!reason) return alert("Please enter a cancellation reason.");
    await updateLead(activeLeadId, { status: "cancelled", cancelReason: reason });
    cancelModal.classList.add("hidden");
  });

  // ---------------- Support Tickets ----------------
  async function loadTickets() {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      var q = fsMod.query(
        fsMod.collection(firestore, CFG.TICKETS_COLLECTION),
        fsMod.orderBy("createdAt", "desc")
      );
      fsMod.onSnapshot(q, function (snap) {
        allTickets = snap.docs.map(function (d) {
          return d.data();
        });
        renderTickets();
      });
    } else {
      allTickets = JSON.parse(localStorage.getItem(CFG.LOCAL_TICKETS_KEY) || "[]");
      renderTickets();
    }
  }

  function renderTickets() {
    var openCount = allTickets.filter(function (t) {
      return t.status !== "resolved";
    }).length;
    openTicketBadge.textContent = openCount;

    if (!allTickets.length) {
      ticketsContainer.innerHTML =
        '<div class="empty-state">' +
        '<i class="fa-solid fa-headset" style="font-size:2.2rem;margin-bottom:8px;color:#94a3b8;"></i>' +
        "<h3>No Support Tickets</h3>" +
        "<p>Customer support requests from the Customer Website will appear here.</p>" +
        "</div>";
      return;
    }

    ticketsContainer.innerHTML = allTickets
      .map(function (t) {
        return (
          '<article class="lead-card">' +
          '<div class="lead-top">' +
          "<div>" +
          '<div class="lead-id">' +
          t.id +
          " &bull; " +
          new Date(t.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) +
          "</div>" +
          '<div class="lead-name">' +
          t.name +
          "</div>" +
          '<div class="lead-shop">' +
          t.phone +
          (t.email ? " &bull; " + t.email : "") +
          "</div>" +
          "</div>" +
          '<span class="status-badge ' +
          (t.status === "resolved" ? "status-completed" : "status-pending") +
          '">' +
          t.status +
          "</span></div>" +
          '<div class="lead-product">' +
          t.message +
          "</div>" +
          (t.agentReply ? '<div class="msg-note"><strong>Your Reply:</strong> ' + t.agentReply + "</div>" : "") +
          '<div class="field-actions">' +
          '<a href="tel:+91' +
          t.phone +
          '" class="action-call"><i class="fa-solid fa-phone"></i> Call</a>' +
          (t.email
            ? '<a href="mailto:' +
              t.email +
              "?subject=Re:%20Paytm%20Support%20" +
              t.id +
              '" class="action-map"><i class="fa-solid fa-envelope"></i> Mail</a>'
            : '<button type="button" class="action-map" style="border:none;cursor:pointer;" onclick="replyTicket(\'' +
              t.id +
              '\')"><i class="fa-solid fa-reply"></i> Reply</button>') +
          "</div>" +
          '<div class="agent-controls">' +
          '<button type="button" class="ctrl-btn reply" onclick="replyTicket(\'' +
          t.id +
          '\')"><i class="fa-solid fa-reply"></i> Send Reply</button>' +
          '<button type="button" class="ctrl-btn done" onclick="resolveTicket(\'' +
          t.id +
          '\')"><i class="fa-solid fa-check"></i> Mark Resolved</button>' +
          "</div>" +
          "</article>"
        );
      })
      .join("");
  }

  window.replyTicket = async function (id) {
    var ticket = allTickets.find(function (t) {
      return t.id === id;
    });
    var reply = prompt("Reply to " + ticket.name + " (" + ticket.phone + "):", ticket.agentReply || "");
    if (!reply || !reply.trim()) return;
    await updateTicket(id, { agentReply: reply.trim(), status: "resolved" });
  };

  window.resolveTicket = async function (id) {
    await updateTicket(id, { status: "resolved" });
  };

  async function updateTicket(id, updates) {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      await fsMod.updateDoc(fsMod.doc(firestore, CFG.TICKETS_COLLECTION, id), updates);
    }
    var existing = JSON.parse(localStorage.getItem(CFG.LOCAL_TICKETS_KEY) || "[]");
    var idx = existing.findIndex(function (t) {
      return t.id === id;
    });
    if (idx !== -1) {
      existing[idx] = Object.assign({}, existing[idx], updates);
      localStorage.setItem(CFG.LOCAL_TICKETS_KEY, JSON.stringify(existing));
      if (!firestore) {
        allTickets = existing;
        renderTickets();
      }
    }
  }

  // ---------------- Special Offer Ad Manager (Owner Locked: 637135) ----------------
  var offerPwdGate = document.getElementById("offerPwdGate");
  var offerAdminForm = document.getElementById("offerAdminForm");
  var offerMasterPwd = document.getElementById("offerMasterPwd");
  var offerPwdErr = document.getElementById("offerPwdErr");

  document.getElementById("unlockOfferBtn").addEventListener("click", function () {
    if (offerMasterPwd.value.trim() !== CFG.ADMIN_DETAILS_PASSWORD) {
      offerPwdErr.textContent = "Incorrect Owner Code.";
      offerPwdErr.classList.remove("hidden");
      return;
    }
    offerPwdErr.classList.add("hidden");
    offerPwdGate.classList.add("hidden");
    offerAdminForm.classList.remove("hidden");
  });

  var adminOfferFile = document.getElementById("adminOfferFile");
  var offerFileError = document.getElementById("offerFileError");
  var adminOfferUrl = document.getElementById("adminOfferUrl");
  var adminOfferPreviewWrap = document.getElementById("adminOfferPreviewWrap");
  var adminOfferPreview = document.getElementById("adminOfferPreview");
  var offerSaveMsg = document.getElementById("offerSaveMsg");
  var uploadedOfferDataUrl = "";

  adminOfferFile.addEventListener("change", function (e) {
    var file = e.target.files[0];
    offerFileError.classList.add("hidden");
    if (!file) return;

    var allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (allowedTypes.indexOf(file.type) === -1) {
      offerFileError.textContent = "Format not matched! Allowed formats: JPG, PNG, or WEBP only.";
      offerFileError.classList.remove("hidden");
      adminOfferFile.value = "";
      return;
    }

    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        if (img.width < img.height) {
          offerFileError.textContent =
            "Format not matched! Upload a Landscape banner photo (Width must be greater than Height, e.g. 1200×600).";
          offerFileError.classList.remove("hidden");
          adminOfferFile.value = "";
          return;
        }
        var canvas = document.createElement("canvas");
        var maxW = 900;
        var scale = Math.min(1, maxW / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        uploadedOfferDataUrl = canvas.toDataURL("image/jpeg", 0.78);
        adminOfferPreview.src = uploadedOfferDataUrl;
        adminOfferPreviewWrap.classList.remove("hidden");
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  adminOfferUrl.addEventListener("input", function () {
    var url = adminOfferUrl.value.trim();
    if (url) {
      adminOfferPreview.src = url;
      adminOfferPreviewWrap.classList.remove("hidden");
    }
  });

  var adminOffers = [];

  async function saveOffersList(offersArr) {
    adminOffers = offersArr;
    var payload = { offers: offersArr, updatedAt: new Date().toISOString() };
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      await fsMod.setDoc(fsMod.doc(firestore, CFG.OFFER_COLLECTION, "active_offer"), payload);
    }
    localStorage.setItem(CFG.LOCAL_OFFER_KEY, JSON.stringify(payload));
    renderAdminOffersList();
  }

  async function loadAdminOffers() {
    var data = null;
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      var snap = await fsMod.getDoc(fsMod.doc(firestore, CFG.OFFER_COLLECTION, "active_offer"));
      if (snap.exists()) data = snap.data();
    } else {
      data = JSON.parse(localStorage.getItem(CFG.LOCAL_OFFER_KEY) || "null");
    }
    if (data && Array.isArray(data.offers)) {
      adminOffers = data.offers;
    } else if (data && data.title) {
      adminOffers = [Object.assign({ id: "OFFER-1" }, data)];
    } else {
      adminOffers = [];
    }
    renderAdminOffersList();
  }

  function renderAdminOffersList() {
    var listEl = document.getElementById("adminOffersList");
    if (!listEl) return;
    if (!adminOffers.length) {
      listEl.innerHTML = "<p style='color:#64748b;font-size:0.84rem;'>No offers added yet. Add your first offer above.</p>";
      return;
    }
    listEl.innerHTML = adminOffers
      .map(function (off) {
        return (
          '<article class="lead-card" ondblclick="toggleOfferRow(\'' +
          off.id +
          '\')" title="Double-click to view &amp; delete">' +
          '<div class="lead-compact-row">' +
          '<div class="lead-compact-left">' +
          '<span class="lead-compact-id">' +
          off.id +
          "</span>" +
          '<span class="lead-compact-name">' +
          off.title +
          "</span>" +
          "</div>" +
          '<div class="lead-compact-right">' +
          '<span class="status-badge ' +
          (off.active ? "status-completed" : "status-cancelled") +
          '">' +
          (off.active ? "LIVE" : "HIDDEN") +
          "</span>" +
          "</div>" +
          "</div>" +
          '<div class="lead-details-body hidden" id="offerRowBody-' +
          off.id +
          '">' +
          (off.imageUrl
            ? '<div class="offer-preview-wrap"><img src="' + off.imageUrl + '" alt="' + off.title + '" /></div>'
            : "") +
          '<div class="lead-product"><strong>' +
          off.title +
          "</strong><br>" +
          (off.description || "") +
          "</div>" +
          '<div class="agent-controls">' +
          '<button type="button" class="ctrl-btn reply" onclick="toggleOfferLive(\'' +
          off.id +
          '\')"><i class="fa-solid fa-eye"></i> ' +
          (off.active ? "Hide Offer" : "Make Live") +
          "</button>" +
          '<button type="button" class="ctrl-btn cancel" onclick="deleteOfferItem(\'' +
          off.id +
          '\')"><i class="fa-solid fa-trash"></i> Delete Offer</button>' +
          "</div>" +
          "</div>" +
          "</article>"
        );
      })
      .join("");
  }

  window.toggleOfferRow = function (id) {
    var body = document.getElementById("offerRowBody-" + id);
    if (body) body.classList.toggle("hidden");
  };

  window.toggleOfferLive = async function (id) {
    var updated = adminOffers.map(function (o) {
      if (o.id === id) return Object.assign({}, o, { active: !o.active });
      return o;
    });
    await saveOffersList(updated);
  };

  window.deleteOfferItem = async function (id) {
    if (!confirm("Delete this offer permanently?")) return;
    var updated = adminOffers.filter(function (o) {
      return o.id !== id;
    });
    await saveOffersList(updated);
  };

  document.getElementById("offerAdminForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var newOffer = {
      id: "OFR-" + Math.floor(1000 + Math.random() * 9000),
      title: document.getElementById("adminOfferTitle").value.trim(),
      description: document.getElementById("adminOfferDesc").value.trim(),
      imageUrl: adminOfferUrl.value.trim() || uploadedOfferDataUrl || "",
      active: document.getElementById("adminOfferActive").checked,
      createdAt: new Date().toISOString()
    };
    var updated = [newOffer].concat(adminOffers);
    await saveOffersList(updated);
    document.getElementById("offerAdminForm").reset();
    document.getElementById("adminOfferActive").checked = true;
    uploadedOfferDataUrl = "";
    adminOfferPreviewWrap.classList.add("hidden");
    offerSaveMsg.textContent = "New Offer added! It is now live on the Customer Website.";
    offerSaveMsg.classList.remove("hidden");
  });

  loadAdminOffers();

  window.addEventListener("storage", function (e) {
    if (!CFG.isFirebaseConfigured()) {
      if (e.key === CFG.LOCAL_STORAGE_KEY) {
        allLeads = JSON.parse(e.newValue || "[]");
        renderDashboard();
      }
      if (e.key === CFG.LOCAL_TICKETS_KEY) {
        allTickets = JSON.parse(e.newValue || "[]");
        renderTickets();
      }
    }
  });

  // ---------------- Agent Login, Registration & Password-Protected Details ----------------
  var agentAuthGate = document.getElementById("agentAuthGate");
  var agentAppShell = document.getElementById("agentAppShell");
  var authTabLogin = document.getElementById("authTabLogin");
  var authTabRegister = document.getElementById("authTabRegister");
  var agentLoginForm = document.getElementById("agentLoginForm");
  var agentRegisterForm = document.getElementById("agentRegisterForm");

  authTabLogin.addEventListener("click", function () {
    authTabLogin.classList.add("active");
    authTabRegister.classList.remove("active");
    agentLoginForm.classList.remove("hidden");
    agentRegisterForm.classList.add("hidden");
  });

  authTabRegister.addEventListener("click", function () {
    authTabRegister.classList.add("active");
    authTabLogin.classList.remove("active");
    agentRegisterForm.classList.remove("hidden");
    agentLoginForm.classList.add("hidden");
  });

  async function loadAgents() {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      var snap = await fsMod.getDocs(fsMod.collection(firestore, CFG.AGENTS_COLLECTION));
      allAgents = snap.docs.map(function (d) {
        return d.data();
      });
    } else {
      allAgents = JSON.parse(localStorage.getItem(CFG.LOCAL_AGENTS_KEY) || "[]");
    }
    return allAgents;
  }

  async function saveAgent(agent) {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      await fsMod.setDoc(fsMod.doc(firestore, CFG.AGENTS_COLLECTION, agent.empId), agent);
    }
    var existing = JSON.parse(localStorage.getItem(CFG.LOCAL_AGENTS_KEY) || "[]");
    var idx = existing.findIndex(function (a) {
      return a.empId === agent.empId;
    });
    if (idx !== -1) existing[idx] = agent;
    else existing.push(agent);
    localStorage.setItem(CFG.LOCAL_AGENTS_KEY, JSON.stringify(existing));
    allAgents = existing;
  }

  function compressPassportPhoto(file) {
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement("canvas");
          var maxW = 320;
          var scale = Math.min(1, maxW / img.width);
          canvas.width = img.width * scale;
          canvas.height = img.height * scale;
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function hashPasscode(text) {
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      var enc = new TextEncoder().encode("paytm_bls_salt_" + text);
      var buf = await window.crypto.subtle.digest("SHA-256", enc);
      return Array.from(new Uint8Array(buf))
        .map(function (b) {
          return b.toString(16).padStart(2, "0");
        })
        .join("");
    }
    // Simple deterministic fallback for non-HTTPS file:// contexts without subtle
    var hash = 0;
    for (var i = 0; i < text.length; i++) {
      hash = (hash << 5) - hash + text.charCodeAt(i);
      hash |= 0;
    }
    return "h_" + Math.abs(hash).toString(16);
  }

  function enterAgentWorkspace(agent) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(agent));
    agentAuthGate.classList.add("hidden");
    document.getElementById("deviceBannedGate").classList.add("hidden");
    agentAppShell.classList.remove("hidden");

    // Populate Top-Left Logged-in Agent Profile Chip
    var badge = document.getElementById("loggedInAgentBadge");
    var avatarImg = document.getElementById("myHeaderAvatar");
    var initialsEl = document.getElementById("myHeaderInitials");
    document.getElementById("myHeaderName").textContent = agent.name || "Agent";
    document.getElementById("myHeaderEmpId").textContent = agent.empId || "";
    if (agent.photo) {
      avatarImg.src = agent.photo;
      avatarImg.classList.remove("hidden");
      initialsEl.classList.add("hidden");
    } else {
      initialsEl.textContent = (agent.name || "A").slice(0, 2).toUpperCase();
      initialsEl.classList.remove("hidden");
      avatarImg.classList.add("hidden");
    }
    badge.classList.remove("hidden");

    // Check if there is an unban message from Owner
    var banRec = allBans.find(function (b) {
      return b.deviceId === CURRENT_DEVICE_ID && b.status === "unbanned" && b.unbanMessage;
    });
    var noticeEl = document.getElementById("ownerUnbanNotice");
    if (banRec && banRec.unbanMessage) {
      document.getElementById("ownerUnbanText").textContent = banRec.unbanMessage;
      noticeEl.classList.remove("hidden");
    }

    loadLeads();
    loadTickets();
  }

  document.getElementById("loggedInAgentBadge").addEventListener("click", function () {
    var ag = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (!ag) return;
    document.getElementById("myProfileBody").innerHTML =
      (ag.photo ? '<img src="' + ag.photo + '" alt="' + ag.name + '" />' : "") +
      '<div class="agent-profile-meta">' +
      "<div><strong>Name:</strong> " + ag.name + "</div>" +
      "<div><strong>Paytm Employee ID:</strong> " + ag.empId + "</div>" +
      "<div><strong>Mobile:</strong> " + ag.phone + "</div>" +
      "<div><strong>Address:</strong> " + ag.address + "</div>" +
      "<div><strong>Device ID:</strong> " + (ag.deviceId || "-") + "</div>" +
      "<div><strong>Last Login:</strong> " +
      new Date(ag.lastLogin).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) +
      "</div>" +
      "</div>";
    document.getElementById("myProfileModal").classList.remove("hidden");
  });

  document.getElementById("dismissUnbanMsg").addEventListener("click", async function () {
    document.getElementById("ownerUnbanNotice").classList.add("hidden");
    var banRec = allBans.find(function (b) {
      return b.deviceId === CURRENT_DEVICE_ID && b.status === "unbanned";
    });
    if (banRec) {
      banRec.unbanMessage = "";
      await saveBanRecord(banRec);
    }
  });

  // ---------------- Device Ban & ₹500 QR Unban Logic ----------------
  async function loadBans() {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      var snap = await fsMod.getDocs(fsMod.collection(firestore, CFG.BANS_COLLECTION));
      allBans = snap.docs.map(function (d) {
        return d.data();
      });
    } else {
      allBans = JSON.parse(localStorage.getItem(CFG.LOCAL_BANS_KEY) || "[]");
    }
    return allBans;
  }

  async function saveBanRecord(rec) {
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      await fsMod.setDoc(fsMod.doc(firestore, CFG.BANS_COLLECTION, rec.deviceId), rec);
    }
    var existing = JSON.parse(localStorage.getItem(CFG.LOCAL_BANS_KEY) || "[]");
    var idx = existing.findIndex(function (b) {
      return b.deviceId === rec.deviceId;
    });
    if (idx !== -1) existing[idx] = rec;
    else existing.unshift(rec);
    localStorage.setItem(CFG.LOCAL_BANS_KEY, JSON.stringify(existing));
    allBans = existing;
  }

  function showBannedScreen(banRec) {
    localStorage.removeItem(SESSION_KEY);
    agentAppShell.classList.add("hidden");
    agentAuthGate.classList.add("hidden");
    var gate = document.getElementById("deviceBannedGate");
    var qrFlow = document.getElementById("unbanQrFlow");
    var pendingBox = document.getElementById("unbanPendingBox");
    var permBox = document.getElementById("permBanBox");

    qrFlow.classList.add("hidden");
    pendingBox.classList.add("hidden");
    permBox.classList.add("hidden");

    if (banRec.status === "permanent_ban" || (banRec.unbanChancesUsed && banRec.status === "banned")) {
      permBox.classList.remove("hidden");
    } else if (banRec.status === "unban_pending") {
      document.getElementById("pendingUtrText").textContent = banRec.utr || "";
      pendingBox.classList.remove("hidden");
    } else {
      // Generate ₹500 QR silently using hidden UPI ID (never displayed as text)
      var upiUri =
        "upi://pay?pa=" +
        encodeURIComponent(CFG.UNBAN_UPI_ID) +
        "&pn=" +
        encodeURIComponent("Paytm Agent Security") +
        "&am=500&cu=INR&tn=" +
        encodeURIComponent("Unban " + banRec.deviceId);
      document.getElementById("unbanQrImg").src =
        "https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(upiUri);
      qrFlow.classList.remove("hidden");
    }
    gate.classList.remove("hidden");
  }

  document.getElementById("unbanUtrForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var utr = document.getElementById("unbanUtrInput").value.trim();
    if (utr.length < 6) {
      alert("Please enter a valid UTR / Transaction Reference Number.");
      return;
    }
    await loadBans();
    var banRec = allBans.find(function (b) {
      return b.deviceId === CURRENT_DEVICE_ID;
    });
    if (!banRec || banRec.status === "permanent_ban" || banRec.unbanChancesUsed) {
      return showBannedScreen(banRec || { status: "permanent_ban" });
    }
    banRec.status = "unban_pending";
    banRec.utr = utr;
    banRec.unbanRequestedAt = new Date().toISOString();
    await saveBanRecord(banRec);
    showBannedScreen(banRec);
  });

  async function checkDeviceBan() {
    await loadBans();
    var banRec = allBans.find(function (b) {
      return b.deviceId === CURRENT_DEVICE_ID && b.status !== "unbanned";
    });
    if (banRec) {
      showBannedScreen(banRec);
      return true;
    }
    return false;
  }

  agentRegisterForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (await checkDeviceBan()) return;
    var regErr = document.getElementById("regError");
    var firstName = document.getElementById("regFirstName").value.trim();
    var lastName = document.getElementById("regLastName").value.trim();
    var empId = document.getElementById("regEmpId").value.trim().toUpperCase();
    var phone = document.getElementById("regPhone").value.trim();
    if (!firstName || !lastName) {
      regErr.textContent = "Please enter both First Name and Last Name.";
      regErr.classList.remove("hidden");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      regErr.textContent = "Enter a valid 10-digit mobile number.";
      regErr.classList.remove("hidden");
      return;
    }

    await loadAgents();
    var duplicatePhone = allAgents.find(function (a) {
      return a.phone === phone;
    });
    if (duplicatePhone) {
      regErr.textContent = "This mobile number is already registered. Only one ID is allowed per mobile number.";
      regErr.classList.remove("hidden");
      return;
    }

    var duplicateEmp = allAgents.find(function (a) {
      return a.empId && a.empId.toUpperCase() === empId;
    });
    if (duplicateEmp) {
      regErr.textContent = "This Paytm Employee ID is already registered. Please login instead.";
      regErr.classList.remove("hidden");
      return;
    }

    var photoFile = document.getElementById("regPhoto").files[0];
    var photoData = photoFile ? await compressPassportPhoto(photoFile) : "";

    var rawPass = document.getElementById("regPasscode").value.trim();

    var agent = {
      firstName: firstName,
      lastName: lastName,
      name: firstName + " " + lastName,
      empId: empId,
      phone: phone,
      address: document.getElementById("regAddress").value.trim(),
      photo: photoData,
      passcode: rawPass,
      deviceId: CURRENT_DEVICE_ID,
      lastLogin: new Date().toISOString()
    };

    await saveAgent(agent);
    regErr.classList.add("hidden");
    enterAgentWorkspace(agent);
  });

  agentLoginForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (await checkDeviceBan()) return;
    var loginErr = document.getElementById("loginError");
    var empId = document.getElementById("loginEmpId").value.trim().toUpperCase();
    var pass = document.getElementById("loginPasscode").value.trim();
    var hashedPass = await hashPasscode(pass);

    await loadAgents();
    var found = allAgents.find(function (a) {
      var empMatch = a.empId && a.empId.toUpperCase() === empId;
      var passMatch = a.passcode ? a.passcode === pass : a.passcodeHash === hashedPass;
      return empMatch && passMatch;
    });

    if (!found) {
      loginErr.textContent = "Invalid Employee ID or Passcode. If new, click 'New Agent Setup'.";
      loginErr.classList.remove("hidden");
      return;
    }

    found.deviceId = CURRENT_DEVICE_ID;
    found.lastLogin = new Date().toISOString();
    await saveAgent(found);
    loginErr.classList.add("hidden");
    enterAgentWorkspace(found);
  });

  document.getElementById("logoutBtn").addEventListener("click", function () {
    localStorage.removeItem(SESSION_KEY);
    agentAppShell.classList.add("hidden");
    agentAuthGate.classList.remove("hidden");
  });

  // Password-Protected Agent Details Modal
  var agentDetailsModal = document.getElementById("agentDetailsModal");
  var agentPwdStep = document.getElementById("agentPwdStep");
  var agentListStep = document.getElementById("agentListStep");
  var masterPwdInput = document.getElementById("masterPwdInput");
  var masterPwdErr = document.getElementById("masterPwdErr");
  var agentsDirectoryList = document.getElementById("agentsDirectoryList");
  var agentFullProfile = document.getElementById("agentFullProfile");

  document.getElementById("agentDetailsBtn").addEventListener("click", function () {
    masterPwdInput.value = "";
    masterPwdErr.classList.add("hidden");
    agentPwdStep.classList.remove("hidden");
    agentListStep.classList.add("hidden");
    agentFullProfile.classList.add("hidden");
    agentDetailsModal.classList.remove("hidden");
  });

  document.getElementById("unlockAgentsBtn").addEventListener("click", async function () {
    if (masterPwdInput.value.trim() !== CFG.ADMIN_DETAILS_PASSWORD) {
      masterPwdErr.textContent = "Incorrect Owner Code.";
      masterPwdErr.classList.remove("hidden");
      return;
    }
    await loadAgents();
    await loadBans();
    agentPwdStep.classList.add("hidden");
    agentListStep.classList.remove("hidden");
    renderAgentsDirectory();
    renderBannedDevices();
  });

  function renderAgentsDirectory() {
    if (!allAgents.length) {
      agentsDirectoryList.innerHTML = "<p style='color:#64748b;font-size:0.85rem;'>No agents registered yet.</p>";
    } else {
      agentsDirectoryList.innerHTML = allAgents
        .map(function (ag, idx) {
          return (
            '<div class="agent-dir-item" onclick="showAgentProfile(' +
            idx +
            ')">' +
            "<span>" +
            ag.name +
            "</span>" +
            '<span style="color:#0284c7;font-size:0.78rem;">' +
            ag.empId +
            " &rsaquo;</span>" +
            "</div>"
          );
        })
        .join("");
    }
  }

  function renderBannedDevices() {
    var listEl = document.getElementById("bannedDevicesList");
    var activeBans = allBans.filter(function (b) {
      return b.status !== "unbanned";
    });
    if (!activeBans.length) {
      listEl.innerHTML = "<p style='color:#64748b;font-size:0.82rem;'>No banned devices or pending ₹500 unban tickets.</p>";
      return;
    }
    listEl.innerHTML = activeBans
      .map(function (b) {
        var statusLabel =
          b.status === "permanent_ban"
            ? "PERMANENT BAN (Fake Payment)"
            : b.status === "unban_pending"
            ? "₹500 PAYMENT SUBMITTED — VERIFY"
            : "BANNED (Waiting ₹500 Deposit)";
        var actionsHtml =
          b.status === "permanent_ban"
            ? ""
            : '<div class="ban-ticket-actions">' +
              '<button type="button" class="btn-xs btn-unban-ok" onclick="verifyAndUnban(\'' +
              b.deviceId +
              '\')"><i class="fa-solid fa-check"></i> Verify Payment &amp; Unban</button>' +
              '<button type="button" class="btn-xs btn-perm-ban" onclick="markPermanentBan(\'' +
              b.deviceId +
              '\')"><i class="fa-solid fa-skull"></i> Fake Payment &rarr; Permanent Ban</button>' +
              "</div>";
        return (
          '<div class="ban-ticket-card">' +
          "<div><strong>" +
          (b.agentName || "Agent") +
          " (" +
          (b.empId || "-") +
          ")</strong> &bull; <span>" +
          statusLabel +
          "</span></div>" +
          '<div style="color:#64748b;font-size:0.76rem;">Device: ' +
          b.deviceId +
          (b.utr ? " &bull; <strong>UTR: " + b.utr + "</strong>" : "") +
          "</div>" +
          actionsHtml +
          "</div>"
        );
      })
      .join("");
  }

  window.showAgentProfile = function (idx) {
    var ag = allAgents[idx];
    if (!ag) return;
    agentFullProfile.innerHTML =
      (ag.photo ? '<img src="' + ag.photo + '" alt="' + ag.name + '" />' : "") +
      '<div class="agent-profile-meta" style="flex:1;">' +
      "<div><strong>Name:</strong> " +
      ag.name +
      "</div>" +
      "<div><strong>Paytm Employee ID:</strong> " +
      ag.empId +
      "</div>" +
      "<div><strong>Mobile:</strong> " +
      ag.phone +
      "</div>" +
      "<div><strong>Address:</strong> " +
      ag.address +
      "</div>" +
      "<div><strong>Device ID:</strong> " +
      (ag.deviceId || "Not recorded") +
      "</div>" +
      "<div><strong>Last Login:</strong> " +
      new Date(ag.lastLogin).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) +
      "</div>" +
      '<div class="ban-ticket-actions">' +
      '<button type="button" class="btn-xs btn-perm-ban" onclick="banAgentAndDevice(\'' +
      ag.empId +
      '\')"><i class="fa-solid fa-ban"></i> Ban Agent &amp; Device</button>' +
      '<button type="button" class="btn-xs" style="background:#334155;color:#fff;" onclick="deleteAgentProfile(\'' +
      ag.empId +
      '\')"><i class="fa-solid fa-trash"></i> Delete Profile</button>' +
      "</div>" +
      "</div>";
    agentFullProfile.classList.remove("hidden");
  };

  window.banAgentAndDevice = async function (empId) {
    var ag = allAgents.find(function (a) {
      return a.empId === empId;
    });
    if (!ag) return;
    var devId = ag.deviceId || "DEV-UNKNOWN-" + empId;
    var existingBan = allBans.find(function (b) {
      return b.deviceId === devId;
    });
    if (existingBan && existingBan.unbanChancesUsed) {
      existingBan.status = "permanent_ban";
      await saveBanRecord(existingBan);
    } else {
      await saveBanRecord({
        deviceId: devId,
        empId: ag.empId,
        agentName: ag.name,
        status: "banned",
        unbanChancesUsed: existingBan ? !!existingBan.unbanChancesUsed : false,
        utr: "",
        unbanMessage: "",
        bannedAt: new Date().toISOString()
      });
    }
    renderBannedDevices();
    if (devId === CURRENT_DEVICE_ID) {
      agentDetailsModal.classList.add("hidden");
      await checkDeviceBan();
    }
  };

  window.deleteAgentProfile = async function (empId) {
    if (!confirm("Delete agent profile " + empId + " permanently?")) return;
    var firestore = await initDB();
    if (firestore) {
      var fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
      await fsMod.deleteDoc(fsMod.doc(firestore, CFG.AGENTS_COLLECTION, empId));
    }
    allAgents = allAgents.filter(function (a) {
      return a.empId !== empId;
    });
    localStorage.setItem(CFG.LOCAL_AGENTS_KEY, JSON.stringify(allAgents));
    agentFullProfile.classList.add("hidden");
    renderAgentsDirectory();
  };

  window.verifyAndUnban = async function (deviceId) {
    var banRec = allBans.find(function (b) {
      return b.deviceId === deviceId;
    });
    if (!banRec) return;
    var msg = prompt(
      "Enter unban message to show " + (banRec.agentName || "agent") + " on login (One-time final unban):",
      "Your ₹500 deposit is verified. Final warning: follow all rules."
    );
    if (msg === null) return;
    banRec.status = "unbanned";
    banRec.unbanChancesUsed = true;
    banRec.unbanMessage = msg.trim() || "Your account has been unbanned by the Owner.";
    banRec.unbannedAt = new Date().toISOString();
    await saveBanRecord(banRec);
    renderBannedDevices();
  };

  window.markPermanentBan = async function (deviceId) {
    var banRec = allBans.find(function (b) {
      return b.deviceId === deviceId;
    });
    if (!banRec) return;
    banRec.status = "permanent_ban";
    banRec.unbanChancesUsed = true;
    await saveBanRecord(banRec);
    renderBannedDevices();
  };

  // ---------------- Tally Paper Monthly Reports ----------------
  function getShortItem(service) {
    if (service === "EDC Machine") return "EDC";
    if (service === "Free QR") return "Barcode";
    return "Soundbox";
  }

  function extractPrice(plan) {
    if (!plan) return "₹0";
    var match = plan.match(/₹[\d,]+(?:\/month|\/mo)?/i);
    return match ? match[0] : plan;
  }

  function extractNumericPrice(priceStr) {
    var digits = (priceStr || "").replace(/[^0-9]/g, "");
    return digits ? parseInt(digits, 10) : 0;
  }

  function mapTallyStatus(status) {
    if (status === "completed") return { label: "Success", cls: "ts-success" };
    if (status === "cancelled") return { label: "Cancelled", cls: "ts-cancelled" };
    if (status === "replied") return { label: "Active", cls: "ts-active" };
    return { label: "Pending", cls: "ts-pending" };
  }

  function getFormatAddress(lead) {
    var loc = lead.location || {};
    if (loc.mode === "gps" && loc.lat) {
      return (loc.landmark ? loc.landmark + ", " : "") + lead.area + " (GPS: " + loc.lat + "," + loc.lng + ")";
    }
    return [loc.manualAddress, lead.area].filter(Boolean).join(", ");
  }

  function populateReportMonths() {
    var fromEl = document.getElementById("repFromMonth");
    var toEl = document.getElementById("repToMonth");
    if (!fromEl || !toEl) return;

    var currentMonth = getMonthKey(new Date().toISOString());
    var monthsSet = {};
    monthsSet[currentMonth] = true;
    allLeads.forEach(function (l) {
      if (l.createdAt) monthsSet[getMonthKey(l.createdAt)] = true;
    });
    var months = Object.keys(monthsSet).sort();

    var prevFrom = fromEl.value || currentMonth;
    var prevTo = toEl.value || currentMonth;
    var opts = months
      .map(function (m) {
        return '<option value="' + m + '">' + formatMonthLabel(m) + "</option>";
      })
      .join("");

    fromEl.innerHTML = opts;
    toEl.innerHTML = opts;
    fromEl.value = months.indexOf(prevFrom) !== -1 ? prevFrom : currentMonth;
    toEl.value = months.indexOf(prevTo) !== -1 ? prevTo : currentMonth;
  }

  function getFilteredTallyLeads() {
    var fromM = document.getElementById("repFromMonth").value;
    var toM = document.getElementById("repToMonth").value;
    var statusF = document.getElementById("repStatusFilter").value;
    var minM = fromM <= toM ? fromM : toM;
    var maxM = fromM <= toM ? toM : fromM;

    return allLeads.filter(function (l) {
      var m = getMonthKey(l.createdAt);
      var inRange = m >= minM && m <= maxM;
      var matchStatus = statusF === "all" || l.status === statusF;
      return inRange && matchStatus;
    });
  }

  function renderTallyReport() {
    populateReportMonths();
    var fromM = document.getElementById("repFromMonth").value;
    var toM = document.getElementById("repToMonth").value;
    var rows = getFilteredTallyLeads();

    var activeSession = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    document.getElementById("tallyAgentMeta").textContent = activeSession
      ? "Agent: " + activeSession.name + " (" + activeSession.empId + ")"
      : "Balasore Field Agent";
    document.getElementById("tallyPeriodLabel").textContent =
      fromM === toM ? formatMonthLabel(fromM) : formatMonthLabel(fromM) + " — " + formatMonthLabel(toM);
    document.getElementById("tallyGeneratedDate").textContent =
      "Generated: " + new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

    var tbody = document.getElementById("tallyTableBody");
    if (!rows.length) {
      tbody.innerHTML =
        '<tr><td colspan="9" style="text-align:center;color:#64748b;padding:20px;">No records found for selected month(s).</td></tr>';
      document.getElementById("tallySummaryBar").innerHTML = "<span>Total Records: 0</span>";
      return;
    }

    var totalAmount = 0;
    var successCnt = 0;
    var pendingCnt = 0;
    var activeCnt = 0;
    var cancelCnt = 0;

    tbody.innerHTML = rows
      .map(function (l, idx) {
        var shortItem = getShortItem(l.service);
        var price = extractPrice(l.plan);
        var st = mapTallyStatus(l.status);
        var dateStr = l.createdAt
          ? new Date(l.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
          : "-";

        if (l.status === "completed") {
          successCnt++;
          totalAmount += extractNumericPrice(price);
        } else if (l.status === "cancelled") {
          cancelCnt++;
        } else if (l.status === "replied") {
          activeCnt++;
        } else {
          pendingCnt++;
        }

        return (
          "<tr>" +
          "<td>" +
          (idx + 1) +
          "</td>" +
          "<td>" +
          dateStr +
          "</td>" +
          "<td>" +
          l.id +
          "</td>" +
          "<td>" +
          l.name +
          "</td>" +
          "<td>" +
          l.phone +
          "</td>" +
          "<td>" +
          getFormatAddress(l) +
          "</td>" +
          "<td><strong>" +
          shortItem +
          "</strong></td>" +
          "<td><strong>" +
          price +
          "</strong></td>" +
          '<td><span class="tally-status ' +
          st.cls +
          '">' +
          st.label +
          "</span></td>" +
          "</tr>"
        );
      })
      .join("");

    document.getElementById("tallySummaryBar").innerHTML =
      "<span>Total Orders: " +
      rows.length +
      "</span>" +
      '<span style="color:#16a34a;">Success: ' +
      successCnt +
      "</span>" +
      '<span style="color:#0284c7;">Active: ' +
      activeCnt +
      "</span>" +
      '<span style="color:#d97706;">Pending: ' +
      pendingCnt +
      "</span>" +
      '<span style="color:#dc2626;">Cancelled: ' +
      cancelCnt +
      "</span>" +
      "<span>Success Value: ₹" +
      totalAmount.toLocaleString("en-IN") +
      "</span>";
  }

  ["repFromMonth", "repToMonth", "repStatusFilter"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", renderTallyReport);
  });

  document.getElementById("downloadCsvBtn").addEventListener("click", function () {
    var rows = getFilteredTallyLeads();
    if (!rows.length) {
      alert("No records to download for the selected month(s).");
      return;
    }
    var fromM = document.getElementById("repFromMonth").value;
    var toM = document.getElementById("repToMonth").value;
    var headers = ["#", "Date", "Order ID", "Customer Name", "Mobile", "Address", "Item", "Price", "Status"];
    var csvLines = [headers.join(",")];

    rows.forEach(function (l, idx) {
      var dateStr = l.createdAt
        ? new Date(l.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : "-";
      var cols = [
        idx + 1,
        dateStr,
        l.id,
        l.name,
        l.phone,
        getFormatAddress(l),
        getShortItem(l.service),
        extractPrice(l.plan),
        mapTallyStatus(l.status).label
      ].map(function (val) {
        return '"' + String(val || "").replace(/"/g, '""') + '"';
      });
      csvLines.push(cols.join(","));
    });

    var blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "paytm-tally-report-" + fromM + "-to-" + toM + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  document.getElementById("printTallyBtn").addEventListener("click", function () {
    window.print();
  });

  // Boot check: Device banned? Logged in? Or show Auth Gate
  (async function boot() {
    var isBanned = await checkDeviceBan();
    if (isBanned) return;
    var activeSession = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (activeSession && activeSession.empId) {
      enterAgentWorkspace(activeSession);
    } else {
      agentAuthGate.classList.remove("hidden");
    }
  })();
})();
