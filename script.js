const menuToggle = document.querySelector(".menu-toggle");
const navMenu = document.querySelector(".nav-links");
const navLinks = document.querySelectorAll(".nav-link");
const brandLink = document.querySelector(".brand");
const placeholderLinks = document.querySelectorAll(".is-placeholder");
const typedQuote = document.querySelector(".typed-quote");
const sections = document.querySelectorAll("main section[id]");
const images = document.querySelectorAll("img");
const activityGrids = document.querySelectorAll(".activity-grid");

function closeMenu() {
  document.body.classList.remove("menu-open");
  navMenu.classList.remove("is-open");
  menuToggle.classList.remove("is-open");
  menuToggle.setAttribute("aria-expanded", "false");
}

function typeQuote() {
  const quote = typedQuote.dataset.quote || "";
  let index = 0;

  typedQuote.textContent = "";

  const typing = window.setInterval(() => {
    typedQuote.textContent = quote.slice(0, index);
    index += 1;

    if (index > quote.length) {
      window.clearInterval(typing);
      typedQuote.classList.add("is-done");
    }
  }, 42);
}

function setText(selector, value) {
  const element = document.querySelector(selector);

  if (element) {
    element.textContent = value;
  }
}

function setStatus(source, message) {
  setText(`[data-status="${source}"]`, message);
}

function renderActivityGrid(grid, values = []) {
  const totalCells = 364; // 52 weeks
  let normalized = values.slice(-totalCells);
  
  if (normalized.length > 0 && normalized.length < totalCells) {
    const padding = Array.from({ length: totalCells - normalized.length }, () => 0);
    normalized = [...padding, ...normalized];
  }
  
  const cells = normalized.length ? normalized : Array.from({ length: totalCells }, () => 0);
  const maxValue = Math.max(...cells, 1);

  grid.innerHTML = "";

  cells.forEach((count) => {
    const cell = document.createElement("span");
    const level = count === 0 ? 0 : Math.max(1, Math.min(4, Math.ceil((count / maxValue) * 4)));

    cell.className = `activity-cell level-${level}`;
    cell.title = `${count} contribution${count === 1 ? "" : "s"}`;
    grid.appendChild(cell);
  });
}

function parseGitHubHtml(html) {
  const counts = [...html.matchAll(/data-count="(\d+)"/g)].map((match) => Number(match[1]));

  if (!counts.length) {
    throw new Error("GitHub contribution data was not found.");
  }

  return {
    total: counts.reduce((sum, count) => sum + count, 0),
    values: counts,
  };
}

