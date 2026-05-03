(function () {
  const leadStorageKey = "huytestLeads";
  const cmsStorageKey = "huytestCmsItems";

  const menuButton = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".main-nav");

  if (menuButton && nav) {
    menuButton.addEventListener("click", function () {
      const isOpen = nav.classList.toggle("is-open");
      menuButton.setAttribute("aria-expanded", String(isOpen));
    });
  }

  bindLeadForm("#contactForm", "#formStatus", "Cảm ơn bạn. Huy Test Home đã ghi nhận yêu cầu tư vấn.");
  bindLeadForm("#quickConsult", "#quickStatus", "Đã nhận thông tin. Tư vấn viên sẽ liên hệ lại sớm.");
  initCategorySearch();
  initCmsDemo();
  initAdminLogin();
  initAdminPage();
  initLeadAdmin();
  initAdminUsers();

  function bindLeadForm(formSelector, statusSelector, message) {
    const form = document.querySelector(formSelector);
    const status = document.querySelector(statusSelector);
    if (!form || !status) return;

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      status.textContent = "Đang gửi thông tin...";

      try {
        await saveLead(form, formSelector);
        status.textContent = message;
        if (window.gtag) {
          window.gtag("event", "generate_lead", {
            event_category: "consultation",
            event_label: formSelector.replace("#", "")
          });
        }
        form.reset();
      } catch (error) {
        status.textContent = error.message || "Chưa gửi được thông tin. Vui lòng thử lại.";
      }
    });
  }

  async function saveLead(form, source) {
    const data = new FormData(form);
    const lead = {
      id: Date.now(),
      createdAt: new Date().toISOString(),
      source: source === "#quickConsult" ? "Form nhanh trang chủ" : "Trang liên hệ",
      name: data.get("name") || "",
      phone: data.get("phone") || "",
      email: data.get("email") || "",
      need: data.get("need") || "",
      message: data.get("message") || ""
    };

    const response = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead)
    }).catch(function () {
      return null;
    });

    if (response) {
      const result = await response.json().catch(function () {
        return {};
      });
      if (!response.ok || result.ok === false) {
        throw new Error(result.message || "Chưa gửi được thông tin. Vui lòng thử lại.");
      }
      return;
    }

    const leads = getLocalLeads();
    leads.unshift(lead);
    localStorage.setItem(leadStorageKey, JSON.stringify(leads));
  }

  function getLocalLeads() {
    try {
      return JSON.parse(localStorage.getItem(leadStorageKey)) || [];
    } catch (error) {
      return [];
    }
  }

  function initCategorySearch() {
    const categorySearch = document.querySelector("#categorySearch");
    const catalogItems = Array.from(document.querySelectorAll(".catalog-item"));
    if (!categorySearch || !catalogItems.length) return;

    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get("q");
    if (initialQuery) {
      categorySearch.value = initialQuery;
      filterCatalog(initialQuery, catalogItems);
    }

    categorySearch.addEventListener("input", function () {
      filterCatalog(categorySearch.value, catalogItems);
    });
  }

  function filterCatalog(query, catalogItems) {
    const normalized = query.trim().toLowerCase();
    catalogItems.forEach(function (item) {
      const text = item.textContent.toLowerCase();
      item.hidden = normalized.length > 0 && !text.includes(normalized);
    });
  }

  function initCmsDemo() {
    const cmsForm = document.querySelector("#cmsForm");
    const cmsRows = document.querySelector("#cmsRows");
    const cmsStatus = document.querySelector("#cmsStatus");
    if (!cmsForm || !cmsRows || !cmsStatus) return;

    renderCmsRows(cmsRows);

    cmsForm.addEventListener("submit", function (event) {
      event.preventDefault();
      const data = new FormData(cmsForm);
      const items = getCmsItems();
      items.unshift({
        id: Date.now(),
        title: data.get("title"),
        category: data.get("category"),
        status: data.get("status"),
        summary: data.get("summary")
      });
      localStorage.setItem(cmsStorageKey, JSON.stringify(items));
      cmsStatus.textContent = "Đã lưu nội dung demo.";
      cmsForm.reset();
      renderCmsRows(cmsRows);
    });

    cmsRows.addEventListener("click", function (event) {
      const button = event.target.closest("[data-delete]");
      if (!button) return;
      const id = Number(button.dataset.delete);
      const items = getCmsItems().filter(function (item) {
        return item.id !== id;
      });
      localStorage.setItem(cmsStorageKey, JSON.stringify(items));
      renderCmsRows(cmsRows);
    });
  }

  function getCmsItems() {
    const fallback = [
      {
        id: 1,
        title: "Nhà lắp ghép 75m2 - 3 phòng ngủ",
        category: "Sản phẩm",
        status: "Đã xuất bản",
        summary: "Mẫu nhà dân dụng, thi công 15-20 ngày, phù hợp gia đình nhỏ."
      },
      {
        id: 2,
        title: "Bàn giao homestay 51m2 tại Đắk Nông",
        category: "Dự án thực tế",
        status: "Bản nháp",
        summary: "Module nghỉ dưỡng có hiên, cách nhiệt tốt, hoàn thiện trong 12 ngày."
      }
    ];

    try {
      return JSON.parse(localStorage.getItem(cmsStorageKey)) || fallback;
    } catch (error) {
      return fallback;
    }
  }

  function renderCmsRows(cmsRows) {
    const items = getCmsItems();
    cmsRows.innerHTML = items.map(function (item) {
      return [
        "<tr>",
        "<td><strong>", escapeHtml(item.title), "</strong><br><span>", escapeHtml(item.summary || ""), "</span></td>",
        "<td>", escapeHtml(item.category), "</td>",
        "<td>", escapeHtml(item.status), "</td>",
        "<td><button class=\"link-button\" type=\"button\" data-delete=\"", item.id, "\">Xóa</button></td>",
        "</tr>"
      ].join("");
    }).join("");
  }

  function initAdminLogin() {
    const form = document.querySelector("#adminLoginPage");
    const usernameInput = document.querySelector("#adminUsername");
    const passwordInput = document.querySelector("#adminPassword");
    const status = document.querySelector("#adminLoginStatus");
    if (!form || !usernameInput || !passwordInput || !status) return;

    checkAdminSession().then(function (admin) {
      if (admin) window.location.href = "admin-dashboard.html";
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      status.textContent = "Đang đăng nhập...";
      try {
        await loginAdmin(usernameInput.value, passwordInput.value);
        window.location.href = "admin-dashboard.html";
      } catch (error) {
        status.textContent = error.message || "Sai tài khoản hoặc mật khẩu. Vui lòng nhập lại.";
        passwordInput.value = "";
        passwordInput.focus();
      }
    });
  }

  async function loginAdmin(username, password) {
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username, password })
    });
    const result = await response.json().catch(function () {
      return {};
    });
    if (!response.ok || result.ok === false) {
      throw new Error(result.message || "Sai tài khoản hoặc mật khẩu. Vui lòng nhập lại.");
    }
    return result.admin;
  }

  async function checkAdminSession() {
    const response = await fetch("/api/admin/me", {
      credentials: "same-origin"
    }).catch(function () {
      return null;
    });
    if (!response || !response.ok) return null;
    const result = await response.json().catch(function () {
      return {};
    });
    return result.admin || null;
  }

  async function requireAdminPage() {
    const admin = await checkAdminSession();
    if (!admin) {
      window.location.href = "admin-login.html";
      return null;
    }
    const currentAdmin = document.querySelector("#currentAdmin");
    if (currentAdmin) currentAdmin.textContent = admin.username;
    return admin;
  }

  function initAdminPage() {
    const page = document.querySelector("[data-admin-page]");
    if (!page) return;
    requireAdminPage();
    bindLogoutButtons();
  }

  function bindLogoutButtons() {
    document.querySelectorAll("[data-admin-logout]").forEach(function (button) {
      button.addEventListener("click", async function () {
        await fetch("/api/admin/logout", {
          method: "POST",
          credentials: "same-origin"
        }).catch(function () {
          return null;
        });
        window.location.href = "admin-login.html";
      });
    });
  }

  function initLeadAdmin() {
    const leadRows = document.querySelector("#leadRows");
    if (!leadRows) return;

    const leadCount = document.querySelector("#leadCount");
    const latestLead = document.querySelector("#latestLead");
    const exportLeads = document.querySelector("#exportLeads");
    const clearLeads = document.querySelector("#clearLeads");

    requireAdminPage().then(function (admin) {
      if (admin) renderLeads();
    });

    leadRows.addEventListener("click", async function (event) {
      const button = event.target.closest("[data-lead-delete]");
      if (!button) return;
      await deleteLead(Number(button.dataset.leadDelete));
      await renderLeads();
    });

    if (exportLeads) {
      exportLeads.addEventListener("click", async function () {
        const leads = await getLeads();
        const csv = toCsv(leads);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "huytest-leads.csv";
        link.click();
        URL.revokeObjectURL(url);
      });
    }

    if (clearLeads) {
      clearLeads.addEventListener("click", async function () {
        await fetch("/api/leads", {
          method: "DELETE",
          credentials: "same-origin"
        });
        await renderLeads();
      });
    }

    async function renderLeads() {
      const leads = await getLeads();
      if (leadCount) leadCount.textContent = String(leads.length);
      if (latestLead) latestLead.textContent = leads[0] ? formatDate(leads[0].createdAt) : "Chưa có";

      if (!leads.length) {
        leadRows.innerHTML = "<tr><td colspan=\"7\">Chưa có khách hàng nào gửi thông tin.</td></tr>";
        return;
      }

      leadRows.innerHTML = leads.map(function (lead) {
        return [
          "<tr>",
          "<td>", escapeHtml(formatDate(lead.createdAt)), "</td>",
          "<td><strong>", escapeHtml(lead.name || "Chưa nhập"), "</strong><br><span>", escapeHtml(lead.source), "</span></td>",
          "<td>", escapeHtml(lead.phone), "</td>",
          "<td>", escapeHtml(lead.email), "</td>",
          "<td>", escapeHtml(lead.need), "</td>",
          "<td>", escapeHtml(lead.message), "</td>",
          "<td><button class=\"link-button\" type=\"button\" data-lead-delete=\"", lead.id, "\">Xóa</button></td>",
          "</tr>"
        ].join("");
      }).join("");
    }
  }

  async function getLeads() {
    const response = await fetch("/api/leads", {
      credentials: "same-origin"
    });
    const result = await response.json().catch(function () {
      return {};
    });
    if (!response.ok || result.ok === false) {
      throw new Error(result.message || "Không tải được danh sách lead.");
    }
    return result.leads || [];
  }

  async function deleteLead(id) {
    const response = await fetch("/api/leads/" + id, {
      method: "DELETE",
      credentials: "same-origin"
    });
    if (!response.ok) throw new Error("Không xóa được lead.");
  }

  function initAdminUsers() {
    const rows = document.querySelector("#adminUserRows");
    const form = document.querySelector("#adminUserForm");
    const status = document.querySelector("#adminUserStatus");
    if (!rows || !form || !status) return;

    requireAdminPage().then(function (admin) {
      if (admin) renderAdminUsers();
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const data = new FormData(form);
      status.textContent = "Đang tạo tài khoản...";
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          username: data.get("username"),
          password: data.get("password")
        })
      });
      const result = await response.json().catch(function () {
        return {};
      });
      if (!response.ok || result.ok === false) {
        status.textContent = result.message || "Không tạo được tài khoản admin.";
        return;
      }
      status.textContent = "Đã tạo tài khoản admin.";
      form.reset();
      await renderAdminUsers();
    });

    rows.addEventListener("click", async function (event) {
      const button = event.target.closest("[data-admin-delete]");
      if (!button) return;
      const response = await fetch("/api/admin/users/" + button.dataset.adminDelete, {
        method: "DELETE",
        credentials: "same-origin"
      });
      const result = await response.json().catch(function () {
        return {};
      });
      if (!response.ok || result.ok === false) {
        status.textContent = result.message || "Không xóa được tài khoản admin.";
        return;
      }
      status.textContent = "Đã xóa tài khoản admin.";
      await renderAdminUsers();
    });

    async function renderAdminUsers() {
      const response = await fetch("/api/admin/users", {
        credentials: "same-origin"
      });
      const result = await response.json().catch(function () {
        return {};
      });
      if (!response.ok || result.ok === false) {
        rows.innerHTML = "<tr><td colspan=\"4\">Không tải được danh sách admin.</td></tr>";
        return;
      }
      rows.innerHTML = result.admins.map(function (admin) {
        return [
          "<tr>",
          "<td><strong>", escapeHtml(admin.username), "</strong></td>",
          "<td>", escapeHtml(formatDate(admin.createdAt)), "</td>",
          "<td>", escapeHtml(admin.username === document.querySelector("#currentAdmin")?.textContent ? "Đang đăng nhập" : ""), "</td>",
          "<td><button class=\"link-button\" type=\"button\" data-admin-delete=\"", admin.id, "\">Xóa</button></td>",
          "</tr>"
        ].join("");
      }).join("");
    }
  }

  function formatDate(value) {
    if (!value) return "";
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "short"
    }).format(new Date(value));
  }

  function toCsv(leads) {
    const rows = [
      ["Thời gian", "Nguồn", "Họ tên", "Số điện thoại", "Email", "Nhu cầu", "Nội dung"]
    ].concat(leads.map(function (lead) {
      return [
        formatDate(lead.createdAt),
        lead.source,
        lead.name,
        lead.phone,
        lead.email,
        lead.need,
        lead.message
      ];
    }));

    return rows.map(function (row) {
      return row.map(function (cell) {
        return "\"" + String(cell || "").replaceAll("\"", "\"\"") + "\"";
      }).join(",");
    }).join("\n");
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }
})();