async function fetchGitHubContributions(username) {
  try {
    const response = await fetch(`https://github-contributions-api.jogruber.de/v4/${username}?y=last`, {
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error("Public GitHub contribution API failed.");
    }

    const data = await response.json();
    const values = Array.isArray(data.contributions)
      ? data.contributions.map((day) => Number(day.count || 0))
      : [];

    if (!values.length) {
      throw new Error("Public GitHub contribution API returned no graph.");
    }

    return {
      total: data.total?.lastYear || values.reduce((sum, count) => sum + count, 0),
      values,
    };
  } catch (apiError) {
    const response = await fetch(`https://github.com/users/${username}/contributions`, {
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error("GitHub contribution page failed.");
    }

    return parseGitHubHtml(await response.text());
  }
}

function getDifficultyCount(stats, difficulty) {
  const row = stats.find((item) => item.difficulty === difficulty);
  return row ? Number(row.count || 0) : 0;
}

function parseLeetCodeCalendar(calendar) {
  if (!calendar) {
    return [];
  }

  const parsed = typeof calendar === "string" ? JSON.parse(calendar) : calendar;

  return Object.keys(parsed)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => Number(parsed[key] || 0));
}

function normalizeLeetCodeStats(data) {
  const submitStats = data.submitStatsGlobal?.acSubmissionNum || data.submitStats?.acSubmissionNum || [];
  const heatmap = Array.isArray(data.dailyContributions) ? data.dailyContributions : [];
  const heatmapValues = heatmap.map((day) => Number(day.count || 0));
  const calendarValues = parseLeetCodeCalendar(data.submissionCalendar || data.userCalendar?.submissionCalendar);
  const statsFromArray = submitStats.length > 0;

  return {
    total: Number(data.totalSolved ?? data.solvedProblem ?? data.totalQuestionsSolved ?? (statsFromArray ? getDifficultyCount(submitStats, "All") : 0)),
    easy: Number(data.easySolved ?? data.easy ?? (statsFromArray ? getDifficultyCount(submitStats, "Easy") : 0)),
    medium: Number(data.mediumSolved ?? data.medium ?? (statsFromArray ? getDifficultyCount(submitStats, "Medium") : 0)),
    hard: Number(data.hardSolved ?? data.hard ?? (statsFromArray ? getDifficultyCount(submitStats, "Hard") : 0)),
    streak: Number(data.currentStreak ?? data.streak ?? data.userCalendar?.streak ?? 0),
    activeDays: Number(data.activeDays ?? data.totalActiveDays ?? data.userCalendar?.totalActiveDays ?? 0),
    values: heatmapValues.length ? heatmapValues : calendarValues,
    source: data.source || "LeetCode mirror",
  };
}

async function fetchJson(url) {
  const urls = [
    url,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  ];

  let lastError;

  for (const targetUrl of urls) {
    try {
      const response = await fetch(targetUrl, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`${targetUrl} failed with ${response.status}`);
      }

      return response.json();
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error(`${url} failed.`);
}

async function fetchLeetCodeFromStatsApi(username) {
  const baseUrl = "https://leetcode-stats.tashif.codes";
  const [stats, heatmap] = await Promise.allSettled([
    fetchJson(`${baseUrl}/${username}`),
    fetchJson(`${baseUrl}/${username}/heatmap`),
  ]);

  if (stats.status !== "fulfilled") {
    throw stats.reason;
  }

  const statsData = stats.value;
  const heatmapData = heatmap.status === "fulfilled" ? heatmap.value : {};

  if (statsData.status === "error") {
    throw new Error(statsData.message || "LeetCode stats API returned an error.");
  }

  return normalizeLeetCodeStats({
    ...statsData,
    currentStreak: heatmapData.currentStreak,
    activeDays: heatmapData.activeDays,
    dailyContributions: heatmapData.dailyContributions,
    source: "leetcode-stats.tashif.codes",
  });
}

async function fetchLeetCodeFromFaisalApi(username) {
  const data = await fetchJson(`https://leetcode-api-faisalshohag.vercel.app/${username}`);

  if (data.errors || data.status === "error") {
    throw new Error(data.message || "Faisal LeetCode API returned an error.");
  }

  return normalizeLeetCodeStats({
    ...data,
    source: "leetcode-api-faisalshohag",
  });
}

async function fetchLeetCodeFromHerokuStatsApi(username) {
  const data = await fetchJson(`https://leetcode-stats-api.herokuapp.com/${username}`);

  if (data.status === "error") {
    throw new Error(data.message || "Heroku LeetCode stats API returned an error.");
  }

  return normalizeLeetCodeStats({
    ...data,
    source: "leetcode-stats-api",
  });
}

async function fetchLeetCodeFromAlfaApi(username) {
  const baseUrl = "https://alfa-leetcode-api.onrender.com";
  const [solved, calendar] = await Promise.allSettled([
    fetchJson(`${baseUrl}/${username}/solved`),
    fetchJson(`${baseUrl}/${username}/calendar`),
  ]);

  if (solved.status !== "fulfilled") {
    throw solved.reason;
  }

  const solvedData = solved.value;
  const calendarData = calendar.status === "fulfilled" ? calendar.value : {};

  if (solvedData.errors || solvedData.status === "error") {
    throw new Error(solvedData.message || "Alfa LeetCode API returned an error.");
  }

  return normalizeLeetCodeStats({
    ...solvedData,
    ...calendarData,
    source: "alfa-leetcode-api",
  });
}

async function fetchLeetCodeStats(username) {
  const year = new Date().getFullYear();
  const query = `
    query userProfile($username: String!, $year: Int) {
      matchedUser(username: $username) {
        username
        profile {
          ranking
          reputation
        }
        submitStatsGlobal {
          acSubmissionNum {
            difficulty
            count
            submissions
          }
        }
        userCalendar(year: $year) {
          streak
          totalActiveDays
          submissionCalendar
        }
      }
    }
  `;

  const response = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      variables: {
        username,
        year,
      },
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("LeetCode GraphQL request failed.");
  }

  const data = await response.json();
  const user = data.data?.matchedUser;

  if (!user) {
    throw new Error("LeetCode user was not found.");
  }

  const accepted = user.submitStatsGlobal?.acSubmissionNum || [];

  return normalizeLeetCodeStats({
    total: getDifficultyCount(accepted, "All"),
    easy: getDifficultyCount(accepted, "Easy"),
    medium: getDifficultyCount(accepted, "Medium"),
    hard: getDifficultyCount(accepted, "Hard"),
    streak: Number(user.userCalendar?.streak || 0),
    activeDays: Number(user.userCalendar?.totalActiveDays || 0),
    values: parseLeetCodeCalendar(user.userCalendar?.submissionCalendar),
    source: "leetcode.com/graphql",
  });
}

async function fetchLeetCodeWithFallbacks(username) {
  const strategies = [
    fetchLeetCodeStats,
    fetchLeetCodeFromStatsApi,
    fetchLeetCodeFromFaisalApi,
    fetchLeetCodeFromHerokuStatsApi,
    fetchLeetCodeFromAlfaApi,
  ];

  let lastError;

  for (const strategy of strategies) {
    try {
      const data = await strategy(username);

      if (data.total || data.values.length) {
        return data;
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("All LeetCode data sources failed.");
}

async function hydrateGitHubCard() {
  const card = document.querySelector('[data-source="github"]');
  const grid = document.querySelector('[data-graph="github"]');

  if (!card || !grid) {
    return;
  }

  try {
    const data = await fetchGitHubContributions(card.dataset.username);

    setText('[data-stat="github-total"]', data.total.toLocaleString("en-US"));
    renderActivityGrid(grid, data.values);
    setStatus("github", "Synced from GitHub activity.");
  } catch (error) {
    renderActivityGrid(grid);
    setStatus("github", "Showing a quiet fallback preview.");
  }
}

async function hydrateLeetCodeCard() {
  const card = document.querySelector('[data-source="leetcode"]');
  const grid = document.querySelector('[data-graph="leetcode"]');

  if (!card || !grid) {
    return;
  }

  try {
    const data = await fetchLeetCodeWithFallbacks(card.dataset.username);

    setText('[data-stat="leetcode-total"]', data.total.toLocaleString("en-US"));
    setText('[data-stat="leetcode-streak"]', data.streak ? data.streak.toLocaleString("en-US") : "--");
    setText('[data-stat="leetcode-easy"]', data.easy.toLocaleString("en-US"));
    setText('[data-stat="leetcode-medium"]', data.medium.toLocaleString("en-US"));
    setText('[data-stat="leetcode-hard"]', data.hard.toLocaleString("en-US"));
    renderActivityGrid(grid, data.values);
    setStatus("leetcode", `${data.activeDays.toLocaleString("en-US")} active days synced.`);
  } catch (error) {
    renderActivityGrid(grid);
    setStatus("leetcode", "Showing a quiet fallback preview.");
  }
}

menuToggle.addEventListener("click", () => {
  const isOpen = navMenu.classList.toggle("is-open");

  document.body.classList.toggle("menu-open", isOpen);
  menuToggle.classList.toggle("is-open", isOpen);
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});

placeholderLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    closeMenu();
  });
});

navLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    if (!link.classList.contains("is-placeholder")) {
      const targetId = link.getAttribute("href");
      const target = targetId && targetId.startsWith("#") ? document.querySelector(targetId) : null;

      if (target) {
        event.preventDefault();
        if (targetId === "#home") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        history.replaceState(null, "", targetId);
      }

      closeMenu();
    }
  });
});

if (brandLink) {
  brandLink.addEventListener("click", (event) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
    history.replaceState(null, "", "#home");
    closeMenu();
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeMenu();
    closeModal();
  }
});

const sectionObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) {
        return;
      }

      const activeLink = document.querySelector(`.nav-link[href="#${entry.target.id}"]`);
      navLinks.forEach((link) => link.classList.remove("active"));

      if (activeLink) {
        activeLink.classList.add("active");
      }
    });
  },
  {
    rootMargin: "-45% 0px -45% 0px",
    threshold: 0.01,
  }
);

sections.forEach((section) => sectionObserver.observe(section));

// Fade Up Observer
const fadeElements = document.querySelectorAll(".fade-up");
const fadeObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        fadeObserver.unobserve(entry.target); // Only animate once
      }
    });
  },
  {
    rootMargin: "0px 0px -100px 0px",
    threshold: 0.1,
  }
);

fadeElements.forEach((el) => fadeObserver.observe(el));

activityGrids.forEach((grid) => renderActivityGrid(grid));

images.forEach((image) => {
  const markMissing = () => {
    image.classList.add("is-missing");
  };

  image.addEventListener("error", markMissing);

  if (image.complete && image.naturalWidth === 0) {
    markMissing();
  }
});

typeQuote();
hydrateGitHubCard();
hydrateLeetCodeCard();

// Modal Logic
const modalTriggers = document.querySelectorAll("[data-modal]");
const modalCloseBtns = document.querySelectorAll(".modal-close");
const modalBackdrops = document.querySelectorAll(".modal-backdrop");

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.add("is-open");
    document.body.classList.add("menu-open");
  }
}

function closeModal() {
  modalBackdrops.forEach(modal => {
    modal.classList.remove("is-open");
  });
  // only remove menu-open if menu is not actually open
  if (!document.querySelector(".menu-toggle").classList.contains("is-open")) {
    document.body.classList.remove("menu-open");
  }
}

modalTriggers.forEach(trigger => {
  trigger.addEventListener("click", () => {
    const modalId = trigger.getAttribute("data-modal");
    openModal(modalId);
  });
});

modalCloseBtns.forEach(btn => {
  btn.addEventListener("click", closeModal);
});

document.addEventListener("click", (event) => {
  if (event.target.closest(".modal-close")) {
    closeModal();
  }
});

modalBackdrops.forEach(modal => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      closeModal();
    }
  });
});

// Toggle Repos Logic
const toggleReposBtn = document.getElementById("toggle-repos-btn");
const allReposList = document.getElementById("all-repos-list");

if (toggleReposBtn && allReposList) {
  toggleReposBtn.addEventListener("click", () => {
    const isHidden = allReposList.classList.contains("is-hidden");
    if (isHidden) {
      allReposList.classList.remove("is-hidden");
      toggleReposBtn.innerHTML = 'Tutup <span style="font-size: 0.8em; margin-left: 6px;">&#9652;</span>';
      
      // Scroll slightly down to show the content
      setTimeout(() => {
        window.scrollBy({ top: 300, behavior: 'smooth' });
      }, 50);
    } else {
      allReposList.classList.add("is-hidden");
      toggleReposBtn.innerHTML = 'Selengkapnya <span style="font-size: 0.8em; margin-left: 6px;">&#9662;</span>';
    }
  });
}

// Contact Form Logic
const contactForm = document.getElementById("contact-form");
const formStatus = document.getElementById("form-status");

if (contactForm) {
  contactForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const btn = document.getElementById("submit-btn");
    const originalText = btn.innerHTML;
    btn.innerHTML = "Sending...";
    btn.disabled = true;

    // Simulate network request
    setTimeout(() => {
      btn.innerHTML = originalText;
      btn.disabled = false;
      contactForm.reset();
      formStatus.textContent = "Message sent successfully! I'll get back to you soon.";
      formStatus.classList.add("success");
      
      setTimeout(() => {
        formStatus.textContent = "";
        formStatus.classList.remove("success");
      }, 5000);
    }, 1500);
  });
}
